// 旧「一次性覆盖」部署的原始客户端：按需 import 同一相对路径的 profile.js，
// 没有重试、没有同版兜底。覆盖发布并清理旧产物后，该脚本 HTTP 404，
// 动态导入失败，剖面区保持空白（可查剖面为 0 段）。
const button = document.querySelector('#open');
button.addEventListener('click', async () => {
  const { renderProfile } = await import('./profile.js');
  renderProfile(document.querySelector('#profile'));
});
