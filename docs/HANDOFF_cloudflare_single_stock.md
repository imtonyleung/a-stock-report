# 单股分析报告 · Cloudflare 网页版交接文档

> 交接日期：2026-08-03
> 交接对象：下一位 AI 助手 / 开发者
> 本机根目录：C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main

## 0. 一句话现状

- 单股分析报告网页版已部署在 Cloudflare（Pages 前端 + Worker API + D1 数据库 + KV 会话），页面能打开、注册表单能显示，但**登录/注册目前调不通**（前端报 “Unexpected end of JSON input”），这是继续一切测试的首要阻塞项。
- Worker 后端已部署并可独立调用（含测试用 admin 账号），问题大概率在前端 Pages 部署版本没有带上最新的 `api.js`。

## 1. 架构总览

```text
[Pages 前端] --直连--> [Worker API] --抓取--> 6 个数据源
                            |
                            +-- D1（用户 / LLM 配置） + KV（会话）
[浏览器] --用户自己的 Key--> LLM API（11 轮对话在浏览器完成，不经过后端）
```

详细设计见 `docs\cloudflare_design.md` 和 `docs\analysis_design_final.md`。

## 2. 线上资源（2026-08-03 状态）

| 资源 | 地址 / ID |
|---|---|
| Pages 前端 | https://stock-analysis-742.pages.dev |
| 最近一次 Pages 部署 | https://a81c655c.stock-analysis-742.pages.dev |
| 自定义域名 | https://stockrpt.dpdns.org/ |
| Worker API | https://stock-analysis-api.stockana.workers.dev |
| D1 数据库 | stock-analysis-db（database_id: ab493a39-d4ad-47aa-94b4-55d7976b53c5） |
| KV 会话 | SESSIONS（id: f5e30452a48a4b73b4ff03becff71d1c） |
| 测试管理员 | admin@test.com / admin123（硬编码在 Worker 登录逻辑，userId=999） |

## 3. 本机关键路径

### 3.1 代码项目

```text
C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app\
```

### 3.2 设计 / 交接文档

| 文件 | 作用 |
|---|---|
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\analysis_design_final.md | 最终三阶段设计（数据抓取 -> 11 轮角色讨论 -> 6 tab + PDF），以此为准 |
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\cloudflare_design.md | Cloudflare 部署设计（技术栈 / 用户流程 / 数据源） |
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\analysis_design_20260729.md | 早期设计快照，仅供参考 |
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app\DEPLOY_GUIDE.md | 给豆包的分步部署指南（含常见问题） |
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app\README.md | 极简部署说明 |
| C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\HANDOFF_cloudflare_single_stock.md | 本文档 |

### 3.3 原 Python 系统（参考，不是 CF 版代码）

```text
D:\Stock\tradingagents-enhanced\
```

TradingAgents-CN 原版增强系统；CF 版是独立精简重写，两边代码不共享。

## 4. 代码文件职责

| 文件 | 职责 |
|---|---|
| cloudflare-app\wrangler.toml | Worker 配置：D1 / KV 绑定；注意含 [env.production] 占位 ID |
| cloudflare-app\src\index.js | Worker 路由：register / login / me / settings / fetch-data，CORS 为 *，含硬编码 admin |
| cloudflare-app\src\fetchers.js | 6 个数据源直调（腾讯 / 东财 / 巨潮） |
| cloudflare-app\src\schema.sql | D1 建表（users、llm_settings） |
| cloudflare-app\public\index.html | SPA 入口，加载 css + 3 个 js |
| cloudflare-app\public\js\api.js | 前端 API 客户端，API_BASE 直连 Worker URL（最新版 2026-07-30 11:25 已改） |
| cloudflare-app\public\js\analysis.js | 11 轮 LLM 链（浏览器端调用用户自己的 Key） |
| cloudflare-app\public\js\app.js | 登录 / 注册 / 设置 / 分析 / 报告渲染 |
| cloudflare-app\public\css\style.css | 白底蓝调主题（91 行，暂无 print 样式） |
| cloudflare-app\public\functions\api\[[path]].js | Pages Functions 服务绑定代理（曾尝试，现在不是主路径；PowerShell 读取需 -LiteralPath） |
| cloudflare-app\public\_redirects | 内容为 `/* /index.html 200` |

## 5. 当前实现细节

### 5.1 Worker API

- `POST /api/register` `{email, password}` -> `{ok:true}`；邮箱已存在返回 409
- `POST /api/login` `{email, password}` -> `{token, userId}`；admin 分支硬编码
- `GET /api/me`、`GET /api/settings`、`PUT /api/settings`（需 Bearer token）
- `POST /api/fetch-data` `{stockCode}` -> StockRecord（quote / info / concepts / fund_flow / announcements / news / ts）
- 密码用 PBKDF2（100k 次）+ salt 哈希；API Key 目前明文存 D1（安全待改）

### 5.2 数据源（Worker 直调，无中间层）

1. 腾讯财经 qt.gtimg.cn —— 实时行情
2. 东财 push2.eastmoney.com —— 公司概况（名称 / 行业 / 股本 / 市值 / 上市日期）
3. 东财 emappdata —— 热门概念（getHotStockRankList）
4. 东财 fflow/kline —— 资金流（主力 / 超大 / 大 / 中 / 小单）
5. 巨潮 cninfo —— 公告
6. 东财 search-api-web —— 个股新闻

### 5.3 LLM 分析（浏览器端）

- 用户配置：名称 / API 地址 / Key / 模型，支持任何 OpenAI 兼容接口
- 11 步顺序：基本面 -> 市场 -> 新闻 -> 看多 -> 看空 -> 研究决策 -> 风险清单 -> 风险评估 -> 风控方案 -> 风控裁决 -> 综合结论
- 每轮之间 messages 重置，只把前序报告作为上下文
- 进度条按 11 步推进，抓取数据阶段单独显示

### 5.4 报告页（当前）

- 顶部综合结论卡（建议 / 置信度 / 核心逻辑 / 核心风险 / 仓位建议）
- 指标速览 4 项（PE / PB / 换手率 / 涨跌幅）
- 5 个 tab：基本面、市场、新闻、研究决策（看多 + 看空 + 决策）、风控（清单 + 评估 + 方案 + 裁决）
- 底部数据来源 + 免责声明

**与设计差异**：设计目标是 6 个 tab（含“综合研判”作为 Tab1），当前实现是“综合结论卡 + 5 tab”，还未合并成 6 tab。

## 6. 已知问题 / 待办

### 6.1 首要阻塞：登录 / 注册报 “Unexpected end of JSON input”

现象与排查结论：

- 本地 `api.js` 已改为 `API_BASE = 'https://stock-analysis-api.stockana.workers.dev'`
- 但多次 `wrangler pages deploy` 输出 “0 files (5 already uploaded)”，说明线上 Pages 很可能仍是旧 bundle（旧相对路径或服务绑定路径），所以拿不到 JSON
- 排查步骤：
  1. 删除 `cloudflare-app\.wrangler` 下的 state（或整个 `.wrangler`），再执行 `wrangler pages deploy public/ --project-name=stock-analysis`，确认输出 “Uploaded 1 files” 或更多
  2. 部署后直接访问 `https://stock-analysis-742.pages.dev/js/api.js`，确认包含新的 `API_BASE` 行
  3. 用浏览器 / curl 直测 Worker：`curl -X POST https://stock-analysis-api.stockana.workers.dev/api/login -H "Content-Type: application/json" -d "{\"email\":\"admin@test.com\",\"password\":\"admin123\"}"`，应返回 `{"token":...}`
  4. 若浏览器控制台有 CORS 报错，检查 Worker 的 `corsHeaders()`（当前 `Access-Control-Allow-Origin: *`，一般没问题）
  5. `public\functions\api\[[path]].js` 的服务绑定（env.API）路线曾失败；现在主路线是前端直连 Worker URL，`[[path]].js` 可保留但不要依赖

### 6.2 Pages 部署 “0 files” 检测问题

- 原因大概率是 wrangler 本地 state 缓存（`.wrangler\state`）
- 处理：删除 state 后重新部署，或用 `wrangler pages deployment list` 核对线上版本

### 6.3 wrangler.toml 的 [env.production] 占位

- `wrangler.toml` 里有 production env，database_id 仍是 `YOUR_PROD_DATABASE_ID`
- `wrangler deploy` 会警告多环境；建议删掉 production 块，或显式 `wrangler deploy --env=""`，避免误部署到坏配置

### 6.4 报告 tab 与设计不一致

- 目标：6 tab（综合研判 / 基本面 / 市场 / 新闻 / 研究决策 / 风控总览）
- 当前：1 张总结卡 + 5 tab；把总结卡改成“综合研判”tab 即可对齐

### 6.5 PDF 未完成

- 设计目标：Chrome 打印、无封面、第一页就是结论 + 数据来源 + 免责声明、每章从新页开始、白底蓝调、页眉页脚含页码和日期
- 当前：只有页面 HTML，`style.css` 没有 `@media print` 规则，没有分页、没有页眉页脚
- 待办：加 print CSS；可加“导出 PDF”按钮调用 `window.print()`

### 6.6 StockRecord 字段远少于设计

- fetchers.js 现在只返回：quote / info / concepts / fund_flow / announcements / news
- 设计文档要求但还没实现的字段：行业 PE/PB 中位数、PE/PB 历史分位、北向资金 hgt_net / sgt_net、同花顺一致预期 EPS、公司概况链接（合规来源标注）、财务指标（ROE / 毛利率 / 负债率等）、DCF / PEG、trap_signals / investor_panel（UZI 纯算）
- 角色 prompt 目前也只用了这些字段的一部分；要按 `analysis_design_final.md` 补齐后再调 prompt

### 6.7 数据源稳定性

- 6 个接口都是公开接口，无重试、无备用源；单源失败时该字段为空
- 建议后续加重试 / 超时 / 备用源，并给 `/api/fetch-data` 加字段级状态

### 6.8 安全

- D1 中 `api_key` 明文存储；建议前端不回显、后端加密或只保存可解密引用
- admin 硬编码账号应在上线前移除或改为环境变量

### 6.9 版本控制

- 该目录的 `.git` 是空目录，**没有可用 git 仓库**；大改动前先 `git init` + commit，或复制一份备份

## 7. 常用命令

在 `cloudflare-app` 目录下（PowerShell）：

```powershell
cd C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app

# 登录 / 检查
wrangler whoami

# 部署 Worker
wrangler deploy

# 部署 Pages（先清理 .wrangler\state 防 0 files）
wrangler pages deploy public/ --project-name=stock-analysis

# 执行 D1 SQL
wrangler d1 execute stock-analysis-db --file=src\schema.sql

# 本地预览 Worker（可选）
wrangler dev

# 直测 API（PowerShell 用 curl.exe 避免别名问题）
curl.exe -X POST https://stock-analysis-api.stockana.workers.dev/api/login -H "Content-Type: application/json" -d "{\"email\":\"admin@test.com\",\"password\":\"admin123\"}"
curl.exe -X POST https://stock-analysis-api.stockana.workers.dev/api/fetch-data -H "Content-Type: application/json" -d "{\"stockCode\":\"300137\"}"
```

## 8. 给下一位 AI 的启动提示词（可直接复制）

```text
请先阅读本机交接文档：
C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\HANDOFF_cloudflare_single_stock.md
再阅读：
C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\analysis_design_final.md
C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\docs\cloudflare_design.md

项目代码在：
C:\Users\Dtinsure\Documents\Codex\2026-07-04\d-stock-tradingagents-cn-main\cloudflare-app\

当前首要任务：修复注册 / 登录（前端报 Unexpected end of JSON input），
按本文档第 6.1 节的排查步骤处理，确认 admin@test.com / admin123 能登录后再继续测试数据抓取和 11 轮分析。
```

## 9. 建议的下一步顺序

1. 强制 Pages 重新部署（清 `.wrangler\state`），验证线上 `api.js` 是新版
2. 用 admin 账号登录，再测注册流程
3. 登录后配置 LLM，跑 300137 完整分析
4. 对齐 6 tab 报告（把总结卡改为综合研判 tab）
5. 加 PDF print CSS（无封面 / 每章新页 / 页眉页脚 / 白底蓝调）
6. 按设计补齐 StockRecord 字段（行业中位数、北向资金、一致预期、财务指标等）
7. 收尾：移除硬编码 admin、API Key 加密、加数据源重试、初始化 git