# 이 저장소에서 공개 저장소 검사 훅을 켠다(Windows PowerShell).
# Windows PowerShell 5.1이 한글을 바르게 읽도록 UTF-8 BOM으로 저장한다.
# 비공개 금지어 목록은 저장소 밖 %USERPROFILE%\.config\heobrain\public-denylist.txt 에 둔다.
$ErrorActionPreference = 'Stop'
Set-Location (git rev-parse --show-toplevel)
git config core.hooksPath .githooks
$list = if ($env:PUBLIC_GUARD_DENYLIST_FILE) { $env:PUBLIC_GUARD_DENYLIST_FILE } else { Join-Path $HOME '.config\heobrain\public-denylist.txt' }
if (Test-Path $list) { Write-Output "훅을 켰어요. 비공개 금지어 목록: $list" }
else { Write-Output "훅을 켰어요. 비공개 금지어 목록이 아직 없어 기본 규칙만 검사해요: $list" }
