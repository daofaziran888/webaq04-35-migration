// 旧覆盖部署中的第一版剖面产物（R-18 原始三段值）。
// 模拟「上一版产物已移除」时，本文件在 /legacy/profile.js 上返回 404。
const segments = [['北坡', 116, 238], ['山脊', 238, 351], ['东谷', 351, 127]];
export function renderProfile(container) {
  const list = document.createElement('ol');
  for (const [name, start, finish] of segments) {
    const row = document.createElement('li');
    row.textContent = `${name}：${start} 至 ${finish} 米`;
    list.append(row);
  }
  container.replaceChildren(list);
}
