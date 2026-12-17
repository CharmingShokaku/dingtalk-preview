const CONTAINERS = {
  mobile: {
    defaultMode: 'miniapp',
    modes: {
      miniapp: { name: '微应用', width: 375, height: 812 },
      immersive: { name: '沉浸式', width: 375, height: 812 }
    }
  },
  pc: {
    defaultMode: 'workbench',
    modes: {
      workbench: { name: '工作台内嵌', width: 1280, height: 800 },
      window: { name: '独立窗口', width: 1024, height: 720 },
      sidebar: { name: '聊天侧边栏', width: 380, height: 720 }
    }
  }
};

const mobileBtn = document.getElementById('dtp-dev-mobile');
const pcBtn = document.getElementById('dtp-dev-pc');
const modeSelect = document.getElementById('dtp-mode-select');
const sizeLabel = document.getElementById('dtp-size-label');
const targetInput = document.getElementById('dtp-target-input');
const refreshBtn = document.getElementById('dtp-refresh-btn');

const mobileShell = document.getElementById('dtp-mobile-shell');
const mobileNavbar = document.getElementById('dtp-mobile-navbar');
const mobileTitle = document.getElementById('dtp-mobile-title');
const mobileBody = document.getElementById('dtp-mobile-body');

const pcShell = document.getElementById('dtp-pc-shell');
const pcWorkbenchWrap = document.getElementById('dtp-pc-workbench-wrap');
const pcWindowWrap = document.getElementById('dtp-pc-window-wrap');
const pcSidebarWrap = document.getElementById('dtp-pc-sidebar-wrap');
const pcBodyWorkbench = document.getElementById('dtp-pc-body-workbench');
const pcBodyWindow = document.getElementById('dtp-pc-body-window');
const pcBodySidebar = document.getElementById('dtp-pc-body-sidebar');

const iframe = document.getElementById('dtp-iframe');

function readInitialParams() {
  const params = new URLSearchParams(window.location.search);
  const rawDevice = params.get('device');
  const device = rawDevice === 'pc' ? 'pc' : 'mobile';
  const rawMode = params.get('mode');
  const validModes = CONTAINERS[device].modes;
  const mode = rawMode && Object.prototype.hasOwnProperty.call(validModes, rawMode)
    ? rawMode
    : CONTAINERS[device].defaultMode;
  const rawPath = params.get('path');
  return {
    device,
    mode,
    path: rawPath ? normalizePath(rawPath) : null
  };
}

function normalizePath(value) {
  if (!value) return '/';
  return value.startsWith('/') ? value : `/${value}`;
}

const initial = readInitialParams();
const state = {
  device: initial.device,
  mode: initial.mode
};
const lastMode = {
  mobile: CONTAINERS.mobile.defaultMode,
  pc: CONTAINERS.pc.defaultMode,
  [state.device]: state.mode
};

let currentPath = initial.path || '/';
let targetDisplay = '';
let pendingScrollRatio = null;
let scrollRestoreTimer = null;
let lastTargetKey = '';
let lastTargetAppliedAt = 0;

function syncUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('device', state.device);
  url.searchParams.set('mode', state.mode);
  url.searchParams.set('path', currentPath);
  history.replaceState(null, '', url.toString());
}

function populateModeOptions() {
  const modes = CONTAINERS[state.device].modes;
  modeSelect.innerHTML = '';
  for (const [key, spec] of Object.entries(modes)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = spec.name;
    if (key === state.mode) opt.selected = true;
    modeSelect.appendChild(opt);
  }
}

function captureIframeState() {
  let path = currentPath;
  let scrollRatio = null;

  try {
    const loc = iframe.contentWindow && iframe.contentWindow.location;
    if (loc && loc.href && loc.href !== 'about:blank' && loc.origin === window.location.origin) {
      path = normalizePath(`${loc.pathname}${loc.search}${loc.hash}`);
    }
  } catch {}

  try {
    const se = iframe.contentDocument && iframe.contentDocument.scrollingElement;
    if (se) {
      const maxScroll = se.scrollHeight - se.clientHeight;
      scrollRatio = maxScroll > 0 ? se.scrollTop / maxScroll : 0;
    }
  } catch {}

  return { path, scrollRatio };
}

function syncMobileStyle() {
  try {
    const doc = iframe.contentDocument;
    if (!doc) return;
    const existing = doc.getElementById('dtp-mobile-style');
    if (state.device === 'mobile') {
      if (!existing) {
        const style = doc.createElement('style');
        style.id = 'dtp-mobile-style';
        style.textContent = 'html{scrollbar-width:none}::-webkit-scrollbar{display:none}';
        (doc.head || doc.documentElement).appendChild(style);
      }
    } else if (existing) {
      existing.remove();
    }
  } catch {}
}

function syncTitle() {
  try {
    const title = iframe.contentDocument && iframe.contentDocument.title;
    if (!title) return;
    mobileTitle.textContent = title;
    document.querySelectorAll('.dtp-pc-doc-title').forEach(el => {
      el.textContent = title;
    });
  } catch {}
}

function scheduleScrollRestore() {
  if (scrollRestoreTimer) {
    clearInterval(scrollRestoreTimer);
    scrollRestoreTimer = null;
  }
  if (pendingScrollRatio === null || pendingScrollRatio <= 0) {
    pendingScrollRatio = null;
    return;
  }
  const ratio = pendingScrollRatio;
  let attempts = 0;

  const apply = () => {
    attempts += 1;
    try {
      const se = iframe.contentDocument && iframe.contentDocument.scrollingElement;
      if (se) {
        const maxScroll = se.scrollHeight - se.clientHeight;
        if (maxScroll > 0) {
          se.scrollTop = Math.round(ratio * maxScroll);
        }
      }
    } catch {}

    if (attempts >= 10) {
      clearInterval(scrollRestoreTimer);
      scrollRestoreTimer = null;
      pendingScrollRatio = null;
    }
  };

  apply();
  scrollRestoreTimer = setInterval(apply, 100);
}

iframe.addEventListener('load', () => {
  try {
    const loc = iframe.contentWindow && iframe.contentWindow.location;
    if (!loc || loc.href === 'about:blank') return;
    if (loc.origin === window.location.origin) {
      currentPath = normalizePath(`${loc.pathname}${loc.search}${loc.hash}`);
      syncUrl();
    }
  } catch {}

  syncMobileStyle();
  syncTitle();
  scheduleScrollRestore();
});

function getTargetBody() {
  if (state.device === 'mobile') {
    return mobileBody;
  }
  if (state.mode === 'workbench') return pcBodyWorkbench;
  if (state.mode === 'window') return pcBodyWindow;
  return pcBodySidebar;
}

function renderShell({ navigateIfMoved = true } = {}) {
  const isMobile = state.device === 'mobile';
  const spec = CONTAINERS[state.device].modes[state.mode];

  mobileBtn.setAttribute('aria-pressed', String(isMobile));
  pcBtn.setAttribute('aria-pressed', String(!isMobile));
  populateModeOptions();
  sizeLabel.textContent = `${spec.width}×${spec.height}`;

  if (isMobile) {
    mobileShell.style.display = 'flex';
    pcShell.style.display = 'none';
    mobileNavbar.style.display = state.mode === 'miniapp' ? 'flex' : 'none';
  } else {
    mobileShell.style.display = 'none';
    pcShell.style.display = 'flex';
    pcShell.style.width = `${spec.width}px`;
    pcShell.style.height = `${spec.height}px`;

    pcWorkbenchWrap.style.display = state.mode === 'workbench' ? 'flex' : 'none';
    pcWindowWrap.style.display = state.mode === 'window' ? 'flex' : 'none';
    pcSidebarWrap.style.display = state.mode === 'sidebar' ? 'flex' : 'none';
  }

  const targetBody = getTargetBody();
  if (iframe.parentElement !== targetBody) {
    if (navigateIfMoved) {
      const snap = captureIframeState();
      currentPath = snap.path;
      pendingScrollRatio = snap.scrollRatio;
      iframe.setAttribute('src', currentPath);
    }
    targetBody.appendChild(iframe);
  } else {
    syncMobileStyle();
  }

  syncUrl();
}

function reloadKeepingState() {
  const snap = captureIframeState();
  currentPath = snap.path;
  pendingScrollRatio = snap.scrollRatio;
  syncUrl();
  try {
    const loc = iframe.contentWindow && iframe.contentWindow.location;
    if (loc && loc.href !== 'about:blank') {
      loc.reload();
      return;
    }
  } catch {}
  iframe.setAttribute('src', currentPath);
}

function setTargetInputDisplay(displayText) {
  targetDisplay = displayText || '';
  if (document.activeElement !== targetInput || targetInput.readOnly) {
    targetInput.value = targetDisplay;
    targetInput.title = targetDisplay;
  }
  targetInput.classList.remove('dtp-target-error');
}

function applyTargetState(data, { navigateToEntry = false } = {}) {
  const t = data && data.target ? data.target : {};
  const key = `${t.type || ''}|${t.display || ''}|${t.entry || ''}`;
  const isRecentDuplicate = key === lastTargetKey && Date.now() - lastTargetAppliedAt < 800;

  setTargetInputDisplay(t.display || '');

  if (navigateToEntry && !isRecentDuplicate) {
    pendingScrollRatio = null;
    currentPath = normalizePath(t.entry || '/');
    syncUrl();
    iframe.setAttribute('src', currentPath);
  }

  lastTargetKey = key;
  lastTargetAppliedAt = Date.now();
}

async function fetchState() {
  const res = await fetch('/__dtp/api/state', { cache: 'no-store' });
  if (!res.ok) throw new Error('获取预览状态失败');
  return res.json();
}

async function submitTargetInput() {
  const raw = targetInput.value.trim();
  if (!raw) {
    targetInput.classList.add('dtp-target-error');
    targetInput.title = '请输入预览目标地址或本地路径';
    return;
  }

  try {
    const res = await fetch('/__dtp/api/target', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: raw })
    });
    const data = await res.json();
    if (!res.ok) {
      targetInput.classList.add('dtp-target-error');
      targetInput.title = data.error || '更新预览目标失败';
      return;
    }

    targetInput.readOnly = true;
    targetInput.blur();
    applyTargetState(data, { navigateToEntry: true });
  } catch (err) {
    targetInput.classList.add('dtp-target-error');
    targetInput.title = err && err.message ? err.message : '网络请求失败';
  }
}

targetInput.addEventListener('click', () => {
  if (!targetInput.readOnly) return;
  targetInput.readOnly = false;
  targetInput.classList.remove('dtp-target-error');
  targetInput.select();
});

targetInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void submitTargetInput();
  } else if (e.key === 'Escape') {
    targetInput.readOnly = true;
    targetInput.classList.remove('dtp-target-error');
    targetInput.value = targetDisplay;
    targetInput.title = targetDisplay;
    targetInput.blur();
  }
});

targetInput.addEventListener('blur', () => {
  if (!targetInput.readOnly && !targetInput.classList.contains('dtp-target-error')) {
    targetInput.readOnly = true;
    targetInput.value = targetDisplay;
    targetInput.title = targetDisplay;
  }
});

function switchDevice(nextDevice) {
  if (state.device === nextDevice) return;
  state.device = nextDevice;
  state.mode = lastMode[nextDevice];
  renderShell();
}

mobileBtn.addEventListener('click', () => switchDevice('mobile'));
pcBtn.addEventListener('click', () => switchDevice('pc'));

modeSelect.addEventListener('change', () => {
  state.mode = modeSelect.value;
  lastMode[state.device] = state.mode;
  renderShell();
});

refreshBtn.addEventListener('click', reloadKeepingState);

function connectSse() {
  const es = new EventSource('/__dtp/api/events');
  es.onmessage = async event => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    if (payload.type === 'reload') {
      reloadKeepingState();
    } else if (payload.type === 'target') {
      try {
        const data = await fetchState();
        applyTargetState(data, { navigateToEntry: true });
      } catch {}
    }
  };
}

async function init() {
  renderShell({ navigateIfMoved: false });
  try {
    const data = await fetchState();
    setTargetInputDisplay(data.target && data.target.display);
    if (!initial.path) {
      currentPath = normalizePath((data.target && data.target.entry) || '/');
    }
  } catch {}
  syncUrl();
  iframe.setAttribute('src', currentPath);
  connectSse();
}

void init();
