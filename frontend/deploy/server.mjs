#!/usr/bin/env node
// 现场路线图册 —— 版本保留式部署独立服务（零依赖）。
//
// 用法：
//   node deploy/server.mjs                 # 默认 127.0.0.1:8080，同时服务 dist/ 工作台
//   PORT=5173 HOST=0.0.0.0 node deploy/server.mjs
//
// 前置：先 `npm run build` 生成 dist/（含 Vue 工作台；public/releases 会被
// 复制进 dist/releases，但运行时版本树始终以 frontend/public/releases 为准）。
import http from 'node:http';
import { createAtlasHandler, DIST_DIR } from './runtime.mjs';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8080);

const handler = createAtlasHandler({ distDir: DIST_DIR, serveDist: true });

const server = http.createServer(async (req, res) => {
  const handled = await handler(req, res);
  if (!handled && !res.headersSent) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found\n');
  }
});

server.listen(port, host, () => {
  console.log(`[atlas-deploy] 现场路线图册版本化服务已启动: http://${host}:${port}/`);
  console.log(`[atlas-deploy] 书签入口: http://${host}:${port}/desk.html`);
  console.log(`[atlas-deploy] 工作台:   http://${host}:${port}/route?reg=R-18`);
  console.log(`[atlas-deploy] 状态 API: http://${host}:${port}/__deploy/state`);
  console.log(`[atlas-deploy] 切换 v2: curl -X POST http://${host}:${port}/__deploy/switch -H 'content-type: application/json' -d '{"version":"v2"}'`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n[atlas-deploy] 收到 ${signal}，关闭服务`);
    server.close(() => process.exit(0));
  });
}
