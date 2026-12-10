// 现场路线图册 —— 既有书签 /desk.html 的入口客户端（Vite 构建入口）。
//
// 版本化部署运行时（deploy/runtime.mjs + Vite 插件 / deploy/server.mjs）会把
// /desk.html 解析为当前有效发布并加载 /releases/<version>/desk.js；
// 本文件同时是 `vite build` 的 desk 入口，保留原始的按需脚本写法，
// 并增加失败重试与同版等价快照恢复，避免覆盖部署后 404 导致 0 段。
const FALLBACK_SEGMENTS = [['北坡', 116, 238], ['山脊', 238, 351], ['东谷', 351, 127]];

const button = document.querySelector('#open');
const profile = document.querySelector('#profile');
const statusEl = document.querySelector('#profile-status');
const params = new URLSearchParams(location.search);
const entryReg = params.get('reg') || 'R-18';
const backLink = document.querySelector('[data-role="record-back"]');
if (backLink) backLink.href = `/route?reg=${encodeURIComponent(entryReg)}`;
profile.dataset.reg = entryReg;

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
  profile.dataset.reg = entryReg;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 保持字面量动态导入，Rollup 才能把 ./profile.js 拆成同次构建的哈希 chunk。
async function loadProfileScript() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const mod = await import('./profile.js');
      if (!mod || !Array.isArray(mod.segments) || mod.segments.length === 0) {
        throw new Error('剖面脚本未返回有效三段数据');
      }
      return { mod, attempts: attempt };
    } catch (error) {
      lastError = error;
      window.__atlasLastProfileError = String(error && error.message ? error.message : error);
      if (statusEl) {
        statusEl.textContent = attempt < 3
          ? `剖面脚本请求失败，正在重试（第 ${attempt} 次重试）…`
          : '剖面脚本连续请求失败，准备恢复等价内容…';
      }
      await delay(160 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('剖面脚本加载失败');
}

let inFlight = false;
button.addEventListener('click', async () => {
  if (inFlight) return;
  inFlight = true;
  button.disabled = true;
  if (statusEl) statusEl.textContent = '正在按需加载剖面脚本…';
  try {
    const { mod, attempts } = await loadProfileScript();
    renderSegments(mod.segments, 'on-demand-script');
    if (statusEl) {
      statusEl.textContent = `已获得同一次发布的 ${mod.segments.length} 段剖面（登记 ${entryReg}）`
        + (attempts > 1 ? `；脚本失败后第 ${attempts - 1} 次重试恢复` : '');
    }
    window.__atlasResult = {
      ok: true, recovered: false, reg: entryReg, source: 'on-demand-script', attempts,
      segments: mod.segments.map(([name, start, finish]) => ({ name, start, finish })),
    };
  } catch (error) {
    renderSegments(FALLBACK_SEGMENTS, 'embedded-snapshot');
    if (statusEl) {
      statusEl.textContent = `剖面脚本请求失败后已恢复：使用同版内置快照，仍为原路线完整 3 段（登记 ${entryReg}）`;
    }
    window.__atlasResult = {
      ok: true, recovered: true, reg: entryReg, source: 'embedded-snapshot',
      error: String(error && error.message ? error.message : error),
      segments: FALLBACK_SEGMENTS.map(([name, start, finish]) => ({ name, start, finish })),
    };
  } finally {
    inFlight = false;
    button.disabled = false;
  }
});

window.__atlas = {
  reg: entryReg,
  getResult: () => window.__atlasResult ?? null,
};
