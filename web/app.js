const MOBILE_PRESETS = [
  { w: 375, h: 812, text: '375×812 · iPhone X', title: 'iPhone X / 11 Pro' },
  { w: 390, h: 844, text: '390×844 · iPhone 14', title: 'iPhone 12–14' },
  { w: 393, h: 852, text: '393×852 · iPhone 16', title: 'iPhone 15 / 16' },
  { w: 430, h: 932, text: '430×932 · Pro Max', title: 'iPhone Pro Max' },
  { w: 360, h: 800, text: '360×800 · Android', title: 'Android' },
  { w: 412, h: 915, text: '412×915 · Android 大屏', title: 'Android 大屏' }
];

const CONTAINERS = {
  mobile: {
    defaultMode: 'miniapp',
    modes: {
      miniapp: {
        name: '微应用',
        defaultSize: { w: 375, h: 812 },
        presets: MOBILE_PRESETS
      },
      immersive: {
        name: '沉浸式',
        defaultSize: { w: 375, h: 812 },
        presets: MOBILE_PRESETS
      }
    }
  },
  pc: {
    defaultMode: 'workbench',
    modes: {
      workbench: {
        name: '工作台内嵌',
        defaultSize: { w: 1440, h: 900 },
        presets: [
          { w: 1280, h: 720, text: '1280×720', title: '1280×720' },
          { w: 1366, h: 768, text: '1366×768', title: '1366×768' },
          { w: 1440, h: 900, text: '1440×900', title: '1440×900' },
          { w: 1536, h: 826, text: '1536×826 · 1080p 125%', title: '1080p·125% 缩放' },
          { w: 1920, h: 1032, text: '1920×1032 · 1080p 最大化', title: '1080p 最大化' }
        ]
      },
      window: {
        name: '独立窗口',
        defaultSize: { w: 1024, h: 720 },
        presets: [
          { w: 1024, h: 720, text: '1024×720', title: '1024×720' },
          { w: 1200, h: 800, text: '1200×800', title: '1200×800' },
          { w: 1440, h: 900, text: '1440×900', title: '1440×900' }
        ]
      },
      sidebar: {
        name: '聊天侧边栏',
        defaultSize: { w: 380, h: 720 },
        presets: [
          { w: 380, h: 720, text: '380×720', title: '380×720' },
          { w: 420, h: 860, text: '420×860', title: '420×860' },
          { w: 380, h: 900, text: '380×900', title: '380×900' }
        ]
      }
    }
  }
};

const MIN_DIM = 280;
const MAX_DIM = 3840;

const mobileBtn = document.getElementById('dtp-dev-mobile');
const pcBtn = document.getElementById('dtp-dev-pc');
const modeSelect = document.getElementById('dtp-mode-select');
const sizeSelect = document.getElementById('dtp-size-select');
const customSizeWrap = document.getElementById('dtp-custom-size');
const customWInput = document.getElementById('dtp-custom-w');
const customHInput = document.getElementById('dtp-custom-h');
const customCloseBtn = document.getElementById('dtp-custom-close');
const fitBtn = document.getElementById('dtp-fit-btn');
const fitText = document.getElementById('dtp-fit-text');
const targetInput = document.getElementById('dtp-target-input');
const recentList = document.getElementById('dtp-recent');
const refreshBtn = document.getElementById('dtp-refresh-btn');

const mainEl = document.getElementById('dtp-main');
const stageEl = document.getElementById('dtp-stage');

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

function isValidDim(n) {
  return Number.isInteger(n) && n >= MIN_DIM && n <= MAX_DIM;
}

function sizeStorageKey(device, mode) {
  return `dtp-size:${device}:${mode}`;
}

function loadStoredSize(device, mode) {
  try {
    const raw = localStorage.getItem(sizeStorageKey(device, mode));
    if (!raw) return null;
    const match = /^(\d+)x(\d+)$/.exec(raw);
    if (!match) return null;
    const w = Number(match[1]);
    const h = Number(match[2]);
    return isValidDim(w) && isValidDim(h) ? { w, h } : null;
  } catch {
    return null;
  }
}

function saveStoredSize(device, mode, w, h) {
  try {
    localStorage.setItem(sizeStorageKey(device, mode), `${w}x${h}`);
  } catch {}
}

function resolveSizeFor(device, mode) {
  return loadStoredSize(device, mode) || CONTAINERS[device].modes[mode].defaultSize;
}

function normalizePath(value) {
  if (!value) return '/';
  return value.startsWith('/') ? value : `/${value}`;
}

function readInitialParams() {
  const params = new URLSearchParams(window.location.search);
  const rawDevice = params.get('device');
  const device = rawDevice === 'pc' ? 'pc' : 'mobile';
  const rawMode = params.get('mode');
  const validModes = CONTAINERS[device].modes;
  const mode = rawMode && Object.prototype.hasOwnProperty.call(validModes, rawMode)
    ? rawMode
    : CONTAINERS[device].defaultMode;

  const urlW = Number(params.get('w'));
  const urlH = Number(params.get('h'));
  const size = isValidDim(urlW) && isValidDim(urlH)
    ? { w: urlW, h: urlH }
    : resolveSizeFor(device, mode);

  const rawPath = params.get('path');
  const rawTarget = params.get('target');
  const fit = params.get('fit') === '1';

  return {
    device,
    mode,
    w: size.w,
    h: size.h,
    fit,
    path: rawPath ? normalizePath(rawPath) : null,
    target: rawTarget && rawTarget.trim() ? rawTarget.trim() : null
  };
}

const initial = readInitialParams();
const state = {
  device: initial.device,
  mode: initial.mode,
  w: initial.w,
  h: initial.h,
  fit: initial.fit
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
  url.searchParams.delete('target');
  url.searchParams.set('device', state.device);
  url.searchParams.set('mode', state.mode);
  url.searchParams.set('w', String(state.w));
  url.searchParams.set('h', String(state.h));
  url.searchParams.set('path', currentPath);
  if (state.fit) {
    url.searchParams.set('fit', '1');
  } else {
    url.searchParams.delete('fit');
  }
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

function populateSizeOptions() {
  const presets = CONTAINERS[state.device].modes[state.mode].presets;
  const activeKey = `${state.w}x${state.h}`;
  let matchedPreset = false;

  sizeSelect.innerHTML = '';
  for (const p of presets) {
    const opt = document.createElement('option');
    const key = `${p.w}x${p.h}`;
    opt.value = key;
    opt.textContent = p.text;
    opt.title = p.title;
    if (key === activeKey) {
      opt.selected = true;
      matchedPreset = true;
    }
    sizeSelect.appendChild(opt);
  }

  if (!matchedPreset) {
    const customOpt = document.createElement('option');
    customOpt.value = activeKey;
    customOpt.textContent = `${state.w}×${state.h} · 自定义`;
    customOpt.title = `自定义 ${state.w}×${state.h}`;
    customOpt.selected = true;
    sizeSelect.appendChild(customOpt);
  }

  const triggerOpt = document.createElement('option');
  triggerOpt.value = '__custom__';
  triggerOpt.textContent = '自定义…';
  sizeSelect.appendChild(triggerOpt);
}

function applyFit() {
  const activeShell = state.device === 'mobile' ? mobileShell : pcShell;
  const inactiveShell = state.device === 'mobile' ? pcShell : mobileShell;

  inactiveShell.style.transform = '';
  inactiveShell.style.transformOrigin = '';

  if (!state.fit) {
    stageEl.style.width = '';
    stageEl.style.height = '';
    activeShell.style.transform = '';
    activeShell.style.transformOrigin = '';
    fitBtn.setAttribute('aria-pressed', 'false');
    fitText.textContent = '100%';
    fitBtn.title = '适应窗口缩放（当前 1:1 真实尺寸）';
    return;
  }

  const mainStyle = getComputedStyle(mainEl);
  const padX = parseFloat(mainStyle.paddingLeft) + parseFloat(mainStyle.paddingRight);
  const padY = parseFloat(mainStyle.paddingTop) + parseFloat(mainStyle.paddingBottom);
  const availW = Math.max(120, mainEl.clientWidth - padX);
  const availH = Math.max(120, mainEl.clientHeight - padY);
  const scale = Math.min(1, availW / state.w, availH / state.h);

  fitBtn.setAttribute('aria-pressed', 'true');
  if (scale < 1) {
    stageEl.style.width = `${Math.round(state.w * scale)}px`;
    stageEl.style.height = `${Math.round(state.h * scale)}px`;
    activeShell.style.transform = `scale(${scale})`;
    activeShell.style.transformOrigin = 'top left';
    fitText.textContent = `${Math.round(scale * 100)}%`;
    fitBtn.title = '缩放预览时 Inspect 定位可能偏移，精确调试请切回 100%';
  } else {
    stageEl.style.width = '';
    stageEl.style.height = '';
    activeShell.style.transform = '';
    activeShell.style.transformOrigin = '';
    fitText.textContent = '适应';
    fitBtn.title = '已适应窗口（100% 展示）';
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

  mobileBtn.setAttribute('aria-pressed', String(isMobile));
  pcBtn.setAttribute('aria-pressed', String(!isMobile));
  populateModeOptions();
  populateSizeOptions();

  if (isMobile) {
    mobileShell.style.display = 'flex';
    mobileShell.style.width = `${state.w}px`;
    mobileShell.style.height = `${state.h}px`;
    pcShell.style.display = 'none';
    mobileNavbar.style.display = state.mode === 'miniapp' ? 'flex' : 'none';
  } else {
    mobileShell.style.display = 'none';
    pcShell.style.display = 'flex';
    pcShell.style.width = `${state.w}px`;
    pcShell.style.height = `${state.h}px`;
    pcShell.classList.toggle('dtp-mode-workbench', state.mode === 'workbench');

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

  applyFit();
  syncUrl();
}

function closeCustomEditor() {
  customSizeWrap.hidden = true;
  customWInput.classList.remove('dtp-input-error');
  customHInput.classList.remove('dtp-input-error');
  populateSizeOptions();
}

function openCustomEditor() {
  customWInput.value = String(state.w);
  customHInput.value = String(state.h);
  customWInput.classList.remove('dtp-input-error');
  customHInput.classList.remove('dtp-input-error');
  customSizeWrap.hidden = false;
  customWInput.focus();
  customWInput.select();
}

function commitCustomSize() {
  if (customSizeWrap.hidden) return;
  const w = Number(customWInput.value);
  const h = Number(customHInput.value);
  const wValid = isValidDim(w);
  const hValid = isValidDim(h);

  customWInput.classList.toggle('dtp-input-error', !wValid);
  customHInput.classList.toggle('dtp-input-error', !hValid);

  if (!wValid || !hValid) {
    return;
  }

  state.w = w;
  state.h = h;
  saveStoredSize(state.device, state.mode, w, h);
  closeCustomEditor();
  renderShell();
}

sizeSelect.addEventListener('change', () => {
  const val = sizeSelect.value;
  if (val === '__custom__') {
    openCustomEditor();
    return;
  }
  const match = /^(\d+)x(\d+)$/.exec(val);
  if (!match) return;
  state.w = Number(match[1]);
  state.h = Number(match[2]);
  saveStoredSize(state.device, state.mode, state.w, state.h);
  closeCustomEditor();
  renderShell();
});

[customWInput, customHInput].forEach(input => {
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitCustomSize();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCustomEditor();
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (customSizeWrap.hidden) return;
      if (customSizeWrap.contains(document.activeElement)) return;
      commitCustomSize();
    }, 0);
  });
});

customCloseBtn.addEventListener('mousedown', e => {
  e.preventDefault();
});

customCloseBtn.addEventListener('click', () => {
  closeCustomEditor();
});

fitBtn.addEventListener('click', () => {
  state.fit = !state.fit;
  applyFit();
  syncUrl();
});

window.addEventListener('resize', () => {
  if (state.fit) applyFit();
});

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

function populateRecentList(recent) {
  if (!recentList) return;
  recentList.innerHTML = '';
  if (!Array.isArray(recent)) return;
  for (const item of recent) {
    const val = item && (item.target || item.display);
    if (!val) continue;
    const opt = document.createElement('option');
    opt.value = val;
    recentList.appendChild(opt);
  }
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

  populateRecentList(data && data.recent);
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
  const size = resolveSizeFor(state.device, state.mode);
  state.w = size.w;
  state.h = size.h;
  closeCustomEditor();
  renderShell();
}

mobileBtn.addEventListener('click', () => switchDevice('mobile'));
pcBtn.addEventListener('click', () => switchDevice('pc'));

modeSelect.addEventListener('change', () => {
  state.mode = modeSelect.value;
  lastMode[state.device] = state.mode;
  const size = resolveSizeFor(state.device, state.mode);
  state.w = size.w;
  state.h = size.h;
  closeCustomEditor();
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
  connectSse();

  let targetFailed = false;
  if (initial.target) {
    try {
      const res = await fetch('/__dtp/api/target', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: initial.target })
      });
      const data = await res.json();
      if (res.ok) {
        applyTargetState(data, { navigateToEntry: true });
        return;
      }
      targetFailed = true;
      targetDisplay = initial.target;
      targetInput.value = initial.target;
      targetInput.classList.add('dtp-target-error');
      targetInput.title = data.error || '更新预览目标失败';
    } catch (err) {
      targetFailed = true;
      targetDisplay = initial.target;
      targetInput.value = initial.target;
      targetInput.classList.add('dtp-target-error');
      targetInput.title = err && err.message ? err.message : '网络请求失败';
    }
  }

  try {
    const data = await fetchState();
    populateRecentList(data.recent);
    if (!targetFailed) {
      setTargetInputDisplay(data.target && data.target.display);
    } else {
      targetDisplay = (data.target && data.target.display) || '';
    }
    if (!initial.path || initial.target) {
      currentPath = normalizePath((data.target && data.target.entry) || '/');
    }
  } catch {}
  syncUrl();
  iframe.setAttribute('src', currentPath);
}

void init();
