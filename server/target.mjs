import { statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

const LOCAL_HOST_PORT_RE = /^(localhost|127\.0\.0\.1):\d+([/?#].*)?$/i;

/**
 * Resolve a user-supplied preview target into a normalized static or proxy descriptor.
 * Falls back to defaultDemoDir when input is empty.
 */
export function resolveTarget(input, defaultDemoDir = '') {
  const raw = input == null ? '' : String(input).trim();

  if (!raw) {
    if (!defaultDemoDir) {
      throw new Error('请输入预览目标地址或本地路径');
    }
    const demoDir = resolve(defaultDemoDir);
    return {
      type: 'static',
      dir: demoDir,
      entry: '/',
      display: demoDir
    };
  }

  let candidateUrl = null;
  if (/^https?:\/\//i.test(raw)) {
    candidateUrl = raw;
  } else if (LOCAL_HOST_PORT_RE.test(raw)) {
    candidateUrl = `http://${raw}`;
  }

  if (candidateUrl) {
    let parsed;
    try {
      parsed = new URL(candidateUrl);
    } catch {
      throw new Error(`无效的 URL 地址：${raw}`);
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      throw new Error(`不支持的协议或地址：${raw}`);
    }
    const entry = `${parsed.pathname || '/'}${parsed.search}${parsed.hash}`;
    return {
      type: 'proxy',
      url: parsed,
      origin: parsed.origin,
      entry,
      display: parsed.toString()
    };
  }

  const resolvedPath = resolve(raw);
  let stats;
  try {
    stats = statSync(resolvedPath);
  } catch {
    throw new Error(`预览目标不存在或无法访问：${raw}`);
  }

  if (stats.isDirectory()) {
    return {
      type: 'static',
      dir: resolvedPath,
      entry: '/',
      display: resolvedPath
    };
  }

  if (stats.isFile() && /\.html?$/i.test(resolvedPath)) {
    return {
      type: 'static',
      dir: dirname(resolvedPath),
      entry: `/${encodeURIComponent(basename(resolvedPath))}`,
      display: resolvedPath
    };
  }

  throw new Error(`本地目标必须是存在的目录或 .html 文件：${raw}`);
}
