// 现场路线图册 —— 版本保留式部署运行时（零依赖 Node ESM）
//
// 同时被两处复用：
//   1. deploy/server.mjs            生产/验收用独立 HTTP 服务（兼服务 Vue 构建 dist）
//   2. vite.config.ts 中的插件     `npm run dev` / `npm run preview` 自带同一套路由
//
// 核心约定：
//   - 稳定书签入口 /desk.html 永远返回「当前有效发布」的外壳，但外壳里的
//     入口脚本使用版本绝对路径 /releases/<version>/desk.js；
//   - 每个发布目录是不可变冻结树，desk.js 再用 import.meta.url 把按需加载的
//     ./profile.js 锁在同一版本，切换发布不会影响发布前已打开的旧窗口；
//   - /__deploy/* 提供切换发布与故障注入（404 / 失败 N 次 / 持续失败），
//     状态落盘 deploy/state.json、deploy/faults.json，CLI 与 API 等价。
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FRONTEND_DIR = path.resolve(HERE, '..');
export const RELEASES_DIR = path.join(FRONTEND_DIR, 'public', 'releases');
export const LEGACY_DIR = path.join(HERE, 'legacy-site');
export const DIST_DIR = path.join(FRONTEND_DIR, 'dist');
const STATE_FILE = path.join(HERE, 'state.json');
const FAULTS_FILE = path.join(HERE, 'faults.json');
const LEGACY_STATE_FILE = path.join(HERE, 'legacy.json');

export const RELEASE_VERSIONS = ['v1', 'v2'];

// 版本目录以 public/releases/<version>/release.json 为准动态发现；
// 内置 v1/v2 仅作为目录缺失时的兜底与文档默认值。
export function discoverReleaseVersions() {
  try {
    const dirs = fs.readdirSync(RELEASES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(RELEASES_DIR, entry.name, 'release.json')))
      .map((entry) => entry.name)
      .sort();
    if (dirs.length) return dirs;
  } catch {
    /* 目录尚不存在时使用兜底列表 */
  }
  return [...RELEASE_VERSIONS];
}

export function isKnownVersion(version) {
  return discoverReleaseVersions().includes(version);
}

const DEFAULT_STATE = {
  active: 'v1',
  updatedAt: null,
  history: [{ version: 'v1', at: '2026-12-01T09:30:00+08:00', via: 'seed' }],
};
const DEFAULT_FAULTS = { profile: { mode: 'none', remaining: 0, release: null } };
const DEFAULT_LEGACY = { profileRemoved: false };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function readJsonFile(file, fallback) {
  try {
    return { ...cloneJson(fallback), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    return cloneJson(fallback);
  }
}

function writeJsonFile(file, data) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function readState() {
  const state = readJsonFile(STATE_FILE, DEFAULT_STATE);
  if (!isKnownVersion(state.active)) state.active = 'v1';
  if (!Array.isArray(state.history)) state.history = [];
  return state;
}

export function writeState(state) {
  writeJsonFile(STATE_FILE, state);
  return state;
}

export function readFaults() {
  const faults = readJsonFile(FAULTS_FILE, DEFAULT_FAULTS);
  if (!faults.profile) faults.profile = cloneJson(DEFAULT_FAULTS.profile);
  return faults;
}

export function writeFaults(faults) {
  writeJsonFile(FAULTS_FILE, faults);
  return faults;
}

export function readLegacyState() {
  return readJsonFile(LEGACY_STATE_FILE, DEFAULT_LEGACY);
}

export function writeLegacyState(next) {
  writeJsonFile(LEGACY_STATE_FILE, next);
  return next;
}

export function readManifest(version) {
  const file = path.join(RELEASES_DIR, version, 'release.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function listReleases() {
  return discoverReleaseVersions().filter((version) => {
    try {
      return fs.existsSync(path.join(RELEASES_DIR, version, 'release.json'));
    } catch {
      return false;
    }
  }).map((version) => ({ ...readManifest(version), dir: `/releases/${version}/` }));
}

export function switchRelease(version, via = 'api') {
  if (!isKnownVersion(version)) {
    throw new Error(`未知发布版本 ${version}；可选：${discoverReleaseVersions().join('、')}`);
  }
  const state = readState();
  state.active = version;
  state.updatedAt = new Date().toISOString();
  state.history.push({ version, at: state.updatedAt, via });
  writeState(state);
  return state;
}

export function resetDeployment() {
  const state = cloneJson(DEFAULT_STATE);
  state.updatedAt = new Date().toISOString();
  state.history = [{ version: 'v1', at: state.updatedAt, via: 'reset' }];
  writeState(state);
  writeFaults(cloneJson(DEFAULT_FAULTS));
  writeLegacyState(cloneJson(DEFAULT_LEGACY));
  return { state: readState(), faults: readFaults(), legacy: readLegacyState() };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(text);
}

async function readRequestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  const contentType = String(req.headers['content-type'] || '');
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

// 剖面脚本故障注入：返回应注入的响应，或 null 表示正常放行。
function evaluateProfileFault(version) {
  const faults = readFaults();
  const rule = faults.profile || DEFAULT_FAULTS.profile;
  if (!rule.mode || rule.mode === 'none' || rule.mode === 'reset') return null;
  if (rule.release && rule.release !== version) return null;

  if (rule.mode === 'fail-once' || rule.mode === 'fail-n') {
    const remaining = Number(rule.remaining || 0);
    if (remaining <= 0) {
      faults.profile = { mode: 'none', remaining: 0, release: rule.release || null };
      writeFaults(faults);
      return null;
    }
    rule.remaining = remaining - 1;
    if (rule.remaining <= 0 || rule.mode === 'fail-once') {
      faults.profile = { mode: 'none', remaining: 0, release: rule.release || null };
    } else {
      faults.profile = rule;
    }
    writeFaults(faults);
    return { status: 500, code: 'INJECTED_PROFILE_SCRIPT_FAILURE', message: '已注入：剖面脚本请求失败' };
  }
  if (rule.mode === 'always' || rule.mode === 'fail-always') {
    return { status: 500, code: 'INJECTED_PROFILE_SCRIPT_FAILURE', message: '已注入：剖面脚本持续失败' };
  }
  if (rule.mode === 'missing' || rule.mode === 'not-found' || rule.mode === '404') {
    return { status: 404, code: 'INJECTED_ARTIFACT_REMOVED', message: '已注入：上一版剖面产物已移除（HTTP 404）' };
  }
  return null;
}

function safeJoin(rootDir, urlPath) {
  const resolved = path.resolve(rootDir, `.${urlPath}`);
  const root = path.resolve(rootDir);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) return null;
  return resolved;
}

async function serveFile(res, filePath, { immutable = false, status = 200 } = {}) {
  const data = await fsp.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(status, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
  });
  res.end(data);
}

// 稳定书签入口 /desk.html 的外壳：按当前有效发布（或 ?release= 显式钉版）
// 生成，入口脚本使用版本绝对路径，保证页面与其剖面数据属于同一次发布。
function renderDeskShell({ version, reg }) {
  const manifest = readManifest(version);
  const identityReg = reg || manifest.reg;
  const bootstrap = {
    version,
    reg: identityReg,
    manifest,
    generatedAt: new Date().toISOString(),
  };
  const correctionNote = manifest.correction
    ? `<p class="correction-note" data-testid="correction-note">本版更正：${manifest.correction.segment}终点 ${manifest.correction.from} → ${manifest.correction.to} 米（${manifest.correction.reason}）</p>`
    : '';
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="atlas-release" content="${version}" />
    <title>现场路线图册 · ${version}（${identityReg}）</title>
    <style>
      body{font-family:system-ui,"PingFang SC","Microsoft YaHei",sans-serif;max-width:780px;margin:0 auto;padding:24px;color:#1f2937;line-height:1.65}
      nav{display:flex;gap:18px;align-items:center}
      nav a{color:#0f766e;text-decoration:none}
      h1{margin-bottom:4px}
      .subtitle{color:#475569;margin-top:0}
      .release-bar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:14px 0;padding:10px 14px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:10px;font-size:14px}
      .release-badge{font-weight:700;color:${version === 'v2' ? '#1d4ed8' : '#0f766e'}}
      .reg-badge{color:#334155}
      #open{font-size:16px;padding:10px 20px;border:0;border-radius:8px;background:${version === 'v2' ? '#1d4ed8' : '#0f766e'};color:#fff;cursor:pointer}
      #open:disabled{opacity:.6;cursor:wait}
      #profile-status{color:#475569;font-size:14px;min-height:1.5em}
      .profile-list{padding-left:24px;margin:8px 0}
      .profile-segment{margin:6px 0;font-size:16px}
      .correction-note{font-size:13px;color:#92400e;background:#fef3c7;border-radius:6px;padding:6px 10px;display:inline-block}
    </style>
  </head>
  <body>
    <nav>
      <a href="/">返回工作台</a>
      <a data-role="record-back" href="/route?reg=${encodeURIComponent(identityReg)}">沿原入口回查登记 ${identityReg}</a>
    </nav>
    <main>
      <h1>现场路线图册</h1>
      <p class="subtitle">${manifest.routeTitle || '北岭步道 · 三段观察路线'}</p>
      <div id="release-bar" class="release-bar" data-testid="release-bar" data-release="${version}" data-reg="${identityReg}">
        <span data-role="version-badge" class="release-badge">发布版本 ${version} · ${manifest.label}</span>
        <span data-role="reg-badge" class="reg-badge">关联登记 ${identityReg}（${manifest.routeText} · ${manifest.status}）</span>
      </div>
      ${correctionNote}
      <p><button id="open" type="button" data-testid="open-profile">查看沿线剖面</button></p>
      <p id="profile-status" role="status" aria-live="polite">尚未加载剖面；点击按钮按需读取本次发布 ${version} 的剖面脚本。</p>
      <section id="profile" aria-live="polite" data-release="${version}" data-reg="${identityReg}"></section>
    </main>
    <script>window.__ATLAS_RELEASE__ = ${JSON.stringify(bootstrap)};</script>
    <script type="module" src="/releases/${version}/desk.js"></script>
  </body>
</html>
`;
}

async function handleReleaseRequest(req, res, pathname) {
  const match = pathname.match(/^\/releases\/([^/]+)\/(.+)$/);
  if (!match) return false;
  const [, version, relPath] = match;
  if (!isKnownVersion(version)) {
    sendJson(res, 404, { ok: false, error: `未知发布版本 ${version}` });
    return true;
  }
  const filePath = safeJoin(RELEASES_DIR, `/${version}/${relPath}`);
  if (!filePath || !filePath.startsWith(path.join(RELEASES_DIR, version))) {
    sendJson(res, 403, { ok: false, error: '非法路径' });
    return true;
  }

  // 仅对按需剖面脚本注入故障；release.json / desk.js 等照常服务。
  if (/^profile(?:\.js)?$/.test(relPath) && (req.method === 'GET' || req.method === 'HEAD')) {
    const fault = evaluateProfileFault(version);
    if (fault) {
      sendJson(res, fault.status, { ok: false, error: fault.code, message: fault.message, release: version, artifact: relPath });
      return true;
    }
  }

  try {
    const stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      const index = path.join(filePath, 'index.html');
      await serveFile(res, index);
      return true;
    }
    await serveFile(res, filePath, { immutable: relPath === 'profile.js' || relPath === 'desk.js' });
  } catch {
    sendText(res, 404, `// 发布产物不存在：/releases/${version}/${relPath}\n`, 'text/plain; charset=utf-8');
  }
  return true;
}

function handleDeskEntry(req, res, url) {
  const pinned = url.searchParams.get('release') || url.searchParams.get('version') || '';
  const reg = url.searchParams.get('reg') || url.searchParams.get('id') || '';
  const state = readState();
  const version = isKnownVersion(pinned) ? pinned : state.active;
  const html = renderDeskShell({ version, reg });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
  return true;
}

async function handleLegacyRequest(req, res, pathname) {
  if (pathname === '/legacy' || pathname === '/legacy/' || pathname === '/legacy/desk') {
    res.writeHead(302, { Location: '/legacy/desk.html', 'Cache-Control': 'no-store' });
    res.end();
    return true;
  }
  const match = pathname.match(/^\/legacy\/(.+)$/);
  if (!match) return false;
  const relPath = match[1];
  const filePath = safeJoin(LEGACY_DIR, `/${relPath}`);
  if (!filePath || !filePath.startsWith(LEGACY_DIR)) {
    sendJson(res, 403, { ok: false, error: '非法路径' });
    return true;
  }
  if (relPath === 'profile.js' && readLegacyState().profileRemoved) {
    sendText(res, 404, '// 覆盖部署后上一版剖面产物已移除：profile.js 404\n', 'text/plain; charset=utf-8');
    return true;
  }
  try {
    await serveFile(res, filePath);
  } catch {
    sendText(res, 404, `// 旧覆盖部署产物不存在：/legacy/${relPath}\n`);
  }
  return true;
}

async function serveDistRequest(req, res, pathname, distDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (!fs.existsSync(distDir)) return false;
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = safeJoin(distDir, rel);
  if (!filePath || !filePath.startsWith(distDir)) return false;
  try {
    const stat = await fsp.stat(filePath);
    if (stat.isFile()) {
      await serveFile(res, filePath);
      return true;
    }
  } catch {
    // 静态资源缺失（带扩展名）直接 404；其余走 SPA 回退。
    if (path.extname(pathname)) {
      sendText(res, 404, 'Not Found');
      return true;
    }
  }
  const indexFile = path.join(distDir, 'index.html');
  try {
    await serveFile(res, indexFile, { immutable: false });
    return true;
  } catch {
    return false;
  }
}

export function createAtlasHandler(options = {}) {
  const distDir = options.distDir || DIST_DIR;
  const serveDist = options.serveDist !== false;

  return async function atlasHandler(req, res) {
    let url;
    try {
      url = new URL(req.url || '/', 'http://atlas-deploy.local');
    } catch {
      return false;
    }
    const pathname = decodeURIComponent(url.pathname);

    try {
      // ---------- 部署控制 API ----------
      if (pathname === '/__deploy/state' || pathname === '/api/deploy/state') {
        sendJson(res, 200, {
          ok: true,
          active: readState().active,
          state: readState(),
          faults: readFaults(),
          legacy: readLegacyState(),
          releases: listReleases(),
        });
        return true;
      }

      if (pathname === '/__deploy/switch' || pathname === '/api/deploy/switch') {
        const body = req.method === 'POST' ? await readRequestBody(req) : {};
        const version = body.version || body.to || url.searchParams.get('version') || url.searchParams.get('to');
        if (!version) {
          sendJson(res, 400, { ok: false, error: '缺少 version（v1|v2）' });
          return true;
        }
        try {
          const state = switchRelease(String(version), req.method === 'POST' ? 'api' : 'get');
          sendJson(res, 200, { ok: true, active: state.active, state, releases: listReleases() });
        } catch (error) {
          sendJson(res, 404, { ok: false, error: error.message });
        }
        return true;
      }

      if (pathname === '/__deploy/fault' || pathname === '/api/deploy/fault') {
        const body = req.method === 'POST' ? await readRequestBody(req) : {};
        const mode = body.mode || url.searchParams.get('mode') || 'reset';
        const target = body.target || 'profile';
        const release = body.release || url.searchParams.get('release') || null;
        if (target !== 'profile') {
          sendJson(res, 400, { ok: false, error: '当前仅支持对 profile 剖面脚本注入故障' });
          return true;
        }
        let next;
        if (mode === 'reset' || mode === 'none' || mode === 'clear') {
          next = { mode: 'none', remaining: 0, release: null };
        } else if (mode === 'fail-once') {
          next = { mode: 'fail-n', remaining: 1, release };
        } else if (mode === 'fail-n') {
          next = { mode: 'fail-n', remaining: Math.max(1, Number(body.times || body.remaining || 1)), release };
        } else if (mode === 'always' || mode === 'fail-always' || mode === 'fail-500') {
          next = { mode: 'always', remaining: 0, release };
        } else if (mode === 'missing' || mode === '404' || mode === 'not-found') {
          next = { mode: 'missing', remaining: 0, release };
        } else {
          sendJson(res, 400, { ok: false, error: `未知故障模式 ${mode}` });
          return true;
        }
        const faults = readFaults();
        faults.profile = next;
        writeFaults(faults);
        sendJson(res, 200, { ok: true, faults, hint: '故障在下次匹配的剖面脚本请求时生效并按计数消耗' });
        return true;
      }

      if (pathname === '/__deploy/reset' || pathname === '/api/deploy/reset') {
        const snapshot = resetDeployment();
        sendJson(res, 200, { ok: true, ...snapshot });
        return true;
      }

      if (pathname === '/__legacy/overwrite' || pathname === '/api/legacy/overwrite') {
        const next = writeLegacyState({ profileRemoved: true, at: new Date().toISOString() });
        sendJson(res, 200, { ok: true, legacy: next, note: '模拟一次性覆盖部署：旧版剖面产物已移除，/legacy/profile.js 返回 404' });
        return true;
      }

      if (pathname === '/__legacy/restore' || pathname === '/api/legacy/restore') {
        const next = writeLegacyState({ profileRemoved: false, at: new Date().toISOString() });
        sendJson(res, 200, { ok: true, legacy: next });
        return true;
      }

      // ---------- 旧覆盖部署对照站点 ----------
      if (pathname === '/legacy' || pathname.startsWith('/legacy/')) {
        return await handleLegacyRequest(req, res, pathname);
      }

      // ---------- 版本化发布产物 ----------
      if (pathname.startsWith('/releases/')) {
        return await handleReleaseRequest(req, res, pathname);
      }

      // ---------- 既有书签稳定入口 ----------
      if (pathname === '/desk.html' || pathname === '/desk') {
        return handleDeskEntry(req, res, url);
      }

      // ---------- Vue 工作台构建产物（独立服务模式） ----------
      if (serveDist) {
        const handled = await serveDistRequest(req, res, pathname, distDir);
        if (handled) return true;
      }

      return false;
    } catch (error) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: String(error && error.message ? error.message : error) });
      } else {
        res.end();
      }
      return true;
    }
  };
}

// 供 Vite connect 中间件使用的适配器。
export function createAtlasConnectMiddleware() {
  const handler = createAtlasHandler({ serveDist: false });
  return function atlasConnectMiddleware(req, res, next) {
    Promise.resolve()
      .then(() => handler(req, res))
      .then((handled) => {
        if (handled) return;
        next();
      })
      .catch((error) => {
        console.error('[atlas-deploy] middleware error:', error);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: String(error) }));
        }
        next(error);
      });
  };
}
