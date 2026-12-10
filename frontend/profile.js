// 现场路线图册 —— 第一版（v1）按需剖面产物，对应已确认登记 R-18
// （北坡 → 山脊）。三段数值是历史确认事实，版本化部署后该文件随
// public/releases/v1/profile.js 一并永久保留。
export const segments = [['北坡', 116, 238], ['山脊', 238, 351], ['东谷', 351, 127]];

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
  container.dataset.release = 'v1';
  container.dataset.reg = 'R-18';
  container.dataset.source = 'on-demand-script';
  return list;
}

export default { segments, renderProfile };
