# 저장소 공개 범위

마지막 갱신: 2026-12-05 KST

이 저장소는 공개 포트폴리오다. 콘텐츠 오피스 소스 코드, 테스트, 의존성 목록, 직접 쓴 설계 문서만 올린다. 저장소 업로드는 콘텐츠 원고·출고·발송의 승인을 대신하지 않는다.

| 구분 | 공개 저장소에 두는 것 | 두지 않는 것(있는 곳) |
|---|---|---|
| 앱 | 소스 코드, 테스트, 설정의 구조, 설치 안내 | 실제 키, 실행 데이터, 운영 DB (서버 상태 폴더) |
| 설계 | 직접 쓴 설계서와 결정 기록 | 조사 노트, 벤치마킹 보고서, 강의·외부 자료 분석 (작업자 PC) |
| 운영자 목록 | 공식 기관 피드 같은 중립 기본값 | 구독 블로그, 벤치마킹 크리에이터, 관측 원문 (`$OFFICE_STATE_DIR/private-config/`) |
| 작업 도면 | 공개용 안내 화면(`office/assets/pipeline-studio-placeholder.html`) | 운영자 파이프라인 지도 (`$OFFICE_STATE_DIR/private-assets/pipeline-studio/`) |
| 로컬 지식 | 없음 | `database/`, `research/`, `output/` 전체 |

## 막는 장치

1. **로컬 훅**: `sh scripts/install-hooks.sh`(Windows는 `scripts/install-hooks.ps1`)를 한 번 실행하면 `pre-commit`, `commit-msg`, `pre-push`가 `scripts/public_guard.py`를 돌린다. 작업 트리가 여러 개인 서버는 `sh scripts/install-hooks.sh --shared`로 훅과 검사 사본을 저장소 밖에 두어 예전 기록의 트리에서도 같은 검사를 쓴다. 검사 스크립트를 찾지 못하면 통과시키지 않고 막는다.
2. **CI**: `.github/workflows/verify.yml`의 첫 단계가 트리 전체를 검사한다. 걸리면 `verify`가 실패하고 자동 배포도 멈춘다.
3. **비공개 금지어 목록**: 다른 사람·회사·강의 이름처럼 공개 파일에 적을 수 없는 낱말은 저장소 밖에만 둔다.
   - 로컬: `~/.config/heobrain/public-denylist.txt` (또는 `PUBLIC_GUARD_DENYLIST_FILE`)
   - CI: 저장소 Secret `PUBLIC_GUARD_DENYLIST`
   - 검사 결과에는 파일과 줄 번호, 규칙 번호만 찍힌다. 금지어 자체는 로그에 남지 않는다.

기본 규칙(목록 없이도 동작): 파일명의 `PRIVATE`, 조사·강의 자료 폴더, 운영자 전용 폴더, 비밀값 형식(클라우드 키, API 토큰, 개인 키), IP가 드러나는 서버 주소, 본인만 여는 사이트 주소.

시험용 가짜 값처럼 일부러 둔 줄은 줄 끝에 `public-guard: allow`를 적는다. 이 표시는 리뷰에서 다시 확인한다.

## 이미 올라간 자료

제외 규칙과 추적 해제는 새 커밋에만 적용된다. 과거 커밋에서 빼려면 이력을 다시 써야 하고(강제 푸시), 다른 사람이 받은 복사본이나 플랫폼 캐시까지 지워진다는 보장은 없다. 실제 비밀키가 노출됐다면 그 제공자에서 폐기하고 다시 발급한다.
