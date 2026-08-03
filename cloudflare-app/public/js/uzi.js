// ============================================================
// UZI 纯算引擎：investor_panel（23 位评委）+ trap_signals（6 条陷阱信号）
// 浏览器端纯 JS，数据源 = StockRecord（23 字段）
// 评委口径经用户确认（2026-08-04）：
//   E 组中国价投 7 位全留 + F 组游资 6 位代表（写死）+ A 组经典价值 6 位
//   + D 组技术 2 位 + G 组量化 2 位 = 23 位；B/C/H/I 组 21 位去掉
// 判定机制：看多命中数 > 看空命中数 → 看多；反之为看空；平局中性
// ============================================================

const _num = v => (typeof v === 'number' && isFinite(v) ? v : null);
const _get = (obj, ...keys) => { let o = obj; for (const k of keys) { if (o == null) return null; o = o[k]; } return o; };

// 数据快捷访问
function _d(sd) {
  return {
    f: sd.financials || {},
    q: sd.quote || {},
    iv: sd.industry_valuation || {},
    vp: sd.valuation_percentile || {},
    ff: sd.fund_flow || {},
    fh: sd.fund_flow_history || [],
    h: sd.holder_num || [],
    dt: sd.dragon_tiger || [],
    cv: sd.concepts || [],
    lk: sd.lockup || {},
    dv: sd.dividend || [],
    news: sd.news || [],
    ann: sd.announcements || []
  };
}

// ---------- 字段提取 helper ----------
const medPe = d => _num(d.iv.pe_median);
const medPb = d => _num(d.iv.pb_median);
const pePct = d => _num(_get(d.vp, 'pe', 'percentile'));
const roe = d => _num(d.f.roe);
const gm = d => _num(d.f.gross_margin);
const nm = d => _num(d.f.net_margin);
const dr = d => _num(d.f.debt_ratio);
const oc = d => _num(d.f.op_cashflow);
const fcff = d => _num(d.f.fcff);
const rv = d => _num(d.f.revenue_yoy);
const npv = d => _num(d.f.net_profit_yoy);
const roic = d => _num(d.f.roic);
const pe = d => _num(d.q.pe_ttm);
const pb = d => _num(d.q.pb);
const chg = d => _num(d.q.change_pct);
const to = d => _num(d.q.turnover_pct);
const amp = d => _num(d.q.amplitude_pct);
const vr = d => _num(d.q.vol_ratio);
const main = d => _num(d.ff.main_net);
const fhSum = d => { let s = 0; d.fh.forEach(x => { const v = _num(x.main_net); if (v !== null) s += v; }); return s; };
const holderChg = d => _num(_get(d.h, 0, 'change_ratio'));
const dtNet = d => { const x = d.dt[d.dt.length - 1]; return x ? _num(x.net_buy_wan) : null; };
const dtBuy = d => { const x = d.dt[d.dt.length - 1]; if (!x) return false; const nb = _num(x.net_buy_wan); if (nb !== null && nb > 0) return true; return !!(_num(x.buy_seats) > 0 || _num(x.buy_count) > 0); };
const dtSell = d => { const x = d.dt[d.dt.length - 1]; if (!x) return false; const nb = _num(x.net_buy_wan); return nb !== null && nb < 0; };
const hotMax = d => { let m = 0; d.cv.forEach(c => { const v = _num(c.hit); if (v !== null && v > m) m = v; }); return m; };
const hasDividend = d => d.dv.length > 0;
const hasEvents = d => d.news.length > 0 || d.ann.length > 0;
const lockupCount = d => (d.lk.upcoming || []).length;

// ---------- 23 位评委规则定义 ----------
const INVESTOR_DEFS = [
  // ===== E 组 · 中国价投（7 位全留） =====
  { id: 'duan', name: '段永平', group: 'E', bull: [
    { label: 'ROE≥15%', t: d => { const v = roe(d); return v !== null && v >= 15; } },
    { label: '毛利率≥30%', t: d => { const v = gm(d); return v !== null && v >= 30; } },
    { label: 'PE<行业中位×1.2', t: d => { const p = pe(d), m = medPe(d); return p !== null && m !== null && p > 0 && p < m * 1.2; } }
  ], bear: [
    { label: '负债率>60%', t: d => { const v = dr(d); return v !== null && v > 60; } },
    { label: '经营现金流<0', t: d => { const v = oc(d); return v !== null && v < 0; } },
    { label: '净利同比<-20%', t: d => { const v = npv(d); return v !== null && v < -20; } }
  ] },
  { id: 'zhangkun', name: '张坤', group: 'E', bull: [
    { label: 'ROE≥15%', t: d => { const v = roe(d); return v !== null && v >= 15; } },
    { label: '毛利率≥30%', t: d => { const v = gm(d); return v !== null && v >= 30; } },
    { label: '净利率≥15%', t: d => { const v = nm(d); return v !== null && v >= 15; } }
  ], bear: [
    { label: '毛利率<20%', t: d => { const v = gm(d); return v !== null && v < 20; } },
    { label: 'ROE<10%', t: d => { const v = roe(d); return v !== null && v < 10; } }
  ] },
  { id: 'zhushaoxing', name: '朱少醒', group: 'E', bull: [
    { label: '营收同比≥15%', t: d => { const v = rv(d); return v !== null && v >= 15; } },
    { label: '净利率≥10%', t: d => { const v = nm(d); return v !== null && v >= 10; } },
    { label: 'ROE≥10%', t: d => { const v = roe(d); return v !== null && v >= 10; } }
  ], bear: [
    { label: '营收同比<0%', t: d => { const v = rv(d); return v !== null && v < 0; } },
    { label: '净利同比<-30%', t: d => { const v = npv(d); return v !== null && v < -30; } }
  ] },
  { id: 'xiezhiyu', name: '谢治宇', group: 'E', bull: [
    { label: 'PE<行业中位', t: d => { const p = pe(d), m = medPe(d); return p !== null && m !== null && p > 0 && p < m; } },
    { label: '净利润>0', t: d => { const v = _num(d.f.net_profit); return v !== null && v > 0; } }
  ], bear: [
    { label: 'PE>行业中位×1.5 且 ROE<10%', t: d => { const p = pe(d), m = medPe(d), r = roe(d); return p !== null && m !== null && p > 0 && p > m * 1.5 && r !== null && r < 10; } }
  ] },
  { id: 'fengliu', name: '冯柳', group: 'E', bull: [
    { label: '历史PE分位<30%（赔率好）', t: d => { const v = pePct(d); return v !== null && v < 30; } },
    { label: '近期有公告/新闻', t: d => hasEvents(d) }
  ], bear: [
    { label: '股东户数环比+15%以上（筹码分散）', t: d => { const v = holderChg(d); return v !== null && v > 15; } },
    { label: '龙虎榜净卖', t: d => dtSell(d) }
  ] },
  { id: 'dengxiaofeng', name: '邓晓峰', group: 'E', bull: [
    { label: '营收同比≥10%', t: d => { const v = rv(d); return v !== null && v >= 10; } },
    { label: '毛利率≥25%', t: d => { const v = gm(d); return v !== null && v >= 25; } }
  ], bear: [
    { label: '营收同比<-10% 且 净利同比<-20%', t: d => { const a = rv(d), b = npv(d); return a !== null && b !== null && a < -10 && b < -20; } }
  ] },
  { id: 'zhang_lei', name: '张磊', group: 'E', bull: [
    { label: 'ROE≥15%', t: d => { const v = roe(d); return v !== null && v >= 15; } },
    { label: '负债率<50%', t: d => { const v = dr(d); return v !== null && v < 50; } },
    { label: '有分红记录', t: d => hasDividend(d) }
  ], bear: [
    { label: 'FCFF<0 且 经营现金流<0（连续失血）', t: d => { const a = fcff(d), b = oc(d); return a !== null && b !== null && a < 0 && b < 0; } }
  ] },

  // ===== F 组 · A股游资（6 位代表，写死） =====
  { id: 'zhao_lg', name: '赵老哥', group: 'F', bull: [
    { label: '当日涨幅≥9.5%（打板）', t: d => { const v = chg(d); return v !== null && v >= 9.5; } },
    { label: '涨幅≥5% 且 龙虎榜净买>0', t: d => { const c = chg(d), n = dtNet(d); return c !== null && c >= 5 && n !== null && n > 0; } }
  ], bear: [
    { label: '跌幅≤-5%', t: d => { const v = chg(d); return v !== null && v <= -5; } },
    { label: '龙虎榜净卖', t: d => dtSell(d) }
  ] },
  { id: 'zhang_mz', name: '章盟主', group: 'F', bull: [
    { label: '主力净流入>0', t: d => { const v = main(d); return v !== null && v > 0; } },
    { label: '量比≥1.5', t: d => { const v = vr(d); return v !== null && v >= 1.5; } },
    { label: '120日主力资金累计为正', t: d => fhSum(d) > 0 }
  ], bear: [
    { label: '主力净流出>1亿', t: d => { const v = main(d); return v !== null && v < -1e8; } }
  ] },
  { id: 'yangjia', name: '炒股养家', group: 'F', bull: [
    { label: '有概念热度≥5000', t: d => hotMax(d) >= 5000 },
    { label: '换手率≥5%', t: d => { const v = to(d); return v !== null && v >= 5; } },
    { label: '涨幅>0（情绪接力）', t: d => { const v = chg(d); return v !== null && v > 0; } }
  ], bear: [
    { label: '换手<2% 且 跌幅<0（缩量滞涨）', t: d => { const a = to(d), b = chg(d); return a !== null && b !== null && a < 2 && b < 0; } }
  ] },
  { id: 'fs_wyj', name: '佛山无影脚', group: 'F', bull: [
    { label: '换手率≥5%', t: d => { const v = to(d); return v !== null && v >= 5; } },
    { label: '振幅≥5%', t: d => { const v = amp(d); return v !== null && v >= 5; } },
    { label: '龙虎榜有买入席位', t: d => dtBuy(d) }
  ], bear: [
    { label: '振幅<3% 且 换手<3%（没波动）', t: d => { const a = amp(d), b = to(d); return a !== null && b !== null && a < 3 && b < 3; } }
  ] },
  { id: 'zuoshou', name: '作手新一', group: 'F', bull: [
    { label: '涨幅≥9.5% 且 换手≥8%（强势接力）', t: d => { const c = chg(d), t2 = to(d); return c !== null && t2 !== null && c >= 9.5 && t2 >= 8; } }
  ], bear: [
    { label: '跌幅≤-9.5%', t: d => { const v = chg(d); return v !== null && v <= -9.5; } },
    { label: '换手>10% 且 跌幅<0（放量下跌）', t: d => { const a = to(d), b = chg(d); return a !== null && b !== null && a > 10 && b < 0; } }
  ] },
  { id: 'ghzw', name: '股海贼王', group: 'F', bull: [
    { label: '有高热度概念（≥3000）', t: d => hotMax(d) >= 3000 },
    { label: '主力净流入>0', t: d => { const v = main(d); return v !== null && v > 0; } },
    { label: '龙虎榜净买', t: d => { const n = dtNet(d); return n !== null && n > 0; } }
  ], bear: [
    { label: '无热点概念 且 主力净流出（题材退潮）', t: d => { const h = hotMax(d), m = main(d); return h < 1000 && m !== null && m < 0; } }
  ] },

  // ===== A 组 · 经典价值（6 位全留） =====
  { id: 'buffett', name: '巴菲特', group: 'A', bull: [
    { label: 'ROE≥15%', t: d => { const v = roe(d); return v !== null && v >= 15; } },
    { label: 'PE<行业中位', t: d => { const p = pe(d), m = medPe(d); return p !== null && m !== null && p > 0 && p < m; } },
    { label: '负债率<50%', t: d => { const v = dr(d); return v !== null && v < 50; } },
    { label: '经营现金流>0', t: d => { const v = oc(d); return v !== null && v > 0; } }
  ], bear: [
    { label: 'ROE<10%', t: d => { const v = roe(d); return v !== null && v < 10; } },
    { label: '负债率>60%', t: d => { const v = dr(d); return v !== null && v > 60; } },
    { label: '经营现金流<0', t: d => { const v = oc(d); return v !== null && v < 0; } }
  ] },
  { id: 'graham', name: '格雷厄姆', group: 'A', bull: [
    { label: 'PE×PB<22.5', t: d => { const p = pe(d), b = pb(d); return p !== null && b !== null && p > 0 && p * b < 22.5; } },
    { label: '负债率<50%', t: d => { const v = dr(d); return v !== null && v < 50; } },
    { label: '有分红（防御型三要素）', t: d => hasDividend(d) }
  ], bear: [
    { label: 'PE×PB>35', t: d => { const p = pe(d), b = pb(d); return p !== null && b !== null && p > 0 && p * b > 35; } },
    { label: '负债率>70%', t: d => { const v = dr(d); return v !== null && v > 70; } }
  ] },
  { id: 'fisher', name: '费雪', group: 'A', bull: [
    { label: '营收同比≥15%', t: d => { const v = rv(d); return v !== null && v >= 15; } },
    { label: '毛利率≥30%', t: d => { const v = gm(d); return v !== null && v >= 30; } },
    { label: 'ROIC≥10%', t: d => { const v = roic(d); return v !== null && v >= 10; } }
  ], bear: [
    { label: '毛利率<20%', t: d => { const v = gm(d); return v !== null && v < 20; } },
    { label: '营收同比<-10%', t: d => { const v = rv(d); return v !== null && v < -10; } }
  ] },
  { id: 'munger', name: '芒格', group: 'A', bull: [
    { label: 'ROE≥15%', t: d => { const v = roe(d); return v !== null && v >= 15; } },
    { label: '负债率<50%', t: d => { const v = dr(d); return v !== null && v < 50; } },
    { label: 'PE<行业中位×1.5', t: d => { const p = pe(d), m = medPe(d); return p !== null && m !== null && p > 0 && p < m * 1.5; } }
  ], bear: [
    { label: 'PE>行业中位×2 且 ROE<15%（贵且平庸）', t: d => { const p = pe(d), m = medPe(d), r = roe(d); return p !== null && m !== null && p > 0 && p > m * 2 && r !== null && r < 15; } }
  ] },
  { id: 'templeton', name: '邓普顿', group: 'A', bull: [
    { label: '历史PE分位<20%（最大悲观点）', t: d => { const v = pePct(d); return v !== null && v < 20; } }
  ], bear: [
    { label: '历史PE分位>80%（大众亢奋）', t: d => { const v = pePct(d); return v !== null && v > 80; } }
  ] },
  { id: 'klarman', name: '卡拉曼', group: 'A', bull: [
    { label: 'PE<行业中位', t: d => { const p = pe(d), m = medPe(d); return p !== null && m !== null && p > 0 && p < m; } },
    { label: 'PB<行业PB中位', t: d => { const p = pb(d), m = medPb(d); return p !== null && m !== null && p > 0 && p < m; } },
    { label: '90天内无大额解禁', t: d => lockupCount(d) === 0 }
  ], bear: [
    { label: '负债率>60%', t: d => { const v = dr(d); return v !== null && v > 60; } },
    { label: '近期有解禁', t: d => lockupCount(d) > 0 }
  ] },

  // ===== D 组 · 技术趋势（2 位） =====
  { id: 'livermore', name: '利弗莫尔', group: 'D', bull: [
    { label: '涨幅>0（趋势顺）', t: d => { const v = chg(d); return v !== null && v > 0; } },
    { label: '量比≥1', t: d => { const v = vr(d); return v !== null && v >= 1; } },
    { label: '主力净流入', t: d => { const v = main(d); return v !== null && v > 0; } }
  ], bear: [
    { label: '跌幅<0 且 主力净流出（破位）', t: d => { const a = chg(d), b = main(d); return a !== null && b !== null && a < 0 && b < 0; } }
  ] },
  { id: 'minervini', name: '米内尔维尼', group: 'D', bull: [
    { label: '营收同比≥15%', t: d => { const v = rv(d); return v !== null && v >= 15; } },
    { label: '净利同比≥20%', t: d => { const v = npv(d); return v !== null && v >= 20; } },
    { label: '换手5~15%（强势+健康）', t: d => { const v = to(d); return v !== null && v >= 5 && v <= 15; } }
  ], bear: [
    { label: '净利同比<-20%', t: d => { const v = npv(d); return v !== null && v < -20; } },
    { label: '换手>15% 且 跌幅<0（放量出货）', t: d => { const a = to(d), b = chg(d); return a !== null && b !== null && a > 15 && b < 0; } }
  ] },

  // ===== G 组 · 量化（2 位） =====
  { id: 'simons', name: '西蒙斯', group: 'G', bull: [
    { label: '多因子综合（估值/质量/动量/情绪 4 因子命中≥3）', t: d => { let s = 0; const p = pe(d), m = medPe(d); if (p !== null && m !== null && p > 0 && p < m) s++; if (roe(d) !== null && roe(d) >= 15) s++; if (main(d) !== null && main(d) > 0) s++; const t2 = to(d); if (t2 !== null && t2 >= 5 && t2 <= 20) s++; return s >= 3; } }
  ], bear: [
    { label: '多因子命中≤1', t: d => { let s = 0; const p = pe(d), m = medPe(d); if (p !== null && m !== null && p > 0 && p < m) s++; if (roe(d) !== null && roe(d) >= 15) s++; if (main(d) !== null && main(d) > 0) s++; const t2 = to(d); if (t2 !== null && t2 >= 5 && t2 <= 20) s++; return s <= 1; } }
  ] },
  { id: 'asness', name: '阿斯尼斯', group: 'G', bull: [
    { label: '价值+动量+质量三因子全中', t: d => { const p = pe(d), m = medPe(d); const val = (p !== null && m !== null && p > 0 && p < m) || (pePct(d) !== null && pePct(d) < 40); const mom = main(d) !== null && main(d) > 0; const ql = roe(d) !== null && roe(d) >= 10; return val && mom && ql; } }
  ], bear: [
    { label: '价值陷阱（PE低但增速差或现金流负）', t: d => { const p = pe(d), m = medPe(d); if (!(p !== null && m !== null && p > 0 && p < m)) return false; const g = npv(d), c = oc(d); return (g !== null && g < -20) || (c !== null && c < 0); } }
  ] }
];

// ---------- investor_panel ----------
function computeInvestorPanel(stockData) {
  const d = _d(stockData);
  const detail = [];
  let bull = 0, bear = 0, neutral = 0;
  for (const inv of INVESTOR_DEFS) {
    const bullHits = inv.bull.filter(r => r.t(d)).map(r => r.label);
    const bearHits = inv.bear.filter(r => r.t(d)).map(r => r.label);
    let stance = '中性', reasons = [];
    if (bullHits.length > bearHits.length) { stance = '看多'; reasons = bullHits; bull++; }
    else if (bearHits.length > bullHits.length) { stance = '看空'; reasons = bearHits; bear++; }
    else { neutral++; reasons = bullHits.concat(bearHits).slice(0, 2); }
    detail.push({ id: inv.id, name: inv.name, group: inv.group, stance, reasons });
  }
  return { bull, bear, neutral, total: detail.length, detail };
}

// ---------- trap_signals（6 条） ----------
function computeTrapSignals(stockData) {
  const d = _d(stockData);
  const signals = [];
  const push = (name, desc, level) => signals.push({ name, desc, level });
  // 1. 股东户数异常
  const hc = holderChg(d);
  const hn = _num(_get(d.h, 0, 'holder_num'));
  if (hc !== null && hc > 15) push('股东户数骤增', `最新股东户数环比+${hc.toFixed(1)}%，筹码快速分散，警惕派发`, '中');
  else if (hn !== null && hn < 8000) push('股东户数异常少', `股东户数仅${hn}户，筹码高度集中，警惕控盘/操纵`, '高');
  // 2. 量比>5
  const vq = vr(d);
  if (vq !== null && vq > 5) push('量比异常放大', `量比 ${vq.toFixed(1)}（>5），异动放量，警惕拉高出货`, '中');
  // 3. 净利正但现金流负
  const np_ = _num(d.f.net_profit), oc_ = oc(d);
  if (np_ !== null && np_ > 0 && oc_ !== null && oc_ < 0) push('利润与现金流背离', '净利润为正但经营现金流为负，盈利质量存疑', '中');
  // 4. PE>100 且增速<10
  const pp = pe(d), g = npv(d);
  if (pp !== null && pp > 100 && g !== null && g < 10) push('高估值低增速', `PE ${pp.toFixed(1)}（>100）但净利增速${g.toFixed(1)}%<10%，估值陷阱风险`, '高');
  // 5. 龙虎榜游资高换手
  const t2 = to(d);
  if (d.dt.length > 0 && t2 !== null && t2 > 10) push('游资高换手炒作', '近期上龙虎榜且换手率>10%，短线资金博弈剧烈', '中');
  // 6. 解禁临近
  if (lockupCount(d) > 0) push('限售解禁临近', `未来90天有${lockupCount(d)}批解禁，供给压力`, '中');
  const score = signals.reduce((s, x) => s + (x.level === '高' ? 2 : 1), 0);
  return { count: signals.length, score, signals };
}

// ---------- 主入口 ----------
function computeUZI(stockData) {
  return {
    investor_panel: computeInvestorPanel(stockData),
    trap_signals: computeTrapSignals(stockData)
  };
}
