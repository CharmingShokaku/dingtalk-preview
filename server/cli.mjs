import http from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDtpServer } from './server.mjs';
import { resolveTarget } from './target.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEFAULT_DEMO_DIR = resolve(ROOT_DIR, 'web', 'demo');
const DEFAULT_PORT = 5788;
const MAX_PORT = 5799;

function parseArgs(argv) {
  let target = '';
  let startPort = DEFAULT_PORT;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && i + 1 < argv.length) {
      startPort = Number(argv[++i]);
    } else if (arg.startsWith('--port=')) {
      startPort = Number(arg.slice('--port='.length));
    } else if (!arg.startsWith('-') && !target) {
      target = arg;
    }
  }

  if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535) {
    throw new Error(`无效端口号：${startPort}`);
  }

  return { target, startPort };
}

function requestJson(port, path, method = 'GET', body = null) {
  return new Promise((resolveReq, rejectReq) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        timeout: 1500,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : {}
      },
      res => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            resolveReq({ status: res.statusCode, data: JSON.parse(raw) });
          } catch {
            resolveReq({ status: res.statusCode, data: null });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('ETIMEDOUT'));
    });
    req.on('error', rejectReq);
    if (payload) req.write(payload);
    req.end();
  });
}

async function probeRunningDtp(port) {
  try {
    const res = await requestJson(port, '/__dtp/api/state', 'GET');
    if (res.status === 200 && res.data && res.data.app === 'dingtalk-preview') {
      return 'dingtalk-preview';
    }
    return 'occupied';
  } catch (err) {
    if (err && (err.code === 'ECONNREFUSED' || err.code === 'EHOSTUNREACH')) {
      return 'free';
    }
    return 'occupied';
  }
}

async function main() {
  const { target, startPort } = parseArgs(process.argv.slice(2));
  const resolved = resolveTarget(target, DEFAULT_DEMO_DIR);
  const effectiveTarget = target || resolved.display;

  for (let port = startPort; port <= MAX_PORT; port += 1) {
    const probe = await probeRunningDtp(port);

    if (probe === 'dingtalk-preview') {
      const updated = await requestJson(port, '/__dtp/api/target', 'POST', {
        target: effectiveTarget
      });
      if (updated.status !== 200) {
        console.error(updated.data?.error || '更新已运行服务目标失败');
        process.exit(1);
      }
      console.log(`Reusing DingTalk Preview: http://127.0.0.1:${port}/__dtp/`);
      console.log(`Target: ${updated.data.target.display}`);
      process.exit(0);
    }

    if (probe === 'occupied') {
      continue;
    }

    const dtp = createDtpServer({
      port,
      host: '127.0.0.1',
      target: effectiveTarget,
      defaultDemoDir: DEFAULT_DEMO_DIR
    });

    try {
      await dtp.start(port);
      console.log(`DingTalk Preview: http://127.0.0.1:${port}/__dtp/`);
      const shutdown = async () => {
        await dtp.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
      return;
    } catch (err) {
      await dtp.close().catch(() => {});
      if (err && err.code === 'EADDRINUSE') {
        continue;
      }
      throw err;
    }
  }

  console.error(`端口 ${startPort}–${MAX_PORT} 均已被其他程序占用。`);
  process.exit(1);
}

main().catch(err => {
  console.error(err?.message || err);
  process.exit(1);
});
