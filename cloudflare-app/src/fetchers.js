// ============================================================
// 单股分析报告 — 数据源抓取层（Cloudflare Worker）
// 目标：补齐 StockRecord 至设计完整度（2026-08-03 定案）
// 数据源：腾讯 / 东财(push2/push2delay/push2his/datacenter) / hexin(北向) / irm(互动易)
// 约定：单源失败该字段置 null/[]，不影响其他；数字保留 null 表示缺失
// ============================================================

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// ---------- 通用工具 ----------

// 带超时的 fetch JSON（失败自动重试 1 次，应对偶发限流/抖动）
async function fetchJSON(url, headers = {}, timeoutMs = 15000) {
  const attempt = async () => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  };
  try {
    return await attempt();
  } catch (e) {
    await new Promise(r => setTimeout(r, 300));
    return attempt();
  }
}

// 批间小延迟，降低触发限流概率
const delay = ms => new Promise(r => setTimeout(r, ms));

// 数字清洗：null/空 → null，避免把缺失当 0
const num = v => (v === null || v === undefined || v === '' || v === '-' ? null : Number(v));
const str = v => (v === null || v === undefined ? '' : String(v));

// 东财 push2 系（stock/get、clist、slist、fflow 等）：push2delay 优先，push2 fallback
async function fetchEMPush2(buildUrl) {
  const hosts = ['https://push2delay.eastmoney.com', 'https://push2.eastmoney.com'];
  for (const host of hosts) {
    try {
      const d = await fetchJSON(buildUrl(host), { Referer: 'https://quote.eastmoney.com/' });
      if (d && d.data) return d;
    } catch (e) { /* try next host */ }
  }
  return null;
}

// 东财 push2his 系（kline、历史资金流）：push2his 为主（push2hisdelay 无效，302 跳转）
async function fetchEMPush2His(buildUrl) {
  const hosts = ['https://push2his.eastmoney.com', 'https://push2hisdelay.eastmoney.com'];
  for (const host of hosts) {
    try {
      const d = await fetchJSON(buildUrl(host), { Referer: 'https://quote.eastmoney.com/' });
      if (d && d.data && (d.data.klines || d.data.kline)) return d;
    } catch (e) { /* try next host */ }
  }
  return null;
}

// 东财数据中心统一查询（两个入口 fallback）
async function fetchEMDataCenter(reportName, filterStr, { sortColumns = '', sortTypes = '-1', pageSize = 20, source = 'WEB', client = 'WEB' } = {}) {
  const base = { reportName, columns: 'ALL', filter: filterStr, pageNumber: '1', pageSize: String(pageSize), source, client };
  if (sortColumns) { base.sortColumns = sortColumns; base.sortTypes = sortTypes; }
  const hosts = [
    'https://datacenter.eastmoney.com/securities/api/data/v1/get',
    'https://datacenter-web.eastmoney.com/api/data/v1/get'
  ];
  for (const host of hosts) {
    try {
      const url = host + '?' + new URLSearchParams(base).toString();
      const d = await fetchJSON(url, { Referer: 'https://data.eastmoney.com/' });
      if (d && d.result && d.result.data) return d.result.data;
    } catch (e) { /* try next host */ }
  }
  return [];
}

// 市场前缀：000858 → SZ / 600519 → SH
function marketOf(code) {
  return code.startsWith('6') || code.startsWith('9') || code.startsWith('5') ? 'SH' : 'SZ';
}

// ============================================================
// 1. 腾讯财经 — 实时行情（GBK 编码需显式解码）
// ============================================================
export async function fetchTencentQuote(code) {
  const prefix = code.startsWith('6') || code.startsWith('9') ? 'sh' : 'sz';
  const url = `https://qt.gtimg.cn/q=${prefix}${code}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  let text;
  try {
    text = new TextDecoder('gbk').decode(await res.arrayBuffer());
  } catch (e) {
    text = await res.text();
  }
  const match = text.match(/"([^"]+)"/);
  if (!match) return null;
  const vals = match[1].split('~');
  if (vals.length < 53) return null;
  return {
    name: (vals[1] || '').replace(/\s+/g, ''), price: num(vals[3]),
    last_close: num(vals[4]), open: num(vals[5]),
    high: num(vals[33]), low: num(vals[34]),
    change_pct: num(vals[32]), turnover_pct: num(vals[38]),
    pe_ttm: num(vals[39]), pb: num(vals[46]),
    float_mcap_yi: num(vals[44]), mcap_yi: num(vals[45]),
    amplitude_pct: num(vals[43]), vol_ratio: num(vals[49]),
    limit_up: num(vals[47]), limit_down: num(vals[48]),
    amount_wan: num(vals[37]),
    suspended: vals[40] === 'D',
    volume: num(vals[36])
  };
}

// ============================================================
// 2. 东方财富 — 公司概况
// ============================================================
export async function fetchEastmoneyInfo(code) {
  const market = code.startsWith('6') ? 1 : 0;
  const fields = 'f57,f58,f84,f85,f127,f116,f117,f189,f43,f292';
  const json = await fetchEMPush2(host =>
    `${host}/api/qt/stock/get?fltt=2&invt=2&fields=${fields}&secid=${market}.${code}`
  );
  const d = (json && json.data) || {};
  return {
    name: (d.f58 || '').replace(/\s+/g, ''), industry: d.f127 || '',
    total_shares: num(d.f84), float_shares: num(d.f85),
    mcap: num(d.f116), float_mcap: num(d.f117),
    list_date: str(d.f189), price: num(d.f43),
    suspended: d.f292 === 7
  };
}

// ============================================================
// 3. 东方财富 — 个股板块归属（行业/概念/地域，比 getHotStockRankList 更全）
// ============================================================
export async function fetchBoards(code) {
  const market = code.startsWith('6') ? 1 : 0;
  const json = await fetchEMPush2(host =>
    `${host}/api/qt/slist/get?fltt=2&invt=2&secid=${market}.${code}&spt=3&pi=0&pz=200&po=1&fields=f12,f14,f3,f128`
  );
  const diff = ((json && json.data) || {}).diff || {};
  const items = Array.isArray(diff) ? diff : Object.values(diff);
  return items.map(it => ({
    name: it.f14 || '', code: it.f12 || '',
    change_pct: num(it.f3), lead_stock: it.f128 || ''
  }));
}

// 3b. 东方财富 — 热门概念榜（保留原接口）
export async function fetchConcepts(code) {
  const r = await fetch('https://emappdata.eastmoney.com/stockrank/getHotStockRankList', {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appName: 'stockrank', pageNum: 1, pageSize: 20,
      srcSecurityCode: (code.startsWith('6') ? 'SH' : 'SZ') + code
    })
  });
  const json = await r.json();
  const data = json.data || [];
  return data.map(x => ({ concept: x.conceptName, bk: x.conceptId, hit: x.hitCount }));
}

// ============================================================
// 4. 东方财富 — 资金流（当日）
// ============================================================
export async function fetchFundFlow(code) {
  const isSh = code.startsWith('6');
  const json = await fetchEMPush2(host =>
    `${host}/api/qt/stock/fflow/kline/get?secid=${isSh ? 1 : 0}.${code}&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56&klt=1&lmt=5`
  );
  const kl = (json && json.data && json.data.klines) || [];
  if (!kl.length) return null;
  const last = kl[kl.length - 1].split(',');
  return {
    time: last[0] || '', main_net: num(last[1]), small_net: num(last[2]),
    mid_net: num(last[3]), large_net: num(last[4]), super_net: num(last[5])
  };
}

// 4b. 东方财富 — 历史资金流（近 120 交易日）
export async function fetchFundFlowHistory(code) {
  const isSh = code.startsWith('6');
  // 主源：东财 push2his（120 日）——CF 偶发 0 条，失败时走新浪备用
  const main = async () => {
    const json = await fetchEMPush2His(host =>
      `${host}/api/qt/stock/fflow/daykline/get?secid=${isSh ? 1 : 0}.${code}&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65&lmt=120`
    );
    const kl = (json && json.data && json.data.klines) || [];
    if (!kl.length) return [];
    return kl.map(line => {
      const p = line.split(',');
      return {
        date: p[0] || '', main_net: num(p[1]), small_net: num(p[2]),
        mid_net: num(p[3]), large_net: num(p[4]), super_net: num(p[5])
      };
    });
  };
  // 备用源：新浪资金流历史（同口径：净流入额→main_net，超大单→super_net）
  const fallback = async () => {
    try {
      const prefix = isSh ? 'sh' : 'sz';
      const r = await fetch(
        `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?page=1&num=120&sort=opendate&asc=0&daima=${prefix}${code}`,
        { headers: { 'User-Agent': UA, 'Referer': 'https://finance.sina.com.cn/' } }
      );
      if (!r.ok) return [];
      const text = await r.text();
      const arr = JSON.parse(text);
      if (!Array.isArray(arr)) return [];
      // 新浪按日期降序返回，反转为升序与主源一致
      return arr.map(x => ({
        date: x.opendate || '', main_net: num(x.netamount), super_net: num(x.r0_net),
        small_net: null, mid_net: null, large_net: null
      })).reverse();
    } catch (e) {
      return [];
    }
  };

  const fromMain = await main();
  if (fromMain.length >= 20) return fromMain;
  const fromFallback = await fallback();
  return fromFallback.length >= 20 ? fromFallback : fromMain;
}

// ============================================================
// 5. 东方财富 — 公告
// ============================================================
export async function fetchAnnouncements(code) {
  const url = `https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=10&page_index=1&ann_type=A&client_source=web&stock_list=${code}&f_node=0&s_node=0`;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://data.eastmoney.com/' } });
  const json = await r.json();
  const list = (json.data && json.data.list) || [];
  return list.map(a => ({
    title: a.title_ch || a.title || '',
    date: (a.notice_date || '').substring(0, 10),
    type: (a.columns && a.columns[0] && a.columns[0].column_name) || '',
    url: a.art_code ? `https://data.eastmoney.com/notices/detail/${code}/${a.art_code}.html` : ''
  }));
}

// ============================================================
// 6. 东方财富 — 个股新闻
// ============================================================
export async function fetchNews(code, stockName) {
  const keyword = (stockName || code).replace(/\s+/g, '');
  const param = JSON.stringify({
    uid: '', keyword,
    type: ['cmsArticleWebOld'],
    client: 'web', clientType: 'web', clientVersion: 'curr',
    param: { cmsArticleWebOld: { searchScope: 'default', sort: 'default', pageIndex: 1, pageSize: 10, preTag: '<em>', postTag: '</em>' } }
  });
  const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=j&param=${encodeURIComponent(param)}`;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://so.eastmoney.com/' } });
  const text = await r.text();
  const match = text.match(/j\((.+)\)\s*$/);
  if (!match) return [];
  const json = JSON.parse(match[1]);
  const list = (json.result && json.result.cmsArticleWebOld) || [];
  return list.slice(0, 10).map(n => ({
    title: (n.title || '').replace(/<\/?em>/g, ''),
    time: n.date || '',
    source: n.mediaName || ''
  }));
}

// ============================================================
// 7. 财务 — 主要指标（RPT_F10_FINANCE_MAINFINADATA，165 字段）
// ============================================================
export async function fetchFinancials(code) {
  const market = marketOf(code);
  const data = await fetchEMDataCenter(
    'RPT_F10_FINANCE_MAINFINADATA',
    `(SECUCODE="${code}.${market}")`,
    { sortColumns: 'REPORT_DATE', pageSize: 1, source: 'HSF10', client: 'PC' }
  );
  const r = data[0] || {};
  if (!Object.keys(r).length) return null;
  return {
    period: str(r.REPORT_DATE_NAME),
    revenue: num(r.TOTALOPERATEREVE), revenue_yoy: num(r.TOTALOPERATEREVETZ),
    net_profit: num(r.PARENTNETPROFIT), net_profit_yoy: num(r.PARENTNETPROFITTZ),
    deduct_net_profit: num(r.KCFJCXSYJLR),
    roe: num(r.ROEJQ), gross_margin: num(r.XSMLL), net_margin: num(r.XSJLL),
    eps: num(r.EPSJB), bps: num(r.BPS),
    debt_ratio: num(r.ZCFZL), roic: num(r.ROIC),
    op_cashflow: num(r.NETCASH_OPERATE_PK), op_cashflow_ps: num(r.MGJYXJJE),
    fcff: num(r.FCFF_FORWARD),
    total_assets: num(r.TOTAL_ASSETS_PK), total_equity: num(r.TOTAL_EQUITY_PK),
    total_shares: num(r.TOTAL_SHARE)
  };
}

// 7b. 分红送转历史
export async function fetchDividend(code) {
  const data = await fetchEMDataCenter(
    'RPT_SHAREBONUS_DET',
    `(SECURITY_CODE="${code}")`,
    { sortColumns: 'EX_DIVIDEND_DATE', pageSize: 10 }
  );
  return data.map(r => ({
    date: str(r.EX_DIVIDEND_DATE).substring(0, 10),
    bonus_rmb: num(r.PRETAX_BONUS_RMB),
    transfer_ratio: num(r.TRANSFER_RATIO), bonus_ratio: num(r.BONUS_RATIO),
    plan: str(r.ASSIGN_PROGRESS)
  }));
}

// ============================================================
// 8. 融资融券
// ============================================================
export async function fetchMarginTrading(code) {
  const data = await fetchEMDataCenter(
    'RPTA_WEB_RZRQ_GGMX',
    `(SCODE="${code}")`,
    { sortColumns: 'DATE', pageSize: 5 }
  );
  return data.map(r => ({
    date: str(r.DATE).substring(0, 10),
    financing_balance: num(r.RZYE), financing_buy: num(r.RZMRE), financing_repay: num(r.RZCHE),
    short_balance: num(r.RQYE), short_repay: num(r.RQMCL),
    total_balance: num(r.RZRQYE)
  }));
}

// ============================================================
// 9. 大宗交易
// ============================================================
export async function fetchBlockTrade(code) {
  const data = await fetchEMDataCenter(
    'RPT_DATA_BLOCKTRADE',
    `(SECURITY_CODE="${code}")`,
    { sortColumns: 'TRADE_DATE', pageSize: 5 }
  );
  return data.map(r => {
    const close = num(r.CLOSE_PRICE) || 0;
    const deal = num(r.DEAL_PRICE) || 0;
    return {
      date: str(r.TRADE_DATE).substring(0, 10),
      price: deal, close,
      premium_pct: close ? Math.round((deal / close - 1) * 10000) / 100 : null,
      vol: num(r.DEAL_VOLUME), amount: num(r.DEAL_AMT),
      buyer: str(r.BUYER_NAME), seller: str(r.SELLER_NAME)
    };
  });
}

// ============================================================
// 10. 龙虎榜（近 30 日上榜记录）
// ============================================================
export async function fetchDragonTiger(code) {
  const today = new Date();
  const end = today.toISOString().slice(0, 10);
  const start = new Date(today.getTime() - 30 * 86400000).toISOString().slice(0, 10);
  const data = await fetchEMDataCenter(
    'RPT_DAILYBILLBOARD_DETAILSNEW',
    `(TRADE_DATE>='${start}')(TRADE_DATE<='${end}')(SECURITY_CODE="${code}")`,
    { sortColumns: 'TRADE_DATE', pageSize: 10 }
  );
  return data.map(r => ({
    date: str(r.TRADE_DATE).substring(0, 10),
    reason: str(r.EXPLANATION),
    net_buy_wan: num(r.BILLBOARD_NET_AMT) !== null ? Math.round(num(r.BILLBOARD_NET_AMT) / 10000) : null,
    turnover: num(r.TURNOVERRATE)
  }));
}

// ============================================================
// 11. 股东户数变化（UZI investor_panel 数据基础）
// ============================================================
export async function fetchHolderNum(code) {
  const data = await fetchEMDataCenter(
    'RPT_HOLDERNUMLATEST',
    `(SECURITY_CODE="${code}")`,
    { sortColumns: 'END_DATE', pageSize: 6 }
  );
  return data.map(r => ({
    date: str(r.END_DATE).substring(0, 10),
    holder_num: num(r.HOLDER_NUM),
    change_ratio: num(r.HOLDER_NUM_RATIO),
    avg_free_shares: num(r.AVG_FREE_SHARES)
  }));
}

// ============================================================
// 12. 一致预期 EPS（东财机构盈利预测，替代同花顺）
// ============================================================
export async function fetchEpsForecast(code) {
  const market = marketOf(code);
  const data = await fetchEMDataCenter(
    'RPT_WEB_RESPREDICT',
    `(SECUCODE="${code}.${market}")`,
    { pageSize: 1 }
  );
  const r = data[0] || {};
  if (!Object.keys(r).length) return null;
  return {
    org_count: num(r.RATING_ORG_NUM),
    buy_count: num(r.RATING_BUY_NUM), add_count: num(r.RATING_ADD_NUM),
    neutral_count: num(r.RATING_NEUTRAL_NUM), reduce_count: num(r.RATING_REDUCE_NUM),
    sell_count: num(r.RATING_SALE_NUM),
    forecast: [
      { year: r.YEAR1, mark: r.YEAR_MARK1, eps: num(r.EPS1) },
      { year: r.YEAR2, mark: r.YEAR_MARK2, eps: num(r.EPS2) },
      { year: r.YEAR3, mark: r.YEAR_MARK3, eps: num(r.EPS3) },
      { year: r.YEAR4, mark: r.YEAR_MARK4, eps: num(r.EPS4) }
    ].filter(x => x.year)
  };
}

// ============================================================
// 13. 互动易问答（irm.cninfo，两步：查 orgId → 查问答）
// ============================================================
export async function fetchInvestorQA(code) {
  try {
    const r1 = await fetch('https://irm.cninfo.com.cn/newircs/index/queryKeyboardInfo', {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'keyWord=' + code
    });
    const d1 = await r1.json();
    const list = d1.data || [];
    if (!list.length) return [];
    const orgId = list[0].secid;
    const r2 = await fetch('https://irm.cninfo.com.cn/newircs/company/question?pageSize=10&pageNum=1&keyWord=&startDay=&endDay=&stockcode=' + code + '&orgId=' + orgId + '&_t=1', {
      method: 'POST',
      headers: { 'User-Agent': UA }
    });
    const d2 = await r2.json();
    const rows = d2.rows || [];
    // 按问题文本去重（irm 接口偶发返回重复记录）
    const seen = new Set();
    const out = [];
    for (const it of rows) {
      const q = str(it.mainContent);
      if (!q || seen.has(q)) continue;
      seen.add(q);
      out.push({
        company: str(it.companyShortName),
        question: q,
        answer: str(it.attachedContent),
        ask_time: it.pubDate ? new Date(it.pubDate).toISOString().slice(0, 10) : ''
      });
      if (out.length >= 10) break;
    }
    return out;
  } catch (e) {
    return [];
  }
}

// ============================================================
// 14. 限售解禁（历史 + 未来 90 天）
// ============================================================
export async function fetchLockup(code) {
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const map = r => ({
    date: str(r.FREE_DATE).substring(0, 10),
    type: str(r.FREE_SHARES_TYPE), shares: num(r.FREE_SHARES),
    able_shares: num(r.ABLE_FREE_SHARES), ratio: num(r.FREE_RATIO)
  });
  const history = (await fetchEMDataCenter('RPT_LIFT_STAGE', `(SECURITY_CODE="${code}")`, { sortColumns: 'FREE_DATE', sortTypes: '-1', pageSize: 5 })).map(map);
  const upcoming = (await fetchEMDataCenter('RPT_LIFT_STAGE', `(SECURITY_CODE="${code}")(FREE_DATE>='${today}')(FREE_DATE<='${end}')`, { sortColumns: 'FREE_DATE', sortTypes: '1', pageSize: 10 })).map(map);
  return { history, upcoming };
}

// ============================================================
// 15. 行业 PE/PB 中位数（东财行业板块成分股）
// ============================================================
export async function fetchIndustryValuation(code) {
  const info = await fetchEastmoneyInfo(code);
  const industry = info.industry; // 如 "白酒Ⅱ"
  if (!industry) return null;
  const boards = await fetchBoards(code);
  // 在板块归属中找与行业同名的板块（行业板块）
  const bk = boards.find(b => b.name === industry) || boards.find(b => b.name && b.name.replace(/[ⅠⅡⅢⅣ]/g, '') === industry.replace(/[ⅠⅡⅢⅣ]/g, ''));
  if (!bk || !bk.code) return null;
  const json = await fetchEMPush2(host =>
    `${host}/api/qt/clist/get?pn=1&pz=200&po=1&np=1&fltt=2&invt=2&fid=f9&fs=b:${bk.code}&fields=f2,f9,f23,f12,f14`
  );
  const diff = ((json && json.data) || {}).diff || [];
  const items = Array.isArray(diff) ? diff : Object.values(diff);
  const peList = items.map(it => num(it.f9)).filter(v => v !== null && v > 0).sort((a, b) => a - b);
  const pbList = items.map(it => num(it.f23)).filter(v => v !== null && v > 0).sort((a, b) => a - b);
  const median = arr => (arr.length ? (arr.length % 2 ? arr[(arr.length - 1) / 2] : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2) : null);
  return {
    industry, board_code: bk.code,
    stock_count: items.length,
    pe_median: median(peList), pb_median: median(pbList),
    pe_count: peList.length, pb_count: pbList.length
  };
}

// ============================================================
// 15b. 东财 F10 基本资料 — 行业（独立于 f127 的兜底源）
// f127 对停牌/次新等可能返回 '-'，F10 EM2016 字段稳定（如 "商贸零售-零售-百货"）
// ============================================================
export async function fetchF10Industry(code) {
  const url = 'https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_F10_BASIC_ORGINFO&columns=ALL&filter=(SECURITY_CODE%3D%22' + code + '%22)&pageNumber=1&pageSize=1&source=HSF10&client=PC';
  try {
    const d = await fetchJSON(url, { Referer: 'https://emweb.securities.eastmoney.com/' });
    const row = (d && d.result && d.result.data && d.result.data[0]) || null;
    const em = (row && row.EM2016) || '';
    // EM2016 形如 "商贸零售-零售-百货"，取一级（首段）
    return em ? String(em).split('-')[0] : '';
  } catch (e) {
    return '';
  }
}

// ============================================================
// 16. 历史估值分位（5 年复权 K 线 × 当前 PE/PB 近似）
// 源1：东财 push2his kline；源2：腾讯 web.ifzq kline（备用，push2his 在部分网络不可用）
// ============================================================
export async function fetchValuationPercentile(code, quote) {
  const market = code.startsWith('6') ? 1 : 0;
  const end = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const beg = String(parseInt(end.slice(0, 4)) - 5) + end.slice(4);

  // 源1：东财
  const json = await fetchEMPush2His(host =>
    `${host}/api/qt/stock/kline/get?secid=${market}.${code}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57&klt=101&fqt=1&beg=${beg.replace(/-/g, '')}&end=${end.replace(/-/g, '')}`
  );
  let prices = ((json && json.data && json.data.klines) || [])
    .map(k => parseFloat(k.split(',')[2])).filter(v => v > 0);

  // 源2：腾讯 K 线（东财失败时备用）
  if (prices.length < 50) {
    try {
      const prefix = code.startsWith('6') ? 'sh' : 'sz';
      const tk = await fetchJSON(
        `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${prefix}${code},day,${beg},${end},640,qfq`,
        {}, 12000
      );
      const tdata = (tk && tk.data && tk.data[prefix + code]) || {};
      const tkl = tdata.qfqday || tdata.day || [];
      prices = tkl.map(k => parseFloat(k[2])).filter(v => v > 0);
    } catch (e) { /* 备用源失败，放弃 */ }
  }

  if (prices.length < 50) return null;
  const curPrice = prices[prices.length - 1];

  const calc = (cur) => {
    if (!cur || cur <= 0) return null;
    const hist = prices.map(p => cur * p / curPrice);
    const s = [...hist].sort((a, b) => a - b);
    const below = s.filter(x => x < cur).length;
    const q = p => s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))];
    return {
      current: Math.round(cur * 100) / 100,
      percentile: Math.round(below / Math.max(s.length - 1, 1) * 1000) / 10,
      min: Math.round(s[0] * 100) / 100, max: Math.round(s[s.length - 1] * 100) / 100,
      p20: Math.round(q(0.2) * 100) / 100, p50: Math.round(q(0.5) * 100) / 100, p80: Math.round(q(0.8) * 100) / 100,
      n: s.length
    };
  };

  return {
    note: '近似：5年复权价格×当前估值，EPS恒定假设',
    period: '近5年',
    pe: calc(quote && quote.pe_ttm),
    pb: calc(quote && quote.pb)
  };
}

// ============================================================
// 17. 北向资金 — 市场级（hexin 沪/深股通当日净买入，亿元）
// ============================================================
export async function fetchNorthbound() {
  try {
    const d = await fetchJSON('https://data.hexin.cn/market/hsgtApi/method/dayChart/', {}, 12000);
    if (!d || !Array.isArray(d.time)) return null;
    const last = arr => (Array.isArray(arr) && arr.length ? arr[arr.length - 1] : null);
    // 合理性过滤：当日净买入量级应在 ±200 亿内（hexin sgt 字段偶发异常，如 379 亿不合理）
    const clean = v => (v === null || v === undefined || Math.abs(v) > 200 ? null : v);
    return {
      date: new Date().toISOString().slice(0, 10),
      hgt_net_yi: clean(num(last(d.hgt))),   // 沪股通当日净买入（亿元）
      sgt_net_yi: clean(num(last(d.sgt))),   // 深股通当日净买入（亿元，数据源偶发异常）
      level: 'market', note: '市场级（全市场外资情绪），个股级北向已停发'
    };
  } catch (e) {
    return null;
  }
}

// ============================================================
// 市场级快讯（东财 7x24 快讯；财联社 nodeapi 已下线 404，不再尝试）
// ============================================================
export async function fetchMarketFlash(limit = 8) {
  try {
    const d = await fetchJSON(
      `https://np-weblist.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&fastColumn=102&sortEnd=&pageSize=${limit}&req_trace=${Date.now()}`,
      { Referer: 'https://kuaixun.eastmoney.com/' }, 12000
    );
    const rows = (d && d.data && d.data.fastNewsList) || [];
    return rows.map(it => ({
      title: str(it.title),
      content: str(it.summary).slice(0, 200),
      time: str(it.showTime),
      source: '东财7x24'
    }));
  } catch (e) {
    return [];
  }
}

// ============================================================
// 同花顺当日涨停归因榜（人工题材标签，如"算力租赁+AI政务"）
// https 版可用（实测 2026-08-04，83 只）
// ============================================================
export async function fetchLimitUpBoard(limit = 20) {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const d = await fetchJSON(
      `https://zx.10jqka.com.cn/event/api/getharden/date/${today}/orderby/date/orderway/desc/charset/GBK/`,
      {}, 12000
    );
    const rows = (d && d.data) || [];
    return rows.slice(0, limit).map(r => ({
      code: str(r.code),
      name: str(r.name),
      change_pct: num(r.zhangfu),
      turnover_pct: num(r.huanshou),
      reason: str(r.reason)
    }));
  } catch (e) {
    return [];
  }
}

// ============================================================
// 主入口：抓取全部 → StockRecord（大表原始层）
// 分批并发（每批 ≤6）：一次性 20 并发会触发东财限流导致全量失败
// ============================================================
export async function fetchAllStockData(code) {
  const quote = await fetchTencentQuote(code).catch(() => null);
  const stockName = (quote && quote.name) || code;

  const [info, boards, concepts, flow, announcements] = await Promise.all([
    fetchEastmoneyInfo(code).catch(() => null),
    fetchBoards(code).catch(() => []),
    fetchConcepts(code).catch(() => []),
    fetchFundFlow(code).catch(() => null),
    fetchAnnouncements(code).catch(() => [])
  ]);
  await delay(200);

  const [news, financials, dividend, margin, block] = await Promise.all([
    fetchNews(code, stockName).catch(() => []),
    fetchFinancials(code).catch(() => null),
    fetchDividend(code).catch(() => []),
    fetchMarginTrading(code).catch(() => []),
    fetchBlockTrade(code).catch(() => [])
  ]);
  await delay(200);

  const [dragon, holder, forecast, qa, lockup] = await Promise.all([
    fetchDragonTiger(code).catch(() => []),
    fetchHolderNum(code).catch(() => []),
    fetchEpsForecast(code).catch(() => null),
    fetchInvestorQA(code).catch(() => []),
    fetchLockup(code).catch(() => null)
  ]);
  await delay(200);

  const [flowHistory, industryVal, valPct, northbound, marketFlash, limitUpBoard] = await Promise.all([
    fetchFundFlowHistory(code).catch(() => []),
    fetchIndustryValuation(code).catch(() => null),
    fetchValuationPercentile(code, quote).catch(() => null),
    fetchNorthbound().catch(() => null),
    fetchMarketFlash().catch(() => []),
    fetchLimitUpBoard().catch(() => [])
  ]);
  const f10Industry = await fetchF10Industry(code).catch(() => '');

  const market = marketOf(code);

  // ===== 大表清洗：字段决策器（多源印证） =====
  const isValid = (v) => v !== null && v !== undefined && v !== '' && v !== '-';
  const pickField = (cands) => { for (const c of cands) if (isValid(c)) return c; return null; };
  const anyField = (cands) => cands.some((c) => c === true);
  const boardIndustry = (boards || []).find((b) => b && b.name && !/板块|概念/.test(b.name));
  const cleaned = {
    name: pickField([info && info.name, quote && quote.name]),
    price: pickField([quote && quote.price, info && info.price]),
    mcap: pickField([info && info.mcap, quote && quote.mcap_yi]),
    industry: pickField([info && info.industry, boardIndustry && boardIndustry.name, industryVal && industryVal.industry, f10Industry]),
    suspended: anyField([quote && quote.suspended, info && info.suspended])
  };

  return {
    code,
    quote, info, boards, concepts, fund_flow: flow, fund_flow_history: flowHistory,
    announcements, news,
    financials, dividend, margin_trading: margin, block_trade: block,
    dragon_tiger: dragon, holder_num: holder, eps_forecast: forecast,
    investor_qa: qa, lockup, industry_valuation: industryVal,
    valuation_percentile: valPct, northbound,
    market_flash: marketFlash, limit_up_board: limitUpBoard,
    profile_url: `https://quote.eastmoney.com/${market.toLowerCase()}${code}.html`,
    cleaned,
    ts: new Date().toISOString()
  };
}
