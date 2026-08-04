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
        return json({ token, userId: 999 }, 200, origin);
      }
      const user = await env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ?').bind(email).first();
      if (!user) return json({ error: '用户名或密码错误' }, 401, origin);
      const [hash, salt] = user.password_hash.split(':');
      const check = await hashPassword(password, salt);
      if (check !== hash) return json({ error: '用户名或密码错误' }, 401, origin);
      const token = generateToken();
      await env.SESSIONS.put(token, String(user.id), { expirationTtl: SESSION_TTL });
      return json({ token, userId: user.id }, 200, origin);
    }

    if (path === '/api/me' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const user = await env.DB.prepare('SELECT id, email, created_at FROM users WHERE id = ?').bind(userId).first();
      return json(user, 200, origin);
    }

    if (path === '/api/settings' && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const settings = await env.DB.prepare(
        'SELECT id, label, base_url, api_key, model, is_active FROM llm_settings WHERE user_id = ? ORDER BY is_active DESC'
      ).bind(userId).all();
      return json(settings.results || [], 200, origin);
    }

    if (path === '/api/settings' && request.method === 'PUT') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { label, base_url, api_key, model } = await request.json();
      await env.DB.prepare('UPDATE llm_settings SET is_active = 0 WHERE user_id = ?').bind(userId).run();
      await env.DB.prepare(
        'INSERT INTO llm_settings (user_id, label, base_url, api_key, model, is_active) VALUES (?, ?, ?, ?, ?, 1)'
      ).bind(userId, label || '我的模型', base_url, api_key, model).run();
      return json({ ok: true }, 200, origin);
    }

    // 数据抓取：强制登录（无有效 token 一律 401，防止绕过登录页直接调用）
    if (path === '/api/fetch-data' && request.method === 'POST') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const { stockCode } = await request.json();
      if (!stockCode || !/^\d{6}$/.test(stockCode)) return json({ error: '股票代码格式错误（6位数字）' }, 400, origin);
      const data = await fetchAllStockData(stockCode);
      return json(data, 200, origin);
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

    // 报告历史：详情（校验归属，防止越权读他人报告）
    if (path.startsWith('/api/reports/') && request.method === 'GET') {
      const userId = await getUserId(request, env);
      if (!userId) return unauthorized(origin);
      const id = parseInt(path.split('/').pop());
      if (!id) return json({ error: '报告 ID 无效' }, 400, origin);
      const r = await env.DB.prepare(
        'SELECT id, code, stock_name, report_json, created_at FROM reports WHERE id = ? AND user_id = ?'
      ).bind(id, userId).first();
      if (!r) return json({ error: '报告不存在' }, 404, origin);
      return json(r, 200, origin);
    }

    return json({ error: 'Not found' }, 404, origin);
  }
};
