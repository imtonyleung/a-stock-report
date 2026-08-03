function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
  const page = document.getElementById('page-' + name);
  if (page) page.style.display = 'block';
  document.querySelectorAll('.nav-links a').forEach(a => a.classList.remove('active'));
  const link = document.querySelector(`.nav-links a[data-page="${name}"]`);
  if (link) link.classList.add('active');
}

function renderNav() {
  const nav = document.getElementById('nav-links');
  if (API.isLoggedIn()) {
    nav.innerHTML = `
      <a data-page="analysis" onclick="showAnalysis()">分析</a>
      <a data-page="settings" onclick="showSettings()">设置</a>
      <a onclick="API.logout(); location.reload()">退出</a>
    `;
  } else {
    nav.innerHTML = `
      <a data-page="login" onclick="renderLogin();showPage('login')">登录</a>
      <a data-page="register" onclick="renderRegister();showPage('register')">注册</a>
    `;
  }
}

// === 登录页 ===
function renderLogin() {
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-login" style="max-width:400px;margin:40px auto">
      <div class="card"><h2>登录</h2>
        <div id="login-error"></div>
        <label>用户名</label><input type="text" id="login-email" placeholder="用户名（任意文本）" maxlength="32">
        <label>密码</label><input type="password" id="login-pwd" placeholder="密码">
        <button class="btn btn-primary" onclick="handleLogin()" style="width:100%">登录</button>
        <p style="margin-top:12px;font-size:13px;color:#64748b;text-align:center">
          没有账号？<a href="#" onclick="renderRegister();showPage('register')">注册</a></p>
      </div>
    </div>
  `;
}

async function handleLogin() {
  const email = document.getElementById('login-email').value;
  const pwd = document.getElementById('login-pwd').value;
  try {
    await API.login(email, pwd);
    renderNav();
    // 登录后检查 LLM 设置：未配置则引导先设置（正确的首次使用流程）
    try {
      const settings = await API.getSettings();
      const hasLLM = (settings || []).some(s => s.base_url && s.api_key && s.model);
      if (!hasLLM) {
        showSettings();
        document.getElementById('settings-error').innerHTML =
          `<div class="alert alert-info">首次使用，请先配置你的 LLM 连接，配置好才能生成报告</div>`;
        return;
      }
    } catch (e) { /* settings 拉取失败不阻塞，进分析页 */ }
    showAnalysis();
  } catch (e) {
    document.getElementById('login-error').innerHTML =
      `<div class="alert alert-error">${e.message}</div>`;
  }
}

// === 注册页 ===
function renderRegister() {
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-register" style="max-width:400px;margin:40px auto">
      <div class="card"><h2>注册</h2>
        <div id="reg-error"></div>
        <label>用户名</label><input type="text" id="reg-email" placeholder="用户名（任意文本）" maxlength="32">
        <label>密码</label><input type="password" id="reg-pwd" placeholder="至少8位，含字母和数字">
        <button class="btn btn-primary" onclick="handleRegister()" style="width:100%">注册</button>
        <p style="margin-top:12px;font-size:13px;color:#64748b;text-align:center">
          已有账号？<a href="#" onclick="renderLogin();showPage('login')">登录</a></p>
      </div>
    </div>
  `;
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
    setTimeout(() => { renderLogin(); showPage('login'); }, 1000);
  } catch (e) {
    document.getElementById('reg-error').innerHTML =
      `<div class="alert alert-error">${e.message}</div>`;
  }
}

// === 分析页 ===
function showAnalysis() {
  showPage('analysis');
  if (document.getElementById('page-analysis')) return;
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-analysis">
      <div class="card no-print">
        <h2>单股分析</h2>
        <div class="row">
          <div><label>股票代码</label><input type="text" id="stock-code" placeholder="例如 300137" maxlength="6"></div>
          <div><label>&nbsp;</label><button class="btn btn-primary" id="btn-analyze" onclick="startAnalysis()">开始分析</button></div>
        </div>
      </div>
      <div id="progress-area" class="no-print" style="display:none">
        <div class="card">
          <div class="progress-text" id="progress-text">准备中...</div>
          <div class="progress-bar"><div class="progress-fill" id="progress-fill" style="width:0%"></div></div>
        </div>
      </div>
      <div id="report-area"></div>
    </div>
  `;
}

async function startAnalysis() {
  const code = document.getElementById('stock-code').value.trim();
  if (!/^\d{6}$/.test(code)) { alert('请输入6位股票代码'); return; }

  document.getElementById('btn-analyze').disabled = true;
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
      showSettings();
      return;
    }

    // 1. 抓取数据
    document.getElementById('progress-text').textContent = '📡 抓取数据...';
    document.getElementById('progress-fill').style.width = '5%';
    const stockData = await API.fetchStockData(code);

    // 2. 11次LLM分析
    const engine = new AnalysisEngine(stockData, {
      base_url: active.base_url.replace(/\/+$/, ''),
      api_key: active.api_key,
      model: active.model
    }, (step, name) => {
      // 映射到 10%~100%：step0→10%、step10→92%、step11→100%，避免从抓数据的 5% 回退
      const pct = 10 + Math.round((step / 11) * 90);
      document.getElementById('progress-fill').style.width = pct + '%';
      document.getElementById('progress-text').textContent = `${name} (${step}/11)`;
    });

    const results = await engine.run();
    renderReport(stockData, results);
  } catch (e) {
    document.getElementById('progress-area').innerHTML +=
      `<div class="alert alert-error">❌ ${e.message}</div>`;
  }
  document.getElementById('btn-analyze').disabled = false;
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

// markdown 渲染辅助（marked 已全局引入）
function md(text) {
  if (!text) return '';
  try {
    return marked.parse(String(text));
  } catch (e) {
    return String(text).replace(/[#*`]/g, '');
  }
}

function renderReport(data, results) {
  const el = document.getElementById('report-area');
  const q = data.quote || {};
  const info = data.info || {};

  // 分析完成：清掉进度条（页面不再需要）
  const prog = document.getElementById('progress-area');
  if (prog) prog.style.display = 'none';

  // 解析综合结论
  const summary = results.summary || '';

  // 股票名称容错链：东财名 → 腾讯名 → 代码
  const stockName = info.name || q.name || data.code || '--';
  // 暴露给导出 PDF 使用
  window._lastStockName = stockName;
  window._lastStockCode = data.code;

  el.innerHTML = `
    <!-- 免责声明横幅（仅打印/PDF 显示，第一页顶部） -->
    <div class="disclaimer-banner">免责声明：本报告仅供研究参考，不构成任何投资建议。数据来源：东方财富 / 腾讯财经 / 巨潮资讯网。</div>

    <!-- 综合结论（摘要快看，页面顶部保留） -->
    <div class="summary-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <div>
          <h1>${stockName}</h1>
          <div style="font-size:13px;opacity:0.8">${data.code} | ${info.industry||'--'}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:13px;opacity:0.8">现价</div>
          <div style="font-size:24px;font-weight:700">${q.price || '--'}</div>
        </div>
      </div>
      <div class="summary-verdict" id="summary-verdict"></div>
      <div class="summary-conf" id="summary-conf"></div>
      <div id="summary-logic"></div>
      <div id="summary-risks"></div>
      <div id="summary-position" style="margin-top:12px;font-size:14px"></div>
    </div>

    <!-- 指标速览 -->
    <div class="card">
      <h2>关键指标</h2>
      <div class="metrics">
        <div class="metric-card">
          <div class="metric-label">PE</div>
          <div class="metric-value">${q.pe_ttm || '--'}</div>
          <div class="metric-compare">行业内待对比</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">PB</div>
          <div class="metric-value">${q.pb || '--'}</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">换手率</div>
          <div class="metric-value">${q.turnover_pct || '--'}%</div>
        </div>
        <div class="metric-card">
          <div class="metric-label">涨跌幅</div>
          <div class="metric-value" style="color:${(q.change_pct||0)>=0?'#dc2626':'#16a34a'}">
            ${q.change_pct || '--'}%
          </div>
        </div>
      </div>
    </div>

    <!-- Tabs：Tab1 综合研判（结构化详看），其余同前 -->
    <div class="tabs" id="report-tabs">
      <div class="tab active" onclick="switchTab('r-summary')">综合研判</div>
      <div class="tab" onclick="switchTab('r-fundamentals')">基本面</div>
      <div class="tab" onclick="switchTab('r-market')">市场面</div>
      <div class="tab" onclick="switchTab('r-news')">媒体面</div>
      <div class="tab" onclick="switchTab('r-debate')">研究决策</div>
      <div class="tab" onclick="switchTab('r-risk')">风控</div>
    </div>
    <div id="r-summary" class="tab-content active">
      <div class="card">
        <h3>综合研判</h3>
        <div class="row">
          <div class="metric-card"><div class="metric-label">建议</div><div class="metric-value" id="t-verdict" style="font-size:24px">--</div></div>
          <div class="metric-card"><div class="metric-label">置信度</div><div class="metric-value" id="t-conf">--</div></div>
          <div class="metric-card"><div class="metric-label">仓位/止损</div><div class="metric-value" id="t-position" style="font-size:15px">--</div></div>
        </div>
        <div id="t-logic" class="md"></div>
        <div id="t-risks" class="md"></div>
      </div>
    </div>
    <div id="r-fundamentals" class="tab-content"><div class="card"><div class="md">${md(results.fundamentals)}</div></div></div>
    <div id="r-market" class="tab-content"><div class="card"><div class="md">${md(results.market)}</div></div></div>
    <div id="r-news" class="tab-content"><div class="card"><div class="md">${md(results.news)}</div></div></div>
    <div id="r-debate" class="tab-content">
      <div class="row">
        <div class="compare-side"><h4>🐂 看多</h4><div class="md">${md(results.bull)}</div></div>
        <div class="compare-side"><h4>🐻 看空</h4><div class="md">${md(results.bear)}</div></div>
      </div>
      <div class="card" style="margin-top:12px"><h3>研究决策</h3><div class="md">${md(results.decision)}</div></div>
    </div>
    <div id="r-risk" class="tab-content">
      <div class="card"><h3>风险清单</h3><div class="md">${md(results.risk_list)}</div></div>
      <div class="card"><h3>风险评估</h3><div class="md">${md(results.risk_rating)}</div></div>
      <div class="card"><h3>风控方案</h3><div class="md">${md(results.risk_plan)}</div></div>
      <div class="card"><h3>最终裁决</h3><div class="md">${md(results.risk_verdict)}</div></div>
    </div>

    <div class="data-source">数据来源: 东方财富 · 腾讯财经 · 巨潮资讯网</div>
    <div class="disclaimer">免责声明: 本报告仅供研究参考，不构成投资建议。</div>
    <div style="text-align:center;margin:16px 0 32px">
      <button class="btn btn-primary no-print" onclick="exportPDF()">📄 导出 PDF</button>
    </div>
    <div class="print-footer">单股分析报告 · ${stockName} (${data.code}) · 生成于 ${new Date().toLocaleString('zh-CN')} · 数据来源: 东方财富 / 腾讯财经 / 巨潮资讯网</div>
  `;

  // 解析综合结论中的结构化字段
  parseSummary(summary);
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
      if (c) conf = strip(c[1]);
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
async function showSettings() {
  showPage('settings');
  document.getElementById('page-content').innerHTML = `
    <div class="page" id="page-settings" style="max-width:500px;margin:0 auto">
      <div class="card"><h2>LLM 配置</h2>
        <div id="settings-error"></div>
        <div id="settings-form">
          <label>名称</label><input type="text" id="s-name" value="我的模型">
          <label>API 地址</label><input type="text" id="s-url" placeholder="例如 https://api.deepseek.com/v1（支持任意 OpenAI 兼容接口）">
          <label>API Key</label><input type="password" id="s-key" placeholder="sk-xxxxx">
          <label>模型名</label><input type="text" id="s-model" placeholder="例如 deepseek-chat、gpt-4o-mini 等">
          <div class="row">
            <div><button class="btn btn-secondary" onclick="testLLM()" style="width:100%">测试连接</button></div>
            <div><button class="btn btn-primary" onclick="saveSettings()" style="width:100%">保存</button></div>
          </div>
        </div>
      </div>
    </div>
  `;

  try {
    const settings = await API.getSettings();
    const active = (settings || []).find(s => s.is_active) || (settings || [])[0];
    if (active) {
      document.getElementById('s-name').value = active.label || '我的模型';
      document.getElementById('s-url').value = active.base_url || '';
      document.getElementById('s-key').value = active.api_key || '';
      document.getElementById('s-model').value = active.model || '';
    }
  } catch(e) {}
}

// 测试 LLM 连接：浏览器直连用户填的 API，发一个 ping，验证 200
async function testLLM() {
  const errEl = document.getElementById('settings-error');
  const base = document.getElementById('s-url').value.trim().replace(/\/+$/, '');
  const key = document.getElementById('s-key').value.trim();
  const model = document.getElementById('s-model').value.trim();
  if (!base || !key || !model) {
    errEl.innerHTML = `<div class="alert alert-error">请先填写 API 地址、Key 和模型名</div>`;
    return;
  }
  errEl.innerHTML = `<div class="alert alert-info">⏳ 测试连接中...</div>`;
  try {
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 5 })
    });
    if (r.ok) {
      errEl.innerHTML = `<div class="alert alert-success">✅ 连接成功（HTTP ${r.status}）</div>`;
    } else {
      const t = await r.text();
      errEl.innerHTML = `<div class="alert alert-error">❌ 连接失败（HTTP ${r.status}）: ${t.slice(0, 150)}</div>`;
    }
  } catch (e) {
    errEl.innerHTML = `<div class="alert alert-error">❌ 连接失败: ${e.message}</div>`;
  }
}

async function saveSettings() {
  try {
    await API.saveSettings({
      label: document.getElementById('s-name').value,
      base_url: document.getElementById('s-url').value,
      api_key: document.getElementById('s-key').value,
      model: document.getElementById('s-model').value
    });
    document.getElementById('settings-error').innerHTML =
      `<div class="alert alert-success">✅ 保存成功，正在进入分析页...</div>`;
    setTimeout(() => showAnalysis(), 1200);
  } catch(e) {
    document.getElementById('settings-error').innerHTML =
      `<div class="alert alert-error">${e.message}</div>`;
  }
}

function switchTab(id) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelector(`.tab[onclick*="${id}"]`).classList.add('active');
}

// === 初始化 ===
function init() {
  // 会话过期（401）时回到登录页并提示
  API.onUnauthorized = () => {
    renderNav();
    renderLogin();
    showPage('login');
    document.getElementById('login-error').innerHTML =
      '<div class="alert alert-info">登录已过期，请重新登录（24小时有效）</div>';
  };
  renderNav();
  if (API.isLoggedIn()) {
    // 已登录：检查 LLM 设置，未配置则引导去设置（保持"先设置后使用"）
    API.getSettings().then(settings => {
      const hasLLM = (settings || []).some(s => s.base_url && s.api_key && s.model);
      if (hasLLM) {
        showAnalysis();
      } else {
        showSettings();
        document.getElementById('settings-error').innerHTML =
          `<div class="alert alert-info">请先配置你的 LLM 连接，配置好才能生成报告</div>`;
      }
    }).catch(() => showAnalysis());
  } else {
    renderLogin();
    showPage('login');
  }
}

document.addEventListener('DOMContentLoaded', init);