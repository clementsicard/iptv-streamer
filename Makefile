.PHONY: install build dev up down apk

install:
	pnpm --dir server install
	pnpm --dir web install

build:
	pnpm --dir web build
	pnpm --dir server build

dev: build
	node server/dist/index.js

up:
	docker compose up -d --build

down:
	docker compose down

apk:
	chmod +x scripts/build-apk.sh && ./scripts/build-apk.sh
