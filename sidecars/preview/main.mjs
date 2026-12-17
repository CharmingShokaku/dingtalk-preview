import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PORT, MAX_PORT, probeRunningDtp, requestJson } from '../../server/probe.mjs';
import { createDtpServer } from '../../server/server.mjs';

const PANEL_HTML_PATH = resolve(fileURLToPath(new URL('./panel.html', import.meta.url)));
const DEFAULT_DEMO_DIR = resolve(fileURLToPath(new URL('../../web/demo', import.meta.url)));

function findPreloadJs(env = process.env) {
  const candidates = [
    env.ANTIGRAVITY_APP_DATA_DIR &&
      join(env.ANTIGRAVITY_APP_DATA_DIR, 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
    join(homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'preload.js')
  ].filter(Boolean);

  for (const path of candidates) {
    if (existsSync(path)) {
      try {
        return readFileSync(path, 'utf8');
      } catch {}
    }
  }
  return '';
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

async function main() {
  let ownedServer = null;
  let activePort = null;
  let ensuring = false;

  async function tryStartAt(port) {
    const dtp = createDtpServer({
      port,
      host: '127.0.0.1',
      target: '',
      defaultDemoDir: DEFAULT_DEMO_DIR,
      runner: 'sidecar'
    });
    try {
      await dtp.start(port);
      ownedServer = dtp;
      activePort = port;
      console.log(`DingTalk Preview (sidecar): http://127.0.0.1:${port}/__dtp/`);
      return true;
    } catch (err) {
      await dtp.close().catch(() => {});
      if (err && err.code === 'EADDRINUSE') {
        return false;
      }
      throw err;
    }
  }

  async function ensurePreviewServer() {
    if (ensuring || ownedServer) return;
    ensuring = true;
    try {
      if (activePort !== null) {
        const probe = await probeRunningDtp(activePort);
        if (probe === 'dingtalk-preview') {
          return;
        }
        if (probe === 'free' && (await tryStartAt(activePort))) {
          return;
        }
        activePort = null;
      }

      for (let port = DEFAULT_PORT; port <= MAX_PORT; port += 1) {
        const probe = await probeRunningDtp(port);
        if (probe === 'dingtalk-preview') {
          activePort = port;
          return;
        }
        if (probe === 'occupied') {
          continue;
        }
        if (await tryStartAt(port)) {
          return;
        }
      }
    } finally {
      ensuring = false;
    }
  }

  await ensurePreviewServer();

  const watchdogTimer = setInterval(() => {
    void ensurePreviewServer();
  }, 10000);
  watchdogTimer.unref?.();

  let panelServer = null;
  const webPort = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0);
  const cleanToken = String(process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '').trim();

  function isAuthorized(req, urlObj) {
    if (!cleanToken) return false;
    const rawHeader = req.headers['x-sidecar-token'];
    const provided = String(
      (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader) || urlObj.searchParams.get('token') || ''
    );
    const providedBuf = Buffer.from(provided, 'utf8');
    const expectedBuf = Buffer.from(cleanToken, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(providedBuf, expectedBuf);
  }

  if (Number.isInteger(webPort) && webPort >= 1 && webPort <= 65535) {
    const preloadJs = findPreloadJs(process.env);
    panelServer = createServer(async (req, res) => {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${webPort}`);

      if (req.method === 'GET' && urlObj.pathname === '/preload.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(preloadJs);
        return;
      }

      if (req.method === 'GET' && urlObj.pathname === '/') {
        try {
          const html = readFileSync(PANEL_HTML_PATH, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(html);
        } catch {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Panel unavailable');
        }
        return;
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/state') {
        let state = null;
        if (activePort !== null) {
          try {
            const upstream = await requestJson(activePort, '/__dtp/api/state', 'GET');
            if (upstream.status === 200 && upstream.data?.app === 'dingtalk-preview') {
              state = upstream.data;
            }
          } catch {}
        }
        sendJson(res, 200, {
          port: activePort,
          previewUrl: activePort ? `http://127.0.0.1:${activePort}/__dtp/` : null,
          state
        });
        return;
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/target') {
        if (!isAuthorized(req, urlObj)) {
          sendJson(res, 401, { error: 'unauthorized' });
          return;
        }
        if (activePort === null) {
          await ensurePreviewServer();
        }
        if (activePort === null) {
          sendJson(res, 503, { error: '预览服务未就绪' });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const upstream = await requestJson(activePort, '/__dtp/api/target', 'POST', body);
          sendJson(res, upstream.status || 502, upstream.data || { error: '更新目标失败' });
        } catch (err) {
          sendJson(res, 400, { error: err?.message || '更新目标失败' });
        }
        return;
      }

      sendJson(res, 404, { error: 'Not Found' });
    });

    await new Promise((resolveListen, rejectListen) => {
      panelServer.once('error', rejectListen);
      panelServer.listen(webPort, '127.0.0.1', resolveListen);
    });
  }

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    clearInterval(watchdogTimer);
    if (panelServer) {
      await new Promise(resolveClose => panelServer.close(() => resolveClose()));
    }
    if (ownedServer) {
      await ownedServer.close().catch(() => {});
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch(err => {
  console.error(err?.stack || err);
  process.exit(1);
});
