// 现场路线图册 · v1（第一次上线构建 / 登记 R-18 北坡→山脊 已确认）
// 该脚本是 v1 这次有效发布的按需剖面产物，路径随版本永久保留，
// 覆盖部署切换到 v2 后，已打开的旧图册仍只加载本文件。
export const RELEASE_VERSION = 'v1';
export const REG_NO = 'R-18';

export const segments = [
  ['北坡', 116, 238],
  ['山脊', 238, 351],
  ['东谷', 351, 127],
];

export function renderProfile(container) {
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
  container.replaceChildren(list);
  container.dataset.count = String(segments.length);
  container.dataset.release = RELEASE_VERSION;
  container.dataset.reg = REG_NO;
  container.dataset.source = 'on-demand-script';
  return list;
}

export default { segments, renderProfile, RELEASE_VERSION, REG_NO };
