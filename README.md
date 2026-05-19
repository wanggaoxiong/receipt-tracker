# Receipt Tracker

出差消费记录工具，支持 Azure OpenAI 自动解析收据图片、文件夹批量导入、本地 watcher 监听、汇率换算、分类统计、Markdown 导出。

## 功能

- Azure OpenAI 自动解析收据图片
- 手动上传、多图导入、文件夹批量导入
- 本地 watcher 监听 receipt 文件夹，发现新图片自动识别
- 右侧 line items 编辑、排除/恢复、手动新增/删除
- 汇率换算、分类统计
- 导出为 Markdown

## 文件结构

```text
receipt-tracker/
├── receipt-tracker.html             # 主应用页面
├── receipt-tracker.jsx              # React/JSX 源码参考
├── receipt-watcher-server.js        # 本地文件夹监听服务（可选）
├── start-receipt-watcher.command    # macOS 一键启动 watcher
├── package.json                     # 本地运行脚本
├── DEPLOYMENT_AND_USAGE_GUIDE.md    # 详细部署与使用指南
└── README.md
```

## 运行要求

- macOS（`.command` 启动器为 macOS 专用；watcher / 静态服务本身跨平台）
- Node.js 18 或更高（仅在使用 watcher 时需要）
- Python 3（仅在使用 `npm run serve` 启动本地静态服务时需要）
- 现代浏览器（推荐 Microsoft Edge / Google Chrome）

## 两种使用方式

### 方式 A：零依赖，直接打开 HTML

适合**没有命令行环境**的场景。

1. 双击 `receipt-tracker.html`，浏览器会通过 `file://` 打开页面
2. 首次使用配置 Azure OpenAI（Endpoint / API Key / Deployment）
3. 点击 `上传收据` 或 `导入文件夹` 处理图片

> **限制**：`file://` 模式下浏览器会限制部分能力（如 `localStorage` 大小、跨域、下载等），且**无法使用 watcher 自动监听**。如果你要长期使用或需要监听文件夹，请用方式 B。

### 方式 B：本地静态服务 + watcher（推荐）

支持完整功能，包括 watcher 自动监听文件夹。

1. **启动本地静态服务**
   ```bash
   cd /path/to/receipt-tracker
   npm run serve
   ```
   默认地址：`http://127.0.0.1:8080/receipt-tracker.html`

2. **启动 watcher 服务**（另开一个终端）
   ```bash
   npm run watcher
   ```
   或直接：
   ```bash
   ./start-receipt-watcher.command
   ```
   watcher 默认监听：`http://127.0.0.1:43827`

3. **浏览器访问**
   ```
   http://127.0.0.1:8080/receipt-tracker.html
   ```

4. **页面中点击 `开启监听`**，选择要监控的 receipt 文件夹，后续放入该目录的新图片会自动识别。

## Azure OpenAI 配置

首次进入应用时填写：

| 字段 | 示例 |
|---|---|
| Endpoint | `https://YOUR-RESOURCE.cognitiveservices.azure.com` |
| API Key | `xxxxxxxx` |
| Deployment / Model | `gpt-5.4`（或你自己的 deployment 名） |

## 端口

| 服务 | 端口 |
|---|---|
| 静态服务（`npm run serve`） | `8080` |
| watcher 服务 | `43827` |

## 支持的图片格式

`.jpg`、`.jpeg`、`.png`、`.gif`、`.webp`、`.bmp`、`.heic`、`.heif`

## 更多

详细使用流程、常见问题排查请参考 [DEPLOYMENT_AND_USAGE_GUIDE.md](DEPLOYMENT_AND_USAGE_GUIDE.md)。
