const STEPS = [
  '基本面分析', '市场分析', '新闻分析',
  '看多论证', '看空论证', '看多反驳',
  '研究决策',
  '风险清单', '风险评估', '风控方案', '风控裁决',
  '综合结论', '综合研判'
];

// 统一要求：markdown 输出、禁止 JSON/代码块
const MD_RULE = '请用 markdown 格式输出：小节标题用 ##，要点用 - 列表。不要输出 JSON，不要用代码块，不要用 { } 或 [ ] 包裹内容。';

// ---------- 大表工具：数字/金额格式化 ----------
const fmt = (v, digits = 2) => (v === null || v === undefined || isNaN(v) ? '--' : Number(v).toFixed(digits));
// 元 → 亿/万 友好显示
const fmtBig = v => {
  if (v === null || v === undefined || isNaN(v)) return '--';
  const a = Math.abs(v);
  if (a >= 1e8) return (v / 1e8).toFixed(a >= 1e10 ? 0 : 1) + '亿';
  if (a >= 1e4) return (v / 1e4).toFixed(1) + '万';
  return String(v);
};
const dash = v => (v === null || v === undefined || v === '' || isNaN(v) ? '--' : v);

class AnalysisEngine {
  constructor(stockData, llmConfig, onProgress) {
    this.data = stockData;
    this.config = llmConfig;
    this.onProgress = onProgress || (() => {});
    this.messages = [];
    this.results = {};
  }

  async callLLM(systemPrompt, userData) {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.messages,
      { role: 'user', content: userData }
    ];
    const body = {
      model: this.config.model,
      messages,
      temperature: 0.7,
      max_tokens: 4096
    };
    // 自动重试 3 次（指数退避 1s/2s），最终失败抛出带 LLM 原文的错误
    const delay = ms => new Promise(r => setTimeout(r, ms));
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetch(this.config.base_url + '/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + this.config.api_key, 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (!r.ok) {
          const errText = await r.text();
          lastErr = new Error(`LLM 调用失败 (HTTP ${r.status})`);
          lastErr.status = r.status;
          lastErr.response = errText;
          if (attempt < 3) { await delay(1000 * attempt); continue; }
          break;
        }
        const json = await r.json();
        const reply = json.choices?.[0]?.message?.content || '';
        if (!reply) {
          lastErr = new Error('LLM 返回内容为空');
          if (attempt < 3) { await delay(1000 * attempt); continue; }
          break;
        }
        this.messages.push({ role: 'assistant', content: reply });
        return reply;
      } catch (e) {
        lastErr = e;
        if (attempt < 3) { await delay(1000 * attempt); continue; }
      }
    }
    // 3 次均失败：组装可读的失败原因（含 LLM 返回原文，帮助用户排查 key/token/网络问题）
    const head = lastErr?.status ? `LLM 调用失败 (HTTP ${lastErr.status})` : (lastErr?.message || 'LLM 调用失败');
    const detail = lastErr?.response
      ? `LLM 返回：${String(lastErr.response).slice(0, 300)}`
      : (lastErr?.message && lastErr.message !== head ? lastErr.message : '');
    throw new Error(`${head}（已重试 3 次）${detail ? '\n' + detail : ''}`);
  }

  // ---------- 板块合并去重（方案B：名称归一，保留维度，只去真重叠） ----------
  mergeBoards() {
    const d = this.data;
    const norm = name => String(name || '').replace(/[ⅠⅡⅢⅣⅤ]/g, '').replace(/\s+/g, '').trim();
    const map = new Map();
    const add = (name, src, hit) => {
      const n = norm(name);
      if (!n || n === '融资融券' || n === '深股通' || n === '沪股通') return;
      if (!map.has(n)) map.set(n, { name: n, sources: new Set(), hits: [] });
      const item = map.get(n);
      item.sources.add(src);
      if (hit) item.hits.push(hit);
    };
    (d.boards || []).forEach(b => add(b.name, '归属'));
    (d.concepts || []).forEach(c => add(c.concept, '热门', c.hit));
    return [...map.values()].map(x => ({
      name: x.name,
      tags: [...x.sources],
      hit: x.hits.length ? Math.max(...x.hits) : null
    }));
  }

  // ---------- [基本面组] 财务/估值/一致预期/投资者面板 ----------
  buildFundamentalContext() {
    const d = this.data;
    const f = d.financials || {};
    const vp = d.valuation_percentile || {};
    const iv = d.industry_valuation || {};
    const ef = d.eps_forecast || {};
    const peCur = d.quote && d.quote.pe_ttm;
    const pbCur = d.quote && d.quote.pb;
    const panel = this.uzi && this.uzi.investor_panel;

    const peLine = vp.pe
      ? `PE(TTM)=${fmt(peCur)}，历史5年分位${fmt(vp.pe.percentile, 1)}%（区间${fmt(vp.pe.min)}~${fmt(vp.pe.max)}，P20/P50/P80=${fmt(vp.pe.p20)}/${fmt(vp.pe.p50)}/${fmt(vp.pe.p80)}）`
      : `PE(TTM)=${fmt(peCur)}`;
    const pbLine = vp.pb
      ? `PB=${fmt(pbCur)}，历史5年分位${fmt(vp.pb.percentile, 1)}%（区间${fmt(vp.pb.min)}~${fmt(vp.pb.max)}）`
      : `PB=${fmt(pbCur)}`;

    return `
【基本信息】${d.info?.name || d.quote?.name || d.code}（${d.code}） 行业:${d.info?.industry || '--'} 上市日期:${d.info?.list_date || '--'}
【总股本】${fmtBig(d.info?.total_shares)}股 | 流通股本 ${fmtBig(d.info?.float_shares)}股 | 总市值 ${d.quote?.mcap_yi ? fmt(d.quote.mcap_yi, 0) + '亿' : fmtBig(d.info?.mcap)} | 流通市值 ${d.quote?.float_mcap_yi ? fmt(d.quote.float_mcap_yi, 0) + '亿' : fmtBig(d.info?.float_mcap)}
【财务（${f.period || '最新'}）】营收 ${fmtBig(f.revenue)}（同比 ${fmt(f.revenue_yoy, 1)}%）| 归母净利 ${fmtBig(f.net_profit)}（同比 ${fmt(f.net_profit_yoy, 1)}%）| 扣非净利 ${fmtBig(f.deduct_net_profit)}
【财务质量】ROE(加权)=${fmt(f.roe)}% | 毛利率=${fmt(f.gross_margin, 1)}% | 净利率=${fmt(f.net_margin, 1)}% | 资产负债率=${fmt(f.debt_ratio, 1)}% | ROIC=${fmt(f.roic, 1)}%
【每股与现金流】EPS=${fmt(f.eps)} | BPS=${fmt(f.bps)} | 每股经营现金流=${fmt(f.op_cashflow_ps)} | 经营现金流净额=${fmtBig(f.op_cashflow)} | FCFF=${fmtBig(f.fcff)}
【估值】${peLine} | ${pbLine}
【行业对比】行业"${iv.industry || '--'}"（${iv.stock_count || '--'}家公司）PE中位数=${fmt(iv.pe_median, 1)}，PB中位数=${fmt(iv.pb_median, 2)}
【一致预期】${ef.org_count ? `${ef.org_count}家机构覆盖（买入${ef.buy_count}/增持${ef.add_count}/${ef.reduce_count ? '减持' + ef.reduce_count : ''}）` : '暂无机构覆盖'}
${(ef.forecast || []).map(x => `  ${x.year}${x.mark === 'E' ? '(预测)' : '(实际)'}: EPS=${fmt(x.eps)}`).join('\n') || ''}
${panel ? `【投资者面板(23位)】看多${panel.bull} | 看空${panel.bear} | 中性${panel.neutral}
看多评委: ${panel.detail.filter(x => x.stance === '看多').map(x => x.name).join('、') || '无'}
看空评委: ${panel.detail.filter(x => x.stance === '看空').map(x => x.name).join('、') || '无'}` : ''}
    `.trim();
  }

  // ---------- [市场面组] 行情/资金/融资融券/大宗/龙虎榜/北向/板块 ----------
  buildMarketContext() {
    const d = this.data;
    const q = d.quote || {};
    const ff = d.fund_flow || {};
    const fh = d.fund_flow_history || [];
    const margin = d.margin_trading || [];
    const block = d.block_trade || [];
    const dragon = d.dragon_tiger || [];
    const nb = d.northbound || {};
    const boards = this.mergeBoards();
    const lub = d.limit_up_board || [];

    // 历史资金流趋势：近5日主力净流入
    const last5 = fh.slice(-5).map(x => `${x.date.slice(5)}:${fmtBig(x.main_net)}`).join(' ');

    return `
【实时行情】现价=${fmt(q.price)} 涨跌幅=${fmt(q.change_pct, 2)}% 换手率=${fmt(q.turnover_pct, 2)}% 量比=${fmt(q.vol_ratio, 2)} 振幅=${fmt(q.amplitude_pct, 2)}% 成交额=${q.amount_wan ? fmt(q.amount_wan / 10000, 2) + '亿' : '--'}
【当日资金流】主力净流入=${fmtBig(ff.main_net)} | 超大单=${fmtBig(ff.super_net)} | 大单=${fmtBig(ff.large_net)} | 中单=${fmtBig(ff.mid_net)} | 小单=${fmtBig(ff.small_net)}
【历史资金流(近120日)】主力净流入近5日: ${last5 || '--'}
【融资融券(近5日)】${margin.length ? margin.map(m => `${m.date.slice(5)}:融资余额${fmtBig(m.financing_balance)}/融资买入${fmtBig(m.financing_buy)}`).join(' | ') : '暂无数据'}
【大宗交易】${block.length ? block.map(b => `${b.date}:成交${fmt(b.price)}元(${fmt(b.premium_pct, 2)}%折溢价)${b.amount ? fmtBig(b.amount) : ''}`).join(' | ') : '近期无大宗交易'}
【龙虎榜(近30日)】${dragon.length ? dragon.map(x => `${x.date}:${x.reason || '上榜'} 净买${x.net_buy_wan}万`).join(' | ') : '近30日未上龙虎榜'}
【北向资金(市场级)】沪股通当日净买入=${nb.hgt_net_yi !== null && nb.hgt_net_yi !== undefined ? fmt(nb.hgt_net_yi, 2) + '亿' : '--'} | 深股通当日净买入=${nb.sgt_net_yi !== null && nb.sgt_net_yi !== undefined ? fmt(nb.sgt_net_yi, 2) + '亿' : '--'}（全市场外资情绪，非个股）
${lub.length ? `【今日涨停归因榜(同花顺,前${Math.min(lub.length, 10)}只)】${lub.slice(0, 10).map(x => `${x.name}(${x.code}) +${fmt(x.change_pct, 1)}% 题材:${x.reason || '--'}`).join(' | ')}` : ''}
【板块归属】${boards.length ? boards.map(b => `${b.name}${b.hit ? '(热门' + b.hit + ')' : ''}${b.tags.includes('热门') ? '🔥' : ''}`).join('、') : '无'}
    `.trim();
  }

  // ---------- [媒体面组] 新闻/公告/互动易/市场快讯 ----------
  buildNewsContext() {
    const d = this.data;
    return `
【近期新闻】
${(d.news || []).map((n, i) => `${i + 1}. [${n.time || '--'}] ${n.title}（${n.source || '未知来源'}）`).join('\n') || '无'}
【近期公告】
${(d.announcements || []).map((a, i) => `${i + 1}. [${a.date || '--'}] ${a.title}（${a.type || ''}）`).join('\n') || '无'}
【互动易问答】
${(d.investor_qa || []).slice(0, 5).map((qa, i) => `${i + 1}. 问:${qa.question} 答:${qa.answer ? qa.answer.slice(0, 80) : '(未回复)'}（${qa.ask_time}）`).join('\n') || '无'}
【市场快讯（宏观/政策/全球）】
${(d.market_flash || []).map((n, i) => `${i + 1}. [${n.time || '--'}] ${n.title}${n.content ? '：' + n.content : ''}`).join('\n') || '无'}
    `.trim();
  }

  // ---------- [风控组] 股东户数/解禁/分红/负债/陷阱信号 ----------
  buildRiskContext() {
    const d = this.data;
    const h = d.holder_num || [];
    const lk = d.lockup || {};
    const div = d.dividend || [];
    const f = d.financials || {};
    const trap = this.uzi && this.uzi.trap_signals;
    return `
【股东户数变化】${h.length ? h.map(x => `${x.date.slice(0, 7)}:${fmtBig(x.holder_num)}户(环比${fmt(x.change_ratio, 1)}%)`).join(' | ') : '暂无数据'}
【限售解禁】${(lk.upcoming || []).length ? `未来90天待解禁: ${lk.upcoming.map(x => `${x.date}(${x.type || '未知'})${x.shares ? fmtBig(x.shares) + '股' : ''}`).join(' | ')}` : '未来90天无解禁'} ${(lk.history || []).length ? `| 历史解禁${lk.history.length}次` : ''}
【分红历史】${div.length ? div.slice(0, 5).map(x => `${x.date}:每股${fmt(x.bonus_rmb)}元${x.transfer_ratio ? '+每10股转' + fmt(x.transfer_ratio, 1) : ''}`).join(' | ') : '暂无分红记录'}
【财务风险项】资产负债率=${fmt(f.debt_ratio, 1)}% | 经营现金流=${fmtBig(f.op_cashflow)}（与净利${f.net_profit && f.op_cashflow < 0 ? '背离' : '方向一致'}）
【筹码与估值警戒】股东户数${h.length ? (h[0].change_ratio && h[0].change_ratio < 0 ? '环比减少(筹码集中)' : '') : ''} | PE分位=${d.valuation_percentile?.pe ? fmt(d.valuation_percentile.pe.percentile, 1) + '%' : '--'}
${trap ? `【陷阱信号(UZI)】命中${trap.count}条（评分${trap.score}）：${trap.signals.map(s => `${s.name}(${s.level})`).join('、') || '未命中'}` : ''}
    `.trim();
  }

  // ---------- 角色数据分发 ----------
  buildStockContext(role) {
    switch (role) {
      case 'fundamental': return this.buildFundamentalContext();
      case 'market': return this.buildMarketContext();
      case 'news': return this.buildNewsContext();
      case 'risk': return this.buildRiskContext();
      default: return this.buildFundamentalContext() + '\n' + this.buildMarketContext();
    }
  }

  async run() {
    this.messages = [];
    this.results = {};

    // UZI 纯算（浏览器端）：23 位评委 + 6 条陷阱信号
    this.uzi = (typeof computeUZI === 'function') ? computeUZI(this.data) : null;

    // Step 1: 基本面分析（收[基本面组]）
    this.onProgress(0, '基本面分析');
    this.results.fundamentals = await this.callLLM(
      `你是一位专业A股基本面分析师。${MD_RULE} 包含小节：## 盈利能力、## 成长性、## 财务健康、## 估值判断、## 核心结论`,
      `分析以下股票的基本面:\n${this.buildStockContext('fundamental')}`
    );

    // Step 2: 市场分析（收[市场面组] + 基本面）
    this.onProgress(1, '市场分析');
    this.results.market = await this.callLLM(
      `你是一位A股市场分析师。${MD_RULE} 包含小节：## 行情总结、## 资金流向、## 技术信号、## 核心结论`,
      `根据基本面报告和以下数据做市场分析:\n${this.buildStockContext('market')}\n【基本面结论】\n${this.results.fundamentals}`
    );

    // Step 3: 新闻分析（收[媒体面组] + 前序）
    this.onProgress(2, '新闻分析');
    this.results.news = await this.callLLM(
      `你是一位新闻分析师。${MD_RULE} 包含小节：## 利好清单、## 利空清单、## 中性清单、## 核心结论`,
      `根据以下新闻和公告分析:\n${this.buildStockContext('news')}\n基本面:\n${this.results.fundamentals}\n市场:\n${this.results.market}`
    );

    // 轮次分隔: 清除消息历史，只保留各报告作为上下文
    this.messages = [];

    // Step 4: 看多
    this.onProgress(3, '看多论证');
    this.results.bull = await this.callLLM(
      `你是一位看涨研究员，基于以下报告给出看多逻辑。${MD_RULE} 包含小节：## 核心逻辑、## 估值支撑、## 催化剂、## 置信度`,
      `基本面:\n${this.results.fundamentals}\n市场:\n${this.results.market}\n新闻:\n${this.results.news}\n投资者面板: ${this.panelSummary()}`
    );

    // Step 5: 看空（先看多看空论据再输出，形成第一轮交锋）
    this.onProgress(4, '看空论证');
    this.results.bear = await this.callLLM(
      `你是一位看跌研究员，基于以下报告给出看空理由。${MD_RULE} 包含小节：## 核心逻辑、## 估值风险、## 负面因素、## 置信度

【辩论要求】请先阅读下方【看多观点】，逐条审视其逻辑漏洞，再给出你的看空论证。`,
      `基本面:\n${this.results.fundamentals}\n市场:\n${this.results.market}\n新闻:\n${this.results.news}\n投资者面板: ${this.panelSummary()}\n\n【看多观点】\n${this.results.bull}`
    );

    // Step 6: 看多反驳（针对看空观点二次论证，完成一轮辩论）
    this.onProgress(5, '看多反驳');
    this.results.bull_rebuttal = await this.callLLM(
      `你是一位看涨研究员，现在需要回应看空方的质疑。${MD_RULE} 包含小节：## 反驳要点、## 坚持的核心逻辑、## 修正后的置信度

【辩论要求】逐条回应下方【看空观点】，哪些质疑成立需要修正，哪些不成立给出理由。最后给出修正后的看多结论。`,
      `看空观点:\n${this.results.bear}\n\n你之前的看多观点:\n${this.results.bull}\n基本面:\n${this.results.fundamentals}`
    );

    // Step 7: 研究决策(含执行)（辩论完成后综合裁决）
    this.onProgress(6, '研究决策');
    this.results.decision = await this.callLLM(
      `你是研究经理，综合多空辩论后给出决策。当前股价为 ${this.data.quote?.price || '--'} 元。
【A股交易规则约束】决策必须遵守：① T+1 制度（当日买入次日才能卖）② 涨跌停限制（主板±10%、创业板/科创板±20%）③ 最小交易单位 100 股（1手）整数倍 ④ 建议仓位是占总资金比例。
${MD_RULE} 包含小节：## 方向（看多/看空/中性）、## 核心依据、## 入场区间、## 止损位、## 建议仓位(%)`,
      `看多:\n${this.results.bull}\n\n看空:\n${this.results.bear}\n\n看多反驳:\n${this.results.bull_rebuttal}\n\n投资者面板(23位评委多空): ${this.panelSummary()}`
    );

    // 再次分隔
    this.messages = [];

    // Step 7: 风险清单（收[风控组] + 前序，设计：Risky 收 trap_signals/资金）
    this.onProgress(7, '风险清单');
    this.results.risk_list = await this.callLLM(
      `你是一位激进风控分析师，基于以下报告和风险数据列出风险清单。${MD_RULE} 每项风险用 - 列表，包含：风险名称、类型（政策/竞争/财务/估值/技术）、描述、是否已验证`,
      `【风险数据】\n${this.buildStockContext('risk')}\n\n基本面:\n${this.results.fundamentals}\n研究决策:\n${this.results.decision}`
    );

    // Step 8: 风险评估
    this.onProgress(8, '风险评估');
    this.results.risk_rating = await this.callLLM(
      `基于风险清单给出概率×影响评级。${MD_RULE} 每项用 - 列表，包含：风险名称、概率（高/中/低）、影响（重大/中等/轻微）、综合评分`,
      `风险清单:\n${this.results.risk_list}\n基本面:\n${this.results.fundamentals}`
    );

    // Step 9: 风控方案
    this.onProgress(9, '风控方案');
    this.results.risk_plan = await this.callLLM(
      `给出具体风控方案。${MD_RULE} 包含小节：## 总仓位建议、## 止损线、## 观察清单`,
      `风险清单:\n${this.results.risk_list}\n风险评估:\n${this.results.risk_rating}\n研究决策:\n${this.results.decision}`
    );

    // Step 10: 风控裁决
    this.onProgress(10, '风控裁决');
    this.results.risk_verdict = await this.callLLM(
      `作为风险总监给出最终裁决。${MD_RULE} 包含小节：## 综合风险评级（低/中/高/极高）、## 核心风险点 TOP3、## 仓位建议、## 预警条件`,
      `风险清单:\n${this.results.risk_list}\n风险评估:\n${this.results.risk_rating}\n风控方案:\n${this.results.risk_plan}\n基本面:\n${this.results.fundamentals}`
    );

    // Step 11: 综合结论
    this.onProgress(11, '综合结论');
    this.results.summary = await this.callLLM(
      `你是首席分析师，基于以下5份报告精炼出最终结论。请严格按下面的纯文本格式输出（不要用任何 markdown 符号如 * # > \`，要点用 ▶ 开头）：

【务必严格遵守的格式】
第一行: 建议: 买入 | 置信度: XX%
【关键】"建议"字段必须是"买入"、"持有"、"卖出"三个词之一，绝对不能是数字或百分比！
【关键】"置信度"必须是 0~100 之间的数字加 %

核心逻辑:（3条，每条以 ▶ 开头）
▶ ...
▶ ...
▶ ...

核心风险:（3条，每条以 ▶ 开头）
▶ ...
▶ ...
▶ ...

仓位建议: X% | 止损: -X%

【正确示例】
建议: 买入 | 置信度: 75%
核心逻辑:
▶ 估值处于历史低位
▶ 业绩反转趋势确立
▶ 政策面支持
核心风险:
▶ 短期涨幅过快
▶ 行业景气度待验证
▶ 资金面分歧
仓位建议: 25% | 止损: -8%`,
      `基本面:\n${this.results.fundamentals}
市场:\n${this.results.market}
新闻:\n${this.results.news}
研究决策:\n${this.results.decision}
风险裁决:\n${this.results.risk_verdict}`
    );

    // Step 12: 综合研判（收全部报告 + trap 摘要）
    this.onProgress(12, '综合研判');
    this.results.overview = await this.callLLM(
      `你是首席分析师。基于以下全部报告，撰写一份"综合研判执行摘要"（markdown，总字数不超过 400 字）：
1. 开篇用一段话（120 字内）给出总体研判
2. ## 关键判断：3-5 条，每条一句话（必须综合基本面/市场/研究决策/风控的观点，不得只复述单一 tab）
3. ## 操作参考：方向 | 建议仓位 | 止损位（依据来自研究决策与风控裁决）
4. ## 主要风险：3 条

【硬性要求】你的方向判断必须与下方【综合结论】完全一致（不得改变方向/置信度/仓位），只允许展开理由与依据。不要输出 JSON。`,
      `综合结论:\n${this.results.summary}\n\n基本面:\n${this.results.fundamentals}
市场:\n${this.results.market}
新闻:\n${this.results.news}
研究决策:\n${this.results.decision}
风控裁决:\n${this.results.risk_verdict}
陷阱信号(UZI): ${this.trapSummary()}`
    );

    this.onProgress(13, '完成');
    // UZI 结果随报告一起返回（前端展示用）
    this.results.uzi = this.uzi;
    return this.results;
  }

  // UZI 评委多空摘要（给看多/看空/研究决策引用）
  panelSummary() {
    const p = this.uzi && this.uzi.investor_panel;
    if (!p) return '（无）';
    const bulls = p.detail.filter(x => x.stance === '看多').map(x => x.name).join('、');
    const bears = p.detail.filter(x => x.stance === '看空').map(x => x.name).join('、');
    return `看多${p.bull}位（${bulls || '无'}）；看空${p.bear}位（${bears || '无'}）；中性${p.neutral}位`;
  }

  // UZI 陷阱信号摘要（给综合研判引用）
  trapSummary() {
    const t = this.uzi && this.uzi.trap_signals;
    if (!t) return '（无）';
    return t.count ? `命中${t.count}条（评分${t.score}）：${t.signals.map(s => `${s.name}(${s.level})`).join('、')}` : '未命中';
  }
}
