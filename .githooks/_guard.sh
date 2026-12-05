#!/bin/sh
# 검사 스크립트를 찾는다. 저장소에 있으면 그것을, 없으면(예전 기록의 작업 트리) 훅 옆의 사본을 쓴다.
# 둘 다 없으면 막는다. 검사를 못 하는 상태로 커밋·푸시가 지나가지 않게 한다.
top=$(git rev-parse --show-toplevel 2>/dev/null)
here=$(cd "$(dirname "$0")" && pwd)
for candidate in "$top/scripts/public_guard.py" "$here/public_guard.py"; do
  if [ -f "$candidate" ]; then
    echo "$candidate"
    exit 0
  fi
done
echo "공개 저장소 검사 스크립트를 찾지 못해 막았어요. 최신 main을 받거나 scripts/install-hooks.sh를 다시 실행하세요." >&2
exit 1
