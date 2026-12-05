#!/bin/sh
# 훅이 쓸 파이썬을 찾는다(EC2·macOS는 python3, Windows Git Bash는 python이나 py).
for candidate in python3 python "py -3"; do
  if $candidate -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >/dev/null 2>&1; then
    echo "$candidate"
    exit 0
  fi
done
echo "공개 저장소 검사: 파이썬 3.9 이상을 찾지 못했어요." >&2
exit 1
