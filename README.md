# 光缆巡检记录

登记光缆区段与杆塔信息，管理光时域测试与故障定位，生成巡线报告与统计。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 光缆区段 | `segment` | 光缆区段 | 区段编号、起点位置、终点位置 |
| 杆塔记录 | `pole` | 杆塔记录 | 杆塔编号、杆塔类型、经纬坐标 |
| 光时域测试 | `ot` | 光时域测试 | 区段编号、测试波长、衰减值 |
| 接头记录 | `splice` | 接头记录 | 接头编号、接头位置、熔接损耗 |
| 路径变更 | `route` | 路径变更 | 原路径、新路径、变更原因 |
| 故障定位 | `fault` | 故障定位 | 区段编号、断点距离、发现时间 |
| 抢修记录 | `recover` | 抢修记录 | 故障编号、抢修方案、恢复时间 |
| 余量记录 | `margin` | 余量记录 | 区段编号、备缆长度、盘留位置 |
| 仪器台账 | `device` | 仪器台账 | 仪器编号、仪器型号、校准日期 |
| 现场照片 | `photo` | 现场照片 | 照片编号、拍摄对象、杆塔编号 |
| 鸟害记录 | `colony` | 鸟害记录 | 区段编号、鸟粪等级、防护措施 |
| 标识标记 | `posted` | 标识标记 | 标桩编号、标桩类型、位置描述 |
| 巡线合同 | `contract` | 巡线合同 | 合同文档号、巡线范围、服务商名 |
| 巡线安排 | `plan` | 巡线安排 | 区段编号、计划日期、巡线人员 |
| 巡线报告 | `report` | 巡线报告 | 巡线日期、区段编号、发现问题 |
| 资料归档 | `archive` | 资料归档 | 档案编号、归档日期、档案类型 |
| 统计数据 | `stats` | 统计数据 | 统计月份、巡线里程、故障次数 |
| 巡线交接 | `handover` | 巡线交接 | 交出人员、接手人员、交接区段 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `fiber-patrol-desk:entries` 这一项，或调用 `resetModule(模块)`。

---

## 现场路线图册：版本保留式上线（R-18 / R-20）

图册（`/desk.html`）的上线流程已从「一次性覆盖线上产物」迁移为
**稳定书签入口 + 不可变版本树 + 发布指针切换**：

```text
frontend/
├── desk.html / desk.js / profile.js      # 既有书签入口的构建源（v1 原始三段值）
├── public/releases/
│   ├── v1/                              # 第一次上线构建（冻结，永久保留）
│   │   ├── desk.html  desk.js  profile.js  release.json
│   │   └── 三段：北坡116-238 / 山脊238-351 / 东谷351-127（关联登记 R-18 已确认）
│   └── v2/                              # 第二次上线构建（冻结，永久保留）
│       ├── desk.html  desk.js  profile.js  release.json
│       └── 三段：北坡116-238 / 山脊238-341（终点更正 351→341）/ 东谷351-127
└── deploy/
    ├── runtime.mjs                      # 零依赖运行时：路由、发布指针、故障注入、对照站点
    ├── server.mjs                       # 独立生产服务（同时托管 dist/ 工作台）
    ├── switch.mjs                        # 发布切换 CLI：node deploy/switch.mjs v2
    ├── fault.mjs                        # 剖面脚本故障注入 CLI
    ├── state.json / faults.json         # 发布指针与故障配置（落盘，每请求重读）
    ├── legacy-site/                     # 旧覆盖部署对照（旧产物移除即 404 → 0 段）
    └── verify/verify_e2e.py             # Chromium + Playwright 全链路验收（58 项断言）
```

### 关键不变量

1. **同一次有效发布**：`/desk.html` 按当前指针（或 `?release=v1` 显式钉版）生成外壳，
   入口脚本使用版本绝对路径 `/releases/<v>/desk.js`；`desk.js` 再用
   `import.meta.url` 把按需加载的 `./profile.js` 锁在同一版本目录。
   发布切换只影响切换后**新打开**的书签；切换前已打开的旧窗口点击剖面时，
   仍加载旧版本三段，绝不会出现「页面是旧版、剖面拼入新版」。
2. **登记身份不丢、不串号**：路径变更模块种子含 `R-18`（已确认，北坡→山脊，
   图册版本 v1）与 `R-20`（待确认，山脊垭口绕行，未发布图册）。
   - 工作台支持 `?reg=R-18`、`/route/R-18`、`/#/route?reg=R-18` 与
     「按登记编号打开」查找框；R-18 详情的「从该记录进入旧图册」链接为
     `/desk.html?reg=R-18&release=v1`，编号身份全程保留。
   - 图册页「沿原入口回查登记 R-18」回到 `/route?reg=R-18`，只读 R-18 的
     北坡→山脊与原确认事实，不会滑到 R-20。
   - 登记编号是提交幂等键：同一编号重复提交只生效一次（不新增行），
     R-20 在新工作台重复提交同样只保留一条。
3. **失败可恢复**：图册客户端对按需剖面脚本做最多 3 次退避重试；
   持续失败（含 404 产物移除）时用本版本内置等价快照恢复完整三段并明确标注
   `embedded-snapshot`。故障清除后的新会话一次成功、无失败请求。
4. **书签兼容**：既有书签 `/desk.html` 路径与 `#open` / `#profile` /
   「查看沿线剖面」等结构保持不变；新访客在 v2 发布后读到更正后的三段。
5. **旧覆盖部署对照**：`/legacy/desk.html` 保留原始无兜底客户端；
   调用 `POST /__legacy/overwrite` 模拟上一版剖面产物移除后，
   `/legacy/profile.js` 返回 404，剖面为 0 段——正是本次迁移要消除的故障。

### 启动与切换

```bash
cd frontend
npm ci
npm run dev          # Vite（5173）已内置版本化部署中间件，含全部 /__deploy/* 能力
# 或生产形态：
npm run build
npm run serve        # node deploy/server.mjs，默认 http://127.0.0.1:8080

# 发布切换（运行中的 dev/preview/serve 每请求重读 state.json，即时生效）
npm run deploy:v1    # = node deploy/switch.mjs v1
npm run deploy:v2    # = node deploy/switch.mjs v2

# 故障注入 / 复位
node deploy/fault.mjs fail-once v1   # 下一次 v1 剖面脚本失败 1 次后自动恢复
node deploy/fault.mjs missing v1     # 模拟旧产物已移除（持续 404）
npm run fault:reset
```

HTTP 控制面（dev 5173 / preview 4173 / serve 8080 均可用）：

| 方法与路径 | 作用 |
| --- | --- |
| `GET /__deploy/state` | 当前发布指针、故障配置、全部版本清单与 manifest |
| `POST /__deploy/switch` | body `{"version":"v2"}` 切换有效发布（亦接受 `?version=`） |
| `POST /__deploy/fault` | body `{"mode":"fail-once\|fail-n\|always\|missing\|reset","release":"v1"}` |
| `POST /__deploy/reset` | 指针回到 v1、清除故障与旧覆盖对照状态 |
| `POST /__legacy/overwrite` / `/__legacy/restore` | 旧覆盖部署产物移除/恢复对照 |

### Chromium 端到端验收

```bash
# 用镜像内预装的 Playwright 虚拟环境 + 系统 Chromium
/opt/webaq01-browser/bin/python deploy/verify/verify_e2e.py http://127.0.0.1:5173
# 或对独立生产服务：
/opt/webaq01-browser/bin/python deploy/verify/verify_e2e.py http://127.0.0.1:8080
```

脚本以全新浏览器上下文覆盖：R-18/R-20 深链与幂等提交、切换前后旧窗口同版三段、
并发切换、书签兼容、v2 山脊终点更正、永久旧版入口、失败重试/快照恢复/新会话干净、
旧覆盖 404→0 段对照，共 58 项断言；最近一次结果写入
`deploy/verify/last-report.json`。
