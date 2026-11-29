import fs from 'node:fs';
import path from 'node:path';
import { ApiError, errors } from './util.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const MAX_BODY = 1024 * 1024;

export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler, options = {}) {
    this.routes.push({
      method: method.toUpperCase(),
      segments: pattern.split('/').filter(Boolean),
      handler,
      guard: options.guard || null,
      label: options.label || pattern,
    });
    return this;
  }

  get(pattern, handler, options) { return this.add('GET', pattern, handler, options); }
  post(pattern, handler, options) { return this.add('POST', pattern, handler, options); }
  put(pattern, handler, options) { return this.add('PUT', pattern, handler, options); }
  patch(pattern, handler, options) { return this.add('PATCH', pattern, handler, options); }
  delete(pattern, handler, options) { return this.add('DELETE', pattern, handler, options); }

  match(method, pathname) {
    const incoming = pathname.split('/').filter(Boolean);
    for (const route of this.routes) {
      if (route.method !== method.toUpperCase()) continue;
      if (route.segments.length !== incoming.length) continue;
      const params = {};
      let ok = true;
      for (let i = 0; i < route.segments.length; i += 1) {
        const expected = route.segments[i];
        const actual = incoming[i];
        if (expected.startsWith(':')) {
          try {
            params[expected.slice(1)] = decodeURIComponent(actual);
          } catch {
            ok = false;
            break;
          }
        } else if (expected !== actual) {
          ok = false;
          break;
        }
      }
      if (ok) return { route, params };
    }
    return null;
  }
}

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      resolve({});
      return;
    }
    let size = 0;
    const chunks = [];
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        settled = true;
        reject(new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求体不能超过 1MB'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(text);
        if (parsed === null || parsed === undefined) resolve({});
        else resolve(parsed);
      } catch {
        reject(errors.validation('请求体不是合法的 JSON'));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function baseHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  }));
  res.end(body);
}

export function sendOk(res, data) {
  sendJson(res, 200, { ok: true, data });
}

export function sendError(res, error) {
  if (error instanceof ApiError) {
    sendJson(res, error.status, {
      ok: false,
      error: { code: error.code, message: error.message, details: error.details || undefined },
    });
    return;
  }
  console.error('[server] unhandled error:', error);
  sendJson(res, 500, {
    ok: false,
    error: { code: 'INTERNAL', message: '服务器内部错误' },
  });
}

function parseQuery(url) {
  const query = {};
  for (const [key, value] of url.searchParams.entries()) query[key] = value;
  return query;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw errors.badRequest('请求路径不合法');
  }
}

function serveFile(req, res, filePath, { cacheControl = 'no-cache' } = {}) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, baseHeaders({
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
  }));
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
  return true;
}

export function serveStatic(req, res, { root, rel, fallbackIndex = false }) {
  const clean = safeDecode(rel).replace(/\\/g, '/');
  if (clean.includes('\0')) throw errors.badRequest('请求路径不合法');
  const relative = clean.replace(/^\/+/, '');
  const rootPath = path.resolve(root);
  const target = relative && !relative.endsWith('/')
    ? path.resolve(rootPath, relative)
    : path.join(rootPath, 'index.html');
  if (target !== rootPath && !target.startsWith(rootPath + path.sep)) {
    throw errors.forbidden('禁止访问该路径');
  }
  let filePath = target;
  try {
    if (fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch {
    // handled below
  }
  const isAsset = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2'].includes(path.extname(filePath).toLowerCase());
  const cacheControl = isAsset ? 'public, max-age=3600' : 'no-cache';
  if (serveFile(req, res, filePath, { cacheControl })) return;
  if (fallbackIndex && !path.extname(relative)) {
    if (serveFile(req, res, path.join(rootPath, 'index.html'), { cacheControl: 'no-cache' })) return;
  }
  res.writeHead(404, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
  res.end('Not Found');
}

export async function handleRequest(ctx, req, res) {
  const started = Date.now();
  if (process.env.NODE_ENV !== 'test') {
    res.on('finish', () => {
      console.log(`[http] ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started}ms)`);
    });
  }
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  } catch {
    sendError(res, errors.badRequest('请求地址不合法'));
    return;
  }
  const pathname = safeDecode(url.pathname);

  if (pathname === '/' || pathname === '/admin') {
    res.writeHead(302, baseHeaders({ Location: '/admin/' }));
    res.end();
    return;
  }
  if (pathname === '/favicon.ico') {
    res.writeHead(204, baseHeaders());
    res.end();
    return;
  }

  if (pathname.startsWith('/api')) {
    const matched = ctx.router.match(req.method, pathname);
    if (!matched) {
      sendError(res, errors.notFound('接口不存在'));
      return;
    }
    const { route, params } = matched;
    try {
      if (route.guard) route.guard(ctx, req);
      const body = await readJsonBody(req);
      const result = await route.handler({
        ctx,
        req,
        res,
        params,
        query: parseQuery(url),
        body,
        auth: req.auth,
      });
      if (result !== undefined) sendOk(res, result);
    } catch (error) {
      sendError(res, error);
    }
    return;
  }

  try {
    if (pathname.startsWith('/admin/')) {
      serveStatic(req, res, {
        root: path.join(ctx.publicDir, 'admin'),
        rel: pathname.slice('/admin'.length),
        fallbackIndex: true,
      });
      return;
    }
    if (pathname.startsWith('/static/')) {
      serveStatic(req, res, {
        root: ctx.publicDir,
        rel: pathname.slice('/static'.length),
      });
      return;
    }
    if (pathname.startsWith('/docs/')) {
      serveStatic(req, res, {
        root: ctx.docsDir,
        rel: pathname.slice('/docs'.length),
        fallbackIndex: false,
      });
      return;
    }
    res.writeHead(404, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Not Found');
  } catch (error) {
    sendError(res, error);
  }
}
