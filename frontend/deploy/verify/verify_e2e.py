#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
现场路线图册 —— 版本保留式部署的 Chromium 端到端验收脚本。

覆盖任务书的全部关键链路：
  1. 工作台路径变更模块按登记编号 R-18 打开已确认的「北坡→山脊」记录，
     从该记录进入旧图册并保留 R-18 身份；R-20 仍待确认且不会串号。
  2. 生产切换 v1 -> v2 前打开旧图册，切换后实际点击剖面：旧窗口三段值
     仍来自同一次有效发布 v1（北坡116-238 / 山脊238-351 / 东谷351-127），
     并关联 R-18；新旧请求并发时结论不变。
  3. 新会话从既有书签 /desk.html 进入得到 v2（山脊终点更正 351->341）；
     永久旧版入口 /releases/v1/desk.html 仍可查完整三段。
  4. 剖面脚本失败一次后重试恢复：旧图册仍得 v1 完整三段；持续 404 时
     明确恢复为同版等价快照；故障清除后的新会话没有任何失败脚本请求。
  5. 旧覆盖部署对照：旧产物移除后 /legacy/profile.js 404，剖面为 0 段。
  6. R-20 新工作台提交幂等：重复提交只保留一条 R-20。

用法：
  /opt/webaq01-browser/bin/python deploy/verify/verify_e2e.py [BASE_URL]
默认 BASE_URL=http://127.0.0.1:8080 （node deploy/server.mjs）
对 Vite dev 可传 http://127.0.0.1:5173
"""
import json
import sys
import threading
import time
import urllib.request
import urllib.error

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8080"
CHROMIUM = "/usr/bin/chromium"

V1_TRIPLE = [
    ("北坡", "116", "238", "北坡：116 至 238 米"),
    ("山脊", "238", "351", "山脊：238 至 351 米"),
    ("东谷", "351", "127", "东谷：351 至 127 米"),
]
V2_TRIPLE = [
    ("北坡", "116", "238", "北坡：116 至 238 米"),
    ("山脊", "238", "341", "山脊：238 至 341 米"),
    ("东谷", "351", "127", "东谷：351 至 127 米"),
]

CHECKS = []


def check(name, cond, detail=""):
    CHECKS.append((name, bool(cond), detail))
    mark = "PASS" if cond else "FAIL"
    print(f"[{mark}] {name}" + (f"  -- {detail}" if detail and not cond else ""))
    if not cond:
        print(f"       detail: {detail}")


def api(method, path, payload=None, raw=False):
    url = f"{BASE}{path}"
    data = None
    headers = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = resp.read().decode("utf-8")
            if raw:
                return resp.status, body
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        if raw:
            return exc.code, body
        try:
            return exc.code, json.loads(body)
        except Exception:
            return exc.code, {"raw": body}


def reset_deploy():
    api("POST", "/__deploy/reset")


def switch_later(version, delay=0.08):
    def worker():
        time.sleep(delay)
        api("POST", "/__deploy/switch", {"version": version})
    t = threading.Thread(target=worker, daemon=True)
    t.start()
    return t


def collect_profile_traffic(context):
    events = {"responses": [], "failed": []}

    def on_response(resp):
        try:
            if "profile.js" in resp.url:
                events["responses"].append({"url": resp.url, "status": resp.status})
        except Exception:
            pass

    def on_request_failed(req):
        try:
            if "profile.js" in req.url:
                events["failed"].append({"url": req.url, "error": str(req.failure)})
        except Exception:
            pass

    context.on("response", on_response)
    context.on("requestfailed", on_request_failed)
    return events


def segment_texts(page):
    page.wait_for_selector("#profile li", timeout=15000)
    return [li.inner_text().strip() for li in page.locator("#profile li").all()]


def wait_atlas_result(page, **kw):
    page.wait_for_function(
        "() => window.__atlas && window.__atlas.getResult && window.__atlas.getResult()",
        timeout=15000,
    )
    return page.evaluate("() => window.__atlas.getResult()")


def run():
    reset_deploy()
    failures = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROMIUM,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )

        # ============================================================
        # 场景 0：工作台 R-18 / R-20 记录身份、深链、UI 查找、幂等提交
        # ============================================================
        print("\n=== 场景0：工作台按登记编号打开 R-18 / R-20 ===")
        ctx0 = browser.new_context()
        page = ctx0.new_page()
        page.goto(f"{BASE}/route?reg=R-18", wait_until="networkidle")
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-18"]', timeout=15000)
        detail_text = page.locator('[data-testid="record-detail"]').inner_text()
        detail_reg = page.locator('[data-testid="record-detail"]').get_attribute("data-reg")
        check("R-18 详情按编号打开", detail_reg == "R-18", f"data-reg={detail_reg}")
        check("R-18 原路径为北坡", page.locator('[data-testid="detail-field-原路径"]').inner_text().strip() == "北坡")
        check("R-18 新路径为山脊（北坡到山脊）", page.locator(
            '[data-testid="detail-field-新路径"]').inner_text().strip() == "山脊")
        check("R-18 状态为已确认", page.locator('[data-testid="detail-status"]').inner_text().strip() == "已确认")
        check("R-18 保留原确认事实", "北坡到山脊" in detail_text and "三段剖面" in detail_text)
        atlas_href = page.locator('[data-testid="open-atlas"]').get_attribute("href")
        check("R-18 记录提供旧图册入口且保留身份/钉版 v1",
              atlas_href == "/desk.html?reg=R-18&release=v1", f"href={atlas_href}")

        # 侧边导航 + 表格中两条登记都在
        page.goto(f"{BASE}/", wait_until="networkidle")
        page.get_by_role("link", name="路径变更").first.click()
        page.wait_for_url("**/route")
        page.wait_for_selector('tr[data-reg="R-18"]', timeout=15000)
        check("路径变更列表含 R-18 行", page.locator('tr[data-reg="R-18"]').count() == 1)
        check("路径变更列表含 R-20 行", page.locator('tr[data-reg="R-20"]').count() == 1)

        # UI 查找框按编号打开
        page.fill('[data-testid="reg-lookup-input"]', "R-18")
        page.click('[data-testid="reg-lookup-button"]')
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-18"]', timeout=10000)
        check("查找框按 R-18 打开同一记录", True)

        # 路径式深链 /route/R-18 与 hash 式 #/route?reg=R-18 同样保留身份
        page.goto(f"{BASE}/route/R-18", wait_until="networkidle")
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-18"]', timeout=15000)
        check("路径式深链 /route/R-18 直接打开 R-18",
              page.locator('[data-testid="detail-field-新路径"]').inner_text().strip() == "山脊")
        page.goto(f"{BASE}/#/route?reg=R-20", wait_until="networkidle")
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-20"]', timeout=15000)
        check("hash 式深链 /#/route?reg=R-20 打开 R-20",
              page.locator('[data-testid="detail-status"]').inner_text().strip() == "待确认")

        # R-20 深链：待确认，且内容不滑到 R-18
        page.goto(f"{BASE}/route?reg=R-20", wait_until="networkidle")
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-20"]', timeout=15000)
        r20_text = page.locator('[data-testid="record-detail"]').inner_text()
        check("R-20 状态为待确认", page.locator('[data-testid="detail-status"]').inner_text().strip() == "待确认")
        check("R-20 仍是另一笔登记（山脊垭口绕行）", "垭口" in r20_text)
        check("R-20 详情不混入 R-18 确认事实", "北坡到山脊改线，现场核对" not in r20_text)
        check("R-20 有未发布提示", page.locator('[data-testid="r20-pending-note"]').count() == 1)

        # R-20 提交（详情动作）重复点击只生效一次：行仍只有一条 R-20
        page.click('[data-testid="detail-action-提交确认"]')
        page.wait_for_selector('[data-testid="detail-notice"]', timeout=10000)
        page.click('[data-testid="detail-action-提交确认"]')
        page.wait_for_timeout(300)
        r20_count = page.locator('tr[data-reg="R-20"]').count()
        check("R-20 重复提交后列表仍只有一条", r20_count == 1, f"count={r20_count}")

        # 登记弹窗用已存在编号 R-20 再次提交 -> 服务层幂等去重
        page.click('[data-testid="detail-close"]')
        page.click('[data-testid="open-create"]')
        page.wait_for_selector('[data-testid="create-modal"]')
        page.fill('[data-testid="create-登记编号"]', "R-20")
        page.fill('[data-testid="create-原路径"]', "北坡")
        page.fill('[data-testid="create-新路径"]', "山脊")
        page.fill('[data-testid="create-变更原因"]', "重复提交幂等核对")
        page.click('[data-testid="submit-create"]')
        page.wait_for_selector('[data-testid="create-modal"]', state="detached", timeout=10000)
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-20"]', timeout=10000)
        notice = page.locator('[data-testid="detail-notice"]').inner_text()
        check("用 R-20 编号重复登记被幂等拦截", "已存在" in notice and "重复提交未重复生效" in notice, notice)
        r20_count = page.locator('tr[data-reg="R-20"]').count()
        check("幂等提交后 R-20 仍只有一条", r20_count == 1, f"count={r20_count}")
        # 再来一轮
        page.click('[data-testid="detail-close"]')
        page.click('[data-testid="open-create"]')
        page.wait_for_selector('[data-testid="create-modal"]')
        page.fill('[data-testid="create-登记编号"]', "R-20")
        page.fill('[data-testid="create-原路径"]', "北坡")
        page.fill('[data-testid="create-新路径"]', "山脊")
        page.fill('[data-testid="create-变更原因"]', "第二次重复提交")
        page.click('[data-testid="submit-create"]')
        page.wait_for_selector('[data-testid="create-modal"]', state="detached", timeout=10000)
        page.wait_for_timeout(300)
        r20_count = page.locator('tr[data-reg="R-20"]').count()
        check("第二次重复提交仍不新增 R-20", r20_count == 1, f"count={r20_count}")
        ctx0.close()

        # ============================================================
        # 场景 1：核心 —— 切换前打开旧图册，切换后点击剖面，同版三段 + R-18
        # ============================================================
        print("\n=== 场景1：v1 旧窗口跨越 v2 切换，剖面仍来自同一发布 ===")
        reset_deploy()
        ctx1 = browser.new_context()
        traffic1 = collect_profile_traffic(ctx1)
        page = ctx1.new_page()
        # 从 R-18 记录进入旧图册（真实入口链路）
        page.goto(f"{BASE}/route?reg=R-18", wait_until="networkidle")
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-18"]', timeout=15000)
        with page.expect_navigation(wait_until="networkidle"):
            page.click('[data-testid="open-atlas"]')
        page.wait_for_selector('[data-testid="release-bar"][data-release="v1"]', timeout=15000)
        check("进入的旧图册 URL 保留 R-18 身份", "reg=R-18" in page.url, page.url)
        check("旧图册外壳锁定 v1", page.locator('[data-testid="release-bar"]').get_attribute("data-release") == "v1")
        script_src = page.evaluate(
            "() => [...document.querySelectorAll('script[type=module]')].map(s=>s.src).find(s=>s.includes('/releases/'))"
        )
        check("旧图册入口脚本使用版本绝对路径 /releases/v1/desk.js",
              script_src.endswith("/releases/v1/desk.js"), script_src)
        check("切换前尚未渲染剖面（值班员发布前先开图册）", page.locator("#profile li").count() == 0)

        # 并发：切换 API 与实际点击几乎同时发生
        switch_thread = switch_later("v2", delay=0.05)
        page.click("#open")
        texts = segment_texts(page)
        switch_thread.join(timeout=5)
        state_status, state_body = api("GET", "/__deploy/state")
        check("生产已切换为第二次上线构建 v2", state_body.get("active") == "v2", str(state_body.get("active")))

        expected_texts = [row[3] for row in V1_TRIPLE]
        check("旧窗口点击后得到 v1 整组三段值", texts == expected_texts,
              f"got={texts}")
        prof_ds = page.locator("#profile").evaluate(
            "el => ({release: el.dataset.release, reg: el.dataset.reg, count: el.dataset.count, source: el.dataset.source})"
        )
        check("剖面容器标记同版 v1 且关联 R-18",
              prof_ds == {"release": "v1", "reg": "R-18", "count": "3", "source": "on-demand-script"},
              str(prof_ds))
        result = wait_atlas_result(page)
        check("window.__atlasResult 三段与 v1 发布完全一致且关联 R-18",
              result["release"] == "v1" and result["reg"] == "R-18" and not result["recovered"]
              and [(s["name"], str(s["start"]), str(s["finish"])) for s in result["segments"]]
              == [(n, a, b) for n, a, b, _ in V1_TRIPLE],
              json.dumps(result, ensure_ascii=False))
        v1_req = [r for r in traffic1["responses"] if "/releases/v1/profile.js" in r["url"]]
        v2_req = [r for r in traffic1["responses"] if "/releases/v2/profile.js" in r["url"]]
        check("旧窗口剖面请求只命中 /releases/v1/profile.js 且 200",
              any(r["status"] == 200 for r in v1_req) and not v2_req,
              json.dumps(traffic1["responses"], ensure_ascii=False))

        # 沿原入口回查 R-18：必须读到北坡到山脊与原确认事实，不能滑到 R-20
        with page.expect_navigation(wait_until="networkidle"):
            page.click('[data-role="record-back"]')
        page.wait_for_selector('[data-testid="record-detail"][data-reg="R-18"]', timeout=15000)
        back_text = page.locator('[data-testid="record-detail"]').inner_text()
        check("旧页回查入口回到 R-18", page.locator('[data-testid="detail-reg"]').inner_text().strip() == "R-18")
        check("回查读到北坡到山脊",
              page.locator('[data-testid="detail-field-原路径"]').inner_text().strip() == "北坡"
              and page.locator('[data-testid="detail-field-新路径"]').inner_text().strip() == "山脊")
        check("回查读到原确认事实（已确认）",
              page.locator('[data-testid="detail-status"]').inner_text().strip() == "已确认"
              and "现场核对三段剖面后确认" in back_text)
        check("回查没有滑到 R-20", "垭口" not in back_text and "R-20" not in page.locator(
            '[data-testid="record-detail"]').inner_text())
        ctx1.close()

        # 场景 1b：最朴素的书签路径 —— 切换前直接打开不带参数的 /desk.html，
        # 切换后点击，旧窗口仍得到 v1 三段与清单内置关联 R-18。
        print("\n=== 场景1b：直接旧书签跨越切换（无 reg 参数，身份取自发布清单） ===")
        reset_deploy()
        ctx1b = browser.new_context()
        traffic1b = collect_profile_traffic(ctx1b)
        page = ctx1b.new_page()
        page.goto(f"{BASE}/desk.html", wait_until="networkidle")
        page.wait_for_selector('[data-testid="release-bar"][data-release="v1"]', timeout=15000)
        bar_reg = page.locator('[data-testid="release-bar"]').get_attribute("data-reg")
        check("切换前书签 /desk.html 解析为 v1 且清单关联 R-18", bar_reg == "R-18", f"data-reg={bar_reg}")
        switch_later("v2", delay=0.05)
        page.click("#open")
        texts = segment_texts(page)
        check("直接书签旧窗口切换后仍得 v1 三段", texts == [r[3] for r in V1_TRIPLE], f"got={texts}")
        result = wait_atlas_result(page)
        check("直接书签剖面关联 R-18 且来自 v1", result["release"] == "v1" and result["reg"] == "R-18",
              json.dumps(result, ensure_ascii=False))
        check("直接书签旧窗口只请求 v1 剖面",
              any(r["status"] == 200 and "/releases/v1/profile.js" in r["url"] for r in traffic1b["responses"])
              and not any("/releases/v2/profile.js" in r["url"] for r in traffic1b["responses"]),
              json.dumps(traffic1b["responses"], ensure_ascii=False))
        ctx1b.close()

        # ============================================================
        # 场景 2：新会话旧书签 -> 当前 v2（山脊终点更正）；永久旧版入口仍在
        # ============================================================
        print("\n=== 场景2：书签兼容 + v2 更正 + 新旧版本并存 ===")
        ctx2 = browser.new_context()
        traffic2 = collect_profile_traffic(ctx2)
        page = ctx2.new_page()
        # 既有书签就是不带参数的 /desk.html
        page.goto(f"{BASE}/desk.html", wait_until="networkidle")
        page.wait_for_selector('[data-testid="release-bar"][data-release="v2"]', timeout=15000)
        check("旧书签 /desk.html 仍可打开图册", page.locator("h1").inner_text().strip() == "现场路线图册")
        page.click("#open")
        texts = segment_texts(page)
        check("书签新会话得到 v2 更正后的三段值", texts == [r[3] for r in V2_TRIPLE], f"got={texts}")
        ridge_text = page.locator('#profile li[data-segment-name="山脊"]').inner_text().strip()
        check("v2 山脊终点已更正为 341（不再是 351）", ridge_text == "山脊：238 至 341 米", ridge_text)
        check("页面展示更正说明", "351" in page.locator('[data-testid="correction-note"]').inner_text()
              and "341" in page.locator('[data-testid="correction-note"]').inner_text())
        ds = page.locator("#profile").evaluate("el => el.dataset.release")
        check("书签当前解析到 v2", ds == "v2", ds)
        check("v2 剖面请求命中 /releases/v2/profile.js 200",
              any(r["status"] == 200 and "/releases/v2/profile.js" in r["url"] for r in traffic2["responses"]))

        # 永久旧版入口 v1 仍可查完整三段
        page2 = ctx2.new_page()
        page2.goto(f"{BASE}/releases/v1/desk.html", wait_until="networkidle")
        page2.click("#open")
        page2.wait_for_function("() => document.querySelectorAll('#profile li').length === 3", timeout=15000)
        texts = [li.inner_text().strip() for li in page2.locator("#profile li").all()]
        check("永久旧版入口 /releases/v1/desk.html 仍给出 v1 三段", texts == [r[3] for r in V1_TRIPLE], f"got={texts}")

        # 永久 v2 入口
        page3 = ctx2.new_page()
        page3.goto(f"{BASE}/releases/v2/desk.html", wait_until="networkidle")
        page3.click("#open")
        page3.wait_for_function("() => document.querySelectorAll('#profile li').length === 3", timeout=15000)
        texts = [li.inner_text().strip() for li in page3.locator("#profile li").all()]
        check("永久新版入口 /releases/v2/desk.html 给出 v2 三段", texts == [r[3] for r in V2_TRIPLE], f"got={texts}")
        ctx2.close()

        # 书签 URL 直连 200（HTTP 层兼容）
        status, html_body = api("GET", "/desk.html", raw=True)
        check("GET /desk.html HTTP 200（书签兼容）", status == 200 and "现场路线图册" in html_body,
              f"status={status}")

        # ============================================================
        # 场景 3：剖面脚本失败恢复 + 新会话无失败请求
        # ============================================================
        print("\n=== 场景3：脚本失败后恢复 / 同版快照兜底 / 新会话干净 ===")
        reset_deploy()
        ctx3 = browser.new_context()
        traffic3 = collect_profile_traffic(ctx3)
        page = ctx3.new_page()
        page.goto(f"{BASE}/desk.html?reg=R-18&release=v1", wait_until="networkidle")
        page.wait_for_selector('[data-testid="release-bar"][data-release="v1"]', timeout=15000)

        api("POST", "/__deploy/fault", {"mode": "fail-once", "release": "v1"})
        page.click("#open")
        texts = segment_texts(page)
        result = wait_atlas_result(page)
        check("单次脚本失败经重试后仍获得 v1 完整三段", texts == [r[3] for r in V1_TRIPLE], f"got={texts}")
        check("重试恢复走按需脚本且第 2 次尝试成功",
              result["source"] == "on-demand-script" and result["attempts"] == 2 and result["recovered"] is False,
              json.dumps(result, ensure_ascii=False))
        failed_500 = [r for r in traffic3["responses"] if "v1/profile.js" in r["url"] and r["status"] >= 400]
        ok_200 = [r for r in traffic3["responses"] if "v1/profile.js" in r["url"] and r["status"] == 200]
        check("旧会话确实记录到 1 次失败的剖面脚本请求", len(failed_500) == 1 and failed_500[0]["status"] == 500,
              json.dumps(traffic3["responses"], ensure_ascii=False))
        check("旧会话重试请求成功", len(ok_200) >= 1, json.dumps(traffic3["responses"], ensure_ascii=False))

        # 3b. 全新旧会话：剖面脚本持续 404（上一版产物被移除级别）
        #     -> 客户端明确恢复为同版等价快照（独立上下文，避免模块缓存）
        api("POST", "/__deploy/fault", {"mode": "missing", "release": "v1"})
        ctx3b = browser.new_context()
        traffic3b = collect_profile_traffic(ctx3b)
        page = ctx3b.new_page()
        page.goto(f"{BASE}/desk.html?reg=R-18&release=v1", wait_until="networkidle")
        page.wait_for_selector('[data-testid="release-bar"][data-release="v1"]', timeout=15000)
        page.click("#open")
        page.wait_for_function(
            "() => window.__atlas.getResult() && window.__atlas.getResult().recovered === true",
            timeout=15000,
        )
        texts = [li.inner_text().strip() for li in page.locator("#profile li").all()]
        result = page.evaluate("() => window.__atlas.getResult()")
        check("持续 404 后旧图册恢复为同版等价 3 段", texts == [r[3] for r in V1_TRIPLE], f"got={texts}")
        check("恢复来源标记为同版内置快照", result["source"] == "embedded-snapshot" and result["release"] == "v1",
              json.dumps(result, ensure_ascii=False))
        n404 = sum(1 for r in traffic3b["responses"] if "v1/profile.js" in r["url"] and r["status"] == 404)
        check("兜底前三次脚本尝试均为 404", n404 == 3, json.dumps(traffic3b["responses"], ensure_ascii=False))
        ctx3b.close()

        # 故障清除后的全新会话：没有任何脚本失败请求
        api("POST", "/__deploy/fault", {"mode": "reset"})
        ctx4 = browser.new_context()
        traffic4 = collect_profile_traffic(ctx4)
        page = ctx4.new_page()
        page.goto(f"{BASE}/desk.html?reg=R-18&release=v1", wait_until="networkidle")
        page.click("#open")
        texts = segment_texts(page)
        result = wait_atlas_result(page)
        check("新会话获得 v1 完整三段", texts == [r[3] for r in V1_TRIPLE], f"got={texts}")
        check("新会话一次成功（无重试/兜底）", result["attempts"] == 1 and result["source"] == "on-demand-script",
              json.dumps(result, ensure_ascii=False))
        bad = [r for r in traffic4["responses"] if "profile.js" in r["url"] and r["status"] >= 400]
        check("新会话没有失败的脚本请求", not bad and not traffic4["failed"],
              f"bad={bad} failed={traffic4['failed']} responses={traffic4['responses']}")
        ctx4.close()

        # ============================================================
        # 场景 4：旧覆盖部署对照 —— 产物移除 404 -> 0 段
        # ============================================================
        print("\n=== 场景4：旧覆盖部署 404 对照 ===")
        api("POST", "/__legacy/overwrite")
        ctx5 = browser.new_context()
        traffic5 = collect_profile_traffic(ctx5)
        page = ctx5.new_page()
        page_errors = []
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.goto(f"{BASE}/legacy/desk.html", wait_until="networkidle")
        page.click("#open")
        page.wait_for_timeout(1500)
        legacy_li = page.locator("#profile li").count()
        legacy_404 = [r for r in traffic5["responses"] if "/legacy/profile.js" in r["url"] and r["status"] == 404]
        check("旧覆盖部署上一版产物移除时剖面为 0 段", legacy_li == 0, f"li={legacy_li}")
        check("旧按需脚本 HTTP 404 可查", len(legacy_404) >= 1, json.dumps(traffic5["responses"], ensure_ascii=False))
        check("旧客户端动态导入失败（无兜底）", len(page_errors) >= 1, "; ".join(page_errors)[:200])
        ctx5.close()
        api("POST", "/__legacy/restore")

        browser.close()

    # 汇总
    passed = sum(1 for _, ok, _ in CHECKS if ok)
    total = len(CHECKS)
    print(f"\n===== 验收结果：{passed}/{total} 通过；BASE={BASE} =====")
    report = {"base": BASE, "passed": passed, "total": total,
              "checks": [{"name": n, "ok": ok, "detail": d} for n, ok, d in CHECKS]}
    with open("deploy/verify/last-report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    if passed != total:
        failures = [n for n, ok, _ in CHECKS if not ok]
        print("失败项：")
        for n in failures:
            print(" -", n)
        sys.exit(1)


if __name__ == "__main__":
    run()
