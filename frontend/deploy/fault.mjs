#!/usr/bin/env node
// 剖面脚本故障注入 CLI（也可通过 HTTP /__deploy/fault 调用）。
//
// 用法：
//   node deploy/fault.mjs fail-once [release]   # 下一次 profile.js 请求失败 1 次后自动恢复
//   node deploy/fault.mjs fail-n <n> [release]   # 连续 n 次失败
//   node deploy/fault.mjs always [release]        # 持续 500
//   node deploy/fault.mjs missing [release]       # 模拟旧产物已移除（404）
//   node deploy/fault.mjs reset                   # 清除故障
// 省略 release 时对所有版本的剖面脚本生效（如 v1 / v2）。
import { readFaults, writeFaults } from './runtime.mjs';

const mode = process.argv[2] || 'reset';
// fail-n 的第三个参数是次数；其余模式的第二个参数即发布版本作用域。
const times = mode === 'fail-n' ? Math.max(1, Number(process.argv[3]) || 1) : 1;
const release = mode === 'fail-n' ? (process.argv[4] || null) : (process.argv[3] || null);

let next;
if (mode === 'reset' || mode === 'none' || mode === 'clear') {
  next = { mode: 'none', remaining: 0, release: null };
} else if (mode === 'fail-once') {
  next = { mode: 'fail-n', remaining: 1, release };
} else if (mode === 'fail-n') {
  next = { mode: 'fail-n', remaining: times, release };
} else if (mode === 'always') {
  next = { mode: 'always', remaining: 0, release };
} else if (mode === 'missing' || mode === '404') {
  next = { mode: 'missing', remaining: 0, release };
} else {
  console.error('未知模式，可选: reset | fail-once [release] | fail-n <n> [release] | always [release] | missing [release]');
  process.exit(2);
}

const faults = readFaults();
faults.profile = next;
writeFaults(faults);
console.log('故障配置已写入 deploy/faults.json:', JSON.stringify(faults.profile));
