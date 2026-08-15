const API_BASE = 'https://api.stockrpt.dpdns.org';
const API = {
  token: localStorage.getItem('token'),

  async request(method, path, body) {
    const opt = { method, headers: { 'Content-Type': 'application/json' } };
    if (this.token) opt.headers['Authorization'] = 'Bearer ' + this.token;
    if (body) opt.body = JSON.stringify(body);
    const r = await fetch(API_BASE + path, opt);
    // 会话过期（401，非登录接口）：清登录态并回到登录页
    if (r.status === 401 && path !== '/api/login') {
      this.logout();
      if (typeof this.onUnauthorized === 'function') this.onUnauthorized();
    }
    // 先取文本再尝试 JSON.parse，避免非 JSON 响应（如 Cloudflare 错误页）直接抛 "Unexpected end of JSON input"
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!r.ok) throw new Error((data && data.error) || `请求失败 (HTTP ${r.status})`);
    return data;
  },

  register(email, password) { return this.request('POST', '/api/register', { email, password }); },
  login(email, password) {
    return this.request('POST', '/api/login', { email, password }).then(d => {
      if (!d || !d.token) throw new Error('登录失败：未返回 token');
      this.token = d.token; localStorage.setItem('token', d.token); return d;
    });
  },
  logout() { this.token = null; localStorage.removeItem('token'); },
  me() { return this.request('GET', '/api/me'); },

  getSettings() { return this.request('GET', '/api/settings'); },
  saveSettings(s) { return this.request('PUT', '/api/settings', s); },
  deleteSettings(id) { return this.request('DELETE', '/api/settings/' + id); },
  fetchModels(baseUrl, apiKey) { return this.request('POST', '/api/llm/models', { base_url: baseUrl, api_key: apiKey }); },
  searchStocks(q) { return this.request('GET', '/api/search?q=' + encodeURIComponent(q)); },

  fetchStockData(stockCode) { return this.request('POST', '/api/fetch-data', { stockCode }); },

  saveReport(report) { return this.request('POST', '/api/reports', report); },
  listReports() { return this.request('GET', '/api/reports'); },
  getReport(id) { return this.request('GET', '/api/reports/' + id); },

  // 超管
  adminUsers(page, active, sort) {
    return this.request('GET', '/api/admin/users?page=' + (page || 1) + '&active=' + (active || 'all') + '&sort=' + (sort || 'active'));
  },
  adminStats(window, sortBy, sortDir, minConf, page) {
    return this.request('GET', '/api/admin/stats?window=' + (window || '24h') + '&sortBy=' + (sortBy || 'cnt') + '&sortDir=' + (sortDir || 'desc') + '&minConf=' + (minConf || 0) + '&page=' + (page || 1));
  },
  adminHealth() { return this.request('GET', '/api/admin/health'); },

  isLoggedIn() { return !!this.token; }
};

// v3 (2026-08-03: 自定义域名 + 友好错误处理)