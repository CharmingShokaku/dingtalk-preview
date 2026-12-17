import { createServer } from 'node:http';
import { readFileSync, watch } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyHttpRequest, proxyUpgradeRequest } from './proxy.mjs';
import { serveStaticRequest } from './static.mjs';
import { resolveTarget } from './target.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const WEB_DIR = resolve(ROOT_DIR, 'web');
const DEFAULT_DEMO_DIR = resolve(WEB_DIR, 'demo');

function readPluginVersion() {
  try {
    const manifest = JSON.parse(readFileSync(resolve(ROOT_DIR, 'plugin.json'), 'utf8'));
    return manifest.version || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

function readJsonBody(req, maxBytes = 16384) {
  return new Promise((resolveBody, rejectBody) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > maxBytes) {
        rejectBody(new Error('请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody(new Error('请求体 JSON 格式无效'));
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function isIgnoredWatchPath(filename) {
  if (!filename) return false;
  const segments = String(filename).split(/[/\\]+/);
  return segments.includes('node_modules') || segments.includes('.git');
}

/**
 * Create a single-origin DingTalk preview server mounting workbench under /__dtp/
 * and serving or proxying the configured target at all other paths.
 */
export function createDtpServer({
  port = 5788,
  host = '127.0.0.1',
  target = '',
  defaultDemoDir = DEFAULT_DEMO_DIR
} = {}) {
  const version = readPluginVersion();
  let currentTarget = resolveTarget(target, defaultDemoDir);
  const sseClients = new Set();
  let watcher = null;
  let debounceTimer = null;

  function serializeState() {
    return {
      app: 'dingtalk-preview',
      version,
      target: {
        type: currentTarget.type,
        display: currentTarget.display,
        entry: currentTarget.entry
      }
    };
  }

  function broadcastSse(payload) {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function stopWatcher() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (watcher) {
      try {
        watcher.close();
      } catch {}
      watcher = null;
    }
  }

  function startWatcher(targetObj) {
    stopWatcher();
    if (targetObj.type !== 'static') return;

    try {
      watcher = watch(targetObj.dir, { recursive: true }, (_eventType, filename) => {
        if (isIgnoredWatchPath(filename)) return;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          broadcastSse({ type: 'reload' });
        }, 200);
      });
      watcher.on('error', () => {
        stopWatcher();
      });
    } catch {
      stopWatcher();
    }
  }

  function setTarget(nextInput) {
    const nextTarget = resolveTarget(nextInput, defaultDemoDir);
    currentTarget = nextTarget;
    startWatcher(currentTarget);
    broadcastSse({ type: 'target' });
    return serializeState();
  }

  startWatcher(currentTarget);

  const keepaliveTimer = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(':ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 25000);
  keepaliveTimer.unref?.();

  const server = createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0];

    if (urlPath === '/__dtp') {
      res.writeHead(302, {
        Location: '/__dtp/',
        'Cache-Control': 'no-store'
      });
      res.end();
      return;
    }

    if (urlPath === '/__dtp/api/state') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: '仅支持 GET 请求' });
        return;
      }
      sendJson(res, 200, serializeState());
      return;
    }

    if (urlPath === '/__dtp/api/target') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: '仅支持 POST 请求' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const input = body && typeof body.target === 'string' ? body.target.trim() : '';
        if (!input) {
          sendJson(res, 400, { error: '请提供有效的预览目标地址或本地路径' });
          return;
        }
        const nextState = setTarget(input);
        sendJson(res, 200, nextState);
      } catch (err) {
        sendJson(res, 400, { error: err?.message || '更新预览目标失败' });
      }
      return;
    }

    if (urlPath === '/__dtp/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive'
      });
      res.write(':connected\n\n');
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    if (urlPath.startsWith('/__dtp/')) {
      const workbenchPath = urlPath.slice('/__dtp'.length) || '/';
      await serveStaticRequest(WEB_DIR, req, res, workbenchPath);
      return;
    }

    if (currentTarget.type === 'static') {
      await serveStaticRequest(currentTarget.dir, req, res, rawUrl);
      return;
    }

    proxyHttpRequest(currentTarget, req, res);
  });

  server.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/__dtp' || urlPath.startsWith('/__dtp/') || currentTarget.type !== 'proxy') {
      socket.destroy();
      return;
    }
    proxyUpgradeRequest(currentTarget, req, socket, head);
  });

  return {
    server,
    get port() {
      const addr = server.address();
      return addr && typeof addr === 'object' ? addr.port : port;
    },
    getState: serializeState,
    setTarget,
    start(listenPort = port) {
      return new Promise((resolveStart, rejectStart) => {
        const onError = err => {
          server.off('listening', onListening);
          rejectStart(err);
        };
        const onListening = () => {
          server.off('error', onError);
          resolveStart(server.address().port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(listenPort, host);
      });
    },
    close() {
      clearInterval(keepaliveTimer);
      stopWatcher();
      for (const client of sseClients) {
        try {
          client.end();
        } catch {}
      }
      sseClients.clear();
      return new Promise(resolveClose => {
        server.close(() => resolveClose());
      });
    }
  };
}
