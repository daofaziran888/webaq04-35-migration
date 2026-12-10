// 现场路线图册 · v2（第二次上线构建）
// 与 v1 的唯一剖面差异：山脊段终点经现场复测更正（351 → 341 米）。
// 同样按版本目录永久保留，新旧版本可并存、可分别回查。
export const RELEASE_VERSION = 'v2';
export const REG_NO = 'R-18';

export const segments = [
  ['北坡', 116, 238],
  ['山脊', 238, 341],
  ['东谷', 351, 127],
];

export const CORRECTION = { segment: '山脊', field: 'finish', from: 351, to: 341 };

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

export default { segments, renderProfile, RELEASE_VERSION, REG_NO, CORRECTION };
