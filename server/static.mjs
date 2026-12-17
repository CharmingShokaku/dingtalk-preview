import { readFile, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

/**
 * Safely resolve a URL path inside rootDir, rejecting directory traversal attempts.
 */
export function resolveSafeStaticPath(rootDir, rawUrlPath) {
  const cleanUrl = (rawUrlPath || '/').split('?')[0].split('#')[0];
  let decoded;
  try {
    decoded = decodeURIComponent(cleanUrl);
  } catch {
    return { errorStatus: 400, filePath: null };
  }

  const normalizedRoot = resolve(rootDir);
  const relativeRequest = decoded.replace(/^\/+/, '');
  const candidate = resolve(normalizedRoot, relativeRequest);
  const rel = relative(normalizedRoot, candidate);

  if (rel.startsWith('..') || isAbsolute(rel)) {
    return { errorStatus: 403, filePath: null };
  }

  return { errorStatus: 0, filePath: candidate };
}

/**
 * Serve a static file from rootDir with traversal protection and no-store caching.
 */
export async function serveStaticRequest(rootDir, req, res, rawUrlPath = req.url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end('Method Not Allowed');
    return;
  }

  const resolved = resolveSafeStaticPath(rootDir, rawUrlPath);
  if (resolved.errorStatus) {
    res.writeHead(resolved.errorStatus, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(resolved.errorStatus === 403 ? 'Forbidden' : 'Bad Request');
    return;
  }

  let targetFile = resolved.filePath;
  try {
    const info = await stat(targetFile);
    if (info.isDirectory()) {
      targetFile = join(targetFile, 'index.html');
    }
    const data = await readFile(targetFile);
    const ext = extname(targetFile).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(data);
    }
  } catch (err) {
    const status = err && (err.code === 'ENOENT' || err.code === 'ENOTDIR') ? 404 : 500;
    res.writeHead(status, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(status === 404 ? 'Not Found' : 'Internal Server Error');
  }
}
