import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDtpServer } from '../server/server.mjs';

const ROOT_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DEMO_DIR = resolve(ROOT_DIR, 'web', 'demo');

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name} -> ${err?.stack || err}`);
  }
}

function rawHttpRequest({ port, method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((resolveReq, rejectReq) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        resolveReq({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('error', rejectReq);
    if (body) req.write(body);
    req.end();
  });
}

function createUpstreamServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/redir') {
      const port = server.address().port;
      res.writeHead(302, {
        Location: `http://127.0.0.1:${port}/next?from=redir`
      });
      res.end();
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'; default-src 'self'"
    });
    res.end('<h1>Upstream Demo</h1>');
  });

  server.on('upgrade', (_req, socket, head) => {
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n\r\n'
    );
    if (head && head.length > 0) {
      socket.write(head);
    }
    socket.pipe(socket);
  });

  return server;
}

async function run() {
  const upstream = createUpstreamServer();
  await new Promise(r => upstream.listen(0, '127.0.0.1', r));
  const upstreamPort = upstream.address().port;
  const upstreamUrl = `http://127.0.0.1:${upstreamPort}`;

  const tempDir = await mkdtemp(join(tmpdir(), 'dtp-smoke-'));
  const stateFile = join(tempDir, 'state.json');

  const dtp = createDtpServer({ port: 0, host: '127.0.0.1', target: upstreamUrl, stateFile });
  const dtpPort = await dtp.start(0);

  try {
    await check('1. Proxy GET / returns 200 and matching body', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/' });
      assert.equal(res.status, 200);
      assert.equal(res.body, '<h1>Upstream Demo</h1>');
    });

    await check('2. Proxy strips X-Frame-Options header', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/' });
      assert.equal(res.headers['x-frame-options'], undefined);
    });

    await check('3. Proxy strips frame-ancestors from CSP leaving default-src', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/' });
      assert.equal(res.headers['content-security-policy'], "default-src 'self'");
    });

    await check('4. Proxy rewrites absolute upstream Location header to relative path', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/redir' });
      assert.equal(res.status, 302);
      assert.equal(res.headers.location, '/next?from=redir');
    });

    await check('5. WebSocket upgrade returns 101 and echoes bytes', async () => {
      await new Promise((resolveWs, rejectWs) => {
        const socket = net.connect({ host: '127.0.0.1', port: dtpPort }, () => {
          socket.write(
            `GET /hmr HTTP/1.1\r\n` +
            `Host: 127.0.0.1:${dtpPort}\r\n` +
            `Upgrade: websocket\r\n` +
            `Connection: Upgrade\r\n` +
            `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n` +
            `Sec-WebSocket-Version: 13\r\n\r\n`
          );
        });

        let buffer = '';
        let upgraded = false;
        const timer = setTimeout(() => {
          socket.destroy();
          rejectWs(new Error('WebSocket upgrade timed out'));
        }, 2000);

        socket.on('data', chunk => {
          buffer += chunk.toString('utf8');
          if (!upgraded && buffer.includes('\r\n\r\n')) {
            const [headPart, rest] = buffer.split('\r\n\r\n');
            assert.match(headPart, /^HTTP\/1\.1 101/i);
            upgraded = true;
            buffer = rest || '';
            socket.write('ping-hmr');
          }
          if (upgraded && buffer.includes('ping-hmr')) {
            clearTimeout(timer);
            socket.destroy();
            resolveWs();
          }
        });

        socket.on('error', err => {
          clearTimeout(timer);
          rejectWs(err);
        });
      });
    });

    await check('6. GET /__dtp/api/state returns valid state', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/__dtp/api/state' });
      assert.equal(res.status, 200);
      const data = JSON.parse(res.body);
      assert.equal(data.app, 'dingtalk-preview');
      assert.equal(typeof data.clients, 'number');
      assert.equal(data.target.type, 'proxy');
      assert.equal(data.target.entry, '/');
    });

    await check('7. POST /__dtp/api/target switches to web/demo and serves demo HTML', async () => {
      const post = await rawHttpRequest({
        port: dtpPort,
        method: 'POST',
        path: '/__dtp/api/target',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: DEMO_DIR })
      });
      assert.equal(post.status, 200);
      const htmlRes = await rawHttpRequest({ port: dtpPort, path: '/' });
      assert.equal(htmlRes.status, 200);
      assert.match(htmlRes.body, /审批中心/);
    });

    await check('8. Path traversal /../server/cli.mjs returns 403 or 404 without leaking file', async () => {
      const res = await rawHttpRequest({ port: dtpPort, path: '/../server/cli.mjs' });
      assert.ok(res.status === 403 || res.status === 404, `Unexpected status ${res.status}`);
      assert.ok(!res.body.includes('createDtpServer'), 'Leaked server file content');
    });

    await check('9. POST /__dtp/api/target with nonexistent path returns 400', async () => {
      const missingPath = join(ROOT_DIR, '__definitely_missing_target_dir__');
      const res = await rawHttpRequest({
        port: dtpPort,
        method: 'POST',
        path: '/__dtp/api/target',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: missingPath })
      });
      assert.equal(res.status, 400);
      const data = JSON.parse(res.body);
      assert.ok(typeof data.error === 'string' && data.error.length > 0);
    });

    await check('10. SSE emits reload within 1.5s when file changes in static target', async () => {
      await writeFile(join(tempDir, 'index.html'), '<h1>v1</h1>', 'utf8');

      const switchRes = await rawHttpRequest({
        port: dtpPort,
        method: 'POST',
        path: '/__dtp/api/target',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: tempDir })
      });
      assert.equal(switchRes.status, 200);

      await new Promise((resolveSse, rejectSse) => {
        let timer;
        const req = http.get({ host: '127.0.0.1', port: dtpPort, path: '/__dtp/api/events' }, res => {
          assert.equal(res.statusCode, 200);
          let buf = '';
          let triggeredWrite = false;

          res.setEncoding('utf8');
          res.on('data', async chunk => {
            buf += chunk;
            if (!triggeredWrite && buf.includes(':connected')) {
              triggeredWrite = true;
              await writeFile(join(tempDir, 'index.html'), '<h1>v2</h1>', 'utf8');
            }
            if (buf.includes('"type":"reload"')) {
              clearTimeout(timer);
              req.destroy();
              resolveSse();
            }
          });
        });

        timer = setTimeout(() => {
          req.destroy();
          rejectSse(new Error('Did not receive SSE reload event within 1500ms'));
        }, 1500);

        req.on('error', err => {
          clearTimeout(timer);
          if (err.code === 'ECONNRESET') return;
          rejectSse(err);
        });
      });
    });

    await check('11. sec-fetch-dest: document on /page2.html?x=1 redirects 302 to /__dtp/?path=...', async () => {
      const res = await rawHttpRequest({
        port: dtpPort,
        path: '/page2.html?x=1',
        headers: { 'sec-fetch-dest': 'document' }
      });
      assert.equal(res.status, 302);
      assert.equal(res.headers.location, '/__dtp/?path=%2Fpage2.html%3Fx%3D1');
    });

    await check('12. sec-fetch-dest: document on /?target=localhost%3A5173 redirects 302 to /__dtp/?target=...', async () => {
      const res = await rawHttpRequest({
        port: dtpPort,
        path: '/?target=localhost%3A5173',
        headers: { 'sec-fetch-dest': 'document' }
      });
      assert.equal(res.status, 302);
      assert.ok(
        typeof res.headers.location === 'string' && res.headers.location.startsWith('/__dtp/?target='),
        `Unexpected location: ${res.headers.location}`
      );
    });

    await check('13. sec-fetch-dest: iframe on / returns 200', async () => {
      const res = await rawHttpRequest({
        port: dtpPort,
        path: '/',
        headers: { 'sec-fetch-dest': 'iframe' }
      });
      assert.equal(res.status, 200);
    });

    await check('14. stateFile persists lastTarget and recent, and restores on restart', async () => {
      const stateFile2 = join(tempDir, 'state2.json');
      const dtp1 = createDtpServer({ port: 0, host: '127.0.0.1', target: '', stateFile: stateFile2, runner: 'sidecar' });
      const port1 = await dtp1.start(0);
      try {
        dtp1.setTarget(DEMO_DIR);
        const saved = JSON.parse(await readFile(stateFile2, 'utf8'));
        assert.equal(saved.lastTarget, DEMO_DIR);

        const apiRes = await rawHttpRequest({ port: port1, path: '/__dtp/api/state' });
        assert.equal(apiRes.status, 200);
        const apiData = JSON.parse(apiRes.body);
        assert.equal(apiData.runner, 'sidecar');
        assert.equal(apiData.recent[0].display, DEMO_DIR);
      } finally {
        await dtp1.close();
      }

      const dtp2 = createDtpServer({ port: 0, host: '127.0.0.1', target: '', stateFile: stateFile2, runner: 'sidecar' });
      try {
        assert.equal(dtp2.getState().target.display, DEMO_DIR);
      } finally {
        await dtp2.close();
      }
    });
  } finally {
    await dtp.close();
    await new Promise(r => upstream.close(r));
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
