.PHONY: install frontend build test serve deploy-v1 deploy-v2 fault-reset verify-atlas

install:
	cd frontend && npm ci

frontend:
	cd frontend && npm run dev

build:
	cd frontend && npm run build

test:
	cd frontend && npm test

# 版本保留式图册部署独立服务（默认 http://127.0.0.1:8080）
serve:
	cd frontend && npm run build && node deploy/server.mjs

# 发布切换（状态落盘，运行中的 dev/preview/serve 即时生效）
deploy-v1:
	cd frontend && node deploy/switch.mjs v1

deploy-v2:
	cd frontend && node deploy/switch.mjs v2

fault-reset:
	cd frontend && node deploy/fault.mjs reset

# Chromium + Playwright 端到端验收（使用 /opt/webaq01-browser 虚拟环境）
verify-atlas:
	cd frontend && /opt/webaq01-browser/bin/python deploy/verify/verify_e2e.py
