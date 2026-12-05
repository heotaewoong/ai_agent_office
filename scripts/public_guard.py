#!/usr/bin/env python3
"""공개 저장소 검사: 올리면 안 되는 것이 커밋·푸시·CI에 섞이지 않게 막는다.

이 저장소는 공개 포트폴리오라서 아래를 막는다.
  1. 비공개 파일과 폴더: 파일명에 PRIVATE, 조사·강의 자료 폴더, 운영자 전용 설정과 도면
  2. 비밀값: 클라우드 키, API 토큰, 개인 키
  3. 서버 주소가 드러나는 호스트, 본인만 여는 사이트 주소
  4. 비공개 금지어: 저장소 밖에만 있는 목록(다른 사람·회사·강의 이름 등)

금지어 목록은 공개 저장소에 두지 않는다. 다음 순서로 읽는다.
  - 환경 변수 PUBLIC_GUARD_DENYLIST (줄마다 정규식 하나, CI는 GitHub Secret에서 받는다)
  - 환경 변수 PUBLIC_GUARD_DENYLIST_FILE가 가리키는 파일
  - ~/.config/heobrain/public-denylist.txt
결과에는 파일과 줄 번호, 규칙 이름만 찍는다. 걸린 낱말과 금지어는 찍지 않는다(CI 로그도 공개라서).

사용법
  python3 scripts/public_guard.py --staged              커밋 직전(스테이징한 파일)
  python3 scripts/public_guard.py --message-file FILE   커밋 메시지
  python3 scripts/public_guard.py --range A..B          푸시 직전(범위 안 커밋의 바뀐 파일과 메시지)
  python3 scripts/public_guard.py --all                 지금 트리 전체(CI)
줄 끝에 `public-guard: allow`를 적으면 그 줄은 넘어간다(시험용 가짜 값처럼 일부러 둔 것만).
"""
from __future__ import annotations

import argparse
import html
import math
import os
import re
import subprocess
import sys
import urllib.parse
from collections import Counter
from pathlib import Path

MAX_SCAN_BYTES = 2_000_000
ALLOW_PRAGMA = "public-guard: allow"

BLOCKED_PATHS = (
    (re.compile(r"(^|/)[^/]*PRIVATE[^/]*$"), "파일명에 PRIVATE"),
    (re.compile(r"^(database|research|research_notes|reports|output)/"), "조사·강의 자료 폴더"),
    (re.compile(r"(^|/)(private-config|private-assets)/"), "운영자 전용 설정"),
    (re.compile(r"^apps/content-office/backend/office/assets/pipeline-studio/"), "운영자 작업 도면"),
    (re.compile(r"^sites/[^/]*playbook[^/]*/"), "조사 플레이북"),
    (re.compile(r"(^|/)\.env($|\.)|(^|/)[^/]*\.(pem|key|p12|pfx)$"), "비밀값 파일"),
)
SECRET_PATTERNS = (
    ("AWS 접근 키", re.compile(r"\b(AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("API 키(sk-)", re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}")),
    ("GitHub 토큰", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}")),
    ("Slack 토큰", re.compile(r"\bxox[abpr]-[A-Za-z0-9-]{20,}")),
    ("Google API 키", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("개인 키", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
)
UNICODE_ESCAPE = re.compile(r"\\u([0-9a-fA-F]{4})")
HOST_PATTERNS = (
    ("IP가 드러나는 서버 주소", re.compile(r"\b\d{1,3}-\d{1,3}-\d{1,3}-\d{1,3}\.(?:sslip|nip)\.io\b", re.I)),
    ("본인만 여는 사이트 주소", re.compile(r"\b(?:[a-z0-9-]+\.)+chatgpt\.site\b", re.I)),
)


def git(*args: str, binary: bool = False):
    result = subprocess.run(["git", *args], capture_output=True, check=True)
    return result.stdout if binary else result.stdout.decode("utf-8", "replace")


def load_denylist() -> list[re.Pattern]:
    sources = []
    if os.environ.get("PUBLIC_GUARD_DENYLIST"):
        sources.append(os.environ["PUBLIC_GUARD_DENYLIST"])
    path = os.environ.get("PUBLIC_GUARD_DENYLIST_FILE") or str(Path.home() / ".config/heobrain/public-denylist.txt")
    if Path(path).is_file():
        sources.append(Path(path).read_text(encoding="utf-8"))
    patterns = []
    for text in sources:
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                patterns.append(re.compile(line, re.I))
            except re.error:
                patterns.append(re.compile(re.escape(line), re.I))
    return patterns


def entropy(token: str) -> float:
    counts = Counter(token)
    return -sum(n / len(token) * math.log2(n / len(token)) for n in counts.values())


def looks_real(token: str) -> bool:
    """가짜 시험 값(abcdefg..., 123456..., 같은 글자 반복)은 비밀값으로 보지 않는다."""
    body = re.sub(r"^(sk-(ant-|proj-)?|gh[pousr]_|xox[abpr]-|AKIA|ASIA|AIza)", "", token)
    if len(body) < 16 or re.search(r"abcdefgh|12345678|(.)\1{5}", body, re.I):
        return False
    return entropy(body) >= 3.5


class Report:
    def __init__(self):
        self.problems: list[str] = []

    def add(self, where: str, rule: str):
        self.problems.append(f"  {where}  ({rule})")


def check_path(path: str, report: Report):
    for pattern, rule in BLOCKED_PATHS:
        if pattern.search(path):
            report.add(path, rule)


def spellings(line: str) -> list[str]:
    """같은 낱말을 다르게 적은 모양도 본다: 정규식의 \\., JSON의 \\uXXXX, 주소의 %XX, HTML의 &#...;"""
    forms = [line, line.replace("\\", "")]
    if "\\u" in line:
        forms.append(UNICODE_ESCAPE.sub(lambda match: chr(int(match.group(1), 16)), line))
    if "%" in line:
        forms.append(urllib.parse.unquote_plus(line))
    if "&" in line:
        forms.append(html.unescape(line))
    return forms


def check_text(where: str, text: str, denylist: list[re.Pattern], report: Report):
    for number, line in enumerate(text.splitlines(), 1):
        if ALLOW_PRAGMA in line:
            continue
        spot = f"{where}:{number}"
        for rule, pattern in SECRET_PATTERNS:
            if any(looks_real(match.group(0)) for match in pattern.finditer(line)):
                report.add(spot, rule)
        for rule, pattern in HOST_PATTERNS:
            if pattern.search(line):
                report.add(spot, rule)
        forms = spellings(line) if denylist else []
        for index, pattern in enumerate(denylist, 1):
            if any(pattern.search(form) for form in forms):
                report.add(spot, f"비공개 금지어 #{index}")


def check_blob(path: str, data: bytes, denylist, report: Report):
    check_path(path, report)
    if len(data) > MAX_SCAN_BYTES or b"\0" in data[:8192]:
        return
    check_text(path, data.decode("utf-8", "replace"), denylist, report)


def staged(denylist, report):
    names = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0")
    for path in filter(None, names):
        check_blob(path, git("show", f":{path}", binary=True), denylist, report)


def commit_range(spec: str, denylist, report):
    commits = [c for c in git("rev-list", *spec.split()).split() if c]
    seen = set()
    for commit in commits:
        check_text(f"커밋 {commit[:7]} 메시지", git("log", "-1", "--format=%B", commit), denylist, report)
        identity = git("log", "-1", "--format=%an <%ae>%n%cn <%ce>", commit)
        check_text(f"커밋 {commit[:7]} 작성자", identity, denylist, report)
        changed = git("diff-tree", "--no-commit-id", "--name-only", "-r", "--diff-filter=ACMR", "-z", "--root", commit)
        for path in filter(None, changed.split("\0")):
            key = (commit, path)
            if key in seen:
                continue
            seen.add(key)
            check_blob(path, git("show", f"{commit}:{path}", binary=True), denylist, report)


def whole_tree(denylist, report):
    for path in filter(None, git("ls-files", "-z").split("\0")):
        file = Path(path)
        if file.is_symlink() or not file.is_file():
            check_path(path, report)
            continue
        check_blob(path, file.read_bytes(), denylist, report)
    check_text("마지막 커밋 메시지", git("log", "-1", "--format=%B"), denylist, report)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="공개 저장소에 올리면 안 되는 것을 찾는다.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--staged", action="store_true")
    mode.add_argument("--message-file")
    mode.add_argument("--range")
    mode.add_argument("--all", action="store_true")
    args = parser.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):  # Windows(cp949)에서도 메시지가 깨지지 않게 UTF-8로 쓴다
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    denylist = load_denylist()
    report = Report()
    if args.staged:
        staged(denylist, report)
    elif args.message_file:
        check_text("커밋 메시지", Path(args.message_file).read_text(encoding="utf-8", errors="replace"), denylist, report)
    elif args.range:
        commit_range(args.range, denylist, report)
    else:
        whole_tree(denylist, report)
    if not denylist:
        print("공개 저장소 검사: 비공개 금지어 목록이 없어 기본 규칙만 봤어요.", file=sys.stderr)
    if report.problems:
        print("공개 저장소 검사에서 막혔어요. 아래를 고친 뒤 다시 커밋하거나 푸시하세요.", file=sys.stderr)
        print("\n".join(sorted(set(report.problems))), file=sys.stderr)
        print("우회(--no-verify)하지 말고 내용을 고쳐 주세요. 규칙은 docs/repository-sharing.md에 있어요.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
