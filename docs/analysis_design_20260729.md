# 单股分析报告 — 完整设计文件（2026-07-29）

## 总体三阶段流程
数据抓取 → 分角色讨论(10次LLM调用) → 报告生成

## 第一阶段：数据抓取 — StockRecord 统一表结构

基本信息: name(eastmoney), code, industry, list_date, total_shares, float_shares
实时行情: price/open/high/low/last_close/change_pct/amount/turnover_pct/vol_ratio/limit_up/limit_down (tencent_quote)
估值(含新增): pe(UZI优先) pb mcap float_mcap ps pcf dcf peg | industry_pe_median industry_pb_median pe_percentile pb_percentile
财务(UZI): roe net_margin gross_margin revenue_growth fcf eps debt_ratio net_profit dividend 等
资金面(含新增): 主力/超大单/大单净流入, fund_flow_120d, 融资融券, 大盘 | hgt_net_today sgt_net_today(北向)
事件: news_list announcement_list irm_qa concept_blocks lockup holder_num
UZI: investor_panel(23位) trap_signals
盈利预测(新增): ths_eps_forecast(未来2年一致预期EPS, 机构数) forward_pe
公司概况(新增): eastmoney_profile_url(合规, 标注"数据来源:东方财富")

## 第二阶段：分角色讨论

### 第一轮：3位分析师(基本面→市场→新闻,社媒跳过)
①基本面分析师 | 收: StockRecord(财务/估值/行业对比/盈利预测/UZI) | 出: 盈利能力+成长性+估值判断+盈利预测+核心结论
②市场分析师 | 收: StockRecord(行情/资金/北向/概念/事件) + state(fundamentals) | 出: 行情总结+资金流向+技术信号
③新闻分析师 | 收: StockRecord(新闻/公告) + state(fundamentals+market) | 出: 利好/利空/中性清单

### 第二轮：3位(牛→熊→研究经理合并版)
④Bull | 收: state(3位分析师报告) | 出: 核心逻辑+目标价+置信度
⑤Bear | 收: state(同上) | 出: 核心逻辑+下跌预估+置信度
⑥Research Manager合并版 | 收: state(bull+bear) + StockRecord(price) | 出: 方向+入场区间+止损位+仓位%

### 第三轮：4位风控(固定串行)
⑦Risky | 收: state(fundamentals,research) + SR(trap_signals,capital_flow) | 出: 风险清单(结构化)
⑧Safe | 收: state(fundamentals) + {风险清单} + SR(trap_signals) | 出: 概率×影响评级
⑨Neutral | 收: state({清单+评级},research) | 出: 仓位方案
⑩Risk Judge | 收: state(三位产出, fundamentals) + SR(trap_signals) | 出: 综合风险评级+核心风险TOP3

### 原则
1. 原始数据从StockRecord走,不绕道其他角色文本报告
2. 每个角色只收需要字段,不塞无关数据
3. 上游产出(text)从state走,不重新抓取
4. 风控/研究成果尽量结构化
