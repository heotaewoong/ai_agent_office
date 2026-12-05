#!/bin/sh
# 이 저장소에서 공개 저장소 검사 훅을 켠다(EC2, macOS, Linux, Windows Git Bash).
# 비공개 금지어 목록은 저장소 밖 ~/.config/heobrain/public-denylist.txt 에 둔다.
set -e
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath .githooks
chmod +x .githooks/* 2>/dev/null || true
list="${PUBLIC_GUARD_DENYLIST_FILE:-$HOME/.config/heobrain/public-denylist.txt}"
if [ -f "$list" ]; then
  echo "훅을 켰어요. 비공개 금지어 목록: $list"
else
  echo "훅을 켰어요. 비공개 금지어 목록이 아직 없어 기본 규칙만 검사해요: $list"
fi
