import { fetchAllStockData } from './fetchers.js';

// 允许的跨域来源（生产域名 + Pages 预览域名）
const ALLOWED_ORIGINS = [
  'https://stockrpt.dpdns.org',
  'https://stock-analysis-742.pages.dev'
];
// 会话有效期：24 小时（每天强制重新登录，更安全）
const SESSION_TTL = 86400;

async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password + salt),
    { name: 'PBKDF2' }, false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
    key, 256);
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function generateToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

// CORS 白名单：非白名单来源不返回 Access-Control-Allow-Origin，浏览器会拦截
function corsHeaders(origin) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : null;
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  };
  if (allow) h['Access-Control-Allow-Origin'] = allow;
  return h;
}

function json(data, status = 200, origin = '') {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) }
  });
}

function unauthorized(origin = '') {
  return json({ error: '未登录或登录已过期' }, 401, origin);
}

async function getUserId(request, env) {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  const userId = await env.SESSIONS.get(token);
  return userId ? parseInt(userId) : null;
}

// 数据源健康检查：单源 ping（6s 超时）
async function checkSource(name, url, extraHeaders = {}) {
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', ...extraHeaders },
      signal: ctrl.signal
    });
    clearTimeout(t);
    return { name, ok: r.ok, ms: Date.now() - t0, err: r.ok ? '' : 'HTTP ' + r.status };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t0, err: String(e.message).slice(0, 60) };
  }
}

// 7 个数据源代表端点
async function runHealthChecks() {
  const today = new Date().toISOString().slice(0, 10);
  return Promise.all([
    checkSource('腾讯行情', 'https://qt.gtimg.cn/q=sz000001'),
    checkSource('东财行情(delay)', 'https://push2delay.eastmoney.com/api/qt/stock/get?secid=0.000001&fields=f57,f58'),
    checkSource('东财数据中心', 'https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_F10_FINANCE_MAINFINADATA&columns=ALL&filter=(SECUCODE%3D%22000001.SZ%22)&pageNumber=1&pageSize=1&source=HSF10&client=PC'),
    checkSource('同花顺涨停', `https://zx.10jqka.com.cn/event/api/getharden/date/${today}/orderby/date/orderway/desc/charset/GBK/`),
    checkSource('新浪资金流', 'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?page=1&num=1&sort=opendate&asc=0&daima=sz000001'),
    checkSource('北向(hexin)', 'https://data.hexin.cn/market/hsgtApi/method/dayChart/'),
    checkSource('互动易(irm)', 'https://irm.cninfo.com.cn/')
  ]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(origin) });
    }

    if (path === '/api/register' && request.method === 'POST') {
      const { email, password } = await request.json();
      const username = (email || '').trim();
      if (!username || !password) return json({ error: '用户名和密码不能为空' }, 400, origin);
      if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
        return json({ error: '密码至少8位，且需同时包含字母和数字' }, 400, origin);
      }
      // 超管名保留：禁止注册与 env.ADMIN_USERNAME 相同的用户名
      if (env.ADMIN_USERNAME && username === env.ADMIN_USERNAME) {
        return json({ error: '该用户名已被保留，请换一个' }, 400, origin);
      }
      const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(username).first();
      if (existing) return json({ error: '该用户名已注册' }, 409, origin);
      const salt = generateToken().slice(0, 16);
      const hash = await hashPassword(password, salt);
      await env.DB.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').bind(username, hash + ':' + salt).run();
      return json({ ok: true }, 200, origin);
    }

    if (path === '/api/login' && request.method === 'POST') {
      const { email, password } = await request.json();
      // 超级 admin：用户名/密码从环境变量读取（未配置则 admin 登录不可用）
      const adminUser = env.ADMIN_USERNAME;
      const adminPass = env.ADMIN_PASSWORD;
      if (adminUser && adminPass && email === adminUser && password === adminPass) {
        // 保证 admin 行在 D1 里存在（self-healing），避免后续外键约束失败
        await env.DB.prepare(
          'INSERT OR IGNORE INTO users (id, email, password_hash) VALUES (?, ?, ?)'
        ).bind(999, email, 'admin-bypass').run();
        const token = generateToken();
        await env.SESSIONS.put(token, '999', { expirationTtl: SESSION_TTL });
        return json({ token, userId: 999, isAdmin: true, email }, 200, origin);
      }
      const user = await env.DB.prepare('SELECT id, email, password_hash FROM users WHERE email = ?').bind(email).first();
      if (!user) return json({ error: '用户名或密码错误' }, 401, origin);
      const [hash, salt] = user.password_hash.split(':');
      const check = await hashPassword(password, salt);
      if (check !== hash) return json({ error: '用户名或密码错误' }, 401, origin);
      const token = generateToken();
      await env.SESSIONS.put(token, String(user.id), { expirationTtl: SESSION_TTL });
      return json({ token, userId: user.id, isAdmin: false, email: user.email }, 200, origin);
    }

    if (path === '/api/me' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const user = await env.DB.prepare('SELECT id, email, created_at FROM users WHERE id = ?').bind(userId).first();
      if (!user) return unauthorized(origin);
      // 门禁权威标志：按 user_id 查 llm_settings，有记录即视为已配置（不依赖前端拉配置列表，避免网络抖动静默放行）
      const row = await env.DB.prepare('SELECT id FROM llm_settings WHERE user_id = ? LIMIT 1').bind(userId).first();
      return json({ ...user, isAdmin: userId === 999, llmConfigured: !!row }, 200, origin);
    }

    if (path === '/api/settings' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const settings = await env.DB.prepare(
        'SELECT id, label, base_url, api_key, model, is_active FROM llm_settings WHERE user_id = ? ORDER BY is_active DESC'
      ).bind(userId).all();
      return json(settings.results || [], 200, origin);
    }

    // 股票搜索（按名称/拼音/代码模糊搜索）：东财 suggest 接口，过滤只留 A 股
    if (path === '/api/search' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const q = (url.searchParams.get('q') || '').trim();
      if (q.length < 2) return json({ list: [] }, 200, origin);
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const r = await fetch(
          'https://searchapi.eastmoney.com/api/suggest/get?input=' + encodeURIComponent(q) +
          '&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=10',
          { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.eastmoney.com/' }, signal: ctrl.signal }
        );
        clearTimeout(t);
        if (!r.ok) return json({ error: '搜索服务暂不可用' }, 200, origin);
        const d = await r.json();
        const rows = (d && d.QuotationCodeTable && d.QuotationCodeTable.Data) || [];
        const list = rows
          .filter(x => x && x.Classify === 'AStock' && /^\d{6}$/.test(x.Code || '') && /^[沪深京]A$/.test(x.SecurityTypeName || ''))
          .slice(0, 10)
          .map(x => ({ code: x.Code, name: x.Name }));
        return json({ list }, 200, origin);
      } catch (e) {
        return json({ error: '搜索服务暂不可用' }, 200, origin);
      }
    }

    // 拉取模型列表（设置页"拉取模型"按钮）：用表单当前 base_url+key 代发 /models，不落库、用即弃
    if (path === '/api/llm/models' && request.method === 'POST') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { base_url, api_key } = await request.json();
      if (!base_url || !api_key) return json({ error: '请先填写 Base URL 和 API Key' }, 400, origin);
      const base = String(base_url).trim().replace(/\/+$/, '');
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const r = await fetch(base + '/models', {
          method: 'GET',
          headers: { 'Authorization': 'Bearer ' + String(api_key).trim(), 'Accept': 'application/json' },
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (r.status === 401 || r.status === 403) return json({ error: 'API Key 无效或权限不足（' + r.status + '）' }, 200, origin);
        if (!r.ok) return json({ error: '该服务商不支持自动拉取模型列表（HTTP ' + r.status + '），请按官网填写' }, 200, origin);
        const d = await r.json();
        const ids = Array.isArray(d && d.data)
          ? d.data.map(m => m && m.id).filter(Boolean).slice(0, 50)
          : [];
        if (!ids.length) return json({ error: '该服务商不支持自动拉取模型列表，请按官网填写' }, 200, origin);
        return json({ models: ids }, 200, origin);
      } catch (e) {
        return json({ error: '无法连接服务商：' + String(e.message).slice(0, 60) }, 200, origin);
      }
    }

    if (path === '/api/settings' && request.method === 'PUT') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { id, label, base_url, api_key, model } = await request.json();
      const sid = id ? parseInt(id, 10) : null;
      const sLabel = String(label || '我的模型').slice(0, 50);
      const sUrl = String(base_url || '').trim();
      const sKey = String(api_key || '').trim();
      const sModel = String(model || '').trim();
      if (!sUrl || !sModel) return json({ error: 'Base URL 和模型名不能为空' }, 400, origin);
      if (!sKey && !sid) return json({ error: 'API Key 不能为空' }, 400, origin);
      // 更新时 Key 留空 = 保留原值（对齐金鳞池）
      let finalKey = sKey;
      if (sid && !sKey) {
        const old = await env.DB.prepare('SELECT api_key FROM llm_settings WHERE id = ? AND user_id = ?').bind(sid, userId).first();
        if (!old) return json({ error: '配置不存在' }, 400, origin);
        finalKey = old.api_key;
      }
      await env.DB.prepare('UPDATE llm_settings SET is_active = 0 WHERE user_id = ?').bind(userId).run();
      if (sid) {
        await env.DB.prepare('UPDATE llm_settings SET label=?, base_url=?, api_key=?, model=?, is_active=1 WHERE id=? AND user_id=?')
          .bind(sLabel, sUrl, finalKey, sModel, sid, userId).run();
      } else {
        await env.DB.prepare('INSERT INTO llm_settings (user_id, label, base_url, api_key, model, is_active) VALUES (?, ?, ?, ?, ?, 1)')
          .bind(userId, sLabel, sUrl, finalKey, sModel).run();
      }
      return json({ ok: true }, 200, origin);
    }

    // 删除一条 LLM 配置（对齐金鳞池 DELETE /api/llm/settings/:id）
    if (path.startsWith('/api/settings/') && request.method === 'DELETE') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const sid = parseInt(path.split('/').pop(), 10);
      await env.DB.prepare('DELETE FROM llm_settings WHERE id = ? AND user_id = ?').bind(sid, userId).run();
      return json({ ok: true }, 200, origin);
    }

    // 数据抓取：强制登录（无有效 token 一律 401，防止绕过登录页直接调用）
    if (path === '/api/fetch-data' && request.method === 'POST') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { stockCode } = await request.json();
      if (!stockCode || !/^\d{6}$/.test(stockCode)) return json({ error: '股票代码格式错误（6位数字）' }, 400, origin);
      const data = await fetchAllStockData(stockCode);
      // 记查询日志（热门股票统计用；失败不影响主流程）
      const name = (data.quote && data.quote.name) || (data.info && data.info.name) || stockCode;
      await env.DB.prepare('INSERT INTO query_logs (code, stock_name) VALUES (?, ?)')
        .bind(stockCode, name).run().catch(() => {});
      return json(data, 200, origin);
    }

    // ================= 超管 API（userId === 999 判定） =================
    // 用户列表（只读：用户名/注册时间/最近活跃；支持分页 page + 活跃筛选 active + 排序 sort）
    if (path === '/api/admin/users' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId || userId !== 999) return unauthorized(origin);
      const adminUser = env.ADMIN_USERNAME || '';
      const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1);
      const active = url.searchParams.get('active') || 'all';
      const sort = url.searchParams.get('sort') || 'active';
      const size = 10;
      const having = {
        'all': '',
        '24h': "HAVING MAX(r.created_at) >= datetime('now', '-24 hours')",
        '7d': "HAVING MAX(r.created_at) >= datetime('now', '-7 days')",
        '30d': "HAVING MAX(r.created_at) >= datetime('now', '-30 days')",
        'never': 'HAVING MAX(r.created_at) IS NULL'
      }[active] || '';
      const order = sort === 'reg' ? 'ORDER BY u.id ASC' : sort === 'report' ? 'ORDER BY total_reports DESC' : 'ORDER BY last_active DESC';
      const base = `FROM users u LEFT JOIN reports r ON r.user_id = u.id GROUP BY u.id ${having}`;
      // count 查询：外层包子查询（COUNT(*) 不能与 GROUP BY 直接混用，否则每组返回 c=1 导致 total 恒为 1）
      const totalRow = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM (SELECT u.id ${base}) t`
      ).first();
      const list = await env.DB.prepare(
        `SELECT u.id, u.email, u.created_at, MAX(r.created_at) AS last_active, u.total_reports,
                CASE WHEN u.email = ? THEN 1 ELSE 0 END AS is_admin
         ${base} ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`
      ).bind(adminUser).all();
      return json({ total: (totalRow && totalRow.c) || 0, list: list.results || [] }, 200, origin);
    }

    // 热门股票统计（时间窗口 active：24h/7d/14d/30d；按"已完成报告"统计 reports 表）
    // sortBy: cnt(报告数)/conf(置信度)/time(最后报告时间)；sortDir: desc/asc；minConf: 最低置信度过滤(0/50/70/80)
    if (path === '/api/admin/stats' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId || userId !== 999) return unauthorized(origin);
      const w = url.searchParams.get('window') || '24h';
      const days = { '24h': '-24 hours', '7d': '-7 days', '14d': '-14 days', '30d': '-30 days' }[w] || '-24 hours';
      const sortBy = url.searchParams.get('sortBy') || 'cnt';
      const sortDir = url.searchParams.get('sortDir') === 'asc' ? 'ASC' : 'DESC';
      const minConf = parseInt(url.searchParams.get('minConf')) || 0;
      const orderMap = {
        cnt: 'cnt',
        conf: 'last_conf',
        time: 'last_active'
      };
      const orderCol = orderMap[sortBy] || 'cnt';
      const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1);
      const size = 10;
      // CTE + 窗口函数：每组（股票）按 id DESC 标记最新一条，取 last_report_id/last_conf/last_active
      const baseSql = `WITH w AS (
           SELECT id, code, stock_name, report_json, created_at,
                  ROW_NUMBER() OVER (PARTITION BY code ORDER BY id DESC) AS rn
           FROM reports WHERE created_at >= datetime('now', ?)
         ),
         g AS (
           SELECT code, stock_name, COUNT(*) AS cnt,
                  MAX(CASE WHEN rn = 1 THEN id END) AS last_report_id,
                  MAX(CASE WHEN rn = 1 THEN CAST(JSON_EXTRACT(report_json, '$.summary.conf') AS INTEGER) END) AS last_conf,
                  MAX(CASE WHEN rn = 1 THEN created_at END) AS last_active
           FROM w
           GROUP BY code, stock_name
           HAVING MAX(CASE WHEN rn = 1 THEN CAST(JSON_EXTRACT(report_json, '$.summary.conf') AS INTEGER) END) IS NULL
               OR MAX(CASE WHEN rn = 1 THEN CAST(JSON_EXTRACT(report_json, '$.summary.conf') AS INTEGER) END) >= ?
         )`;
      const totalRow = await env.DB.prepare(`${baseSql} SELECT COUNT(*) AS c FROM g`).bind(days, minConf).first();
      const rows = await env.DB.prepare(
        `${baseSql} SELECT code, stock_name, cnt, last_report_id, last_conf, last_active
         FROM g ORDER BY ${orderCol} ${sortDir} LIMIT ${size} OFFSET ${(page - 1) * size}`
      ).bind(days, minConf).all();
      return json({ total: (totalRow && totalRow.c) || 0, list: rows.results || [] }, 200, origin);
    }

    // 数据源健康检查（7 个源 ping 连通性）
    if (path === '/api/admin/health' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId || userId !== 999) return unauthorized(origin);
      return json(await runHealthChecks(), 200, origin);
    }

    // 报告历史：保存（每用户 FIFO 仅保留最新 10 条）
    if (path === '/api/reports' && request.method === 'POST') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { code, stock_name, report_json } = await request.json();
      if (!code || !stock_name || !report_json) return json({ error: '参数不完整' }, 400, origin);
      if (typeof report_json !== 'string' || report_json.length > 300000) return json({ error: '报告数据过大' }, 400, origin);
      await env.DB.prepare(
        'INSERT INTO reports (user_id, code, stock_name, report_json) VALUES (?, ?, ?, ?)'
      ).bind(userId, code, stock_name, report_json).run();
      // 累计报告计数器 +1（超管用户列表"累计报告数"）
      await env.DB.prepare('UPDATE users SET total_reports = total_reports + 1 WHERE id = ?').bind(userId).run();
      // FIFO：删除该用户超出最新 10 条的旧记录
      await env.DB.prepare(
        `DELETE FROM reports WHERE user_id = ? AND id NOT IN (
          SELECT id FROM reports WHERE user_id = ? ORDER BY id DESC LIMIT 10
        )`
      ).bind(userId, userId).run();
      return json({ ok: true }, 200, origin);
    }

    // 报告历史：列表（只列元信息，不含全文）
    if (path === '/api/reports' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const list = await env.DB.prepare(
        'SELECT id, code, stock_name, created_at FROM reports WHERE user_id = ? ORDER BY id DESC LIMIT 10'
      ).bind(userId).all();
      return json(list.results || [], 200, origin);
    }

    // 报告历史：详情（校验归属；超管 userId===999 可看任意用户报告）
    if (path.startsWith('/api/reports/') && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const id = parseInt(path.split('/').pop());
      if (!id) return json({ error: '报告 ID 无效' }, 400, origin);
      const sql = 'SELECT id, code, stock_name, report_json, created_at FROM reports WHERE id = ?'
        + (userId === 999 ? '' : ' AND user_id = ?');
      const r = await env.DB.prepare(sql).bind(...(userId === 999 ? [id] : [id, userId])).first();
      if (!r) return json({ error: '报告不存在' }, 404, origin);
      return json(r, 200, origin);
    }

    return json({ error: 'Not found' }, 404, origin);
  }
};
