// 现场路线图册 · v1 冻结入口客户端（第一次上线构建 / R-18）
//
// 部署方式从「一次性覆盖」改为「保留有效旧版入口」后，每个发布版本都有
// 自己的 desk.js + profile.js，且本文件通过 import.meta.url 把剖面脚本
// 锁定在同一版本目录下。发布切换只改变稳定书签 /desk.html 对新访客解析
// 到的版本；发布前已经打开的旧窗口始终加载 v1 的剖面，不会拼入新版数据。
const RELEASE = {
  version: 'v1',
  label: '第一次上线构建',
  reg: 'R-18',
  routeText: '北坡 → 山脊',
  status: '已确认',
  // 同版内置快照：仅当按需脚本连续失败时，用于明确恢复到等价内容。
  segments: [
    ['北坡', 116, 238],
    ['山脊', 238, 351],
    ['东谷', 351, 127],
  ],
};

const profileUrl = new URL('./profile.js', import.meta.url).href;
const params = new URLSearchParams(location.search);
const entryReg = params.get('reg') || RELEASE.reg;

const button = document.querySelector('#open');
const profile = document.querySelector('#profile');
const statusEl = document.querySelector('#profile-status');
const badgeReg = document.querySelector('[data-role="reg-badge"]');
const badgeVersion = document.querySelector('[data-role="version-badge"]');
const backLink = document.querySelector('[data-role="record-back"]');

if (badgeVersion) badgeVersion.textContent = `发布版本 ${RELEASE.version} · ${RELEASE.label}`;
if (badgeReg) badgeReg.textContent = `关联登记 ${entryReg}（${RELEASE.routeText} · ${RELEASE.status}）`;
if (backLink) backLink.href = `/route?reg=${encodeURIComponent(entryReg)}`;
if (profile) {
  profile.dataset.release = RELEASE.version;
  profile.dataset.reg = entryReg;
}

function renderSegments(segments, source) {
  const list = document.createElement('ol');
  list.className = 'profile-list';
  for (const [name, start, finish] of segments) {
    const row = document.createElement('li');
    row.className = 'profile-segment';
    row.dataset.segmentName = name;
    row.dataset.start = String(start);
    row.dataset.finish = String(finish);
    row.textContent = `${name}：${start} 至 ${finish} 米`;
    list.append(row);
  }
  profile.replaceChildren(list);
  profile.dataset.count = String(segments.length);
  profile.dataset.source = source;
  profile.dataset.release = RELEASE.version;
  profile.dataset.reg = entryReg;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 按需加载同一次发布的剖面脚本；瞬时失败时按退避重试。
async function loadProfileScript() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const url = attempt === 1
        ? profileUrl
        : `${profileUrl}${profileUrl.includes('?') ? '&' : '?'}retry=${attempt}`;
      const mod = await import(url);
      if (!mod || !Array.isArray(mod.segments) || mod.segments.length === 0) {
        throw new Error('剖面脚本未返回有效三段数据');
      }
      return { mod, attempts: attempt };
    } catch (error) {
      lastError = error;
      window.__atlasLastProfileError = String(error && error.message ? error.message : error);
      if (statusEl) {
        statusEl.textContent = attempt < 3
          ? `剖面脚本请求失败，正在按同一发布版本重试（第 ${attempt} 次重试）…`
          : '剖面脚本连续请求失败，准备恢复同版等价内容…';
      }
      await delay(160 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('剖面脚本加载失败');
}

let inFlight = false;
async function openProfile() {
  if (inFlight) return;
  inFlight = true;
  button.disabled = true;
  button.dataset.loading = 'true';
  if (statusEl) statusEl.textContent = `正在按需加载 ${RELEASE.version} 的剖面脚本…`;
  try {
    const { mod, attempts } = await loadProfileScript();
    renderSegments(mod.segments, 'on-demand-script');
    if (statusEl) {
      statusEl.textContent = `三段剖面均来自同一次有效发布 ${RELEASE.version}（登记 ${entryReg}）`
        + (attempts > 1 ? `；脚本失败后第 ${attempts - 1} 次重试恢复` : '');
    }
    window.__atlasResult = {
      ok: true, recovered: false, release: RELEASE.version, reg: entryReg,
      source: 'on-demand-script', attempts,
      segments: mod.segments.map(([name, start, finish]) => ({ name, start, finish })),
    };
  } catch (error) {
    // 脚本 404 / 持续失败时，明确恢复为本版本内置的等价快照，保证旧图册仍有完整三段。
    renderSegments(RELEASE.segments, 'embedded-snapshot');
    if (statusEl) {
      statusEl.textContent = `剖面脚本请求失败后已恢复：使用 ${RELEASE.version} 同版内置快照，仍为原路线完整 3 段（登记 ${entryReg}）`;
    }
    window.__atlasResult = {
      ok: true, recovered: true, release: RELEASE.version, reg: entryReg,
      source: 'embedded-snapshot', error: String(error && error.message ? error.message : error),
      segments: RELEASE.segments.map(([name, start, finish]) => ({ name, start, finish })),
    };
  } finally {
    inFlight = false;
    button.disabled = false;
    button.dataset.loading = 'false';
  }
}

button.addEventListener('click', openProfile);

// 供 Chromium 核对与自动化验证读取的状态句柄。
window.__atlas = {
  release: RELEASE.version,
  reg: entryReg,
  routeText: RELEASE.routeText,
  status: RELEASE.status,
  profileUrl,
  openProfile,
  getResult: () => window.__atlasResult ?? null,
};
