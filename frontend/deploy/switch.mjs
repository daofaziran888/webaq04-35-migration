#!/usr/bin/env node
// 发布切换 CLI：直接更新 deploy/state.json。
// 正在运行的 server / Vite 插件每个请求都重读该文件，因此切换即时生效。
//
// 用法：node deploy/switch.mjs v1|v2|<public/releases 下已存在的版本目录>
import { switchRelease, readState, discoverReleaseVersions } from './runtime.mjs';

const version = process.argv[2];
const known = discoverReleaseVersions();
if (!version || !known.includes(version)) {
  console.error(`用法: node deploy/switch.mjs <${known.join('|')}>`);
  process.exit(2);
}
const state = switchRelease(version, 'cli');
console.log(`已切换当前有效发布 -> ${state.active}`);
console.log('最近发布历史:');
for (const item of state.history.slice(-5)) {
  console.log(`  - ${item.version} @ ${item.at} (${item.via})`);
}
