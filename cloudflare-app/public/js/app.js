// Lucide 风格内联图标（MIT，16px stroke 线框，商务简洁）
const TAB_ICONS = {
  summary: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15l3-3"/><path d="M5.5 15a7 7 0 0 1 13 0"/><path d="M4 19h16"/></svg>',
  fundamental: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l2 6a5 5 0 0 0 10 0l2-6"/></svg>',
  market: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-6 4 3 7-9"/><path d="M3 21h18"/></svg>',
  news: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10"/><path d="M7 13h6"/><path d="M7 17h10"/></svg>',
  decision: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M16 5a3 3 0 0 1 0 6"/><path d="M18 15c2 0 4 1 4 4"/></svg>',
  risk: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/></svg>'
};

function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  const page = document.getElementById('page-' + name);
  if (page) page.style.display = 'block';
  document.querySelectorAll('.nav-links a').forEach(a => a.classList.remove('active'));
  const link = document.querySelector(`.nav-links a[data-page="${name}"]`);
  if (link) link.classList.add('active');
  // 登录/注册页隐藏顶部导航（避免品牌/按钮重复），其他页面恢复
  document.body.classList.toggle('no-nav', name === 'login' || name === 'register');
}

function renderNav() {
  const nav = document.getElementById('nav-links');
  const quick = document.getElementById('quick-links');
  if (API.isLoggedIn()) {
    const isAdmin = localStorage.getItem('isAdmin') === '1';
    const username = localStorage.getItem('username') || '';
    nav.innerHTML = `
      ${isAdmin ? '<a data-page="analysis" onclick="showAnalysis()">主页</a>' : ''}
      ${isAdmin ? '<a data-page="admin" onclick="showAdmin()">管理</a>' : ''}
      <span class="nav-user"><span class="nav-email">${username}</span>${isAdmin ? '<span class="nav-admin"> · 超管</span>' : ''}</span>
      <a class="nav-logout" onclick="tryLogout()">退出</a>
    `;
    // 右上角垂直入口：设置 / 历史报告
    quick.innerHTML = `
      <a onclick="showSettingsModal()">⚙ 设置</a>
      <a onclick="showHistoryModal()">🕘 历史报告</a>
    `;
    quick.style.display = 'flex';
  } else {
    nav.innerHTML = `
      <a data-page="login" onclick="renderLogin();showPage('login')">登录</a>
      <a data-page="register" onclick="renderLogin();showPage('login');showReg()">注册</a>
    `;
    quick.innerHTML = '';
    quick.style.display = 'none';
  }
}

// Enter 提交登录/注册（对齐金鳞池：密码框回车触发对应操作；事件委托避免 SPA 重复渲染重复绑定）
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t && t.id === 'login-pwd') { e.preventDefault(); handleLogin(); }
  else if (t && t.id === 'reg-pwd') { e.preventDefault(); handleRegister(); }
});

// === 登录页（品牌区 + 登录/注册同卡切换） ===
function renderLogin() {
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-login" style="max-width:400px;width:100%;margin:0 auto">
      <div class="brand-mark">
        <div class="brand-name">观澜阁</div>
        <div class="brand-tagline">静水流深 · 观澜知势</div>
        <div class="brand-badge">「水」· 智能体单股分析报告</div>
      </div>
      <div class="card">
        <div id="view-login">
          <h2>登录</h2>
          <div id="login-error"></div>
          <label>用户名</label><input type="text" id="login-email" placeholder="用户名（任意文本）" maxlength="32" autocomplete="username">
          <label>密码</label><input type="password" id="login-pwd" placeholder="密码" autocomplete="current-password">
          <button class="btn btn-primary" onclick="handleLogin()" style="width:100%">登录</button>
          <p style="margin-top:12px;font-size:13px;color:#64748b;text-align:center">
            没有账号？<a href="#" onclick="showReg()">注册</a></p>
        </div>
        <div id="view-reg" style="display:none">
          <h2>注册</h2>
          <div id="reg-error"></div>
          <label>用户名</label><input type="text" id="reg-email" placeholder="用户名（任意文本）" maxlength="32" autocomplete="username">
          <label>密码</label><input type="password" id="reg-pwd" placeholder="至少8位，含字母和数字" autocomplete="new-password">
          <button class="btn btn-primary" onclick="handleRegister()" style="width:100%">注册</button>
          <p style="margin-top:12px;font-size:13px;color:#64748b;text-align:center">
            已有账号？<a href="#" onclick="showLogin()">登录</a></p>
        </div>
      </div>
    </div>
  `;
}

function showReg() {
  document.getElementById('view-login').style.display = 'none';
  document.getElementById('view-reg').style.display = 'block';
}
function showLogin() {
  document.getElementById('view-reg').style.display = 'none';
  document.getElementById('view-login').style.display = 'block';
}

async function handleLogin() {
  const email = document.getElementById('login-email').value;
  const pwd = document.getElementById('login-pwd').value;
  try {
    const loginRes = await API.login(email, pwd);
    localStorage.setItem('isAdmin', loginRes && loginRes.isAdmin ? '1' : '0');
    localStorage.setItem('username', (loginRes && loginRes.email) || email);
    renderNav();
    // 门禁：/api/me 返回 llmConfigured 作为唯一权威标志（不用 getSettings 判断，避免网络抖动静默放行）
    try {
      const me = await API.me();
      if (!me || !me.llmConfigured) {
        // 未配置 LLM：强制弹窗（不渲染主页），保存成功后才进入
        await showSettingsModal({ required: true, onSuccess: () => showAnalysis() });
        const err = document.getElementById('settings-error');
        if (err) err.innerHTML =
          `<div class="alert alert-info">首次使用，请先配置你的 LLM 连接，配置好才能生成报告</div>`;
        return;
      }
    } catch (e) {
      // me 请求失败（网络抖动等）：宁可不放行——强制弹窗要求配置（保存成功后才进主页）
      await showSettingsModal({ required: true, onSuccess: () => showAnalysis() });
      const err = document.getElementById('settings-error');
      if (err) err.innerHTML =
        `<div class="alert alert-info">请先配置你的 LLM 连接，配置好才能生成报告</div>`;
      return;
    }
    showAnalysis();
  } catch (e) {
    document.getElementById('login-error').innerHTML =
      `<div class="alert alert-error">${e.message}</div>`;
  }
}

async function handleRegister() {
  const email = document.getElementById('reg-email').value.trim();
  const pwd = document.getElementById('reg-pwd').value;
  // 前端密码复杂度校验（与后端一致，快速反馈）
  if (!email) {
    document.getElementById('reg-error').innerHTML = `<div class="alert alert-error">用户名不能为空</div>`;
    return;
  }
  if (pwd.length < 8 || !/[a-zA-Z]/.test(pwd) || !/\d/.test(pwd)) {
    document.getElementById('reg-error').innerHTML = `<div class="alert alert-error">密码至少8位，且需同时包含字母和数字</div>`;
    return;
  }
  try {
    await API.register(email, pwd);
    document.getElementById('reg-error').innerHTML =
      `<div class="alert alert-success">注册成功，请登录</div>`;
    setTimeout(() => { showLogin(); }, 1200);
  } catch (e) {
    document.getElementById('reg-error').innerHTML =
      `<div class="alert alert-error">${e.message}</div>`;
  }
}

// === 分析页（谷歌式极简主页） ===
function showAnalysis() {
  showPage('analysis');
  if (document.getElementById('page-analysis')) return;
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-analysis">
      <div class="home-wrap">
        <div class="home-brand">
          <div class="home-name">观澜阁</div>
          <div class="home-tagline">静水流深 · 观澜知势</div>
        </div>
        <div class="home-search-row">
          <div class="home-search">
            <input type="text" id="stock-code" placeholder="输入 6 位代码，或股票名称 / 拼音" oninput="onStockInput(this)" onkeydown="onStockKeydown(event)" autocomplete="off">
            <div id="stock-suggest"></div>
          </div>
          <button class="btn btn-primary" id="btn-analyze" onclick="startAnalysis()">开始分析</button>
        </div>
        <div id="home-stage">
          <div id="stage-badge" class="home-badge">「水」· 智能体单股分析报告</div>
          <div id="progress-area" class="no-print" style="display:none">
            <div class="progress-track"><div class="progress-fill" id="progress-fill" style="width:0%"></div></div>
            <div class="progress-text" id="progress-text">准备中...</div>
          </div>
        </div>
        <div id="report-area"></div>
      </div>
    </div>
  `;
}

// 历史报告弹窗（第二批实现，先占位提示）
// 历史报告弹窗（列表 → 点项新窗口打开）
async function showHistoryModal() {
  if (window._analyzing) { alert('⏳ 分析进行中，请等待报告生成完成后再查看历史'); return; }
  let list = [];
  try { list = await API.listReports() || []; } catch (e) {}
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'history-modal';
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:480px">
      <div class="modal-head"><h2>历史报告（最近 10 份）</h2><span class="modal-close" onclick="closeHistoryModal()">✕</span></div>
      ${list.length ? list.map(r => `
        <div class="hist-item" onclick="openHistoryReport(${r.id})">
          <span><b>${r.code}</b> ${r.stock_name}</span>
          <span style="color:#94a3b8;font-size:12px">${formatBeijingTime(r.created_at)}</span>
        </div>`).join('')
        : '<p style="color:#64748b;text-align:center;padding:20px 0">暂无历史报告</p>'}
    </div>
  `;
  overlay.addEventListener('click', e => { if (e.target === overlay) closeHistoryModal(); });
  document.body.appendChild(overlay);
}
function closeHistoryModal() { const m = document.getElementById('history-modal'); if (m) m.remove(); }
async function openHistoryReport(id) {
  closeHistoryModal();
  try {
    const r = await API.getReport(id);
    const saved = JSON.parse(r.report_json || '{}');
    if (!saved.data || !saved.results) throw new Error('报告数据损坏');
    window._viewingHistory = true;
    openReportWindow(saved.data, saved.results);
    window._viewingHistory = false;
  } catch (e) { alert('打开报告失败：' + e.message); }
}

// === 股票搜索建议（名称/拼音模糊搜索） ===
let _searchTimer = null, _searchIdx = -1;

function onStockInput(el) {
  const v = el.value.trim();
  const box = document.getElementById('stock-suggest');
  // 纯 6 位数字：直接分析路径，不搜索
  if (/^\d{6}$/.test(v) || v.length < 2) { box.style.display = 'none'; return; }
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(async () => {
    try {
      const res = await API.searchStocks(v);
      const list = (res && res.list) || [];
      if (!list.length) { box.style.display = 'none'; return; }
      _searchIdx = -1;
      box.innerHTML = list.map((s, i) =>
        `<div class="suggest-item" data-idx="${i}" data-code="${s.code}" data-name="${s.name}"
             style="padding:8px 12px;font-size:13px;cursor:pointer;display:flex;justify-content:space-between"
             onmouseenter="hoverSuggest(${i})" onmousedown="event.preventDefault();pickSuggest(${i})">
          <span>${s.name}</span><span style="color:#94a3b8">${s.code}</span>
        </div>`).join('');
      box.style.display = 'block';
    } catch (e) { box.style.display = 'none'; }
  }, 300);
}

function onStockKeydown(e) {
  const box = document.getElementById('stock-suggest');
  if (box.style.display === 'none') return;
  const items = box.querySelectorAll('.suggest-item');
  if (!items.length) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); _searchIdx = Math.min(_searchIdx + 1, items.length - 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); _searchIdx = Math.max(_searchIdx - 1, 0); }
  else if (e.key === 'Enter') { e.preventDefault(); if (_searchIdx >= 0) { pickSuggest(_searchIdx); return; } }
  else return;
  items.forEach((it, i) => {
    it.style.background = i === _searchIdx ? '#e6f1fb' : '';
  });
}

function hoverSuggest(i) { _searchIdx = i; }
function pickSuggest(i) {
  const item = document.querySelectorAll('.suggest-item')[i];
  if (!item) return;
  document.getElementById('stock-code').value = item.dataset.code;
  document.getElementById('stock-suggest').style.display = 'none';
  _searchIdx = -1;
}
// 点击页面其他区域关闭下拉
document.addEventListener('click', (e) => {
  if (!e.target.closest('#stock-suggest') && !e.target.closest('#stock-code')) {
    const box = document.getElementById('stock-suggest');
    if (box) box.style.display = 'none';
  }
});

async function startAnalysis() {
  const code = document.getElementById('stock-code').value.trim();
  if (!/^\d{6}$/.test(code)) { alert('请输入6位股票代码'); return; }
  window._viewingHistory = false; // 新分析：允许自动保存
  window._analyzing = true;       // 分析中：锁死导航（防切页破坏进度 DOM 导致中断）

  // 导航锁：视觉禁用（pointer-events + 半透明）
  const nav = document.getElementById('nav-links');
  if (nav) nav.classList.add('locked');

  document.getElementById('btn-analyze').disabled = true;
  const exportBtn0 = document.getElementById('btn-export');
  if (exportBtn0) exportBtn0.disabled = true;
  // 徽章让位于进度条
  const badge = document.getElementById('stage-badge');
  if (badge) badge.style.display = 'none';
  document.getElementById('progress-area').style.display = 'block';
  document.getElementById('progress-text').textContent = '准备中...';
  document.getElementById('progress-fill').style.width = '0%';
  document.getElementById('report-area').innerHTML = '';

  try {
    // 0. 获取LLM设置
    const settings = await API.getSettings();
    const active = (settings || []).find(s => s.is_active) || (settings || [])[0];
    if (!active) {
      document.getElementById('progress-area').style.display = 'none';
      alert('请先在设置中配置LLM');
      showSettingsModal();
      return;
    }

    // 1. 抓取数据
    document.getElementById('progress-text').textContent = '📡 抓取数据...';
    document.getElementById('progress-fill').style.width = '5%';
    const stockData = await API.fetchStockData(code);

    // 2. 13轮LLM分析
    const engine = new AnalysisEngine(stockData, {
      base_url: active.base_url.replace(/\/+$/, ''),
      api_key: active.api_key,
      model: active.model
    }, (step, name) => {
      // 映射到 10%~100%：step0→10%、step12→92%、step13→100%，避免从抓数据的 5% 回退
      const pct = 10 + Math.round((step / 13) * 90);
      document.getElementById('progress-fill').style.width = pct + '%';
      document.getElementById('progress-text').textContent = `${name} (${step}/13)`;
    });

    const results = await engine.run();
    // 报告弹出新窗口后：主页回到初始（徽章恢复 + 进度隐藏 + 报告区清空）
    openReportWindow(stockData, results);
    const ra = document.getElementById('report-area');
    if (ra) ra.innerHTML = '';
    const badge = document.getElementById('stage-badge');
    if (badge) badge.style.display = '';
    const prog = document.getElementById('progress-area');
    if (prog) prog.style.display = 'none';
  } catch (e) {
    document.getElementById('progress-area').innerHTML +=
      `<div class="alert alert-error">❌ ${String(e.message).replace(/\n/g, '<br>')}</div>`;
  } finally {
    // 分析结束（成功/失败/未配置）：解锁导航
    window._analyzing = false;
    if (nav) nav.classList.remove('locked');
    document.getElementById('btn-analyze').disabled = false;
  }
}

function exportPDF() {
  const name = window._lastStockName || 'report';
  const code = window._lastStockCode || '';
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const oldTitle = document.title;
  // Chrome 另存为 PDF 的默认文件名取自 document.title
  document.title = `${date}_${name}${code ? '(' + code + ')' : ''}_分析报告`;
  window.print();
  // 打印对话框关闭后恢复原标题
  setTimeout(() => { document.title = oldTitle; }, 2000);
}

// UTC → 北京时间格式（YYYY-MM-DD HH:MM）—— D1 datetime('now') 默认存 UTC
function formatBeijingTime(utcStr) {
  if (!utcStr) return '';
  const m = String(utcStr).replace('T', ' ').match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::\d{2})?/);
  if (!m) return String(utcStr).slice(0, 16);
  let Y = +m[1], Mo = +m[2], D = +m[3], h = +m[4], mi = +m[5];
  h += 8; // 北京 = UTC + 8
  if (h >= 24) { h -= 24; D += 1; }
  const dim = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (Mo === 2 && ((Y % 4 === 0 && Y % 100 !== 0) || Y % 400 === 0)) dim[1] = 29;
  if (D > dim[Mo - 1]) { D = 1; Mo += 1; if (Mo > 12) { Mo = 1; Y += 1; } }
  return Y + '-' + String(Mo).padStart(2, '0') + '-' + String(D).padStart(2, '0') + ' ' + String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}

// markdown 渲染辅助（marked 已全局引入）
function md(text) {
  if (!text) return '';
  try {
    return marked.parse(String(text));
  } catch (e) {
    return String(text).replace(/[#*`]/g, '');
  }
}

// 纯文本解析综合结论（保存历史用，不操作 DOM）
function parseSummaryText(text) {
  const out = { verdict: '', conf: '', logic: [], risks: [], pos: '' };
  if (!text) return out;
  const strip = s => String(s).replace(/[*#>~`]+/g, '').replace(/\s+/g, ' ').trim();
  let section = '';
  String(text).split('\n').filter(Boolean).forEach(line => {
    const clean = strip(line);
    if (/仓位|止损|持仓|建议仓位|建议止损/.test(clean)) { out.pos = clean; return; }
    // 同行提取：'建议: 卖出 | 置信度: 78%' 同时解析 verdict 和 conf（不 return 截断）
    const vm = clean.match(/(?:操作)?建议\s*[:：]\s*([^|\n]+)/);
    if (vm && vm[1].trim() && !out.verdict) { out.verdict = vm[1].trim(); }
    const cm = clean.match(/(?:信心指数|置信度|把握度)\s*[:：]?\s*(\d+)/);
    if (cm && !out.conf) { out.conf = cm[1] + '%'; }
    if (vm || cm) return;
    if (/核心逻辑|主要逻辑/.test(clean)) { section = 'logic'; return; }
    if (/核心风险|主要风险/.test(clean)) { section = 'risks'; return; }
    if (section === 'logic' && clean) out.logic.push(clean);
    if (section === 'risks' && clean) out.risks.push(clean);
  });
  return out;
}

function openReportWindow(data, results) {
  const q = data.quote || {};
  const info = data.info || {};
  const cl = data.cleaned || {};   // 大表清洗输出（多源印证后的权威值）
  const stockName = cl.name || info.name || q.name || data.code || '--';
  const summary = results.summary || '';
  const uzi = results.uzi || null;
  const panel = uzi && uzi.investor_panel;
  const trap = uzi && uzi.trap_signals;
  const changePct = parseFloat(q.change_pct) || 0;
  const suspended = !!cl.suspended;

  const win = window.open('', '_blank');
  if (!win) { alert('浏览器拦截了新窗口，请允许本网站的弹窗后重试'); return; }

  const REPORT_CSS = `
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#f5f7fa; color:#1a2332; padding:24px; }
.r-wrap { max-width:860px; margin:0 auto; }
.disclaimer-card { background:#FEF3C7; border:1px solid #F59E0B; border-radius:12px; padding:16px 20px; font-size:13px; color:#92400E; line-height:1.7; margin-bottom:16px; }
.summary-card { background:#185FA5; border-radius:12px; padding:28px 32px; color:#fff; box-shadow:0 4px 16px rgba(24,95,165,.15); margin-bottom:16px; }
.sc-top { display:flex; justify-content:space-between; align-items:flex-start; gap:20px; }
.sc-left { flex:1; min-width:0; }
.sc-name { font-size:24px; font-weight:700; }
.sc-code { font-size:14px; opacity:.75; font-weight:400; margin-left:8px; }
.sc-price { margin-top:14px; display:flex; align-items:baseline; gap:8px; font-size:14px; opacity:.85; }
.sc-price b { font-size:28px; font-weight:700; }
.badge-suspend { display:inline-block; background:rgba(255,255,255,.18); border:1px solid rgba(255,255,255,.45); color:#fff; font-size:12px; padding:1px 10px; border-radius:999px; margin-left:8px; vertical-align:middle; }
.up { color:#FCA5A5; font-weight:600; font-size:15px; }
.down { color:#86EFAC; font-weight:600; font-size:15px; }
.sc-right { display:flex; flex-direction:column; align-items:flex-end; gap:10px; flex-shrink:0; }
.sc-brand { font-family:'Noto Serif SC','Songti SC',SimSun,serif; font-size:15px; color:rgba(255,255,255,.85); letter-spacing:3px; }
.btn-export { height:36px; padding:0 16px; border:1px solid rgba(255,255,255,.4); border-radius:8px; background:rgba(255,255,255,.15); color:#fff; font-size:13px; cursor:pointer; }
.btn-export:hover { background:rgba(255,255,255,.28); }
.sc-verdict { margin-top:20px; display:flex; align-items:baseline; gap:12px; }
.verdict-buy { font-size:24px; font-weight:700; color:#FCA5A5; }
.verdict-hold { font-size:24px; font-weight:700; color:#fff; }
.verdict-sell { font-size:24px; font-weight:700; color:#86EFAC; }
.sc-conf { font-size:13px; opacity:.85; }
.sc-body { margin-top:14px; font-size:13px; opacity:.9; line-height:1.7; }
.sc-body b { opacity:1; font-weight:600; }
.sc-body ul { margin:4px 0 0; padding-left:16px; }
.sc-body li { margin:3px 0; }
.sc-body li::marker { color:rgba(255,255,255,.55); }
.metrics { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin-bottom:16px; }
.card { background:#fff; border-radius:12px; border:1px solid #E8ECF1; padding:20px 24px; margin-bottom:16px; }
.card h3 { font-size:14px; margin:14px 0 8px; color:#2d3748; }
.metric-card { background:#fff; border:1px solid #E8ECF1; border-radius:10px; padding:14px 16px; text-align:center; }
.metric-label { font-size:12px; color:#64748b; margin-bottom:4px; }
.metric-value { font-size:20px; font-weight:600; }
.report-layout { display:flex; gap:16px; align-items:flex-start; }
.report-sidebar { width:170px; flex-shrink:0; background:#fff; border:1px solid #E8ECF1; border-radius:10px; padding:8px; position:sticky; top:16px; }
.side-item { display:flex; align-items:center; gap:10px; padding:12px 14px; border-radius:8px; font-size:15px; cursor:pointer; color:#4a5568; }
.side-item svg { width:18px; height:18px; flex-shrink:0; }
.side-item.active { background:#185fa5; color:#fff; }
.report-content { flex:1; min-width:0; }
.tab-content { display:none; }
.tab-content.active { display:block; }
.row { display:flex; gap:12px; }
.row > .metric-card { flex:1; }
.md { line-height:1.8; font-size:14px; }
.md p { margin:8px 0; }
.md ul { padding-left:24px; margin:8px 0; }
.md li { margin:4px 0; }
.md strong { color:#1a2332; font-weight:600; }
.md li { margin:4px 0; }
.md strong { color:#1a2332; font-weight:600; }
.data-source { text-align:center; font-size:12px; color:#94a3b8; margin-top:20px; }
.print-footer { display:none; }
@media (max-width: 640px) { body { padding:12px; } .sc-top { flex-direction:column; } .report-layout { flex-direction:column; } .report-sidebar { width:100%; position:static; display:flex; flex-wrap:wrap; gap:4px; } .side-item { padding:8px 12px; font-size:14px; } .metrics { grid-template-columns:repeat(2,1fr); } }
@media print {
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { padding:0; background:#fff; color:#000; }
  .r-wrap { max-width:100%; }
  .disclaimer-card { border-radius:0; background:#fdf6e3 !important; color:#4a4a4a !important; border:1px solid #e5d9a8; }
  .summary-card { background:#fff !important; color:#000 !important; border:2px solid #185fa5; border-radius:8px; page-break-inside:avoid; }
  .summary-card .sc-brand, .summary-card .badge-suspend { color:#185fa5 !important; }
  .summary-card .sc-code, .summary-card .sc-price, .summary-card .sc-body, .summary-card .sc-conf { color:#333 !important; opacity:1; }
  .up, .down { color:#185fa5 !important; }
  .btn-export { display:none !important; }
  .report-sidebar { display:none !important; }
  .report-content { width:100%; }
  .tab-content { display:block !important; }
  .card { page-break-inside:avoid; border:1px solid #ddd; }
  .card h3 { color:#185fa5; border-bottom:1px solid #dbe4f0; padding-bottom:4px; }
  .data-source, .disclaimer { color:#555; font-size:10px; }
  #r-debate, #r-risk { page-break-before:always; }
  .print-footer { display:block; position:fixed; bottom:0; left:0; right:0; text-align:center; font-size:10px; color:#666; border-top:1px solid #ccc; padding-top:4px; }
  @page { margin:14mm 12mm 16mm 12mm; }
}
`;

  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${stockName} (${data.code}) · 观澜阁</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>${REPORT_CSS}</style></head><body>
<div class="r-wrap">
  <div id="pdf-name" data-name="${stockName}" data-code="${data.code}" style="display:none"></div>
  <div class="disclaimer-card">⚠️ <b>免责声明</b>：本报告由 AI 基于公开数据自动生成，仅供个人研究参考，<b>不构成任何投资建议</b>。市场有风险，投资需谨慎。报告中的结论可能存在错误或滞后，请独立判断。</div>
  <div class="summary-card">
    <div class="sc-top">
      <div class="sc-left">
        <div class="sc-name">${stockName}<span class="sc-code" id="sc-industry">${data.code}${(cl.industry || info.industry) ? ' · ' + (cl.industry || info.industry) : ''}</span>${suspended ? '<span class="badge-suspend">停牌</span>' : ''}</div>
        <div class="sc-price">现价 <b>${q.price || '--'}</b>${suspended ? '<span class="badge-suspend">停牌</span>' : ((q.change_pct !== null && q.change_pct !== undefined && q.change_pct !== '') ? ` <span class="${changePct >= 0 ? 'up' : 'down'}">${q.change_pct}%</span>` : '')}</div>
      </div>
      <div class="sc-right">
        <div class="sc-brand">观澜阁</div>
        <button class="btn-export" onclick="exportReportPDF()">导出 PDF</button>
      </div>
    </div>
    <div class="sc-verdict" id="verdict"></div>
    <div class="sc-conf" id="conf"></div>
    <div class="sc-body" id="logic"></div>
    <div class="sc-body" id="risks"></div>
    <div class="sc-body" id="pos"></div>
  </div>
  <div class="metrics">
    <div class="metric-card"><div class="metric-label">PE</div><div class="metric-value">${q.pe_ttm || '--'}</div></div>
    <div class="metric-card"><div class="metric-label">PB</div><div class="metric-value">${q.pb || '--'}</div></div>
    <div class="metric-card"><div class="metric-label">换手率</div><div class="metric-value">${q.turnover_pct || '--'}%</div></div>
    <div class="metric-card"><div class="metric-label">涨跌幅</div><div class="metric-value" style="color:${changePct >= 0 ? '#dc2626' : '#16a34a'}">${q.change_pct || '--'}%</div></div>
  </div>
  <div class="report-layout">
    <div class="report-sidebar">
      <div class="side-item active" data-tab="r-summary" onclick="switchTab('r-summary')">${TAB_ICONS.summary} 综合研判</div>
      <div class="side-item" data-tab="r-fundamentals" onclick="switchTab('r-fundamentals')">${TAB_ICONS.fundamental} 基本面</div>
      <div class="side-item" data-tab="r-market" onclick="switchTab('r-market')">${TAB_ICONS.market} 市场面</div>
      <div class="side-item" data-tab="r-news" onclick="switchTab('r-news')">${TAB_ICONS.news} 媒体面</div>
      <div class="side-item" data-tab="r-debate" onclick="switchTab('r-debate')">${TAB_ICONS.decision} 研究决策</div>
      <div class="side-item" data-tab="r-risk" onclick="switchTab('r-risk')">${TAB_ICONS.risk} 风控</div>
    </div>
    <div class="report-content">
      <div id="r-summary" class="tab-content active">
        <div class="card"><h3>综合研判</h3>
          <div class="row">
            <div class="metric-card"><div class="metric-label">建议</div><div class="metric-value" id="t-verdict">--</div></div>
            <div class="metric-card"><div class="metric-label">信心指数</div><div class="metric-value" id="t-conf">--</div></div>
            <div class="metric-card"><div class="metric-label">仓位/止损</div><div class="metric-value" id="t-position" style="font-size:15px">--</div></div>
            ${panel ? `<div class="metric-card"><div class="metric-label">评委多空（${panel.total}位）</div><div class="metric-value" style="font-size:18px">${panel.bull} : ${panel.bear}</div></div>` : ''}
          </div>
          ${panel ? `<div style="margin-top:10px;font-size:13px;color:#64748b;line-height:2">
            <div>看多：${panel.detail.filter(x=>x.stance==='看多').map(x=>x.name).join('、')||'无'}</div>
            <div>看空：${panel.detail.filter(x=>x.stance==='看空').map(x=>x.name).join('、')||'无'}</div>
            <div>中性：${panel.detail.filter(x=>x.stance==='中性').map(x=>x.name).join('、')||'无'}</div>
          </div>` : ''}
          <div class="md" style="margin-top:16px;border-top:1px solid #e2e8f0;padding-top:12px">${md(results.overview)}</div>
        </div>
      </div>
      <div id="r-fundamentals" class="tab-content"><div class="card"><h3>基本面分析</h3><div class="md">${md(results.fundamentals)}</div></div></div>
      <div id="r-market" class="tab-content"><div class="card"><h3>市场面分析</h3><div class="md">${md(results.market)}</div></div></div>
      <div id="r-news" class="tab-content"><div class="card"><h3>媒体面分析</h3><div class="md">${md(results.news)}</div></div></div>
      <div id="r-debate" class="tab-content">
        <div class="card"><h3>看多观点</h3><div class="md">${md(results.bull)}</div></div>
        <div class="card"><h3>看空观点</h3><div class="md">${md(results.bear)}</div></div>
        <div class="card"><h3>看多反驳</h3><div class="md">${md(results.bull_rebuttal)}</div></div>
        <div class="card"><h3>研究决策</h3><div class="md">${md(results.decision)}</div></div>
      </div>
      <div id="r-risk" class="tab-content">
        ${trap ? `<div class="card"><h3>陷阱信号</h3>${trap.count
          ? trap.signals.map(s => `<div style="padding:8px 0;border-bottom:1px solid #f1f5f9"><b style="color:${s.level === '高' ? '#dc2626' : '#b45309'}">${s.name}</b> <span style="font-size:12px;color:#92400e;background:#fef3c7;padding:1px 8px;border-radius:10px">${s.level}</span><div style="font-size:13px;color:#475569;margin-top:2px">${s.desc}</div></div>`).join('')
          : '<div style="color:#16a34a;font-size:14px;padding:4px 0">✅ 未命中陷阱信号</div>'}</div>` : ''}
        <div class="card"><h3>风险清单</h3><div class="md">${md(results.risk_list)}</div></div>
        <div class="card"><h3>风险评估</h3><div class="md">${md(results.risk_rating)}</div></div>
        <div class="card"><h3>风控方案</h3><div class="md">${md(results.risk_plan)}</div></div>
        <div class="card"><h3>最终裁决</h3><div class="md">${md(results.risk_verdict)}</div></div>
      </div>
    </div>
  </div>
  <div class="data-source">数据来源: 东方财富 · 腾讯财经 · 巨潮资讯网</div>
  <div class="print-footer">观澜阁 · ${stockName} (${data.code}) · 生成于 ${new Date().toLocaleString('zh-CN')} · 数据来源: 东方财富 / 腾讯财经 / 巨潮资讯网</div>
</div>
<script>
function exportReportPDF(){
  // 设置 document.title → Chrome 另存为 PDF 的默认文件名 = YYYYMMDD_股票名(代码)_分析报告
  var oldTitle = document.title;
  var name = document.getElementById('pdf-name') ? document.getElementById('pdf-name').getAttribute('data-name') : '';
  var code = document.getElementById('pdf-name') ? document.getElementById('pdf-name').getAttribute('data-code') : '';
  var d = new Date();
  var date = '' + d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
  document.title = date + '_' + (name || '报告') + (code ? '(' + code + ')' : '') + '_分析报告';
  window.print();
  setTimeout(function(){ document.title = oldTitle; }, 2000);
}
function md(t){
  var s = String(t||'')
    .replace(/置信度/g, '信心指数')
    .replace(/🐂|🐻|⚔️/g, '')
    .replace(/▶\\s*/g, '\\n- ');
  var esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // 简单 markdown 渲染（自包含，不依赖外部库）
  return esc
    .replace(/\\*\\*([^*\\n]+)\\*\\*/g, '<strong>$1</strong>')
    .replace(/^#{1,4}\\s+(.+)$/gm, '<strong>$1</strong>')
    .replace(/(^|\\n)- /g, '$1<li>')
    .replace(/<li>([^\\n]*)(?=\\n<li>|$)/g, '<ul><li>$1</li></ul>')
    .replace(/\\n/g, '<br>');
}
function strip(s){return String(s||'').replace(/[*#>~\`]+/g,'').replace(/\\s+/g,' ').trim();}
function parseSummary(text){
  if(!text)return;
  text = String(text).replace(/置信度/g, '信心指数');
  var lines=text.split('\\n').filter(Boolean);
  var verdict='',conf='',logic=[],risks=[],posParts=[],stopLoss='';
  var section='';
  lines.forEach(function(line){
    var clean=strip(line);
    if(/仓位|止损|持仓|建议仓位|建议止损/.test(clean)){
      var parts=[];
      var re=/([^|：:]+?)\\s*[:：]\\s*([^|]+?)(?=\\s*\\||\\s*$)/g;
      var m;
      var numRe=/^[+\\-]?\\d+(?:\\.\\d+)?\\s*%?$/;
      while((m=re.exec(clean))!==null){
        var lbl=strip(m[1]).replace(/建议/g,'');
        var val=strip(m[2]);
        if(!val || !numRe.test(val)) continue; // 过滤非数字噪音（如 '+1' 加仓评分）
        if(/止损/.test(lbl)) { stopLoss = val; } else { parts.push({k:lbl, v:val}); }
      }
      if(parts.length===0){
        var vm2=clean.match(/[+\\-]?\\d+(?:\\.\\d+)?\\s*%?/);
        if(vm2 && numRe.test(vm2[0])) parts.push({k:'仓位', v:vm2[0]});
      }
      // 同 key 后者覆盖前者（防止 LLM 重复字段）
      var map={};
      parts.forEach(function(p){ map[p.k]=p.v; });
      parts=Object.keys(map).map(function(k){return {k:k,v:map[k]};});
      parts.forEach(function(p){ posParts.push(p); });
      return;
    }
    var vm = clean.match(/(?:操作)?建议\\s*[:：]\\s*([^|\\n]+)/);
    if(vm && vm[1].trim() && !verdict){ verdict = vm[1].trim(); }
    var cm = clean.match(/(?:信心指数|置信度|把握度)\\s*[:：]?\\s*(\\d+)\\s*%?/);
    if(cm && !conf){ conf = cm[1] + '%'; }
    if(vm || cm) return;
    if(/核心逻辑|主要逻辑/.test(clean)){section='logic';return;}
    if(/核心风险|主要风险/.test(clean)){section='risks';return;}
    if(section==='logic'&&clean)logic.push(clean);
    if(section==='risks'&&clean)risks.push(clean);
  });
  var posHtml = '';
  posParts.forEach(function(p, i){
    posHtml += (i ? '<br>' : '') + '<b>'+p.k+'建议</b>：'+p.v;
  });
  if(stopLoss) posHtml += '<br><b>止损建议</b>：'+stopLoss;
  var posCompact = posParts.map(function(p){return p.v;}).join('|') + (stopLoss ? (posParts.length?'|':'')+stopLoss : '');
  var v=document.getElementById('verdict'),c=document.getElementById('conf');
  if(v){v.textContent=verdict||'--';v.className='sc-verdict '+(verdict.indexOf('买入')>=0?'verdict-buy':verdict.indexOf('卖出')>=0?'verdict-sell':'verdict-hold');}
  if(c)c.textContent='信心指数：'+(conf||'--');
  function toList(arr){ return arr.length ? '<ul>'+arr.map(function(x){ return '<li>'+String(x).replace(/^▶\s*/,'')+'</li>'; }).join('')+'</ul>' : ''; }
  var l=document.getElementById('logic'); if(l)l.innerHTML=logic.length?'<b>核心逻辑</b>'+toList(logic):'';
  var r=document.getElementById('risks'); if(r)r.innerHTML=risks.length?'<b>核心风险</b>'+toList(risks):'';
  var p=document.getElementById('pos'); if(p) p.innerHTML = posHtml;
  var tv=document.getElementById('t-verdict'); if(tv)tv.textContent=verdict||'--';
  var tc=document.getElementById('t-conf'); if(tc)tc.textContent=conf||'--';
  var tp=document.getElementById('t-position'); if(tp)tp.textContent=posCompact||'--';
  var tl=document.getElementById('t-logic'); if(tl)tl.innerHTML=logic.length?'<b>核心逻辑</b>'+toList(logic):'';
  var tr=document.getElementById('t-risks'); if(tr)tr.innerHTML=risks.length?'<b>核心风险</b>'+toList(risks):'';
}
function switchTab(id){
  document.querySelectorAll('.tab-content').forEach(function(e){e.classList.remove('active');});
  var el=document.getElementById(id); if(el)el.classList.add('active');
  document.querySelectorAll('.side-item').forEach(function(e){e.classList.toggle('active',e.getAttribute('data-tab')===id);});
}
parseSummary(${JSON.stringify(summary)});
</script>
</body></html>`;

  win.document.write(html);
  win.document.close();

  // 前端行业兜底：Worker 的 cleaned.industry 为空（如停牌股 f127='-'、CF 出口抓 F10 失败）时，
  // 浏览器端直接抓东财 F10（CORS * 放行）补上行业——多源印证的最后一环
  if (!cl.industry && !info.industry) {
    const indEl = win.document.getElementById('sc-industry');
    if (indEl) {
      fetch('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_F10_BASIC_ORGINFO&columns=ALL&filter=(SECURITY_CODE%3D%22' + data.code + '%22)&pageNumber=1&pageSize=1&source=HSF10&client=PC')
        .then(r => r.json())
        .then(d => {
          const row = (d && d.result && d.result.data && d.result.data[0]) || null;
          const em = (row && row.EM2016) || '';
          const ind = em ? String(em).split('-')[0] : '';
          if (ind) indEl.textContent = data.code + ' · ' + ind;
        })
        .catch(() => {});
    }
  }

  // 自动保存到历史（仅新分析保存，历史回看不重复保存）
  if (!window._viewingHistory) {
    clearTimeout(window._saveTimer);
    window._saveTimer = setTimeout(() => {
      const sm = parseSummaryText(summary);
      API.saveReport({
        code: data.code,
        stock_name: stockName,
        report_json: JSON.stringify({ data, results, summary: sm })
      }).catch(() => {});
    }, 800);
  }
  return win;
}

function parseSummary(text) {
  if (!text) return;
  const lines = text.split('\n').filter(Boolean);
  let verdict = '', conf = '', logic = [], risks = [], pos = '';
  let section = ''; // '' | 'logic' | 'risks'

  // 去除 markdown 符号（** ## > ` 等），保留内容
  const strip = s => s.replace(/[*#>`~]+/g, '').replace(/\s+/g, ' ').trim();

  lines.forEach(line => {
    // 先去除 markdown 符号再判断，兼容 "**建议:** **买入**" 这类格式
    const clean = strip(line);
    // 建议/置信度（兼容 "建议:" / "建议：" / "**建议:**"）
    if (/建议\s*[:：]/.test(clean)) {
      const m = clean.match(/建议\s*[:：]\s*([^\s|｜，,。]+)/);
      if (m) verdict = strip(m[1]);
      const c = clean.match(/置信度\s*[:：]\s*([^\s|｜，,。]+)/);
      if (c) conf = strip(c[1]).replace(/%$/, ''); // 去掉 LLM 输出的末尾 %，渲染时统一加
    }
    if (/核心逻辑/.test(clean)) { section = 'logic'; return; }
    if (/核心风险/.test(clean)) { section = 'risks'; return; }
    if (/仓位建议|止损/.test(clean)) { pos += clean + ' '; return; }
    // bullet 行：▶ / - / * / 数字序号，归属当前 section
    if (/^[▶\-\*\d\.、•]/.test(clean)) {
      const item = clean.replace(/^[▶\-\*\d\.、•]+\s*/, '');
      if (item) {
        if (section === 'logic') logic.push(item);
        else if (section === 'risks') risks.push(item);
      }
    }
  });

  const vEl = document.getElementById('summary-verdict');
  if (vEl) {
    // 兜底：verdict 必须是 买入/持有/卖出，否则从全文搜，仍无则中性
    const VALID = ['买入', '持有', '卖出'];
    let display = verdict;
    if (!VALID.includes(verdict)) {
      display = VALID.find(w => text.includes(w)) || '中性';
    }
    vEl.textContent = display;
    vEl.style.color = display === '买入' ? '#86efac' : display === '卖出' ? '#fca5a5' : '#fff';
  }
  if (document.getElementById('summary-conf'))
    document.getElementById('summary-conf').textContent = `置信度: ${conf || '--'}`;
  if (document.getElementById('summary-logic'))
    document.getElementById('summary-logic').innerHTML =
      `<h3 style="font-size:14px;margin:12px 0 4px;opacity:0.85">核心逻辑</h3>
       <ul class="bullet-list">${logic.map(l=>`<li>${l}</li>`).join('')}</ul>`;
  if (document.getElementById('summary-risks'))
    document.getElementById('summary-risks').innerHTML =
      `<h3 style="font-size:14px;margin:12px 0 4px;opacity:0.85">核心风险</h3>
       <ul class="bullet-list">${risks.map(r=>`<li>${r}</li>`).join('')}</ul>`;
  if (document.getElementById('summary-position'))
    document.getElementById('summary-position').textContent = pos.trim();

  // 供自动保存时写入 report_json 顶层（超管热门统计读置信度用）
  window._summaryParse = { verdict, conf, logic, risks, pos };

  // Tab1 综合研判（结构化详看）填充
  const logicHtml = `<h3 style="font-size:14px;margin:14px 0 6px;opacity:0.85">核心逻辑</h3>
    <ul class="bullet-list">${logic.map(l=>`<li>${l}</li>`).join('') || '<li>--</li>'}</ul>`;
  const risksHtml = `<h3 style="font-size:14px;margin:14px 0 6px;opacity:0.85">核心风险</h3>
    <ul class="bullet-list">${risks.map(r=>`<li>${r}</li>`).join('') || '<li>--</li>'}</ul>`;
  if (document.getElementById('t-verdict')) {
    const VALID2 = ['买入', '持有', '卖出'];
    let disp = verdict;
    if (!VALID2.includes(disp)) disp = VALID2.find(w => text.includes(w)) || '中性';
    const tv = document.getElementById('t-verdict');
    tv.textContent = disp;
    tv.style.color = disp === '买入' ? '#dc2626' : disp === '卖出' ? '#16a34a' : '#64748b';
  }
  if (document.getElementById('t-conf'))
    document.getElementById('t-conf').textContent = `${conf || '--'}%`;
  if (document.getElementById('t-position'))
    document.getElementById('t-position').textContent = pos.trim() || '--';
  if (document.getElementById('t-logic')) document.getElementById('t-logic').innerHTML = logicHtml;
  if (document.getElementById('t-risks')) document.getElementById('t-risks').innerHTML = risksHtml;
}

// === 设置页 ===
// 设置弹窗：普通模式可关闭；强制模式（required）隐藏 ×、点遮罩不关，保存成功后才 onSuccess
// 对齐金鳞池 llm-modal：已存配置列表（使用中/备用标签、编辑/删除）、setMsg 单行变色文字（蓝色系）
let _settingsRequired = false;
let _settingsOnSuccess = null;
let _settingsList = [];      // 已保存的配置列表
let _settingsEditing = null; // 正在编辑的配置（含 id）或 null（新增）

async function showSettingsModal(opts) {
  const required = !!(opts && opts.required);
  const onSuccess = (opts && opts.onSuccess) || null;
  if (window._analyzing) { alert('⏳ 分析进行中，请等待报告生成完成后再设置'); return; }
  _settingsRequired = required;
  _settingsOnSuccess = onSuccess;
  _settingsEditing = null;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'settings-modal';
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px">
      <div class="modal-head">
        <h2>配置 LLM 连接</h2>
        ${required ? '' : '<span class="modal-close" onclick="closeSettingsModal()">✕</span>'}
      </div>
      <div id="settings-sub" style="font-size:13px;color:#64748b;margin-bottom:14px">${required ? '<span style="color:#a32d2d">系统要求：必须完成 LLM 配置并通过测试，才能使用系统（报告生成依赖它）</span>' : '配置后即可生成报告。可保存多套，随时切换。'}</div>
      <div id="settings-list" style="margin-bottom:14px"></div>
      <div id="settings-error" style="font-size:13px;min-height:18px;margin-bottom:8px"></div>
      <div id="settings-form">
        <label style="display:block;font-size:13px;color:#475569;margin-bottom:4px">Base URL</label>
        <input type="text" id="s-url" placeholder="https://api.deepseek.com" oninput="llmFieldChanged()" style="width:100%;padding:8px 10px;border:1px solid #d1d9e6;border-radius:8px;box-sizing:border-box;font-size:14px;margin-bottom:10px">
        <label style="display:block;font-size:13px;color:#475569;margin-bottom:4px">API Key</label>
        <input type="password" id="s-key" placeholder="sk-..." autocomplete="new-password" oninput="llmFieldChanged()" style="width:100%;padding:8px 10px;border:1px solid #d1d9e6;border-radius:8px;box-sizing:border-box;font-size:14px;margin-bottom:10px">
        <label style="display:block;font-size:13px;color:#475569;margin-bottom:4px">模型</label>
        <div style="display:flex;gap:6px;align-items:center;margin-bottom:10px">
          <input type="text" id="s-model" list="model-options" placeholder="deepseek-chat" oninput="llmFieldChanged()" style="flex:1;padding:8px 10px;border:1px solid #d1d9e6;border-radius:8px;font-size:14px">
          <datalist id="model-options"></datalist>
          <button class="btn btn-secondary" onclick="fetchModels()" style="white-space:nowrap;padding:8px 12px;font-size:13px">拉取模型</button>
        </div>
        <div id="s-model-hint" style="font-size:12px;color:#94a3b8;margin-bottom:10px"></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-secondary" onclick="testLLM()" style="flex:1;padding:9px;font-size:14px">测试连接</button>
          <button class="btn btn-primary" onclick="saveSettings()" style="flex:1;padding:9px;font-size:14px">保存</button>
        </div>
        <div style="font-size:12px;color:#94a3b8;margin-top:12px">测试通过才能保存；修改任何字段后需重新测试。</div>
      </div>
    </div>
  `;
  // 强制模式：点遮罩不关闭
  overlay.addEventListener('click', e => { if (e.target === overlay && !_settingsRequired) closeSettingsModal(); });
  document.body.appendChild(overlay);
  await loadSettingsList();
}

// setMsg：单行变色文字（蓝色系，对齐金鳞池 setMsg）
function setSettingsMsg(html, cls) {
  const m = document.getElementById('settings-error');
  if (!m) return;
  m.innerHTML = html;
  m.style.color = cls === 'ok' ? '#185fa5' : cls === 'err' ? '#a32d2d' : '#64748b';
}

// 已存配置列表（对齐金鳞池 loadList）
async function loadSettingsList() {
  try {
    const settings = await API.getSettings();
    _settingsList = settings || [];
  } catch (e) { _settingsList = []; }
  const box = document.getElementById('settings-list');
  if (!box) return;
  if (!_settingsList.length) {
    box.innerHTML = '<div style="font-size:12px;color:#94a3b8">尚未配置 LLM</div>';
    return;
  }
  box.innerHTML = _settingsList.map(s => `
    <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed #e2e8f0;font-size:13px">
      <span style="font-size:11px;padding:1px 8px;border-radius:999px;background:${s.is_active ? '#e6f1fb' : '#eef1f5'};color:${s.is_active ? '#185fa5' : '#64748b'}">${s.is_active ? '使用中' : '备用'}</span>
      <span><b>${escapeHtml(s.label)}</b> · ${escapeHtml(s.base_url)} · ${escapeHtml(s.model)}</span>
      <span style="flex:1"></span>
      <a href="#" data-edit="${s.id}" style="font-size:12px;color:#185fa5">编辑</a>
      <a href="#" data-del="${s.id}" style="font-size:12px;color:#a32d2d">删除</a>
    </div>`).join('');
  box.querySelectorAll('[data-edit]').forEach(a => a.onclick = async (e) => {
    e.preventDefault();
    const s = _settingsList.find(x => x.id == a.dataset.edit);
    if (!s) return;
    _settingsEditing = s;
    document.getElementById('s-url').value = s.base_url || '';
    document.getElementById('s-key').value = s.api_key || '';
    document.getElementById('s-model').value = s.model || '';
    window._llmTestOK = true;
    setSettingsMsg('正在编辑「' + escapeHtml(s.label) + '」', '');
  });
  box.querySelectorAll('[data-del]').forEach(a => a.onclick = async (e) => {
    e.preventDefault();
    if (!confirm('删除该配置？')) return;
    try {
      await API.deleteSettings(a.dataset.del);
      _settingsEditing = null;
      await loadSettingsList();
    } catch (err) { setSettingsMsg('❌ 删除失败: ' + err.message, 'err'); }
  });
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function closeSettingsModal() {
  const m = document.getElementById('settings-modal');
  if (m) m.remove();
  _settingsRequired = false;
  _settingsOnSuccess = null;
  _settingsEditing = null;
}

// 字段被修改 → 测试状态失效（必须重新测试才能保存）
function llmFieldChanged() {
  window._llmTestOK = false;
  setSettingsMsg('', '');
}

// 拉取模型列表：Worker 代发 /models（Key 不落库、用即弃）（对齐金鳞池文案）
async function fetchModels() {
  const hint = document.getElementById('s-model-hint');
  const base = document.getElementById('s-url').value.trim().replace(/\/+$/, '');
  const key = document.getElementById('s-key').value.trim();
  if (!base || !key) {
    setSettingsMsg('请先填写 Base URL 和 API Key 再拉取模型', 'err');
    return;
  }
  setSettingsMsg('⏳ 拉取模型列表中...', '');
  try {
    const d = await API.fetchModels(base, key);
    if (d && d.models && d.models.length) {
      const dl = document.getElementById('model-options');
      dl.innerHTML = d.models.map(m => `<option value="${escapeHtml(m)}">`).join('');
      const input = document.getElementById('s-model');
      if (d.models.length === 1) input.value = d.models[0]; // 单个模型直接填入
      setSettingsMsg('✅ 获取模型成功', 'ok');
      if (hint) hint.textContent = `获取到 ${d.models.length} 个模型，从下拉选择或手动输入`;
    } else {
      setSettingsMsg('❌ ' + ((d && d.error) || '未获取到模型'), 'err');
    }
  } catch (e) {
    setSettingsMsg('❌ 拉取失败: ' + e.message, 'err');
  }
}

// 测试 LLM 连接：浏览器直连用户填的 API，发一个 ping，验证 200（对齐金鳞池文案）
async function testLLM() {
  const base = document.getElementById('s-url').value.trim().replace(/\/+$/, '');
  const key = document.getElementById('s-key').value.trim();
  const model = document.getElementById('s-model').value.trim();
  if (!base || !key || !model) {
    setSettingsMsg('请先填写 API 地址、Key 和模型名', 'err');
    return;
  }
  setSettingsMsg('⏳ 测试连接中...', '');
  try {
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 })
    });
    if (r.ok) {
      // 加强校验：确认模型真的回话了（堵"伪 200"）
      let replied = false;
      try {
        const d = await r.json();
        replied = !!(d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content !== undefined && d.choices[0].message.content !== null);
      } catch (e) { replied = false; }
      if (replied) {
        window._llmTestOK = true;
        setSettingsMsg('✅ 连接成功，模型响应正常', 'ok');
      } else {
        setSettingsMsg('❌ 接口返回 200 但模型未回话，请检查模型名', 'err');
      }
    } else {
      setSettingsMsg('❌ 连接失败（HTTP ' + r.status + '），请检查地址/Key/模型', 'err');
    }
  } catch (e) {
    setSettingsMsg('❌ 无法连接: ' + e.message, 'err');
  }
}

async function saveSettings() {
  // 必须测试通过才能保存（防垃圾配置 + 保证配置可用）
  if (!window._llmTestOK) {
    setSettingsMsg('请先点击「测试连接」，测试通过后才能保存', 'err');
    return;
  }
  const base = document.getElementById('s-url').value.trim();
  const key = document.getElementById('s-key').value.trim();
  const model = document.getElementById('s-model').value.trim();
  if (!base || !model) { setSettingsMsg('请填写 Base URL 和模型名', 'err'); return; }
  if (!key && !(_settingsEditing && _settingsEditing.id)) { setSettingsMsg('请填写 API Key', 'err'); return; }
  try {
    await API.saveSettings({
      id: _settingsEditing && _settingsEditing.id ? _settingsEditing.id : null,
      label: (_settingsEditing && _settingsEditing.label) || '我的模型',
      base_url: base,
      api_key: key,
      model
    });
    if (_settingsRequired) {
      // 强制模式：保存成功 → 关闭弹窗放行进入系统，并触发 onSuccess
      setSettingsMsg('✅ 已配置完成，进入系统', 'ok');
      const cb = _settingsOnSuccess;
      setTimeout(() => {
        closeSettingsModal();
        if (cb) cb(); else showAnalysis();
      }, 800);
    } else {
      setSettingsMsg('✅ 已保存并启用', 'ok');
      _settingsEditing = null;
      await loadSettingsList();
    }
  } catch(e) {
    setSettingsMsg('❌ 保存失败: ' + e.message, 'err');
  }
}

// === 管理页（仅超管可见：用户统计 + 报告统计 + 数据源健康） ===
async function showAdmin() {
  if (localStorage.getItem('isAdmin') !== '1') { alert('无权限访问'); return; }
  showPage('admin');
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-admin">
      <div class="card"><h2>用户统计</h2>
        <div class="admin-toolbar">
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <span class="filter-chip active" onclick="setUserActive('all', this)">全部</span>
            <span class="filter-chip" onclick="setUserActive('24h', this)">最近24小时</span>
            <span class="filter-chip" onclick="setUserActive('7d', this)">最近7天</span>
            <span class="filter-chip" onclick="setUserActive('30d', this)">最近30天</span>
            <span class="filter-chip" onclick="setUserActive('never', this)">从未活跃</span>
            <select class="admin-select" style="margin-left:4px" onchange="window._usersSort=this.value;loadUsers()">
              <option value="active">按最近活跃排序</option>
              <option value="reg">按注册时间排序</option>
              <option value="report">按报告数排序</option>
            </select>
          </div>
        </div>
        <div id="admin-users">加载中...</div>
        <div id="admin-users-pager" class="admin-pager"></div>
      </div>
      <div class="card"><h2>报告统计</h2>
        <div style="margin:8px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-secondary" onclick="window._statsWindow='24h';loadStats()">24小时</button>
          <button class="btn btn-secondary" onclick="window._statsWindow='7d';loadStats()">7天</button>
          <button class="btn btn-secondary" onclick="window._statsWindow='14d';loadStats()">14天</button>
          <button class="btn btn-secondary" onclick="window._statsWindow='30d';loadStats()">30天</button>
          <select class="admin-select" onchange="window._statsSortBy=this.value;loadStats()">
            <option value="cnt">按报告数排序</option>
            <option value="conf">按信心指数排序</option>
            <option value="time">按最后报告时间</option>
          </select>
          <select class="admin-select" onchange="window._statsSortDir=this.value;loadStats()">
            <option value="desc">降序</option>
            <option value="asc">升序</option>
          </select>
          <select class="admin-select" onchange="window._statsMinConf=this.value;loadStats()">
            <option value="0">信心指数不限</option>
            <option value="50">信心指数 ≥ 50%</option>
            <option value="70">信心指数 ≥ 70%</option>
            <option value="80">信心指数 ≥ 80%</option>
          </select>
        </div>
        <div id="admin-stats" style="color:#64748b;font-size:14px">加载中...</div>
        <div id="admin-stats-pager" class="admin-pager"></div>
      </div>
      <div class="card"><h2>数据源健康</h2>
        <div style="margin:8px 0"><button class="btn btn-primary" onclick="loadHealth()">再次检查</button></div>
        <div id="admin-health" style="color:#64748b;font-size:14px">检查中...</div>
      </div>
    </div>`;
  loadUsers();
  loadStats();
  loadHealth();
}

// 筛选胶囊点击：更新全局状态 + 高亮 + 重新加载
function setUserActive(active, el) {
  window._usersActive = active;
  window._usersPage = 1;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  if (el) el.classList.add('active');
  loadUsers();
}

async function loadUsers() {
  const box = document.getElementById('admin-users');
  const pager = document.getElementById('admin-users-pager');
  const page = window._usersPage || 1;
  const active = window._usersActive || 'all';
  const sort = window._usersSort || 'active';
  box.innerHTML = '加载中...';
  if (pager) pager.innerHTML = '';
  try {
    const res = await API.adminUsers(page, active, sort);
    const list = res.list || [];
    const total = res.total || 0;
    if (!list.length) { box.innerHTML = '<p class="admin-muted" style="font-size:14px">没有符合条件的用户</p>'; return; }
    box.innerHTML = `<table class="admin-table">
      <thead><tr><th>用户名</th><th>注册时间</th><th>最近活跃</th><th style="text-align:right">累计报告数</th></tr></thead>
      <tbody>${list.map(u => `<tr>
        <td>${u.email}${u.is_admin ? ' <span class="admin-badge">超管</span>' : ''}</td>
        <td>${formatBeijingTime(u.created_at)}</td>
        <td>${u.last_active ? formatBeijingTime(u.last_active) : '<span class="admin-muted">从未跑报告</span>'}</td>
        <td style="text-align:right">${u.total_reports || 0}</td>
      </tr>`).join('')}</tbody>
    </table>`;
    if (pager) {
      const pages = Math.max(1, Math.ceil(total / 10));
      pager.innerHTML = `
        <span>第 ${page} / ${pages} 页 · 共 ${total} 个用户</span>
        <div style="display:flex;gap:8px">
          <button class="btn btn-secondary" ${page <= 1 ? 'disabled' : ''} onclick="window._usersPage=${page - 1};loadUsers()">« 上一页</button>
          <button class="btn ${page >= pages ? 'btn-secondary' : 'btn-primary'}" ${page >= pages ? 'disabled' : ''} onclick="window._usersPage=${page + 1};loadUsers()">下一页 »</button>
        </div>`;
    }
  } catch (e) {
    box.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

async function loadStats() {
  const box = document.getElementById('admin-stats');
  const pager = document.getElementById('admin-stats-pager');
  box.innerHTML = '加载中...';
  if (pager) pager.innerHTML = '';
  try {
    const w = window._statsWindow || '24h';
    const sortBy = window._statsSortBy || 'cnt';
    const sortDir = window._statsSortDir || 'desc';
    const minConf = window._statsMinConf || '0';
    const page = window._statsPage || 1;
    const res = await API.adminStats(w, sortBy, sortDir, minConf, page);
    const rows = res.list || [];
    const total = res.total || 0;
    if (!rows || !rows.length) { box.innerHTML = '<p style="color:#64748b">该时间窗口内暂无完成报告</p>'; return; }
    box.innerHTML = `<table class="admin-table">
      <thead><tr><th>排名</th><th>代码</th><th>名称</th><th>报告数</th><th>置信度</th><th>最后报告时间</th><th>操作</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr>
        <td>${(page - 1) * 10 + i + 1}</td><td>${r.code}</td><td>${r.stock_name}</td><td>${r.cnt}</td>
        <td>${r.last_conf !== null && r.last_conf !== undefined ? `<span style="color:${Number(r.last_conf) >= 70 ? '#185fa5' : '#5f5e5a'}">${r.last_conf}%</span>` : '<span class="admin-muted">—</span>'}</td>
        <td>${r.last_active ? formatBeijingTime(r.last_active) : '<span class="admin-muted">—</span>'}</td>
        <td>${r.last_report_id ? `<button class="btn btn-secondary" style="padding:4px 10px;font-size:12px" onclick="viewReport(${r.last_report_id})">📄 查看最后一份</button>` : '—'}</td>
      </tr>`).join('')}</tbody>
    </table>`;
    if (pager) {
      const pages = Math.max(1, Math.ceil(total / 10));
      pager.innerHTML = `
        <span>第 ${page} / ${pages} 页 · 共 ${total} 只股票</span>
        <div style="display:flex;gap:8px">
          <button class="btn btn-secondary" ${page <= 1 ? 'disabled' : ''} onclick="window._statsPage=${page - 1};loadStats()">« 上一页</button>
          <button class="btn ${page >= pages ? 'btn-secondary' : 'btn-primary'}" ${page >= pages ? 'disabled' : ''} onclick="window._statsPage=${page + 1};loadStats()">下一页 »</button>
        </div>`;
    }
  } catch (e) {
    box.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

async function loadHealth() {
  const box = document.getElementById('admin-health');
  box.innerHTML = '检查中...（约 5-10 秒）';
  try {
    const checks = await API.adminHealth();
    const allOk = checks.every(c => c.ok);
    box.innerHTML = `<div style="margin-bottom:8px;font-size:14px">${allOk ? '<b style="color:#16a34a">✅ 全部数据源正常</b>' : '<b style="color:#dc2626">⚠️ 有数据源异常</b>'}</div>` +
      checks.map(c => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f1f5f9">
        <span style="font-size:14px">${c.name}</span>
        <span style="font-size:13px">${c.ok ? '<b style="color:#16a34a">✅ 正常</b>' : '<b style="color:#dc2626">❌ 失败</b>'} ${c.ms}ms${c.err ? ` <span style="color:#94a3b8">${c.err}</span>` : ''}</span>
      </div>`).join('');
  } catch (e) {
    box.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

function switchTab(id) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.side-item').forEach(t => t.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  const el = document.querySelector(`.side-item[data-tab="${id}"]`);
  if (el) el.classList.add('active');
  localStorage.setItem('lastTab', id);
}

// 退出登录（分析中拦截，防止中断正在跑的报告）
function tryLogout() {
  if (window._analyzing) { alert('⏳ 分析进行中，请等待报告生成完成后再退出'); return; }
  API.logout();
  localStorage.removeItem('isAdmin');
  localStorage.removeItem('username');
  location.reload();
}

// === 历史报告页 ===
async function showReports() {
  if (window._analyzing) { alert('⏳ 分析进行中，请等待报告生成完成后再查看历史'); return; }
  showPage('reports');
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-reports" style="max-width:640px;margin:0 auto">
      <div class="card"><h2>历史报告</h2><div id="reports-list">加载中...</div></div>
    </div>`;
  try {
    const list = await API.listReports();
    const box = document.getElementById('reports-list');
    if (!list || !list.length) {
      box.innerHTML = '<p style="color:#64748b;padding:12px 0">暂无历史报告。跑完一次分析后会自动保存（每账户保留最近 10 份）。</p>';
      return;
    }
    box.innerHTML = list.map(r => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid #eef2f7">
        <div>
          <div style="font-weight:600">${r.stock_name} <span style="color:#94a3b8;font-weight:400;font-size:13px">${r.code}</span></div>
          <div style="font-size:12px;color:#94a3b8">${formatBeijingTime(r.created_at)}</div>
        </div>
        <button class="btn btn-primary" onclick="viewReport(${r.id})">查看</button>
      </div>`).join('');
  } catch (e) {
    document.getElementById('reports-list').innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

// 查看历史报告：用保存的 data+results 重新渲染（支持导出 PDF，不重复保存）
async function viewReport(id) {
  // 记录来源：管理页"查看最后一份"调用 → 打开新窗口后恢复管理页，避免残留"加载报告..."占位
  const fromAdmin = !!document.getElementById('page-admin');
  if (fromAdmin) { showPage('admin'); }
  else {
    showPage('reports');
    document.getElementById('page-content').innerHTML =
      '<div class="page" style="max-width:640px;margin:40px auto"><div class="card"><h3>加载报告...</h3></div></div>';
  }
  try {
    const r = await API.getReport(id);
    const saved = JSON.parse(r.report_json);
    if (!saved || !saved.data || !saved.results) throw new Error('报告数据损坏');
    window._viewingHistory = true;
    openReportWindow(saved.data, saved.results);
    window._viewingHistory = false;
    // 来自管理页：恢复管理页渲染（重新加载三卡片数据）
    if (fromAdmin) { showAdmin(); }
  } catch (e) {
    window._viewingHistory = false;
    if (fromAdmin) {
      alert('打开报告失败：' + e.message);
      showAdmin();
    } else {
      document.getElementById('page-content').innerHTML =
        `<div class="page" style="max-width:640px;margin:40px auto"><div class="alert alert-error">${e.message}</div></div>`;
    }
  }
}

// === 初始化 ===
function init() {
  // 会话过期（401）时回到登录页并提示
  API.onUnauthorized = () => {
    localStorage.removeItem('isAdmin');
    localStorage.removeItem('username');
    renderNav();
    renderLogin();
    showPage('login');
    document.getElementById('login-error').innerHTML =
      '<div class="alert alert-info">登录已过期，请重新登录（24小时有效）</div>';
  };
  renderNav();
  if (API.isLoggedIn()) {
    // 门禁：/api/me 的 llmConfigured 是唯一权威标志；未配置 → 不渲染主页，强制弹窗（× 隐藏、点遮罩不关）
    API.me().then(me => {
      if (me && me.llmConfigured) {
        showAnalysis();
      } else {
        showSettingsModal({ required: true, onSuccess: () => showAnalysis() });
        const err = document.getElementById('settings-error');
        if (err) err.innerHTML =
          `<div class="alert alert-info">请先配置你的 LLM 连接，配置好才能生成报告</div>`;
      }
    }).catch(() => {
      // me 请求失败：宁可不放行，强制弹窗要求配置
      showSettingsModal({ required: true, onSuccess: () => showAnalysis() });
      const err = document.getElementById('settings-error');
      if (err) err.innerHTML =
        `<div class="alert alert-info">请先配置你的 LLM 连接，配置好才能生成报告</div>`;
    });
  } else {
    renderLogin();
    showPage('login');
  }
}

document.addEventListener('DOMContentLoaded', init);