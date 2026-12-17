import http from 'node:http';

export const DEFAULT_PORT = 5788;
export const MAX_PORT = 5799;

/**
 * Send a short-timeout JSON HTTP request to 127.0.0.1:<port>.
 */
export function requestJson(port, path, method = 'GET', body = null) {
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

/**
 * Probe whether 127.0.0.1:<port> is free, occupied by another process, or running dingtalk-preview.
 */
export async function probeRunningDtp(port) {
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
