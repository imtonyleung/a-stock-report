# 单股分析报告 — Cloudflare 部署设计（2026-07-30）

## 技术栈
Cloudflare Pages (前端) + Cloudflare Workers (API) + D1 (用户数据) + KV (会话)

## 用户流程
注册 → 登录 → 设置LLM(名称+API地址+Key+模型) → 保存
  ↓
每次登录后 → 选股票 → 跑分析 → 出报告
  ↓
设置里可随时改LLM配置

## 架构
[用户浏览器]
  ① 输入股票代码
  ② Worker 抓取6个数据源 → 返回 JSON (StockRecord)
  ③ 浏览器收到数据
  ④ 浏览器用用户自己的 Key + 模型，循环调LLM 11次
  ⑤ 报告在浏览器里直接展示 + PDF打印

## 数据抓取 Worker (1个接口)
POST /api/fetch-data { stockCode }
  → 调6个原始API（腾讯/东财/巨潮/同花顺/BaoStock替代品）
  → 返回 StockRecord JSON

## 用户管理 Worker (4个接口)
POST /api/register          { email, password }
POST /api/login             { email, password } → token
GET  /api/settings          → { llmName, baseUrl, apiKey, model }
PUT  /api/settings          { llmName, baseUrl, apiKey, model }

## LLM调用（前端浏览器完成，不经过后端）
用户设置里填:
  - 名称(自己起,如"我的DeepSeek")
  - API地址(如 https://api.deepseek.com/v1)
  - API Key
  - 模型名(如 deepseek-chat)

前端 for 循环 11次:
  每次 fetch(用户填的API地址 + "/chat/completions", 用户填的Key)
  按步骤组装prompt（与Python版完全一致）
  所有对话在浏览器里完成，不担心超时
  用户的Key不经过我们的服务器

## 6个数据源 Worker 实现（每个直调原始API）
腾讯财经  qt.gtimg.cn           → fetch → 解析 ~分割文本
东方财富  push2.eastmoney.com    → fetch → 解析 JSON
东方财富  emappdata.eastmoney    → fetch → 解析 JSON（热门概念）
巨潮资讯  www.cninfo.com.cn      → fetch → 解析 JSON
同花顺    basic.10jqka.com.cn    → fetch → 解析 HTML 表格
百度K线   gz315.cn               → fetch → 解析 JSON
（BaoStock去掉，MongoDB去掉，都换成以上直调）

## 存储（D1）
users:       id, email, password_hash
settings:    id, user_id, llm_name, base_url, api_key_encrypted, model
sessions:    token, user_id, expires_at (KV)

## 去掉了（和Python版对比）
MongoDB        → 不要了，数据直调
注册/登录/系统设置 → 换成轻量D1+KV
定时任务/股票库  → 不需要（分析时才抓单只）
self-use习惯   → 多用户，每人自己填Key

## 进度展示（前端）
每完成一次LLM调用，更新进度条:
  基本面分析 → 市场分析 → 新闻分析 → 看多 → 看空 → 研究决策
  → 风险清单 → 风险评估 → 风控方案 → 风控裁决 → 综合结论
  共11步，浏览器本地完成，不需SSE
