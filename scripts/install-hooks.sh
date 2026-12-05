#!/bin/sh
# 이 저장소에서 공개 저장소 검사 훅을 켠다(EC2, macOS, Linux, Windows Git Bash).
# 작업 트리가 여러 개인 서버에서는 --shared 를 붙인다: 훅을 저장소 밖에 두어 모든 트리가 같은 검사를 쓴다.
# 비공개 금지어 목록은 저장소 밖 ~/.config/heobrain/public-denylist.txt 에 둔다.
set -e
cd "$(git rev-parse --show-toplevel)"
if [ "${1:-}" = "--shared" ]; then
  # 서버처럼 작업 트리가 여러 개이고 예전 기록의 트리가 남아 있는 곳: 훅과 검사 사본을 저장소 밖에 두고 모든 트리가 쓴다.
  hooks="$HOME/.config/heobrain/githooks"
  mkdir -p "$hooks"
  cp .githooks/* scripts/public_guard.py "$hooks/"
  chmod +x "$hooks"/*
  git config core.hooksPath "$hooks"
else
  git config core.hooksPath .githooks
  chmod +x .githooks/* 2>/dev/null || true
fi
list="${PUBLIC_GUARD_DENYLIST_FILE:-$HOME/.config/heobrain/public-denylist.txt}"
if [ -f "$list" ]; then
  echo "훅을 켰어요. 비공개 금지어 목록: $list"
else
  echo "훅을 켰어요. 비공개 금지어 목록이 아직 없어 기본 규칙만 검사해요: $list"
fi
