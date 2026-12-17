import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripFrameAncestorsFromValue(value) {
  const directives = String(value)
    .split(';')
    .map(part => part.trim())
    .filter(part => part && !/^frame-ancestors(\s|$)/i.test(part));
  return directives.join('; ');
}

export function cleanCspHeader(headerValue) {
  if (Array.isArray(headerValue)) {
    const cleaned = headerValue
      .map(stripFrameAncestorsFromValue)
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : null;
  }
  const single = stripFrameAncestorsFromValue(headerValue);
  return single || null;
}

export function rewriteLocationHeader(locationValue, upstreamOrigin) {
  if (typeof locationValue !== 'string' || !locationValue.startsWith(upstreamOrigin)) {
    return locationValue;
  }
  const rest = locationValue.slice(upstreamOrigin.length);
  if (rest === '' || rest[0] === '/' || rest[0] === '?' || rest[0] === '#') {
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return locationValue;
}

/**
 * Proxy HTTP request to upstream dev server while stripping iframe-blocking headers.
 */
export function proxyHttpRequest(target, req, res) {
  const upstreamUrl = target.url;
  const isHttps = upstreamUrl.protocol === 'https:';
  const client = isHttps ? https : http;

  const headers = { ...req.headers, host: upstreamUrl.host };
  delete headers['accept-encoding'];

  const options = {
    protocol: upstreamUrl.protocol,
    hostname: upstreamUrl.hostname,
    port: upstreamUrl.port || (isHttps ? 443 : 80),
    path: req.url || '/',
    method: req.method,
    headers
  };

  const proxyReq = client.request(options, proxyRes => {
    const outHeaders = { ...proxyRes.headers };
    delete outHeaders['x-frame-options'];

    if (outHeaders['content-security-policy'] !== undefined) {
      const cleaned = cleanCspHeader(outHeaders['content-security-policy']);
      if (cleaned) {
        outHeaders['content-security-policy'] = cleaned;
      } else {
        delete outHeaders['content-security-policy'];
      }
    }

    if (outHeaders.location !== undefined) {
      outHeaders.location = rewriteLocationHeader(outHeaders.location, target.origin);
    }

    if (!outHeaders['cache-control']) {
      outHeaders['cache-control'] = 'no-store';
    }

    res.writeHead(proxyRes.statusCode || 502, outHeaders);
    proxyRes.pipe(res);
  });

  proxyReq.on('error', () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const safeDisplay = escapeHtml(target.display);
    res.writeHead(502, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>连接失败</title></head>` +
      `<body style="font-family:sans-serif;padding:32px;color:#171a1d;">` +
      `<h2 style="margin:0 0 8px;font-size:16px;">无法连接 ${safeDisplay}</h2>` +
      `<p style="margin:0;color:#646a73;font-size:14px;">请确认开发服务已启动</p></body></html>`
    );
  });

  req.on('aborted', () => {
    proxyReq.destroy();
  });

  req.pipe(proxyReq);
}

/**
 * Tunnel WebSocket / HTTP upgrade requests transparently to the upstream target.
 */
export function proxyUpgradeRequest(target, req, clientSocket, head) {
  const upstreamUrl = target.url;
  const isHttps = upstreamUrl.protocol === 'https:';
  const port = Number(upstreamUrl.port) || (isHttps ? 443 : 80);

  const connectOpts = isHttps
    ? { host: upstreamUrl.hostname, port, servername: upstreamUrl.hostname }
    : { host: upstreamUrl.hostname, port };

  const upstreamSocket = (isHttps ? tls : net).connect(connectOpts, () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    const rawHeaders = req.rawHeaders || [];
    let sawHost = false;

    for (let i = 0; i < rawHeaders.length; i += 2) {
      const name = rawHeaders[i];
      const value = rawHeaders[i + 1];
      if (name.toLowerCase() === 'host') {
        sawHost = true;
        lines.push(`${name}: ${upstreamUrl.host}`);
      } else {
        lines.push(`${name}: ${value}`);
      }
    }

    if (!sawHost) {
      lines.push(`Host: ${upstreamUrl.host}`);
    }

    upstreamSocket.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }

    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  const destroyBoth = () => {
    if (!clientSocket.destroyed) clientSocket.destroy();
    if (!upstreamSocket.destroyed) upstreamSocket.destroy();
  };

  upstreamSocket.on('error', destroyBoth);
  clientSocket.on('error', destroyBoth);
  upstreamSocket.on('close', () => {
    if (!clientSocket.destroyed) clientSocket.end();
  });
  clientSocket.on('close', () => {
    if (!upstreamSocket.destroyed) upstreamSocket.end();
  });
}
