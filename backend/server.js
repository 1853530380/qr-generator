require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const QRCode = require('qrcode');
const XLSX = require('xlsx');
const AdmZip = require('adm-zip');
const path = require('path');
const crypto = require('crypto');
const OSS = require('ali-oss');

const app = express();
const PORT = process.env.PORT || 5000;

// ===== Rate Limiting =====
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 5; // 5 requests per minute

function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record) {
    rateLimitMap.set(ip, { count: 1, firstRequest: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX - 1 };
  }

  if (now - record.firstRequest > RATE_LIMIT_WINDOW) {
    rateLimitMap.set(ip, { count: 1, firstRequest: now });
    return { allowed: true, remaining: RATE_LIMIT_MAX - 1 };
  }

  if (record.count >= RATE_LIMIT_MAX) {
    const waitTime = Math.ceil((RATE_LIMIT_WINDOW - (now - record.firstRequest)) / 1000);
    return { allowed: false, waitTime };
  }

  record.count++;
  return { allowed: true, remaining: RATE_LIMIT_MAX - record.count };
}

// Clean up old rate limit entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, record] of rateLimitMap.entries()) {
    if (now - record.firstRequest > RATE_LIMIT_WINDOW * 2) {
      rateLimitMap.delete(ip);
    }
  }
}, 5 * 60 * 1000);

// ===== File Validation =====
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp'
];

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

const BLOCKED_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.js', '.ts',
  '.php', '.asp', '.aspx', '.jsp', '.py', '.rb', '.pl', '.cgi',
  '.html', '.htm', '.svg', '.xml'
];

function validateFile(file) {
  if (!file) {
    return { valid: false, error: '没有接收到文件' };
  }

  // Check file size
  if (file.size > 10 * 1024 * 1024) {
    return { valid: false, error: '文件大小不能超过 10MB' };
  }

  // Check MIME type
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return { valid: false, error: '只支持 JPG、PNG、GIF、WebP 格式的图片' };
  }

  // Check extension
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return { valid: false, error: '文件扩展名不支持' };
  }

  // Check for blocked extensions
  if (BLOCKED_EXTENSIONS.some(blocked => file.originalname.toLowerCase().endsWith(blocked))) {
    return { valid: false, error: '禁止上传此类文件' };
  }

  // Check magic number (file signature)
  const buffer = file.buffer;
  const signatures = {
    'image/jpeg': [[0xFF, 0xD8, 0xFF]],
    'image/png': [[0x89, 0x50, 0x4E, 0x47]],
    'image/gif': [[0x47, 0x49, 0x46, 0x38]],
    'image/webp': [[0x52, 0x49, 0x46, 0x46]] // RIFF, need to check WEBP after
  };

  const expectedSigs = signatures[file.mimetype];
  if (expectedSigs) {
    const matches = expectedSigs.some(sig => {
      for (let i = 0; i < sig.length; i++) {
        if (buffer[i] !== sig[i]) return false;
      }
      return true;
    });

    if (!matches) {
      return { valid: false, error: '文件内容与声明类型不匹配' };
    }

    // Additional check for WebP
    if (file.mimetype === 'image/webp') {
      const webpMarker = buffer.slice(8, 12).toString('ascii');
      if (webpMarker !== 'WEBP') {
        return { valid: false, error: '文件内容与声明类型不匹配' };
      }
    }
  }

  return { valid: true };
}

// ===== OSS Client =====
let ossClient = null;
let ossConfigured = false;

function initOSSClient() {
  const {
    OSS_ACCESS_KEY_ID,
    OSS_ACCESS_KEY_SECRET,
    OSS_BUCKET_NAME,
    OSS_REGION
  } = process.env;

  if (OSS_ACCESS_KEY_ID && OSS_ACCESS_KEY_SECRET && OSS_BUCKET_NAME && OSS_REGION) {
    try {
      ossClient = new OSS({
        region: OSS_REGION,
        accessKeyId: OSS_ACCESS_KEY_ID,
        accessKeySecret: OSS_ACCESS_KEY_SECRET,
        bucket: OSS_BUCKET_NAME,
        secure: true
      });
      ossConfigured = true;
      console.log('OSS client initialized successfully');
    } catch (err) {
      console.error('Failed to initialize OSS client:', err.message);
    }
  } else {
    console.log('OSS not configured, image upload will not work');
  }
}

initOSSClient();

// ===== Middleware =====
const corsOptions = {
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST'],
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }
});

// ===== API Routes =====

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Check service status
app.get('/api/status', (req, res) => {
  res.json({
    ossConfigured: ossConfigured,
    timestamp: new Date().toISOString()
  });
});

// Upload image to OSS and generate QR code
app.post('/api/upload-image', upload.single('image'), async (req, res) => {
  // Rate limiting
  const clientIp = req.ip || req.connection.remoteAddress || 'unknown';
  const rateCheck = checkRateLimit(clientIp);

  if (!rateCheck.allowed) {
    return res.status(429).json({
      error: `请求过于频繁，请 ${rateCheck.waitTime} 秒后再试`
    });
  }

  // Validate file
  const validation = validateFile(req.file);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  if (!ossConfigured || !ossClient) {
    return res.status(500).json({ error: 'OSS未配置，请联系管理员' });
  }

  try {
    const { plan = 'basic' } = req.body;

    // Generate unique filename
    const timestamp = Date.now();
    const randomStr = crypto.randomBytes(8).toString('hex');
    const ext = path.extname(req.file.originalname).toLowerCase();
    const fileName = `qrcodes/${timestamp}_${randomStr}${ext}`;

    // Upload to OSS
    await ossClient.put(fileName, req.file.buffer);

    // Generate signed URL (valid for 24 hours)
    const signedUrl = ossClient.signatureUrl(fileName, {
      expires: 24 * 60 * 60, // 24 hours in seconds
      response: {
        'content-type': req.file.mimetype
      }
    });

    // Calculate expiry
    const urlExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const qrExpiry = new Date();
    qrExpiry.setFullYear(qrExpiry.getFullYear() + 5);

    // Generate QR code with signed URL
    const qrDataUrl = await QRCode.toDataURL(signedUrl, {
      width: 300,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'H'
    });

    res.json({
      success: true,
      imageUrl: signedUrl,
      qrCode: qrDataUrl,
      plan: plan,
      urlExpiry: formatDate(urlExpiry),
      qrExpiry: formatDate(qrExpiry),
      fileName: path.basename(req.file.originalname)
    });

  } catch (error) {
    console.error('Error uploading image:', error);
    res.status(500).json({ error: '上传失败，请稍后重试' });
  }
});

// Generate QR code from URL (manual input)
app.post('/api/qrcode/single', async (req, res) => {
  const { text, color, bgColor, size } = req.body;

  if (!text || text.trim() === '') {
    return res.status(400).json({ error: '文本内容不能为空' });
  }

  // Limit text length
  if (text.length > 2000) {
    return res.status(400).json({ error: '内容过长，最多支持2000个字符' });
  }

  try {
    const qrDataUrl = await QRCode.toDataURL(text.trim(), {
      width: Math.min(parseInt(size) || 300, 500),
      margin: 2,
      color: {
        dark: color || '#000000',
        light: bgColor || '#ffffff'
      },
      errorCorrectionLevel: 'H'
    });

    const expDate = new Date();
    expDate.setFullYear(expDate.getFullYear() + 5);

    res.json({
      success: true,
      qrCode: qrDataUrl,
      text: text.trim(),
      expiryText: formatDate(expDate)
    });
  } catch (error) {
    console.error('Error generating QR code:', error);
    res.status(500).json({ error: '生成二维码失败' });
  }
});

// Batch generate QR codes
app.post('/api/qrcode/batch', upload.single('file'), async (req, res) => {
  // Rate limiting
  const clientIp = req.ip || req.connection.remoteAddress || 'unknown';
  const rateCheck = checkRateLimit(clientIp);

  if (!rateCheck.allowed) {
    return res.status(429).json({
      error: `请求过于频繁，请 ${rateCheck.waitTime} 秒后再试`
    });
  }

  if (!req.file) {
    return res.status(400).json({ error: '请上传文件' });
  }

  const { color, bgColor, size } = req.body;
  const qrSize = Math.min(parseInt(size) || 300, 500);
  const qrColor = color || '#000000';
  const qrBgColor = bgColor || '#ffffff';

  let data = [];

  try {
    const fileExt = path.extname(req.file.originalname).toLowerCase();

    if (fileExt === '.xlsx' || fileExt === '.xls') {
      const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      let startRow = 0;
      if (jsonData.length > 1) {
        const firstRow = jsonData[0];
        if (firstRow && firstRow[0] && typeof firstRow[0] === 'string') {
          const firstCell = firstRow[0].toLowerCase();
          if (firstCell.includes('内容') || firstCell.includes('url') ||
              firstCell.includes('链接') || firstCell.includes('text')) {
            startRow = 1;
          }
        }
      }

      for (let i = startRow; i < jsonData.length && i < 100; i++) {
        const row = jsonData[i];
        if (row && row[0] && String(row[0]).trim()) {
          data.push({
            text: String(row[0]).trim().slice(0, 500),
            name: row[1] ? String(row[1]).trim().slice(0, 50) : `qr_${i + 1}`
          });
        }
      }
    } else if (fileExt === '.csv') {
      const csvData = req.file.buffer.toString('utf-8');
      const lines = csvData.split('\n').filter(line => line.trim()).slice(0, 100);

      let startLine = 0;
      if (lines.length > 1) {
        const firstLine = lines[0].toLowerCase();
        if (firstLine.includes('内容') || firstLine.includes('url') ||
            firstLine.includes('链接') || firstLine.includes('text')) {
          startLine = 1;
        }
      }

      for (let i = startLine; i < lines.length; i++) {
        const line = lines[i];
        const parts = line.split(',').map(p => p.trim().replace(/^"|"$/g, ''));
        if (parts[0]) {
          data.push({
            text: parts[0].slice(0, 500),
            name: parts[1] ? parts[1].slice(0, 50) : `qr_${i + 1}`
          });
        }
      }
    } else {
      return res.status(400).json({ error: '不支持的文件格式，请上传 .xlsx 或 .csv 文件' });
    }

    if (data.length === 0) {
      return res.status(400).json({ error: '文件中没有找到有效的数据' });
    }

    const zip = new AdmZip();
    const results = [];

    for (let i = 0; i < data.length; i++) {
      const item = data[i];

      if (!item.text || item.text.trim() === '') continue;

      try {
        const qrDataUrl = await QRCode.toDataURL(item.text, {
          width: qrSize,
          margin: 2,
          color: { dark: qrColor, light: qrBgColor },
          errorCorrectionLevel: 'M'
        });

        const base64Data = qrDataUrl.split(',')[1];
        const buffer = Buffer.from(base64Data, 'base64');

        let fileName = item.name.replace(/[<>:"/\\|?*]/g, '_');
        if (!fileName.endsWith('.png')) {
          fileName += '.png';
        }

        zip.addFile(fileName, buffer);

        results.push({ success: true, text: item.text, name: fileName });
      } catch (err) {
        results.push({ success: false, text: item.text, error: err.message });
      }
    }

    const zipBuffer = zip.toBuffer();
    const zipBase64 = zipBuffer.toString('base64');

    res.json({
      success: true,
      total: data.length,
      generated: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results: results,
      zipFile: `data:application/zip;base64,${zipBase64}`,
      zipName: 'qrcodes.zip'
    });

  } catch (error) {
    console.error('Error in batch generation:', error);
    res.status(500).json({ error: '批量生成失败' });
  }
});

// Refresh signed URL for existing image
app.post('/api/refresh-url', async (req, res) => {
  const { fileName } = req.body;

  if (!fileName) {
    return res.status(400).json({ error: '缺少文件名' });
  }

  if (!ossConfigured || !ossClient) {
    return res.status(500).json({ error: 'OSS未配置' });
  }

  // Sanitize fileName to prevent path traversal
  const sanitizedFileName = fileName.replace(/\.\./g, '').replace(/^\//, '');

  try {
    const signedUrl = ossClient.signatureUrl(`qrcodes/${sanitizedFileName}`, {
      expires: 24 * 60 * 60
    });

    const urlExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Generate new QR code
    const qrDataUrl = await QRCode.toDataURL(signedUrl, {
      width: 300,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'H'
    });

    res.json({
      success: true,
      imageUrl: signedUrl,
      qrCode: qrDataUrl,
      urlExpiry: formatDate(urlExpiry)
    });
  } catch (error) {
    console.error('Error refreshing URL:', error);
    res.status(500).json({ error: '刷新链接失败' });
  }
});

// Helper function
function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}年${month}月${day}日 ${hour}:${minute}`;
}

app.listen(PORT, () => {
  console.log(`QR Generator Backend running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`OSS configured: ${ossConfigured}`);
});
