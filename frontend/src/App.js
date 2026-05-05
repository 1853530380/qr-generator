import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

const API_BASE = process.env.REACT_APP_API_URL || '/api';

function App() {
  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <div className="logo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7" />
              <rect x="14" y="3" width="7" height="7" />
              <rect x="3" y="14" width="7" height="7" />
              <rect x="14" y="14" width="7" height="7" />
            </svg>
            <h1>二维码生成器</h1>
          </div>
          <p className="subtitle">上传图片，自动生成二维码</p>
        </div>
      </header>

      <main className="main">
        <ImageUploadGenerator />
      </main>

      <footer className="footer">
        <p>© 2024 二维码生成器 | 安全、快速、免费</p>
      </footer>
    </div>
  );
}

function ImageUploadGenerator() {
  const [activeTab, setActiveTab] = useState('upload');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [ossStatus, setOssStatus] = useState(true);

  useEffect(() => {
    axios.get(`${API_BASE}/status`)
      .then(res => setOssStatus(res.data.ossConfigured))
      .catch(() => setOssStatus(false));
  }, []);

  const handleFileSelect = async (file) => {
    if (!file) return;

    // Client-side validation
    const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setError('请上传 JPG、PNG、GIF 或 WebP 格式的图片');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('图片大小不能超过 10MB');
      return;
    }

    setUploading(true);
    setError('');
    setResult(null);

    const formData = new FormData();
    formData.append('image', file);
    formData.append('plan', 'basic');

    try {
      const response = await axios.post(`${API_BASE}/upload-image`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (response.data.success) {
        setResult(response.data);
      } else {
        setError('上传失败，请重试');
      }
    } catch (err) {
      const msg = err.response?.data?.error || '上传失败，请检查网络连接';
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    handleFileSelect(file);
  };

  const handleInputChange = (e) => {
    const file = e.target.files[0];
    handleFileSelect(file);
  };

  const downloadQR = () => {
    if (result && result.qrCode) {
      const link = document.createElement('a');
      link.href = result.qrCode;
      link.download = `qrcode_${Date.now()}.png`;
      link.click();
    }
  };

  const copyUrl = () => {
    if (result && result.imageUrl) {
      navigator.clipboard.writeText(result.imageUrl);
      alert('链接已复制');
    }
  };

  const reset = () => {
    setResult(null);
    setError('');
  };

  return (
    <div className="generator-card">
      {/* Info Banner */}
      <div className="info-banner">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
        <span>图片链接24小时有效，建议自行保存原始图片。如需永久存储请联系升级。</span>
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button
          className={`tab ${activeTab === 'upload' ? 'active' : ''}`}
          onClick={() => { setActiveTab('upload'); setResult(null); setError(''); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          图片上传
        </button>
        <button
          className={`tab ${activeTab === 'manual' ? 'active' : ''}`}
          onClick={() => { setActiveTab('manual'); setResult(null); setError(''); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
          手动输入
        </button>
        <button
          className={`tab ${activeTab === 'batch' ? 'active' : ''}`}
          onClick={() => { setActiveTab('batch'); setResult(null); setError(''); }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="7" height="7" />
            <rect x="14" y="3" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" />
            <rect x="14" y="14" width="7" height="7" />
          </svg>
          批量生成
        </button>
      </div>

      {/* Content */}
      {activeTab === 'upload' && (
        <div className="upload-section">
          {!ossStatus && (
            <div className="oss-warning">
              OSS 图床未配置，图片上传功能暂不可用
            </div>
          )}

          {result ? (
            <div className="result-section">
              <div className="result-preview">
                <img src={result.qrCode} alt="Generated QR Code" className="qr-image" />
              </div>

              <div className="result-info">
                <div className="expiry-badge warning">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  链接有效期至：{result.urlExpiry}
                </div>

                <div className="image-url">
                  <input type="text" value={result.imageUrl} readOnly />
                  <button onClick={copyUrl} className="copy-btn">复制</button>
                </div>

                <div className="result-actions">
                  <button onClick={downloadQR} className="download-btn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    下载二维码
                  </button>
                  <button onClick={reset} className="reset-btn">
                    重新上传
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  id="image-upload"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  onChange={handleInputChange}
                  style={{ display: 'none' }}
                  disabled={uploading || !ossStatus}
                />
                <label htmlFor="image-upload" className="drop-label">
                  {uploading ? (
                    <>
                      <div className="spinner-large"></div>
                      <p>上传中，请稍候...</p>
                    </>
                  ) : (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <p>拖拽图片到此处或点击上传</p>
                      <span>支持 JPG、PNG、GIF、WebP，最大 10MB</span>
                    </>
                  )}
                </label>
              </div>

              <div className="upload-hint">
                <p>上传图片后，系统将自动生成包含图片链接的二维码</p>
              </div>
            </>
          )}

          {error && <div className="error-message">{error}</div>}
        </div>
      )}

      {activeTab === 'manual' && <ManualGenerator />}
      {activeTab === 'batch' && <BatchGenerator />}
    </div>
  );
}

function ManualGenerator() {
  const [text, setText] = useState('');
  const [qrCode, setQrCode] = useState(null);
  const [expiryText, setExpiryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    if (!text.trim()) {
      setError('请输入网址或文本');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await axios.post(`${API_BASE}/qrcode/single`, {
        text: text.trim()
      });

      if (response.data.success) {
        setQrCode(response.data.qrCode);
        setExpiryText(response.data.expiryText);
      }
    } catch (err) {
      setError(err.response?.data?.error || '生成失败');
    } finally {
      setLoading(false);
    }
  };

  const download = () => {
    if (qrCode) {
      const link = document.createElement('a');
      link.href = qrCode;
      link.download = `qrcode_${Date.now()}.png`;
      link.click();
    }
  };

  return (
    <div className="manual-section">
      <div className="form-group">
        <label>输入网址或文本</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="https://example.com"
          rows={3}
          maxLength={2000}
        />
        <span className="char-count">{text.length}/2000</span>
      </div>

      <button onClick={generate} disabled={loading} className="generate-btn">
        {loading ? '生成中...' : '生成二维码'}
      </button>

      {error && <div className="error-message">{error}</div>}

      {qrCode && (
        <div className="result-section">
          <img src={qrCode} alt="QR Code" className="qr-image" />
          <div className="expiry-badge">
            有效期至：{expiryText}
          </div>
          <button onClick={download} className="download-btn">下载二维码</button>
        </div>
      )}
    </div>
  );
}

function BatchGenerator() {
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFile = (e) => {
    const f = e.target.files[0];
    if (f) {
      setFile(f);
      setFileName(f.name);
      setError('');
      setResult(null);
    }
  };

  const generate = async () => {
    if (!file) {
      setError('请先上传文件');
      return;
    }

    setLoading(true);
    setError('');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post(`${API_BASE}/qrcode/batch`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (response.data.success) {
        setResult(response.data);
      }
    } catch (err) {
      setError(err.response?.data?.error || '批量生成失败');
    } finally {
      setLoading(false);
    }
  };

  const downloadZip = () => {
    if (result && result.zipFile) {
      const link = document.createElement('a');
      link.href = result.zipFile;
      link.download = result.zipName;
      link.click();
    }
  };

  const reset = () => {
    setFile(null);
    setFileName('');
    setResult(null);
    setError('');
  };

  return (
    <div className="batch-section">
      <div className="batch-info">
        <p>支持 .xlsx、.xls、.csv 格式</p>
        <p>第一列：二维码内容 | 第二列：文件名（可选）</p>
      </div>

      {!result ? (
        <>
          <div className="file-upload">
            <input type="file" id="batch-file" accept=".xlsx,.xls,.csv" onChange={handleFile} style={{ display: 'none' }} />
            <label htmlFor="batch-file" className="file-label">
              {file ? (
                <div className="file-selected">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span>{fileName}</span>
                  <button onClick={(e) => { e.preventDefault(); reset(); }} className="remove-btn">×</button>
                </div>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  <span>选择文件</span>
                </>
              )}
            </label>
          </div>

          <button onClick={generate} disabled={loading || !file} className="generate-btn">
            {loading ? '生成中...' : '批量生成'}
          </button>
        </>
      ) : (
        <div className="result-section">
          <div className="batch-stats">
            <div className="stat">
              <span className="value">{result.total}</span>
              <span className="label">总计</span>
            </div>
            <div className="stat success">
              <span className="value">{result.generated}</span>
              <span className="label">成功</span>
            </div>
            {result.failed > 0 && (
              <div className="stat error">
                <span className="value">{result.failed}</span>
                <span className="label">失败</span>
              </div>
            )}
          </div>

          <div className="result-actions">
            <button onClick={downloadZip} className="download-btn">下载 ZIP</button>
            <button onClick={reset} className="reset-btn">重新上传</button>
          </div>
        </div>
      )}

      {error && <div className="error-message">{error}</div>}
    </div>
  );
}

export default App;
