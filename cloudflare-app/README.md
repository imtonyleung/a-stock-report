# 单股分析报告 — Cloudflare 部署

## 前置条件
- 注册 Cloudflare 账号
- 安装 Node.js + npm
- 安装 wrangler CLI: npm install -g wrangler
- 登录: wrangler login

## 部署步骤

### 1. 创建 D1 数据库
wrangler d1 create stock-analysis-db

### 2. 创建 KV 命名空间
wrangler kv:namespace create "SESSIONS"

### 3. 更新配置
将 wrangler.toml 中的 YOUR_DATABASE_ID 和 YOUR_KV_ID 替换为上面命令输出的 ID

### 4. 初始化数据库
wrangler d1 execute stock-analysis-db --file=src/schema.sql

### 5. 部署 Worker
wrangler deploy

### 6. 部署 Pages
wrangler pages deploy public/ --project-name=stock-analysis

### 7. 关联 Worker 和 Pages
在 Cloudflare Dashboard → Workers & Pages 中配置

## 架构
Worker: API 后端（数据抓取 + 用户管理）
Pages:  前端页面（登录/注册/设置/分析）
D1:     用户和LLM配置数据
KV:     登录会话

## 数据源（Worker 直调，无中间层）
腾讯财经(qt.gtimg.cn):      实时行情
东方财富(push2.eastmoney): 公司概况/概念/资金流
巨潮资讯网(cninfo):        公告
东方财富(emappdata):       热门概念
东方财富(search-api):      个股新闻

## LLM 调用
用户在设置中配置自己的 LLM API
分析时浏览器直接调 LLM，不经过后端
支持任何兼容 OpenAI 格式的 API