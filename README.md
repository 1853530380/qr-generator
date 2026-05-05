# 二维码生成器

一个安全的在线二维码生成器，支持图片上传、手动输入和批量生成。

## 功能特性

- **图片上传**：上传图片到阿里云 OSS，自动生成包含签名 URL 的二维码
- **手动输入**：输入网址或文本，快速生成二维码
- **批量生成**：上传 Excel/CSV 文件，批量生成二维码并打包下载

## 安全特性

- OSS Bucket 私有读写，使用 24 小时有效签名 URL
- 请求频率限制：同一 IP 每分钟最多上传 5 次
- 严格的文件类型校验（MIME 类型 + 文件签名）
- 禁止上传可执行文件和脚本文件

## 技术栈

- **前端**：React 18 + 纯 CSS
- **后端**：Node.js + Express
- **存储**：阿里云 OSS（私有 Bucket）

## 本地开发

### 1. 克隆项目

```bash
git clone https://github.com/your-username/qr-generator.git
cd qr-generator
```

### 2. 配置环境变量

复制环境变量模板：

```bash
cp backend/.env.example backend/.env
```

编辑 `backend/.env`，填入您的阿里云 OSS 配置：

```env
OSS_ACCESS_KEY_ID=your_access_key_id
OSS_ACCESS_KEY_SECRET=your_access_key_secret
OSS_BUCKET_NAME=your_bucket_name
OSS_REGION=oss-cn-hangzhou
CORS_ORIGIN=https://your-frontend-domain.com
```

### 3. 安装依赖

```bash
# 后端
cd backend
npm install

# 前端
cd ../frontend
npm install
```

### 4. 启动服务

```bash
# 后端 (端口 5000)
cd backend
npm start

# 前端 (端口 3000)
cd frontend
npm start
```

访问 http://localhost:3000

## 部署指南

### 后端部署 (Render)

1. 创建 [Render](https://render.com) 账号
2. 创建新的 Web Service
3. 连接 GitHub 仓库
4. 配置环境变量：
   - `OSS_ACCESS_KEY_ID`
   - `OSS_ACCESS_KEY_SECRET`
   - `OSS_BUCKET_NAME`
   - `OSS_REGION`
   - `CORS_ORIGIN`（前端域名）
5. 部署

### 前端部署 (Cloudflare Pages)

1. 创建 [Cloudflare](https://pages.cloudflare.com) 账号
2. 创建新的 Pages 项目
3. 连接 GitHub 仓库
4. 构建配置：
   - 构建命令：`cd frontend && npm install && npm run build`
   - 输出目录：`frontend/build`
5. 添加环境变量：
   - `REACT_APP_API_URL`：后端 API 地址
6. 部署

### 阿里云 OSS 配置

1. 创建 OSS Bucket
2. 设置 Bucket 为**私有读写**
3. 创建 RAM 用户，授予 OSS 读写权限
4. 获取 AccessKey ID 和 Secret

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/health | 健康检查 |
| GET | /api/status | 服务状态 |
| POST | /api/upload-image | 上传图片生成二维码 |
| POST | /api/qrcode/single | 手动输入生成二维码 |
| POST | /api/qrcode/batch | 批量生成二维码 |
| POST | /api/refresh-url | 刷新签名 URL |

## License

MIT
