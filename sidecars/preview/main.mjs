import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PORT, MAX_PORT, probeRunningDtp } from '../../server/probe.mjs';
import { createDtpServer } from '../../server/server.mjs';

const DEFAULT_DEMO_DIR = resolve(fileURLToPath(new URL('../../web/demo', import.meta.url)));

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

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    clearInterval(watchdogTimer);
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
