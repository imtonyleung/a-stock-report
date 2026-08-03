# 单股分析报告 — 最终设计（2026-07-30）

## 三阶段架构
StockRecord(数据) → 3轮11次LLM(讨论) → 6个tab+PDF(报告)

## 第一阶段：数据抓取 → StockRecord

### 真实数据源（去封装层）

腾讯财经(qt.gtimg.cn):   实时行情
东方财富(push2.eastmoney): 公司概况/概念/资金/龙虎榜/融资融券/大宗交易/分红/新闻/热门概念
巨潮资讯网(cninfo):     公告/互动易（证监会指定披露平台）
同花顺/核新(hexin/10jqka): 北向资金/一致预期EPS
BaoStock(本地库):       K线/历史估值序列

### StockRecord 字段组（按角色路由）

[基本信息] name/industry/list_date/total_shares/float_shares → 东财
[实时行情] price/open/high/low/change_pct/turnover_pct/vol_ratio → 腾讯
[估值] pe(UZI→腾讯) pb(UZI→腾讯) mcap/float_mcap(腾讯) dcf/peg(UZI)
        industry_pe_median(新增) pe_percentile(新增/baostock)
[财务] roe/net_margin/gross_margin/fcf/eps/debt_ratio/dividend → UZI(东财原始数据)
[资金] 主力/超大单/大单净流入/融资融券/大宗交易/龙虎榜 → 东财
        hgt_net/sgt_net(新增/同花顺北向)
[事件] 新闻/公告/互动易/概念板块/锁定期 → 东财+巨潮
        em_hot_concept(新增/东财热门概念)
[UZI] trap_signals/investor_panel → UZI纯算
[预测] ths_eps_forecast(新增/同花顺一致预期)
[链接] eastmoney_profile_url(合规标注"数据来源:东方财富")

## 第二阶段：分角色讨论（11次LLM，无循环）

### 第1轮：3位分析师(基本面→市场→新闻)
①基本面: 收SR(财务/估值/行业对比/预测/UZI) + 出{盈利能力,成长性,估值判断,核心结论}
②市场:  收SR(行情/资金/北向/概念/热门概念/事件) + state(fundamentals) + 出{行情,资金,技术,结论}
③新闻:  收SR(新闻/公告) + state(fundamentals+market) + 出{利好,利空,中性,结论}

### 第2轮：研究团队(Bull→Bear→ResMgr合并)
④Bull: 收state(三位分析师报告) + 出{核心逻辑,目标价,置信度}
⑤Bear: 收state(同上) + 出{核心逻辑,下跌预估,置信度}
⑥ResMgr合并版: 收state(bull+bear) + SR(price) + 出{方向,入场区间,止损位,仓位%}
  prompt: 先分析多空做出方向判断，再根据当前价格给出执行方案

### 第3轮：风控(固定串行4步)
⑦Risky: 收state(fundamentals,research) + SR(trap_signals,资金) + 出[风险清单]
⑧Safe: 收state(fundamentals) + {清单} + SR(trap_signals) + 出[概率×影响]
⑨Neutral: 收state({清单+评级},research) + 出{仓位方案}
⑩Judge:  收state(三位产出, fundamentals) + SR(trap_signals) + 出{综合风险评级,TOP3}

### ⑪综合研判(结论)
收state(fundamentals+market+news+research_decision+risk_decision)
不出新分析，只精炼结构化已有结论
产出格式:
  建议:买入 | 置信度:70%
  核心逻辑×3
  核心风险×3
  仓位建议:5% | 止损:-12%

## 第三阶段：报告呈现

### 网页端（6个tab）
Tab1 综合研判    结论先行
Tab2 基本面分析   fundamentals_report
Tab3 市场分析     market_report
Tab4 新闻分析     news_report
Tab5 研究决策     bull+bear+resMgr（同一tab）
Tab6 风控总览     risky+safe+neutral+judge（同一tab）

### PDF端（Chrome浏览器打印）
第1页: 综合结论（评级/逻辑/风险/指标速览/数据来源/免责声明）
第2页起: 每章从新页开始
  基本面分析 → 市场分析 → 新闻分析 → 研究决策 → 风控总览(含表格)

样式要求:
  无封面，第一页直接是内容
  白色底色+深深浅浅蓝色（可打印，不费墨）
  页眉页脚含页码+日期
  风控风险清单用表格（适配A4宽度）
  数据来源:一行标注在第一页
  免责声明:仅供研究参考
