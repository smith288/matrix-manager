// ── State ────────────────────────────────────────────────────────────
let appsList = [];
let boardsList = [];
let targetsList = [];
let editorOriginal = '';
let editorCurrentApp = '';
let logPollTimer = null;
let configSchema = null;
let configRawMode = false;

// ── Helpers ──────────────────────────────────────────────────────────
async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json', ...opts.headers },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIcon').innerHTML = isError ? '&#10007;' : '&#10003;';
  document.getElementById('toastIcon').className = isError ? 'text-sm text-red-400' : 'text-sm text-green-400';
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3000);
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function parseConfigString(s) {
  const obj = {};
  if (!s || !s.trim()) return obj;
  s.trim().split(/\s+/).forEach(part => {
    const eq = part.indexOf('=');
    if (eq > 0) {
      let key = part.slice(0, eq);
      let val = part.slice(eq + 1);
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
        val = val.slice(1, -1).replace(/\\"/g, '"');
      obj[key] = val;
    }
  });
  return obj;
}

function serializeConfig(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => {
      const str = String(v);
      if (str.includes(' ') || str.includes('=') || str.includes('"')) return `${k}="${str.replace(/"/g, '\\"')}"`;
      return `${k}=${str}`;
    })
    .join(' ');
}

// ── Tabs ─────────────────────────────────────────────────────────────
function showTab(name) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('tab-active');
    btn.classList.add('text-gray-500');
  });
  const panel = document.getElementById('tab-' + name);
  if (panel) { panel.classList.remove('hidden'); panel.classList.add('fade-in'); }
  const btn = document.querySelector(`[data-tab="${name}"]`);
  if (btn) { btn.classList.add('tab-active'); btn.classList.remove('text-gray-500'); }

  if (name === 'logs') startLogPolling();
  else stopLogPolling();
  if (name === 'dashboard') {
    refreshDashboard();
    connectDashboardWs();
  } else {
    disconnectDashboardWs();
  }
  if (name === 'github') loadGithubFromCache();
  if (name === 'targets') refreshTargets();
  if (name === 'boards') refreshBoards();
  if (name === 'editor') refreshEditorList();
}

// ── Dashboard ────────────────────────────────────────────────────────
let dashboardWs = null;
let dashboardWsReconnectTimer = null;

function isDashboardVisible() {
  const panel = document.getElementById('tab-dashboard');
  return panel && !panel.classList.contains('hidden');
}

function getWsUrl() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/ws`;
}

function applyDashboardStatus(status) {
  if (!status) return;
  updateStatusBadge(status);
  const container = document.getElementById('boardStatusCards');
  if (boardsList.length > 0 && container) {
    const scrollY = window.scrollY;
    container.innerHTML = renderBoardStatusCards(boardsList, status);
    requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }
}

function connectDashboardWs() {
  if (!isDashboardVisible()) return;
  if (dashboardWs?.readyState === WebSocket.OPEN) return;
  try {
    dashboardWs = new WebSocket(getWsUrl());
    dashboardWs.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'board-update' && msg.status) applyDashboardStatus(msg.status);
      } catch (_) {}
    };
    dashboardWs.onclose = () => {
      dashboardWs = null;
      if (isDashboardVisible()) {
        dashboardWsReconnectTimer = setTimeout(connectDashboardWs, 3000);
      }
    };
    dashboardWs.onerror = () => { dashboardWs?.close(); };
  } catch (_) {}
}

function disconnectDashboardWs() {
  if (dashboardWsReconnectTimer) {
    clearTimeout(dashboardWsReconnectTimer);
    dashboardWsReconnectTimer = null;
  }
  if (dashboardWs) {
    dashboardWs.close();
    dashboardWs = null;
  }
}

function renderBoardStatusCards(boards, status, timestamp) {
  const ts = timestamp || Date.now();
  return boards.map(board => {
    const bs = status?.boards?.[board.name];
    const current = bs?.current || 'idle';
    const lastSend = bs?.lastSend ? new Date(bs.lastSend).toLocaleTimeString() : '--';
    const targets = bs?.targetCount || 0;
    const rendering = bs?.rendering ? '<span class="inline-block w-2 h-2 bg-yellow-400 rounded-full animate-pulse ml-1"></span>' : '';
    const previewUrl = `/api/board-preview/${encodeURIComponent(board.name)}?t=${ts}`;
    return `
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4">
        <div class="flex items-center justify-between mb-2">
          <h3 class="font-medium text-white">${esc(board.name)}</h3>
          <span class="text-xs text-gray-500">${esc(board.geo)}</span>
        </div>
        <p class="text-xs text-gray-500 mb-1">${esc(board.host)}</p>
        <div class="mt-2 pt-2 border-t border-gray-800 space-y-1">
          <p class="text-sm text-gray-300">Now: <span class="text-brand-400">${esc(current)}</span>${rendering}</p>
          <p class="text-xs text-gray-500">Targets: ${targets} &middot; Last sent: ${lastSend}</p>
          <div class="mt-3 min-h-[64px] w-full max-w-[256px]" style="aspect-ratio: 2/1;">
            <img src="${previewUrl}" alt="Preview of ${esc(current)}" class="rounded-lg border border-gray-700 bg-gray-950 w-full h-full object-contain"
              onerror="this.style.display='none'" style="image-rendering: pixelated; image-rendering: crisp-edges;">
          </div>
        </div>
      </div>`;
  }).join('');
}

function updateStatusBadge(status) {
  const badge = document.getElementById('statusBadge');
  if (!badge) return;
  if (status?.running) {
    badge.textContent = 'Running';
    badge.className = 'px-2.5 py-1 text-xs font-medium rounded-full bg-green-900/50 text-green-400';
  } else {
    badge.textContent = 'Stopped';
    badge.className = 'px-2.5 py-1 text-xs font-medium rounded-full bg-red-900/50 text-red-400';
  }
}


async function refreshDashboard() {
  try {
    const [configData, status, apps] = await Promise.all([
      api('/config'),
      api('/status'),
      api('/apps'),
    ]);

    boardsList = configData.boards || [];
    targetsList = configData.targets || [];
    appsList = apps;

    const enabledCount = targetsList.filter(t => t.enabled).length;
    document.getElementById('statBoards').textContent = boardsList.length;
    document.getElementById('statTargets').textContent = `${enabledCount} / ${targetsList.length}`;
    document.getElementById('statApps').textContent = apps.length;

    updateStatusBadge(status);

    const container = document.getElementById('boardStatusCards');
    if (boardsList.length === 0) {
      container.innerHTML = '<p class="text-gray-500 text-sm">No boards configured.</p>';
      return;
    }

    container.innerHTML = renderBoardStatusCards(boardsList, status);
  } catch (err) {
    toast(err.message, true);
  }
}

// ── Targets ──────────────────────────────────────────────────────────
async function refreshTargets() {
  try {
    const data = await api('/config');
    boardsList = data.boards || [];
    targetsList = data.targets || [];

    const container = document.getElementById('targetsList');
    if (targetsList.length === 0) {
      container.innerHTML = '<p class="text-gray-500 text-sm">No targets configured. Click "Add Target" to get started.</p>';
      return;
    }

    container.innerHTML = targetsList.map((t, i) => {
      const enabledClass = t.enabled ? 'bg-green-900/30 text-green-400' : 'bg-gray-800 text-gray-500';
      const enabledLabel = t.enabled ? 'ON' : 'OFF';
      const name = t.filename ? `${t.pixlet} (${t.filename})` : t.pixlet;
      return `
        <div class="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-center justify-between gap-4">
          <div class="flex items-center gap-3 min-w-0">
            <button onclick="toggleTarget(${i})" class="px-2 py-0.5 text-xs font-medium rounded ${enabledClass} hover:opacity-80 transition flex-shrink-0">${enabledLabel}</button>
            <div class="min-w-0">
              <p class="text-sm font-medium text-white truncate">${esc(name)}</p>
              <p class="text-xs text-gray-500 truncate">Board: ${esc(t.board)} &middot; Loop: ${t.looptime || 10}s${t.cache_minutes ? ` &middot; Cache: ${t.cache_minutes}m` : ''}</p>
              ${t.config ? `<p class="text-xs text-gray-600 truncate mt-0.5 font-mono">${esc(t.config.substring(0, 80))}${t.config.length > 80 ? '...' : ''}</p>` : ''}
            </div>
          </div>
          <div class="flex gap-1.5 flex-shrink-0">
            <button onclick="testTargetInBrowser(${i})" class="px-2.5 py-1 text-xs bg-brand-600/60 hover:bg-brand-600 text-white rounded-lg transition" title="Test in browser">Test</button>
            <button onclick="editTarget(${i})" class="px-2.5 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition">Edit</button>
            <button onclick="deleteTarget(${i})" class="px-2.5 py-1 text-xs bg-red-900/40 hover:bg-red-900/60 text-red-400 rounded-lg transition">Del</button>
          </div>
        </div>`;
    }).join('');
  } catch (err) {
    toast(err.message, true);
  }
}

async function toggleTarget(index) {
  try {
    const t = targetsList[index];
    await api(`/targets/${index}`, { method: 'PUT', body: { enabled: !t.enabled } });
    toast(`${t.pixlet} ${t.enabled ? 'disabled' : 'enabled'}`);
    refreshTargets();
  } catch (err) { toast(err.message, true); }
}

async function deleteTarget(index) {
  if (!confirm(`Delete target "${targetsList[index].pixlet}"?`)) return;
  try {
    await api(`/targets/${index}`, { method: 'DELETE' });
    toast('Target deleted');
    refreshTargets();
  } catch (err) { toast(err.message, true); }
}

function buildPreviewImageUrl(appName, config) {
  const params = new URLSearchParams({ app: appName, t: Date.now() });
  if (config) params.set('config', config);
  return '/api/preview/image?' + params.toString();
}

function openPreviewModal(appName, config) {
  const modal = document.getElementById('previewModal');
  const img = document.getElementById('previewModalImg');
  const title = document.getElementById('previewModalTitle');
  const loading = document.getElementById('previewModalLoading');
  const error = document.getElementById('previewModalError');

  title.textContent = appName ? `${appName} Preview` : 'App Preview';
  error.classList.add('hidden');
  loading.classList.remove('hidden');
  img.classList.add('hidden');
  img.onload = () => {
    loading.classList.add('hidden');
    img.classList.remove('hidden');
  };
  img.onerror = () => {
    loading.classList.add('hidden');
    error.classList.remove('hidden');
  };
  img.src = buildPreviewImageUrl(appName, config);
  modal.classList.remove('hidden');
}

function closePreviewModal() {
  document.getElementById('previewModal').classList.add('hidden');
  document.getElementById('previewModalImg').src = '';
}

function testTargetInBrowser(index) {
  const t = targetsList[index];
  if (!t) return;
  openPreviewModal(t.pixlet, t.config);
}

async function openAddTarget() {
  document.getElementById('targetModalTitle').textContent = 'Add Target';
  document.getElementById('tf_editIndex').value = '-1';
  document.getElementById('tf_config').value = '';
  document.getElementById('tf_looptime').value = '10';
  document.getElementById('tf_filename').value = '';
  document.getElementById('tf_cache_minutes').value = '0';
  document.getElementById('tf_enabled').checked = true;
  configRawMode = false;
  document.getElementById('tf_configRawToggle').checked = false;
  toggleConfigMode();

  if (appsList.length === 0) {
    try { appsList = await api('/apps'); } catch (_) {}
  }
  populateAppSelect();
  populateBoardCheckboxes([]);
  const sel = document.getElementById('tf_pixlet');
  loadConfigSchema(sel.value || '');
  loadAppMetadata(sel.value || '');
  document.getElementById('targetModal').classList.remove('hidden');
}

function editTarget(index) {
  const t = targetsList[index];
  document.getElementById('targetModalTitle').textContent = 'Edit Target';
  document.getElementById('tf_editIndex').value = index;
  document.getElementById('tf_config').value = t.config || '';
  document.getElementById('tf_looptime').value = t.looptime || 10;
  document.getElementById('tf_filename').value = t.filename || '';
  document.getElementById('tf_cache_minutes').value = t.cache_minutes || '0';
  document.getElementById('tf_enabled').checked = t.enabled !== false;
  configRawMode = false;
  document.getElementById('tf_configRawToggle').checked = false;
  toggleConfigMode();

  if (appsList.length === 0) {
    api('/apps').then(a => { appsList = a; populateAppSelect(t.pixlet); loadConfigSchema(t.pixlet, t.config); loadAppMetadata(t.pixlet); });
  } else {
    populateAppSelect(t.pixlet);
    loadConfigSchema(t.pixlet, t.config);
    loadAppMetadata(t.pixlet);
  }
  const selectedBoards = t.board.split(',').map(b => b.trim());
  populateBoardCheckboxes(selectedBoards);
  document.getElementById('targetModal').classList.remove('hidden');
}

function closeTargetModal() {
  document.getElementById('targetModal').classList.add('hidden');
}

function testAppInBrowser() {
  const pixlet = document.getElementById('tf_pixlet').value;
  if (!pixlet) {
    toast('Select an app first', true);
    return;
  }
  const config = configRawMode
    ? document.getElementById('tf_config').value.trim()
    : getConfigFromForm();
  openPreviewModal(pixlet, config);
}

function populateAppSelect(selected = '') {
  const sel = document.getElementById('tf_pixlet');
  const search = document.getElementById('tf_pixletSearch').value.toLowerCase();
  const filtered = appsList.filter(a => a.starFile && a.name.toLowerCase().includes(search));
  sel.innerHTML = filtered.map(a =>
    `<option value="${esc(a.name)}" ${a.name === selected ? 'selected' : ''}>${esc(a.name)}</option>`
  ).join('');
  sel.onchange = () => {
    loadConfigSchema(sel.value);
    loadAppMetadata(sel.value);
  };
}

function filterAppList() { populateAppSelect(document.getElementById('tf_pixlet').value); }

function populateBoardCheckboxes(selectedBoards) {
  const container = document.getElementById('tf_boardCheckboxes');
  container.innerHTML = boardsList.map(b => {
    const checked = selectedBoards.includes(b.name) ? 'checked' : '';
    return `
      <label class="flex items-center gap-1.5 bg-gray-800 rounded-lg px-3 py-1.5 cursor-pointer hover:bg-gray-750">
        <input type="checkbox" name="tf_board" value="${esc(b.name)}" ${checked} class="w-3.5 h-3.5 rounded bg-gray-700 border-gray-600 text-brand-500">
        <span class="text-sm text-gray-300">${esc(b.name)}</span>
      </label>`;
  }).join('');
}

function toggleConfigMode() {
  configRawMode = document.getElementById('tf_configRawToggle').checked;
  const structured = document.getElementById('tf_configStructured');
  const textarea = document.getElementById('tf_config');
  if (configRawMode) {
    structured.classList.add('hidden');
    textarea.classList.remove('hidden');
    textarea.value = getConfigFromForm();
  } else {
    textarea.classList.add('hidden');
    structured.classList.remove('hidden');
    const vals = parseConfigString(textarea.value);
    if (configSchema && configSchema.fields) {
      renderConfigForm(configSchema.fields, vals);
    }
  }
}

async function loadAppMetadata(appName) {
  const placeholder = document.getElementById('tf_metadataPlaceholder');
  const content = document.getElementById('tf_metadataContent');
  if (!appName) {
    placeholder.classList.remove('hidden');
    content.classList.add('hidden');
    placeholder.textContent = 'Select an app to see details';
    return;
  }
  try {
    const meta = await api(`/apps/${encodeURIComponent(appName)}/metadata`);
    placeholder.classList.add('hidden');
    content.classList.remove('hidden');
    document.getElementById('tf_metaName').textContent = meta.name || appName;
    document.getElementById('tf_metaSummary').textContent = meta.summary || '';
    document.getElementById('tf_metaDesc').textContent = meta.description || '';
    document.getElementById('tf_metaAuthorVal').textContent = meta.author || '—';
  } catch (_) {
    placeholder.classList.remove('hidden');
    content.classList.add('hidden');
    placeholder.textContent = 'No details available';
  }
}

async function loadConfigSchema(appName, initialConfig = '') {
  const container = document.getElementById('tf_configStructured');
  const loading = document.getElementById('tf_configLoading');
  configSchema = null;

  if (!appName) {
    loading.textContent = 'Select an app to see config options';
    loading.classList.remove('hidden');
    container.querySelectorAll('.config-field').forEach(el => el.remove());
    return;
  }

  loading.textContent = 'Loading config schema...';
  loading.classList.remove('hidden');
  container.querySelectorAll('.config-field').forEach(el => el.remove());

  try {
    const schema = await api(`/apps/${encodeURIComponent(appName)}/config-schema`);
    configSchema = schema;
    loading.classList.add('hidden');
    const values = parseConfigString(initialConfig);
    renderConfigForm(schema.fields, values);
  } catch (err) {
    loading.textContent = `Could not load schema: ${err.message}. Use raw mode.`;
    loading.classList.remove('hidden');
    document.getElementById('tf_config').value = initialConfig;
  }
}

function renderConfigForm(fields, values = {}) {
  const container = document.getElementById('tf_configStructured');
  const loading = document.getElementById('tf_configLoading');
  loading.classList.add('hidden');
  container.querySelectorAll('.config-field').forEach(el => el.remove());

  if (!fields || fields.length === 0) {
    loading.textContent = 'No config parameters found. Use raw mode for custom keys.';
    loading.classList.remove('hidden');
    return;
  }

  fields.forEach(f => {
    const div = document.createElement('div');
    div.className = 'config-field';
    const id = 'cfg_' + f.id.replace(/[^a-zA-Z0-9_]/g, '_');
    const val = values[f.id] !== undefined ? values[f.id] : (f.default ?? '');
    const vStr = String(val);

    if (f.type === 'boolean') {
      div.innerHTML = `
        <label class="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" data-config-key="${esc(f.id)}" id="${id}" ${vStr === 'true' || vStr === '1' ? 'checked' : ''} class="w-4 h-4 rounded bg-gray-700 border-gray-600 text-brand-500">
          <span class="text-sm text-gray-300">${esc(f.name)}</span>
        </label>
        ${f.desc ? `<p class="text-xs text-gray-500 mt-0.5 ml-6">${esc(f.desc)}</p>` : ''}`;
    } else if (f.type === 'dropdown' && f.options && f.options.length > 0) {
      const opts = f.options.map(o => `<option value="${esc(o.value)}" ${o.value === vStr ? 'selected' : ''}>${esc(o.display)}</option>`).join('');
      div.innerHTML = `
        <label class="block text-xs text-gray-400 mb-0.5">${esc(f.name)}</label>
        <select data-config-key="${esc(f.id)}" id="${id}" class="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-brand-500 outline-none">
          ${opts}
        </select>
        ${f.desc ? `<p class="text-xs text-gray-500 mt-0.5">${esc(f.desc)}</p>` : ''}`;
    } else if (f.type === 'location') {
      div.innerHTML = `
        <label class="block text-xs text-gray-400 mb-0.5">${esc(f.name)}</label>
        <textarea data-config-key="${esc(f.id)}" id="${id}" rows="4" placeholder='{"lat":"...","lng":"...","timezone":"..."}' class="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:ring-1 focus:ring-brand-500 outline-none font-mono">${esc(vStr)}</textarea>
        ${f.desc ? `<p class="text-xs text-gray-500 mt-0.5">${esc(f.desc)}</p>` : ''}`;
    } else {
      div.innerHTML = `
        <label class="block text-xs text-gray-400 mb-0.5">${esc(f.name)}</label>
        <input type="text" data-config-key="${esc(f.id)}" id="${id}" value="${esc(vStr)}" placeholder="${esc(f.default || '')}" class="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:ring-1 focus:ring-brand-500 outline-none">
        ${f.desc ? `<p class="text-xs text-gray-500 mt-0.5">${esc(f.desc)}</p>` : ''}`;
    }
    container.appendChild(div);
  });
}

function getConfigFromForm() {
  if (!configSchema || !configSchema.fields) return document.getElementById('tf_config').value;
  const obj = {};
  configSchema.fields.forEach(f => {
    const el = document.querySelector(`[data-config-key="${f.id}"]`);
    if (!el) return;
    if (f.type === 'boolean') {
      obj[f.id] = el.checked ? 'true' : 'false';
    } else {
      const v = el.value.trim();
      if (v) obj[f.id] = v;
    }
  });
  return serializeConfig(obj);
}

async function saveTarget(e) {
  e.preventDefault();
  const index = parseInt(document.getElementById('tf_editIndex').value);
  const pixlet = document.getElementById('tf_pixlet').value;
  const checkedBoards = [...document.querySelectorAll('input[name="tf_board"]:checked')].map(cb => cb.value);
  const board = checkedBoards.join(',');
  const config = configRawMode
    ? document.getElementById('tf_config').value.trim()
    : getConfigFromForm();
  const looptime = parseInt(document.getElementById('tf_looptime').value) || 10;
  const filename = document.getElementById('tf_filename').value.trim();
  const cacheMinutes = parseInt(document.getElementById('tf_cache_minutes').value, 10);
  const enabled = document.getElementById('tf_enabled').checked;

  if (!pixlet) return toast('Select a pixlet app', true);
  if (!board) return toast('Select at least one board', true);

  const body = { pixlet, board, config, looptime, enabled, cache_minutes: Math.max(0, cacheMinutes) || 0 };
  if (filename) body.filename = filename;

  try {
    if (index >= 0) {
      await api(`/targets/${index}`, { method: 'PUT', body });
      toast('Target updated');
    } else {
      await api('/targets', { method: 'POST', body });
      toast('Target added');
    }
    closeTargetModal();
    refreshTargets();
  } catch (err) { toast(err.message, true); }
}

// ── Boards ───────────────────────────────────────────────────────────
async function refreshBoards() {
  try {
    boardsList = await api('/boards');
    const container = document.getElementById('boardsList');
    if (boardsList.length === 0) {
      container.innerHTML = '<p class="text-gray-500 text-sm">No boards configured.</p>';
      return;
    }
    container.innerHTML = boardsList.map(b => `
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-center justify-between">
        <div>
          <p class="text-sm font-medium text-white">${esc(b.name)}</p>
          <p class="text-xs text-gray-500">${esc(b.host)} &middot; ${esc(b.geo)}</p>
        </div>
        <div class="flex gap-1.5">
          <button onclick="editBoard('${esc(b.name)}')" class="px-2.5 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition">Edit</button>
          <button onclick="deleteBoard('${esc(b.name)}')" class="px-2.5 py-1 text-xs bg-red-900/40 hover:bg-red-900/60 text-red-400 rounded-lg transition">Del</button>
        </div>
      </div>`).join('');
  } catch (err) { toast(err.message, true); }
}

function openAddBoard() {
  document.getElementById('boardModalTitle').textContent = 'Add Board';
  document.getElementById('bf_editName').value = '';
  document.getElementById('bf_name').value = '';
  document.getElementById('bf_name').disabled = false;
  document.getElementById('bf_host').value = '';
  document.getElementById('bf_geo').value = '128x64';
  document.getElementById('boardModal').classList.remove('hidden');
}

function editBoard(name) {
  const b = boardsList.find(x => x.name === name);
  if (!b) return;
  document.getElementById('boardModalTitle').textContent = 'Edit Board';
  document.getElementById('bf_editName').value = b.name;
  document.getElementById('bf_name').value = b.name;
  document.getElementById('bf_name').disabled = true;
  document.getElementById('bf_host').value = b.host;
  document.getElementById('bf_geo').value = b.geo;
  document.getElementById('boardModal').classList.remove('hidden');
}

function closeBoardModal() {
  document.getElementById('boardModal').classList.add('hidden');
}

async function saveBoard(e) {
  e.preventDefault();
  const editName = document.getElementById('bf_editName').value;
  const name = document.getElementById('bf_name').value.trim();
  const host = document.getElementById('bf_host').value.trim();
  const geo = document.getElementById('bf_geo').value;

  try {
    if (editName) {
      await api(`/boards/${encodeURIComponent(editName)}`, { method: 'PUT', body: { host, geo } });
      toast('Board updated');
    } else {
      await api('/boards', { method: 'POST', body: { name, host, geo } });
      toast('Board added');
    }
    closeBoardModal();
    refreshBoards();
  } catch (err) { toast(err.message, true); }
}

async function deleteBoard(name) {
  if (!confirm(`Delete board "${name}"? Targets using this board may break.`)) return;
  try {
    await api(`/boards/${encodeURIComponent(name)}`, { method: 'DELETE' });
    toast('Board deleted');
    refreshBoards();
  } catch (err) { toast(err.message, true); }
}

// ── Star Editor ──────────────────────────────────────────────────────
async function refreshEditorList() {
  if (appsList.length === 0) {
    try { appsList = await api('/apps'); } catch (_) {}
  }
  renderEditorAppList();
}

function renderEditorAppList() {
  const search = (document.getElementById('editorAppSearch')?.value || '').toLowerCase();
  const filtered = appsList.filter(a => a.starFile && a.name.toLowerCase().includes(search));
  const container = document.getElementById('editorAppList');
  container.innerHTML = filtered.map(a => `
    <button onclick="loadStarFile('${esc(a.name)}')"
      class="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-800 transition truncate ${a.name === editorCurrentApp ? 'bg-gray-800 text-brand-400' : 'text-gray-400'}">
      ${esc(a.name)}
    </button>`).join('');
}

function filterEditorApps() { renderEditorAppList(); }

async function loadStarFile(appName) {
  try {
    const result = await api(`/apps/${encodeURIComponent(appName)}/star`);
    editorCurrentApp = appName;
    editorOriginal = result.content;
    document.getElementById('starEditor').value = result.content;
    document.getElementById('editorFilename').textContent = `${appName}/${result.filename}`;
    document.getElementById('btnSaveStar').classList.remove('hidden');
    document.getElementById('btnRevert').classList.remove('hidden');
    document.getElementById('editorStatus').textContent = `Loaded ${result.content.length} characters`;
    renderEditorAppList();
  } catch (err) {
    toast(err.message, true);
  }
}

async function saveStarFile() {
  if (!editorCurrentApp) return;
  const content = document.getElementById('starEditor').value;
  try {
    await api(`/apps/${encodeURIComponent(editorCurrentApp)}/star`, {
      method: 'PUT',
      body: { content },
    });
    editorOriginal = content;
    document.getElementById('editorStatus').textContent = 'Saved successfully. Original backed up as .bak';
    toast('Star file saved');
  } catch (err) { toast(err.message, true); }
}

function revertStarFile() {
  if (!editorOriginal) return;
  document.getElementById('starEditor').value = editorOriginal;
  document.getElementById('editorStatus').textContent = 'Reverted to last saved version';
  toast('Reverted');
}

// ── GitHub Sync ──────────────────────────────────────────────────────
let githubCompareResult = null;

function renderGithubResult(result) {
  githubCompareResult = result;

  document.getElementById('githubStatus').innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4">
        <p class="text-xs text-gray-500 uppercase tracking-wider mb-1">Remote Apps</p>
        <p class="text-xl font-bold text-white">${result.remoteCount}</p>
      </div>
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4">
        <p class="text-xs text-gray-500 uppercase tracking-wider mb-1">Local Apps</p>
        <p class="text-xl font-bold text-white">${result.localCount}</p>
      </div>
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4">
        <p class="text-xs text-gray-500 uppercase tracking-wider mb-1">New Available</p>
        <p class="text-xl font-bold text-brand-400">${result.newApps.length}</p>
      </div>
      <div class="bg-gray-900 border border-gray-800 rounded-xl p-4">
        <p class="text-xs text-gray-500 uppercase tracking-wider mb-1">Local Only</p>
        <p class="text-xl font-bold text-yellow-400">${result.localOnly.length}</p>
      </div>
    </div>`;

  const container = document.getElementById('githubResults');
  if (result.newApps.length === 0) {
    container.innerHTML = '<p class="text-sm text-gray-400 mt-2">All remote apps are installed locally. You\'re up to date!</p>';
  } else {
    renderGithubAppsList(result.newApps);
  }
}

function renderGithubAppsList(apps) {
  const container = document.getElementById('githubResults');
  const search = (document.getElementById('githubAppSearch')?.value || '').toLowerCase().trim();
  const filtered = search
    ? apps.filter(name => name.toLowerCase().includes(search))
    : apps;
  const githubBase = 'https://github.com/tidbyt/community/tree/main/apps';

  const listContainer = document.getElementById('githubAppsList');
  if (listContainer) {
    // Only update list and count—don't replace search input (keeps focus)
    document.getElementById('githubAppsCount').textContent = `New Apps Available (${filtered.length}${search ? ` of ${apps.length}` : ''})`;
    listContainer.innerHTML = filtered.length === 0
      ? `<p class="text-sm text-gray-500 py-4">No apps match "${esc(search)}"</p>`
      : filtered.map(name => `
        <div class="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 flex items-center justify-between gap-3">
          <a href="${githubBase}/${encodeURIComponent(name)}" target="_blank" rel="noopener" class="text-sm text-brand-400 hover:underline truncate flex-1 min-w-0">${esc(name)}</a>
          <div class="flex items-center gap-2 flex-shrink-0">
            <a href="${githubBase}/${encodeURIComponent(name)}" target="_blank" rel="noopener" class="px-2.5 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition">View on GitHub</a>
            <button onclick="downloadApp('${esc(name)}', this)" class="px-2.5 py-1 text-xs bg-brand-600 hover:bg-brand-700 text-white rounded-lg transition">Download</button>
          </div>
        </div>`).join('');
    return;
  }

  // Initial render: create full structure including search input
  container.innerHTML = `
    <h3 id="githubAppsCount" class="text-sm font-semibold text-white mb-2 flex-shrink-0">New Apps Available (${filtered.length}${search ? ` of ${apps.length}` : ''})</h3>
    <input id="githubAppSearch" type="text" placeholder="Search apps..." oninput="filterGithubApps()" class="w-full mb-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:ring-1 focus:ring-brand-500 outline-none flex-shrink-0">
    <div id="githubAppsList" class="flex-1 min-h-0 overflow-y-auto space-y-1">
      ${filtered.length === 0 ? `<p class="text-sm text-gray-500 py-4">No apps match "${esc(search)}"</p>` : filtered.map(name => `
        <div class="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 flex items-center justify-between gap-3">
          <a href="${githubBase}/${encodeURIComponent(name)}" target="_blank" rel="noopener" class="text-sm text-brand-400 hover:underline truncate flex-1 min-w-0">${esc(name)}</a>
          <div class="flex items-center gap-2 flex-shrink-0">
            <a href="${githubBase}/${encodeURIComponent(name)}" target="_blank" rel="noopener" class="px-2.5 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition">View on GitHub</a>
            <button onclick="downloadApp('${esc(name)}', this)" class="px-2.5 py-1 text-xs bg-brand-600 hover:bg-brand-700 text-white rounded-lg transition">Download</button>
          </div>
        </div>`).join('')}
    </div>`;
}

function filterGithubApps() {
  if (!githubCompareResult || githubCompareResult.newApps.length === 0) return;
  renderGithubAppsList(githubCompareResult.newApps);
}

/** Load from cache when opening the GitHub tab (instant if cached, fetches if stale) */
async function loadGithubFromCache() {
  try {
    const result = await api('/github/compare');
    renderGithubResult(result);
  } catch (_) {
    document.getElementById('githubStatus').innerHTML = '';
    document.getElementById('githubResults').innerHTML = '';
  }
}

async function checkGithub() {
  const btn = document.getElementById('btnCheckGithub');
  btn.textContent = 'Checking...';
  btn.disabled = true;

  try {
    const result = await api('/github/compare');
    renderGithubResult(result);
  } catch (err) {
    document.getElementById('githubStatus').innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
  } finally {
    btn.textContent = 'Check for Updates';
    btn.disabled = false;
  }
}

async function downloadApp(name, btn) {
  btn.textContent = 'Downloading...';
  btn.disabled = true;
  try {
    const result = await api(`/github/download/${encodeURIComponent(name)}`, { method: 'POST' });
    const ok = result.files.filter(f => f.status === 'ok').length;
    btn.textContent = `Done (${ok} files)`;
    btn.className = 'px-2.5 py-1 text-xs bg-green-900/50 text-green-400 rounded-lg';
    toast(`Downloaded ${name}`);
    // Refresh apps list
    try { appsList = await api('/apps'); } catch (_) {}
  } catch (err) {
    btn.textContent = 'Error';
    btn.className = 'px-2.5 py-1 text-xs bg-red-900/50 text-red-400 rounded-lg';
    toast(err.message, true);
  }
}

// ── Logs ─────────────────────────────────────────────────────────────
async function refreshLogs() {
  try {
    const logs = await api('/logs');
    const container = document.getElementById('logContainer');
    if (logs.length === 0) {
      container.innerHTML = '<p class="text-gray-500 text-sm">No logs yet.</p>';
      return;
    }
    container.innerHTML = logs.map(l => {
      const ts = new Date(l.ts).toLocaleTimeString();
      const isError = l.msg.includes('ERROR');
      const color = isError ? 'text-red-400' : 'text-gray-400';
      return `<div class="log-line ${color}"><span class="text-gray-600">${ts}</span> ${esc(l.msg)}</div>`;
    }).join('');

    if (document.getElementById('logAutoScroll')?.checked) {
      container.scrollTop = container.scrollHeight;
    }
  } catch (_) {}
}

function startLogPolling() {
  stopLogPolling();
  refreshLogs();
  logPollTimer = setInterval(refreshLogs, 3000);
}

function stopLogPolling() {
  if (logPollTimer) { clearInterval(logPollTimer); logPollTimer = null; }
}

// ── Scheduler Controls ───────────────────────────────────────────────
async function restartScheduler() {
  try {
    await api('/restart', { method: 'POST' });
    toast('Scheduler restarted');
    refreshDashboard();
  } catch (err) { toast(err.message, true); }
}

// ── Init ─────────────────────────────────────────────────────────────
refreshDashboard();
if (document.getElementById('tab-dashboard') && !document.getElementById('tab-dashboard').classList.contains('hidden')) {
  connectDashboardWs();
}
