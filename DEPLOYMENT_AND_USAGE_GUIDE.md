# 部署和使用指南

## 一、项目位置

当前独立项目目录：

```text
/Users/ericwang/receipt tracker tool
```

## 二、项目文件说明

- `receipt-tracker.html`
  - 主应用页面
- `receipt-tracker.jsx`
  - React/JSX 版本源码参考
- `receipt-watcher-server.js`
  - 本地文件夹监听服务
- `start-receipt-watcher.command`
  - watcher 一键启动脚本
- `package.json`
  - 本地运行脚本
- `README.md`
  - 项目总说明

## 三、部署方式

### 方式 1：本机部署，推荐

这是最完整的运行方式，支持：

- 上传图片
- 导入文件夹
- watcher 自动监听
- 本地图片原图查看

#### 步骤 1：启动静态服务

```bash
cd "/Users/ericwang/receipt tracker tool"
npm run serve
```

#### 步骤 2：启动 watcher 服务

```bash
cd "/Users/ericwang/receipt tracker tool"
npm run watcher
```

或者：

```bash
cd "/Users/ericwang/receipt tracker tool"
./start-receipt-watcher.command
```

#### 步骤 3：浏览器打开

```text
http://127.0.0.1:8080/receipt-tracker.html
```

### 方式 2：静态站点部署

可以把 `receipt-tracker.html` 部署到静态服务器，但要注意：

- 页面本身可运行
- watcher 仍然必须在本机启动
- 如果没有本机 watcher，则只能用上传和手动导入

## 四、Azure OpenAI 配置

首次进入应用后填写：

- `Azure OpenAI Endpoint`
- `Azure API Key`
- `Deployment / Model`

推荐写法：

```text
Endpoint: https://YOUR-RESOURCE.cognitiveservices.azure.com
Model: gpt-5.4
```

如果真实 deployment name 与 `gpt-5.4` 不同，再填写自定义 deployment。

## 五、日常使用流程

### 场景 A：上传少量收据

1. 点击 `上传收据`
2. 选择图片
3. 等待 AI 解析
4. 在右侧修正 line items、分类、支付方式

### 场景 B：导入整个文件夹

1. 点击 `导入文件夹`
2. 选择 receipt 文件夹
3. 顶部观察 `导入进度 x/y`
4. 导入完成后核对结果

### 场景 C：持续监听某个文件夹

1. 启动 watcher 服务
2. 页面点击 `开启监听`
3. 选择收据目录
4. 新图片放入该目录后自动识别

## 六、导出

当前导出为 Markdown：

- 导出当前筛选结果
- 包含主 receipt 信息
- 包含未排除的 line items

## 七、常见问题

### 1. 页面能打开，但 watcher 不可用

请先确认本地服务已启动：

```bash
cd "/Users/ericwang/receipt tracker tool"
npm run watcher
```

### 2. 新图片识别了，但列表没有出现

当前版本已经修复了大图片占满浏览器存储的问题。  
如果还遇到异常：

1. 刷新页面
2. 确认打开的是当前项目目录下的页面
3. 确认不是旧的 `file://` 页面
4. 优先使用 `http://127.0.0.1:8080/receipt-tracker.html`

### 3. 删除后想重新识别同一路径图片

当前版本已支持。删除某条 watcher 导入记录后，再把同一路径文件重新放回目录，可以重新识别。

## 八、建议

为了后续维护更方便，建议以后只使用这个目录：

```text
/Users/ericwang/receipt tracker tool
```

不要再混用 `Downloads` 下零散的旧版本文件。
