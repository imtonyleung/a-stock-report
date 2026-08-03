# 单股分析报告 — Cloudflare 完整部署指南

> 本文档供 AI 助手（如豆包）逐步指导用户在 Cloudflare 上部署系统。
> AI 助手应：
> 1. 每完成一步再进入下一步
> 2. 引导用户截图确认每一步的输出
> 3. 遇到错误时修改代码后再继续

---

## 环境准备（在本地电脑 PowerShell 中执行）

### Step 1: 安装 wrangler CLI
```powershell
npm install -g wrangler
```
预期输出: 安装成功，无报错。
AI 检查: 执行 `wrangler --version` 看是否有版本号。

### Step 2: 登录 Cloudflare
```powershell
wrangler login
```
预期: 浏览器弹出 Cloudflare 登录页面，用刚注册的账号登录，授权 wrangler。
AI 检查: 终端输出 "Successfully logged in"。

### Step 3: 进入项目目录
```powershell
cd C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app
```
AI 检查: `dir` 应看到 wrangler.toml、src/、public/ 等文件。

---

## 创建数据库和存储

### Step 4: 创建 D1 数据库
```powershell
wrangler d1 create stock-analysis-db
```
预期输出:
```
✔ Created database "stock-analysis-db" at ...
database_id: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```
**⚠️ 请截图保存这个 database_id，下一步要用。**

### Step 5: 创建 KV 命名空间
```powershell
wrangler kv:namespace create "SESSIONS"
```
预期输出:
```
✔ Created namespace with id "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```
**⚠️ 请截图保存这个 id，下一步要用。**

### Step 6: 修改 wrangler.toml（重要）
打开 `cloudflare-app\wrangler.toml` 文件，找到以下两行：
```
database_id = "YOUR_DATABASE_ID"
id = "YOUR_KV_ID"
```
替换为 Step 4 和 Step 5 输出的实际 ID。

AI 检查: 确认两个 ID 都已替换，没有残留的 "YOUR_" 字样。

### Step 7: 初始化 D1 数据库表
```powershell
wrangler d1 execute stock-analysis-db --file=src\schema.sql
```
预期输出:
```
✔ Executing...
```

---

## 部署 Worker（后端 API）

### Step 8: 部署 Worker
```powershell
wrangler deploy
```
预期输出:
```
✔ Deployed at: https://stock-analysis-api.xxxxxxxx.workers.dev
```
**⚠️ 请截图保存这个 Worker URL，后面配 Pages 要用。**

AI 检查: 记下这个 URL，格式类似 `https://stock-analysis-api.xxxx.workers.dev`。

### Step 9: 测试 Worker（验证数据抓取）
```powershell
curl -X POST https://stock-analysis-api.xxxxxxxx.workers.dev/api/fetch-data ^
  -H "Content-Type: application/json" ^
  -d "{\"stockCode\":\"300137\"}"
```
预期输出: 一个 JSON 对象，包含 quote、info、concepts 等字段。
AI 检查: 确认返回的 JSON 中有 "quote" 和 "info" 字段，且不为空。

---

## 部署 Pages（前端页面）

### Step 10: 部署 Pages
```powershell
wrangler pages deploy public/ --project-name=stock-analysis
```
预期输出:
```
✔ Deployed at: https://stock-analysis.xxxxxxxx.pages.dev
```
**⚠️ 请截图保存这个 Pages URL。**

### Step 11: 关联 Worker API（重要）
在浏览器中打开 Cloudflare Dashboard:
1. 登录 https://dash.cloudflare.com
2. 左侧菜单点击 "Workers & Pages"
3. 点击 Pages 项目 "stock-analysis"
4. 点击 "Settings" 标签
5. 找到 "Functions" → "Service bindings"
6. 点击 "Add binding"
   - Binding name: 填写 `API`
   - Service: 选择 `stock-analysis-api`（Step 8 部署的 Worker）
7. 点击 "Save"

### Step 12: 修改前端 API 地址
在 `cloudflare-app\public\js\api.js` 文件中，找到以下行：
```javascript
const r = await fetch(path, opt);
```
将其前面加上 Worker URL：
```javascript
const r = await fetch('https://stock-analysis-api.xxxxxxxx.workers.dev' + path, opt);
```

### Step 13: 重新部署 Pages
```powershell
wrangler pages deploy public/ --project-name=stock-analysis
```
预期输出: 部署成功，URL 不变。

---

## 验证

### Step 14: 打开前端页面
在浏览器中打开: `https://stock-analysis.xxxxxxxx.pages.dev`

预期看到:
- 登录/注册页面
- 白底蓝调设计
- 干净简洁

### Step 15: 注册账号
1. 点击 "注册"
2. 输入邮箱和密码
3. 提交后提示"注册成功"

### Step 16: 登录
1. 用刚注册的账号登录
2. 登录后自动跳转到分析页面

### Step 17: 配置 LLM
1. 点击 "设置"
2. 填写:
   - 名称: 我的DeepSeek
   - API 地址: https://api.deepseek.com/v1
   - API Key: 你自己的 DeepSeek API Key
   - 模型名: deepseek-chat
3. 点 "保存"
4. 提示"保存成功"

### Step 18: 跑一次分析
1. 点击 "分析"
2. 输入股票代码: 300137
3. 点击 "开始分析"
4. 观察进度条: 数据抓取→11次LLM调用→报告展示
5. 确认报告展示正常，6个 tab 可切换

---

## 常见问题

### Q: 部署 Workers 时报错 "Missing bindings"
A: wrangler.toml 中的 database_id 或 KV id 未替换正确，检查 Step 6。

### Q: 数据抓取返回空
A: Worker 的 `fetch()` 请求被 Cloudflare 的防火墙拦截。在 Cloudflare Dashboard:
   Workers → stock-analysis-api → Settings → 关闭 "Automatic signed exchanges"

### Q: LLM 调用报错 CORS
A: 在 Worker 的 `src/index.js` 中检查 `corsHeaders()` 函数，确保 `Access-Control-Allow-Origin` 为 `*`。

### Q: 登录后页面刷新又回到登录页
A: 检查浏览器 localStorage 是否有 token。若无，重新登录。

### Q: 部署 Pages 后页面上没有 CSS
A: `wrangler pages deploy` 时会自动处理 public/ 目录下的静态文件。检查 public/css/style.css 是否存在。

---

## 文件清单

cloudflare-app/
├── wrangler.toml         ← Worker 配置（需填 D1 + KV ID）
├── package.json
├── README.md
├── src/
│   ├── index.js          ← Worker 主入口（路由）
│   ├── fetchers.js       ← 6个数据源直调
│   └── schema.sql        ← D1 建表 SQL
└── public/
    ├── index.html
    ├── css/style.css
    └── js/
        ├── api.js        ← 前端 API 客户端
        ├── analysis.js   ← 11步 LLM 分析引擎
        └── app.js        ← SPA 页面逻辑