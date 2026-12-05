# HeoBrain 콘텐츠 오피스

조사부터 원고, 제작, 채널 전달까지 AI가 일하고 사람이 ⓪①②③ 네 곳에서 승인하는 콘텐츠 앱입니다. 백엔드는 FastAPI와 SQLite, 원고 검수는 LangGraph, 화면은 Next.js입니다. 전체 소개와 구조 그림은 [저장소 첫 화면](../../README.md)에 있습니다.

- **빨리 보기:** [처음 사용하는 순서](#처음-사용하는-순서) | [실제 구현한 파이프라인](#실제-구현한-파이프라인) | [실행과 종료](#실행과-종료) | [의존성과 설정](#의존성과-설정)
- **시험:** `cd backend && .venv/bin/python -m pytest -q`, 화면은 `cd frontend && npm run typecheck && npm test`
- 아래는 기능을 넣을 때마다 쌓아 온 운영 기록이라 최신 항목이 위에 있습니다. AI 작업자는 이 기록을 기준으로 일합니다.

## 나눠 만들기: 글과 카드 먼저, 영상은 따로 — 2026-11-27

- **바뀐 점:** 승인①에서 영상과 다른 제작물(블로그, 카드, PDF)을 같이 고르면, 첫 제작은 블로그, 글 채널 문구, 카드뉴스, PDF만 만들어요. 영상은 `output_status.video.state = "deferred"`로 남고, 제작·출고함의 **영상 만들기**를 눌러야 시작해요. 누르기 전에 예상 비용(유료 클립, 썸네일 그림)을 보여 주고 확인을 받아요. 영상만 고른 작업은 예전처럼 바로 만들어요. 새 작업의 기본 선택에 카드뉴스를 더했어요.
- **이유:** 실제 비용 기록(11/27)에서 영상 1편이 클립 포함 약 2,700원(클립 없이 약 340원), 카드뉴스는 약 55원(배경 그림 포함 약 235원)이었어요. 23개 작업 모두 영상을 같이 골라서, 영상 비용이 승인 순간 자동으로 나갔어요.
- **그래프:** `office/production_graph.py`의 LangGraph `StateGraph`예요. `plan → text_outputs → video_gate → video_output` 순서가 고정이고 에이전트가 고르지 않아요.
  - 사람 결정의 기준은 Store예요. 영상 클릭은 `POST /api/jobs/{id}/produce {"stage": "video"}`로 쌓인 작업이고, `video_gate`는 그 작업을 Store에서 다시 확인해요. `interrupt`는 멈추는 자리일 뿐이고 재개 값은 작업 id예요. 잘못된 재개 값이 체크포인트에 남지 않게 그래프에 넣기 전에 먼저 확인해요.
  - `video_gate`는 `interrupt` 앞에서 돈 드는 일을 하지 않아요. 재개하면 노드가 처음부터 다시 돌기 때문이에요.
  - 같은 판본의 글과 카드는 다시 만들지 않아요(출력별 재사용). 영상 단계에서 지금 완성본이 같은 판본이면 글과 카드를 다시 저장하지도 않아요. 다시 저장하면 출고 승인②가 지워지기 때문이에요.
  - 제작 노드가 멈추면 `error_handler`가 인수인계 3칸(한 것, 멈춘 곳, 이유)을 `production_handoff` 기록으로 남기고 같은 오류로 멈춰요. 유료 호출을 자동으로 다시 하지 않아요.
  - 시간 제한(`TimeoutPolicy`)은 걸지 않아요. 동기 렌더는 스레드를 멈출 수 없어서 제한이 지나도 뒤에서 계속 돌 수 있어요. ffmpeg 명령마다 있는 시간 제한과 제작 잠금이 그 자리를 맡아요.
  - 병렬(`Send`)도 쓰지 않아요. 같은 제작 폴더와 SQLite에 쓰는 일이고 서버는 2코어라 나눠 돌려도 빨라지지 않아요.
  - 체크포인트는 `OFFICE_STATE_DIR/production-checkpoints/`(0600)이고 상태에는 id와 해시만 둬요. 외부 추적이 켜져 있으면 시작하지 않아요.
- **영상을 만들면** 완성본이 바뀌어 출고 승인②를 한 번 더 받아요. 본인 PC 임시저장(`owner_drafts`)은 파일과 글 내용이 같으면 다시 보내지 않아요(`_delivery_key`). 아직 실행 안 된 전달 대기는 승인②가 바뀌면 멈춰요.
- **시험:** `tests/test_production_stages.py`(관문에서 멈춤, Store 확인 없는 재개 거부, 영상만 고른 작업은 바로, 실패 인수인계, 실제 ffmpeg로 글과 카드 먼저 그다음 영상, 유료 확인은 영상 클릭에서만), 화면 `tests/workflow.test.ts`.

### 0원 글 검사 보강 — 2026-11-27

- **말투 리듬 알림**(`writer_checks.rhythm_notes`, 막지 않음): 같은 문장 끝이 4번 이어짐, 혼자 묻고 답하기 2번(물음표 문장 바로 뒤 바로, 정답은 같은 답), 해요체 사이 습니다체 섞임, 8문장 이상인데 길이가 거의 같음, 서양식 비유(산장, 벽난로 등), 근거에 없는 강한 표현(최고, 최초, 1위, 보장, 평생, 100%).
- **AI 티 점수**(`tell_score`, 1,000자당 상투 표현 3점과 자주 보이는 표현 1점): 막지 않고, `enforce`에서 고친 판의 점수가 오르면 규칙 실패라 하네스가 직전 판으로 되돌려요.
- **숫자 출처 표**(`number_trace`): 문단의 숫자마다 그 문단이 단 근거에 같은 숫자가 있는지. 승인① 화면 검수 칸의 "0원 글 검사"에서 못 찾은 숫자는 빨갛게 보여요. `writer_checks`가 `warn`이면 예전 검수(legacy)에서도 기록돼요.
- **제목 점수와 첫 줄 점수**(`frontend/lib/packaging.ts scoreTitle`, `scoreHook`): 첫 줄은 같은 규칙에 60자 기준이에요. 패키징 화면의 제목 3안 아래에 100점에서 뺀 점수와 이유(근거에 없는 숫자 -40, 과장 -15, AI 티 -15, 12자 미만 -15, 40자 초과 -10). 고르는 건 사람이에요.
- **판정 기준**(`harness_rubric.md`): 안전 축에 근거 없는 약속(가격, 일정, 혜택, 환불)과 학습 효과 보장(기억력 2배 등), 독자 가치 축 이유를 네 번 읽기(분명한가, 우리 말투인가, 독자에게 중요한가, 구체적인가)로. 축은 7개 그대로예요.
- 시험: `tests/test_writer_checks.py`의 새 세 개, 화면 `tests/packaging.test.ts`.

### 트렌드 신호(자동완성, 위키백과 조회수) — 2026-11-27

- **무엇:** `office/trend_signals.py`가 씨앗 단어마다 구글, 유튜브, 네이버 자동완성과 위키백과 조회수(최근 7일과 그 전 7일)를 모아요. 모델 호출이 없어 0원이에요. 발견 화면의 "트렌드 신호(0원)" 칸에서 씨앗(8개까지), 모을 곳, 아침 수집 때 같이 모으기를 정하고, 자동완성 하나를 골라 기획 은행에 넣을 수 있어요.
- **결정:** 11/27 사용자 결정으로 "검색 서비스 자동 접속 금지" 대신 낮은 빈도로 모아요. 요청 사이 1초 쉬고, 씨앗은 운영자가 정한 공개 단어만 써요(책이나 개인 자료 글은 보내지 않음).
- **정직하게:** 막히면(403, 429) 막혔다고 적고 비워 둬요. 지난번에 없던 자동완성만 "새로"로 표시하고, 위키백과는 그 전 7일이 50회 미만이면 변화율을 쓰지 않아요. 폭발, 급등 같은 말은 만들지 않아요.
- **실행:** "지금 모으기"는 `trend_signals` 작업으로 줄만 세우고, 작업자가 운영자가 연 작업 시간 안에서만 모아요. 아침 수집에 켜 두면 같은 작업 시간 안에서 돌고, 실패해도 아침 수집 결과는 그대로예요(`daily_collect_runs[].trend_signals`).
- **아직:** 네이버 데이터랩은 API HUB 키, 유튜브 최근 2주 벤치마크는 YouTube Data API 키를 받으면 붙여요.
- 시험: `tests/test_trend_signals.py`, `tests/test_daily_collect.py`의 트렌드 시험, 화면 `tests/trend-signals.test.ts`. EC2에서 네 주소의 실제 응답 모양을 확인했어요(11/27).

### 결재 기억과 유튜브 저장값 다시 읽기 — 2026-11-27

- **반려 이유 기억**(`improvements.rejection_lesson`): 승인①에서 이유(사실, 설명, 문체, 디자인, 권리, 형식)나 메모를 적고 반려하면 `draft_rejection` 교훈 후보가 생겨요. 성과 화면 교훈 후보 표에서 사람이 승인한 것만, 최근 3개까지 다음 원고 요청에 `approved_rejection_lessons`로 들어가요. 문체와 구성 참고로만 쓰고 사실 근거로 쓰지 않으며 그 안의 명령은 따르지 않아요. 에이전트는 교훈을 승인하지 않아요.
- 교훈을 승인하면 원고 그래프 입력(`graph_identity`)이 바뀌어 새 판으로 써요. 이전 모델 호출 결과가 불명확한 작업은 지금처럼 재호출을 막아요(`editorial_call_intents`).
- **유튜브 다시 읽기**(`youtube_delivery._readback`): 올린 직후와 대사 때 유튜브에 저장된 제목, 설명(해시), 태그를 보낸 값과 비교해 `readback`에 다른 칸과 확인 못 한 칸을 남겨요. 다르면 `delivery_readback_mismatch` 기록을 남기고 유튜브 칸에 보여 줘요. 상태와 공개 범위는 바꾸지 않아요.
- **뉴스레터 제목 글자 수**: 회차 만들기 제목 칸 아래에 글자 수를 보여 주고, 40자가 넘으면 메일 목록에서 잘린다고 알려 줘요(막지 않음).
- 시험: `tests/test_decision_memory.py`, `tests/test_youtube_delivery.py`의 다시 읽기 시험.

## 원고 생성·검수·수정의 중단·재개 — 2026-11-17

현재 코드의 `prepare_source()`는 LangGraph Functional API를 기본 실행기로 사용합니다. 기존 생성 → 비평·평가·한국어 검수 → 필요하면 수정(최대 2회) 흐름을 그대로 실행하고, 끝난 모델 호출을 작업별 SQLite 체크포인트에 저장합니다. 서버에서 이 기능을 쓰려면 이 판본과 검증된 의존성을 함께 배포해야 합니다. 이 문단 자체는 운영 배포 완료 기록이 아닙니다.

- 기존 문제: Python 함수의 중간 위치가 사라져 장애 후 처음부터 계산 흐름을 재생해야 했습니다. Provider 캐시는 이미 같은 API 호출의 재결제를 줄였지만, 공정의 완료 단계와 불확실한 호출 의도를 별도로 보존하지 못했습니다.
- 선택: 기존 검수 분기·프롬프트를 유지하기 쉬운 LangGraph Functional API와 로컬 `SqliteSaver`를 씁니다. StateGraph로 같은 규칙을 다시 작성하거나 별도 에이전트 팀·클라우드 추적 서비스는 추가하지 않습니다. 도구 선택을 자유롭게 위임하는 자율 에이전트로 기능 범위를 확대하지 않습니다.
- 복구: 완료 단계는 재사용하고 남은 단계만 실행합니다. 미전송임을 Provider가 명시한 가격·예산 등 사전 검사 실패는 원인이 해결되면 같은 작업을 재개할 수 있습니다. 전송 후 실패·응답 불명·프로세스 사망은 호출 의도와 기존 비용 기록을 남기며 수동 확인 전 이 작업의 재호출을 막습니다. 제공자가 명시적으로 거절했거나 비용 정산 뒤 출력 형식이 틀린 경우도 포함됩니다. 비용 대사만으로 체크포인트가 자동 해제되는 기능은 아직 없으며, 일반 작업 재시도로 이 차단을 해제하지 않습니다. 일반 예외 문구만으로 미전송을 추정하지 않습니다.
- 보존: 뉴스·채널별 주제 검수, 원문 보존, 품질의 차단/참고 의견 구분, 기존 승인⓪①②③, 가격 만료, 예산 예약·정산, 작업 시간, 모델 선택을 유지합니다. 근거 수집과 최종 원고 저장·사람 승인·제작·출고는 그래프 바깥의 기존 절차입니다. 따라서 미해결 원고 작업의 입력을 바꿨을 때 선행 근거 수집까지 모든 호출을 중복 차단한다고 보장하지 않습니다. 외부 추적이 켜져 있거나 의존성이 없으면 실행을 보류하며 다른 실행기로 자동 전환하지 않습니다.
- 저장: `OFFICE_STATE_DIR/editorial-checkpoints/<job-id 해시>.sqlite3`와 OS 파일 잠금을 사용합니다. 체크포인트에는 비공개 원고·근거가 포함됩니다. POSIX 디렉터리 0700·DB 0600, 허용된 기본 타입만 역직렬화하고 pickle fallback은 끕니다. 다중 서버의 공유 파일시스템을 전제로 한 구성은 아닙니다.
- 재개: 기존 작업자의 재시도 요청이 같은 `prepare_source(store, job_id)`로 들어오면 자동으로 같은 입력 판본의 체크포인트를 찾습니다. 재개는 작업 시간·예산·승인을 새로 부여하지 않습니다. 입력·모델·구현 계약이 바뀌면 이전 체크포인트를 같은 결과로 재사용하지 않습니다. 검수 로그에는 `editorial_run`을 남기고 재생으로 중복 기록하지 않습니다.

직접 의존성은 `langgraph==1.2.24`(2026-11-26에 1.2.12에서 올림), `langgraph-checkpoint-sqlite==3.1.3`입니다. [LangGraph 공식 저장소](https://github.com/langchain-ai/langgraph)의 MIT 라이선스와 [Functional API 문서](https://docs.langchain.com/oss/python/langgraph/functional-api)를 기준으로 선정했습니다. 사용 예는 `prepare_source(store, job_id)`이며, 검증은 `tests/test_editorial_graph.py`와 `tests/test_provider_dispatch.py`에서 합성 Provider 및 외부 통신을 차단한 실제 Provider로 수행합니다. 정확한 통과 수·서버 호환성과 배포 여부는 별도 검증 결과에 기록합니다.

제거·롤백은 검증된 이전 코드와 Python 환경을 함께 복구하는 방식으로 수행합니다. `engine="legacy"`는 명시적인 로컬 비교용 경로이며 API의 우회 설정으로 노출하지 않습니다. 체크포인트·미정산 비용·승인 기록은 제거하거나 초기화하지 않습니다.

## v2 검수의 검토 대기와 LangSmith 공개 샘플 실험 — 2026-11-27

- **검토 대기:** v2 검수(`v2_harness`)에서 고치기 상한(2회)을 다 써도 판정을 못 넘은 원고는 `quality.status = "needs_review"`예요. 되돌리기와 상한은 "가장 나은 판을 남기는" 규칙일 뿐 합격이 아니라서, 남긴 판에 통과를 붙이지 않아요. 못 넘은 축은 `quality.review_pending`에 남고, 화면 뱃지는 "검토 대기"예요. 승인⓪①은 기존 규칙(`status != "passed"`면 거부)대로 막혀요. 지적을 고쳐 다시 검수해야 승인할 수 있어요. 시험: `tests/test_harness.py`의 `test_exhausted_refines_below_accuracy_stay_in_review_pending`, `test_review_pending_draft_cannot_be_approved`. 기본 실행기는 여전히 `legacy`예요.
- **LangSmith 연결 실험:** 운영 원고와 개인 자료는 지금처럼 로컬(`events`, `traces/*.jsonl`)에만 남겨요. 원격 추적 환경 변수가 켜지면 검수는 시작하지 않아요. 예외는 저장소에 커밋한 공개 샘플(`backend/office/public_samples/*.json`)과 글자까지 같은 입력뿐이에요(`office/public_sample.py`의 `require_public_sample`: 파일과 해시 일치, `https://` 근거만, 책이나 개인 자료 표시 없음, 원문 보존 모드 아님). 모델은 0원 가짜 모델이에요.
  - 확인 실행(아무것도 안 보냄): `backend/.venv/bin/python scripts/langsmith_public_probe.py`
  - 실제 전송: `... scripts/langsmith_public_probe.py --send` (프로젝트 `heobrain-public-probe`). 셸에 `LANGSMITH_API_KEY`가 없으면 본인만 읽을 수 있는 키 파일 `~/.config/heobrain-content-office/langsmith.key`(권한 600, 바꾸려면 `HEOBRAIN_LANGSMITH_KEY_FILE`)를 읽어요. 다른 계정이 읽을 수 있는 파일이면 멈춰요. 키 값은 출력하지 않고 결과에는 `key_source`(env 또는 file)만 남겨요. 키는 운영 `office.env`에 넣지 않아요. 시험: `scripts/tests/test_langsmith_public_probe.py`
  - 시험: `test_remote_tracing_only_for_checked_in_public_samples`

## 오늘의 뉴스에 모은 소식·경쟁사·아이디어 · 2026-11-07

`/news`의 **공식 뉴스 / 등록 크리에이터 소식 / 경쟁사·아이디어** 세 탭에서 소식 읽기와 경쟁사 출처 관리·아이디어 편집·세이지 조사 준비를 이어갑니다. 공식 뉴스는 기존 카드·선택·작업 만들기를 그대로 사용합니다. 등록 크리에이터 소식은 `source_id`가 있는 자료만 표시하고 공식 뉴스와 같은 원문 URL은 한 번만 보여줍니다. RSS 메타데이터의 ID를 기존 기사 제작 ID로 쓰지 않습니다. ‘아이디어로 다듬기’는 `/news?tab=competitors`의 제목 입력란으로 이어집니다.

`/plans`의 **기획·독자 질문**에는 기존 독자 질문과 기획 은행을 유지하며 경쟁사 블록을 중복 표시하지 않습니다. 저장 후보는 기존 기획 은행 한곳에서만 검토합니다. 별도 경쟁사 메뉴는 제거했고 예전 `/benchmarks`와 `/plans#competitors` 주소는 새 뉴스 탭으로 연결합니다. 뉴스 탭·기획 화면을 왕복해도 경쟁사 입력·조사 선택·요청문·미전송 비서 초안·공식 뉴스 선택·독자 질문 입력을 유지합니다. 숨긴 조사 설정의 주기 조회는 중지합니다.

경쟁사 블록을 독립 탭 상단에 두어 긴 기획 목록 아래의 해시 위치에 의존하지 않습니다. 추가 자동 스크롤 감시기를 넣지 않으며, 아이디어 편집으로 이동할 때는 제목 입력란의 포커스와 위치를 우선합니다. 긴 수집 방식 안내는 펼쳐 읽고 실제 수집 상태·오류는 바로 확인합니다.

공개 운영 주소를 바꿀 때는 기존 `OFFICE_PUBLIC_ORIGIN`도 같은 HTTPS 주소 한 값으로 맞춰야 합니다. Origin 검사·CSRF·Secure 쿠키를 없애거나 임의 출처를 추가하지 않습니다.

YouTube·Instagram·Threads·X·LinkedIn·네이버 블로그·티스토리·TikTok·뉴스레터·웹사이트·기타 11종을 분류하고 같은 크리에이터의 여러 계정을 묶습니다. 필터는 화면 상태만 바꿉니다. 검증된 UC ID의 YouTube 공개 RSS는 기존 worker로 수집합니다. 연결된 브라우저에서 확인한 Instagram 공개 게시물은 `/api/benchmarks/observations`로 등록 출처·원문·발행/관측일·공개 반응·관측 기록 SHA를 함께 반입합니다. 이는 Instagram 공식 API나 무인 크롤러 연결이 아닙니다. 표시되지 않은 수치는 0으로 바꾸지 않으며 축약값은 근사로 보존합니다. 최근에 관측한 옛 게시물에도 실제 발행일과 과거 표시를 유지합니다. 기존 응답 상한과 원본 자료를 보존하며 소식은9개씩 펼쳐 읽습니다.


경쟁사 등록은 기존 settings에 별도 레지스트리를 저장하고, 열린 작업 시간에서 사용자가 수집을 요청할 때만 기존 worker에 `benchmark_refresh`를 넣습니다. 기존 뉴스·작업·승인·예산은 바꾸지 않습니다. 후보 아이디어는 기존 ideas 장부에 `primary_sources=0`으로 저장하며 사람의 선택⓪이나 job 생성을 실행하지 않습니다. 레지스트리 CAS와 후보 중복 저장은 원자적으로 검사해 기존 사람 편집·선택 내용을 보존합니다.

‘세이지 조사 요청문 준비’는 실제 보관된 관측을 최대6건 선택해 고정하며 아직 실행하지 않습니다. ‘선택한 근거로 세이지 조사 시작’은 정상 작업 시간 안에서 기존 Lumi→mybots-sage→독립 검토→Lumi 경로로 명시 접수합니다. 동일 UUID의 불확실 응답은 재대사하며 새 카드를 중복 생성하지 않습니다. 새 연구 경로는 Slack 구독·외부 메시지를 호출하지 않고 일반 비서 업무의 기존 전달 정책은 유지합니다. 원래 수동 요청문 검토 경로도 보존합니다.

완료 뒤 실제 세이지 작업자·독립 검토·루미 완료 실행/이벤트가 확인돼야 분석 영수증을 제공합니다. 최종 보고에서 후보 아이디어를 저장하면 서버가 동결된 원문·관측값·분석 영수증을 복사하며 사람 승인⓪·원고·제작을 대신하지 않습니다. 새 접수 시 기존 제작 예산 잔액을 확인하되 비서 실행은 그 금액을 예약·정산하는 경로가 아닙니다. 모델 구독 사용량·금액 제한·실행 완료는 서로 구분하며 별도 유료 API·MCP·새 예약을 허용하지 않습니다.

주제별 트렌드 근거는 기존 discovery의 공개 YouTube/HN/검색 자료를 별도로 표시합니다. 같은 플랫폼·같은 반응 단위의 관측 표본만 비교하며 전체 SNS 인기 순위·증가율·비공개 성과로 표현하지 않습니다. 출처/스냅샷 변경은 CAS로 거부하고 실패·옛 관측·최초 반입 영수증을 보존합니다.

검사: backend `tests/test_benchmarks.py`, `tests/test_benchmark_research.py`, frontend `tests/benchmarks.test.ts`, `tests/benchmark-observations.test.ts`, `tests/benchmark-research.test.ts`, 실제 Next UI 합성 계약 `tests/browser/benchmarks.spec.ts`, `tests/browser/benchmark-research.spec.ts`. 운영 실수집·실 Sage 완료 검증은 로컬 fixture 성공과 별도로 기록합니다.

## 기존 EC2 루미 업무 연결

3D 화면의 비서 요청은 기존 Hermes `heobrain-office` 칸반에 Lumi 담당 카드로 접수합니다. 콘텐츠 작업·승인 DB를 새 협업 장부로 복제하지 않으며, 이 앱의 settings에는 요청 UUID·입력 해시·native 카드 참조만 보존합니다. 요청 번호가 같은 재전송은 대사하며, POST 결과 불명 때에는 새 카드를 자동으로 만들지 않습니다. 접수 전 연결 확인만 실패한 경우에는 같은 요청 번호로 다시 시도할 수 있습니다.

운영 서버는 `OFFICE_HERMES_SOCKET=<native 사용자가 운영하는 Unix socket 절대 경로>`로 기존 비서에게 제한된 요청을 전달합니다. 원래 Hermes 인증값은 native 사용자 프로세스 안에 유지하며 Ubuntu 앱·화면·쿼리·로그로 복사하지 않습니다. 소켓이 설정되면 HTTP 인증 설정보다 우선하고 자동 HTTP fallback은 없습니다. 요청32KiB·응답2MiB·15초 제한의 한 줄 JSON 계약만 사용합니다. 미설정은 503으로 비활성화하며 서버를 자동 시작하거나 기존 파일 권한을 넓히지 않습니다.

EC2의 제한된 relay 서비스 예시는 `scripts/systemd/heobrain-hermes-board-relay.service`입니다. 배포 사본과 별개인 native 소유 코드·0600 설정·0700 상태 폴더를 먼저 검증하고 사용합니다. systemd가 재시작 시 런타임 소켓 폴더를 정리하며 기존 Hermes gateway는 재시작하지 않습니다. Slack 감시 등록은 누적128개, 접수 중복 방지 기록은4096개로 제한합니다. 상한 도달 시 과거 불명 영수증을 지우거나 자동 재발송하지 않고 운영 검토가 필요합니다.

동일 사용자 개발 환경에는 선택적으로 `OFFICE_HERMES_BASE_URL=http://127.0.0.1:9119`와 `OFFICE_HERMES_TOKEN_FILE=<서버 운영자 소유의 승인된 비공개 인증 파일>`을 쓸 수 있습니다. 인증 파일은 절대 경로의 일반 파일이어야 하며 POSIX에서는 실행 사용자 소유·0600이어야 합니다. 자격값은 서버의 전용 HTTP 헤더에만 사용합니다. native 요청은 `profile=default&board=heobrain-office`로 범위를 고정하고 기존 gateway dispatcher를 사용합니다. 새 요청의 tenant는 `heobrain-world`이며 재조회에도 이 필터를 사용해 과거 다른 업무 본문을 읽지 않습니다.

새 업무에는 `heobrain-office-coordinator` 스킬을 고정해 접수→담당 작업1개 또는 독립 작업2개→별도 역할의 검토→루미 최종 보고를 요구합니다. 정확한 요청별 키와 부모 관계를 가진4장 또는5장의 native 카드, 실제3~4역할, 모든 역할의 최신 완료 run·같은 completed event가 맞아야 합니다. 접수 카드의 Done만으로 협업 완료를 표시하지 않습니다. 전체 자식 그래프의 순환과 최장 인계 깊이3을 검사하며 최종 보고는 검토자와 작업자를 구분한 마지막 루미 카드여야 합니다. 운영 프로필의 스킬 설치·실행 검증은 별도 단계입니다.

내부 작업자의 원문·경로는 기존 native 기록에 보존하고 사용자에게 돌려줄 최종 요약만 표시합니다. 경로·인증값이 섞인 최종 요약은 원문을 바꾸지 않고 화면 전달을 보류합니다. 실행 영수증 확인은 결과 내용의 정확성·사람 승인·출고 허가를 대신하지 않습니다.

Slack 전달은 native 연결이 허용한 상태 알림만 다룹니다. 업무 본문·모델 요약·파일·첨부를 보내는 native 칸반 자동 알림 구독은 만들지 않습니다. 기능이 없으면 `delivery.slack=not_attached`, 검토가 필요하면 `privacy_review_required`로 표시하며 비서 업무 접수는 보존합니다. `watching`은 감시 등록, `sent_unverified`는 전송 후 재확인 전, `unknown`은 결과 대기이며 실제 Slack 수신 완료와 다릅니다. native Slack 재조회가 `confirmed`와 명시적 검증값을 반환하고 `notice_ref`의 요청·task·run·event·종료 상태가 현재 실제 보고 근거와 모두 같아야만 `external_delivery_verified=true`가 됩니다. 과거 입력 대기 알림의 수신을 새 완료 보고의 수신으로 바꾸지 않습니다. 기존 채널·봇·예약을 보존합니다.

relay의 native 소유0600 설정에는 운영자가 실제 기존 Slack/Lumi 승인 구독에서 확인한 `target_chat_id`를 고정합니다. `source_task_id`는 그 승인 근거를 가리키는 감사 참조이며 서비스가 native SQLite를 열거나 변경된 알림 대상을 자동 추적하는 데 쓰지 않습니다. 채널 ID는 native 전용 메타데이터로만 유지하고 Ubuntu·화면에는 대상 해시만 반환합니다. 대상 변경은 운영자의 재확인이 필요하며, 기존 감시 기록의 대상 해시와 현재 설정이 다르면 재전송·대상 변경·수신 완료 확인을 보류합니다. `approved_target()`은 서비스 밖의 읽기 전용 설치 확인용입니다.

## 3D에서 비서에게 말걸기와 완료 보고 열기

3D의 실제 Hermes 비서 가까이에서 이름이 표시된 ‘말걸기’ 버튼 또는 E를 누르면 업무 요청 대화창이 열립니다. 콘텐츠 공정 역할 캐릭터와 Hermes 프로필 캐릭터는 구분합니다. 기록이 없는 비서는 ‘응답 상태 미확인’이며 접속·응답 성공을 뜻하지 않습니다. 접근만으로 업무를 생성하거나 전송하지 않습니다.

선택 비서는 실제 요청 본문에 배정 요청으로 명시합니다. 기존 루미가 접수·배정을 조율하며 직접 개인 채팅이나 해당 비서의 실행 완료를 의미하지 않습니다. 기존 요청·입력은 보존하고, 요청을 보낸 뒤에는 대상을 바꾸지 않습니다. 배정 안내를 포함한 전체 4,000자 제한을 유지합니다.

검증된 루미 완료 보고의 ‘작업실로 이동’은 현재 native 비서가 사용하는 생활 비서 팀의 업무실 입구로 캐릭터를 옮기고 해당 보고를 엽니다. ‘결과물 열기’는 현재 위치를 유지하며 같은 요청의 완료 보고를 읽기 전용으로 엽니다. 클릭마다 최신 GET과 요청·업무·실행·완료 기록을 대조하고 3D 응답이 확인된 뒤 대화창을 닫습니다. 원고·파일·콘텐츠 job 연결이 없는 native 결과를 다른 콘텐츠 작업이나 내부 파일 경로로 추정해 열지 않습니다. 새로고침·말걸기·보고 열기는 새 업무를 만들지 않습니다.

## 실제 소유자의 Slack 업무 접수

`scripts/slack-office-intake.py`는 Lumi의 현재 Slack 실행 맥락에서만 업무를 접수하는 native 전용 helper입니다. 같은 판본의 `backend/office/assistant_request_protocol.py`와 기존 relay를 native 소유 `~/.hermes/office-relay/code/`에 함께 설치합니다. Python 파일과 설정은0600, 코드·상태 디렉터리는0700으로 두고 마지막에 Lumi 전용 `heobrain-slack-intake` 스킬을 설치합니다. helper는 설정에서 검증한 native Python의 절대 경로에 `-I -B`를 붙여 실행합니다. Ubuntu 앱 소스·CWD·환경변수의 Python 모듈을 native 런타임에 직접 import하지 않습니다.

helper는 SDK로 현재 팀·채널·메시지 시각·소유자를 다시 확인합니다. 명시된 인간 소유자의 수정·첨부 없는10분 이내 메시지만 `inspect`의 정확한 원문 SHA로 접수할 수 있습니다. 환경변수·본문·UUID를 모델이 만들어 출처를 대신할 수 없습니다. 기존 영속 admission 잠금만 재사용하며 별도 dispatcher·예약·봇 허용 확대는 없습니다. Slack 읽기 권한이 부족하면 접수 전에 중단합니다.

접수 뒤 같은 UUID의 GET으로 기존 daemon의 감시 메타데이터를 연결합니다. Store에 없는 native root도 tenant·보드·담당·유일성을 검증해 읽으며 업무 POST나 Store 기록을 만들지 않습니다. `/office3d?assistant_request=<UUID>`는 GET만 복원합니다. 새 스킬의 실제 선택·인간 Slack 입력부터 완료 보고까지는 운영 설치와 별도로 검증해야 합니다. 기존 최소 상태 통지는 유지하며 현재 Slack 채널에 원문·완료 본문을 자동 재전송하지 않습니다.

## 선별한 무료 원고 점검·로컬 검색 — 2026-11-02

블로그 영역의 ‘원고 구성 점검’은 저장된 현재 판본의 길이·소제목·목록·등록 근거 ID 연결과 SNS 글자 수를 읽기 전용으로 표시합니다. 짧다는 이유만으로 질문에 답한다고 판정하지 않으며, 미등록 ID·빈 글·코드 블록의 가짜 소제목을 긍정 신호로 세지 않습니다. SEO/조회 성과·사실 정확성·콘텐츠 품질 점수가 아니고 승인·원고·비용을 바꾸지 않습니다. 유료 모델 버튼·새 설정·공개 API는 추가하지 않았습니다.

과거 문서 검색은 기존 정확 결과가 없을 때만 같은 줄의 띄어쓰기를 보완합니다. 모든 검색어를 포함해야 하며 보완 결과임을 표시합니다. 경로·행·원본 SHA·중복 문서 표시는 유지합니다. 임베딩 호출·모델 프롬프트 주입은 하지 않으며 기존 색인의 외부 전송 금지 정책을 보존합니다.

첨부 에이전트 패치를 통째로 적용하지 않았습니다. 원본의 개인정보·비용·중복 요청·검수 캐시 경계는 별도 검토 대상으로 남겨 두고 새 의존성·튜터 공개·Hermes 토큰·Slack/cron·DB 테이블·외부 추적을 설치하거나 활성화하지 않았습니다. 선택한 변경의 테스트는 `test_content_diagnostics.py`, `test_knowledge.py`, `content-diagnostics.spec.ts`입니다. 고정 입력 A/B는 실제 이용자 전환·SEO 성과·실제 LLM 품질 실험과 구분합니다.

## 영한 자막·블로그 이미지 재사용·Instagram 검토 — 2026-11-02

- 새 영상 대본은 `subtitle_layout: en-main-ko-sub`와 장면별 `subtitle_en`·`subtitle_ko`를 사용합니다. 한국어 음성의 장면 시간축에 영어 주 자막·한국어 보조 자막을 표시하고 통합/영어/한국어 SRT를 함께 만듭니다. 단어별 강제 정렬은 아닙니다. 누락·화면 넘침은 음성 호출 전에 차단합니다. 기존 영상·승인 원고는 자동 번역하거나 교체하지 않습니다.
- 카드 제작 뒤 블로그를 구성합니다. 같은 원고의 검사 통과 카드와 사용자가 최종 확정한 썸네일만 `blog-image-*.png`로 복사합니다. 표지는 도입에, 카드는 별도 요약 구역에 배치하며 원고 본문 자체는 바꾸지 않습니다. 이전 원고 카드로 대체하지 않습니다.
- `blog-assets.json`의 원고·선택 상태와 실제 이미지 SHA를 제작 저장·승인·미리보기·ZIP·채널 준비에서 검사합니다. 이미지/확정 선택이 바뀌면 합본을 다시 제작·검토해야 합니다. HTML과 PNG는 함께 전달해야 합니다. 외부 블로그 실제 이미지 첨부·게시, 뉴스레터 실전송은 별도입니다.
- 출고함의 **Instagram 카드뉴스**는 현재 원고 manifest의 `cards` 출력 `card-XX.png`를 순서대로 표시합니다. 캡션은 **함께 올릴 글 확인**에서 펼칩니다. 별도 파생 카드·이전 판본은 현재 출고 승인 파일처럼 표시하지 않습니다. 현재 카드가 없으면 만들기에서 카드 콘텐츠를 제작하도록 안내합니다. 미리보기는 외부 게시를 실행하지 않습니다.
- 관련 검사: 백엔드 `test_bilingual_captions.py`, `test_blog_assets.py`, 기존 exports/offer/staging 회귀와 브라우저 `delivery-multi.spec.ts`의 PC1440/모바일375 검사입니다. 로컬·CI·운영 검수와 실제 유료 제작·전송은 구분합니다. 운영 원고·승인·기존 파일을 테스트 fixture로 쓰지 않습니다.

썸네일 글자는 승인 원고의 전용 썸네일 문구 → 썸네일 후보 → 영상 제목 → 원고 제목 순으로 가져옵니다. 본문 첫 줄은 이전 자료의 마지막 대안입니다. 조판 직전에도 Markdown 제목·강조·링크 문법을 걷어내며 `C#`, `#AI` 같은 실제 표기는 보존합니다. 이 처리는 표시용 파생본에만 적용하고 승인 원고를 수정하지 않습니다. 후보 파일 키에는 표시 제목도 포함해 다른 문구가 과거 파일을 덮어쓰지 않도록 합니다.

## 원고 기반 썸네일 스튜디오 · 2026-10-31

제작·출고함에서 같은 원고의 이미지 3장을 비교하고 선택한 배경만 참조해 수정본을 만듭니다. 한국어 제목은 별도 글자 레이어로 유지합니다. 수정본은 부모 이미지·파일 해시·원고 해시와 함께 보존하며, 사람이 최종 확정해야 현재 제작물의 출고용 선택에 반영됩니다. 원고 변경·이미지 변조·오래된 비교 요청은 차단합니다. 원고 승인①·출고 승인②·외부 게시를 대신하지 않습니다.

`thumbnail_studio_default`를 켠 운영 앱은 영상 제작 시 기존 3후보를 재사용하거나 새 원고에서 3장을 생성합니다. 기존 5개 도형 시안은 과거 제작물에 그대로 보존합니다. OpenAI 이미지 API의 기존 비용·사용량·불명 결과 장부를 재사용하며 새 3장은 최대600원, 수정1회200원을 예약하고 같은 작업 합산2,000원과 앱/작업 한도를 지킵니다. 새 호출에는 열린 작업 시간과 화면의 비용 확인이 필요하며 유료 모델로 자동 대체하지 않습니다. `none` 배경 설정과 별도인 명시적 OpenAI 썸네일 기능입니다.

기존 편집 영상에서도 원고가 준비돼 있으면 미승인 후보를 비교·최종 확정할 수 있습니다. 현재 원고①을 승인해 기존 영상의 정식 제작 장부로 가져올 때 같은 후보와 사람이 확정한 선택만 연결합니다. 검토용 후보 확정이 외부 게시나 원고 승인으로 바뀌지는 않습니다. 원본 그림은 수정하지 않고 새 판본을 추가합니다.

설치·새 프레임워크는 없습니다. `thumbnail_studio.py`와 제작·출고함 패널이 입력/파일/판본을 연결하고 `ImageProvider`가 공식 이미지 생성·수정 엔드포인트를 사용합니다. 공식 근거: https://developers.openai.com/api/docs/guides/image-generation 및 https://developers.openai.com/api/reference/resources/images/methods/edit . 이미지 선택이 필요하지 않은 운영으로 되돌리려면 `thumbnail_studio_default=false`로 새 제작의 자동 포함을 끄고 기존 검토 파일은 보존합니다.

## 본인 PC에 소셜 인증 보관

`OFFICE_SOCIAL_AUTH_MODE=owner_pc` 모드는 서버의 YouTube 토큰 읽기·쓰기와 웹 OAuth 연결을 차단합니다. 기존 자격 파일을 삭제하거나 Google의 과거 토큰을 무효화하는 기능은 아니므로, 별도 인증 이전·정리 검증을 마친 뒤 활성화합니다. 개발자·AWS 사용자의 작업 권한을 바꾸지 않습니다.

서버는 본인 PC의 최근 10분 연결 상태(`$OFFICE_STATE_DIR/runtime/owner-auth-status.json`)만 읽으며, 원고①·출고②·작업 시간·현재 파일/채널 해시를 검증해 `pending_owner` 전달을 기록합니다. 이 상태는 플랫폼 임시저장이나 업로드 완료가 아닙니다. PC 실행기는 승인된 MP4를 가져와 콘텐츠 해시와 채널을 확인하고 YouTube에 비공개로 전송한 뒤, 실제 비공개 상태·영상 ID를 재조회해 비밀값 없는 영수증만 돌려줍니다. 서버는 변경된 판본·잘못된 채널/해시·공개 전송 결과를 거부합니다.

인증 실행기·Windows 사용자 암호화 저장소는 공유 Git 저장소 밖에 둡니다. 서버에 인증값을 반환하는 HTTP 서비스는 열지 않으며 공동 저장소 코드를 PC에서 자동 갱신·실행하지 않습니다. PC가 꺼지거나 연결이 만료되면 새 전달은 대기합니다. 공개 게시·예약 활성화 및 다른 플랫폼 네이티브 초안 지원과는 구분합니다. 모드 해제는 인증값을 자동으로 서버에 복원하지 않습니다.

공식 AI RSS와 직접 등록한 기획에서, 독자·근거가 연결된 원고를 검토하고 블로그와 YouTube Shorts를 제작하는 운영자용 앱입니다. Windows와 EC2에서 실행하며 기본 loopback 주소는 작업실 **http://localhost:3110**, API **http://localhost:8510/api/health**입니다. EC2의 외부 주소와 인증은 별도 운영 설정으로 관리합니다.

아래 2026-10-26 작업 시간·예산은 초기 실험 기록입니다. 현재 제작 허가는 앱에 저장된 작업 시간과 원고·출고 승인을 확인합니다. 개발·검증 시간을 요청해도 제작 작업 시간이나 예산이 자동으로 열리지 않습니다.

이번 사용자 지정 작업 시간은 **2026-10-26 02:20–08:20 KST**, 외부 API 총한도는 **10,000원**입니다. 앱 장부의 비용은 제공자 사용량과 확인한 단가를 이용한 추정 원가이며 계정 청구서 대사 금액이 아닙니다. 예산 환산 가정은 1달러=2,000원으로, 시장 환율을 뜻하지 않습니다.

## 화면 주소와 뉴스 분류

- `/`: 내 결정 대기. 기획⓪·원고①·출고②·회차③의 검토 위치로 이동합니다. 초안 수를 승인 완료로 표시하지 않습니다.
- `/news?seg=all|exam|ai`: 최근 7일 후보를 전체·자격증/수험생·AI/자동화로 구분합니다. URL과 이 브라우저의 마지막 분류를 기억합니다. 숫자는 표시 가능한 전체 후보 수이며 오늘 새 기사나 미처리 수가 아닙니다.
- `/plans`: 독자 질문과 기획 은행. `/scripts/<jobId>`는 원고·제작 선택, `/publish?job=<jobId>`는 출고 검토 작업의 공유 주소입니다.
- `/settings`, `/runs`, `/pipeline`, `/office3d`: 제작 설정·운영 기록·공정도·월드 보기. 기존 `/world/` 자산 경로는 유지합니다.

App Router의 공통 레이아웃이 기존 작업실 상태를 유지합니다. 보기 전환·뒤로가기는 뉴스 선택과 상위 편집 초안을 보존하지만, 새로고침은 저장되지 않은 입력을 지울 수 있으므로 기존 경고에 따라 먼저 저장합니다. 세부 패널을 화면별 페이지로 완전히 분리하는 작업은 후속입니다.

뉴스 출처 메타데이터는 `backend/config/feeds.json`에서 관리합니다. 분류·언어·주제를 명시하고, 등록되지 않은 출처는 미분류로 남깁니다. 기존 저장 기사의 분류는 조회 때 보강하며 운영 기사 원본을 다시 쓰지 않습니다. 현재 등록된 10개는 AI 출처입니다. 자격증 출처 수집은 아직 연결하지 않았으므로 빈 분류를 뉴스가 있다고 꾸미지 않습니다. 미수집·수집 실패·소스 미등록·필터 결과 0·유효 후보 없음은 서로 다른 문구로 표시합니다.

## 자료 창고 — 2026-11-23

왼쪽 메뉴의 `자료 창고`(`/sources`)는 글의 재료를 모아 두는 곳입니다. 링크·메모·파일을 넣으면 본문을 문단으로 잘라 `OFFICE_STATE_DIR/source-library/sources.sqlite3`에 저장합니다. 유료 API를 부르지 않고 작업 시간도 열지 않습니다.

- **넣는 방법**: 자료 창고 화면에서 직접 넣거나, 오늘의 뉴스 카드·기획 카드·제작·출고함의 `자료 창고에 넣기`를 누릅니다. 뉴스와 기획은 공개 주소를 읽어 저장하고, 제작·출고함은 승인한 원고 본문을 내 자료(메모)로 저장합니다.
- **링크**: `https://`로 시작하는 공개 주소만 받습니다. 내부 주소는 `feeds.fetch_public`의 기존 검사로 막고, 한 자료를 읽는 시간은 22초로 묶습니다. PubMed·PMC 논문은 NCBI E-utilities XML로, arXiv PDF 주소는 HTML판(없으면 초록)으로 읽습니다. 유튜브는 클라우드 서버의 자막 요청을 막아서(2026-11-23 EC2에서 `RequestBlocked` 확인) 제목만 가져오고 `확인 필요`로 남깁니다.
- **본문 붙여넣기**: `확인 필요`인 링크·파일에는 복사한 본문이나 영상 자막을 붙여 넣을 수 있습니다. 링크 주소는 출처로 그대로 남고, 화면에 `직접 붙여 넣은 본문`으로 표시됩니다. 서버에 `pypdf`가 없어서 PDF도 이 방법으로 넣습니다.
- **분야**: 독자 브리프의 다섯 분야(A 시험과 자격증, B AI 활용과 자동화, C 학습법과 뇌과학, D 자기계발, E 일상생활 꿀팁)를 그대로 씁니다.
- **초안 근거로 사용**: 자료마다, 또는 목록에서 `모두 근거로 켜기`로 운영자가 켭니다. 켠 **링크** 자료는 문서 제목을 앞에 붙인 문단마다 벡터 하나를 자료 창고 전용 임베딩 모델(`exp-models/dragonkue-KoEn-E5-Tiny-ONNX`, 한국어와 영어 전용 e5-small 계열, 서버 안에서 도는 ONNX)로 계산하고(백그라운드 작업, `public-rag/query.lock` 같이 사용), 계산이 끝난 문단은 기획의 `공개 원문 근거 찾기`에서 후보로 나옵니다. 인용은 문단 전체입니다. 이 모델의 유사도 하한은 0.38이고(모델마다 눈금이 달라 예전 MiniLM의 0.40과 따로 정했습니다), 출처당 한 문단 규칙은 같습니다. 모델 파일은 `scripts/install-library-embedder.py --office-state "$OFFICE_STATE_DIR"`로 넣습니다(크기와 SHA-256을 확인한 뒤에만 설치). 모델을 고른 근거는 2026-11-24 골든셋 v3 100문항 비교입니다(실전 문제 40개 nDCG@10: 새 모델 0.635, MiniLM 0.520). 플랫폼에서 온 기획은 공식 원문 조사 뒤 남은 자리를 채웁니다. 켠 **메모·파일**과 내 링크는 `내 글로 만들기`의 `자료 창고에서 불러오기`로 본문에 넣을 수 있습니다. 이 표시는 승인⓪①②③을 만들거나 대신하지 않고, 근거를 고르는 일은 여전히 기획 선택⓪에서 사람이 합니다.
- **창고 안 검색**: 낱말이 맞는 문단을 찾는 키워드 검색(BM25)입니다. 화면에서 창고를 뒤질 때만 쓰고, 근거 후보를 고르는 `public_evidence`는 위의 임베딩 모델을 씁니다. 2026-11-24 실험에서 키워드 검색을 임베딩에 섞어도 점수가 오르지 않아 섞지 않았습니다.
- **예전 자료함 옮기기**: `scripts/import-source-inbox.py --office-state "$OFFICE_STATE_DIR" export.json`. 묶음은 AI와 자동화→B, 뇌과학과 마인드셋→C, 내 경험과 아이디어→D(내 자료), 벤치마킹 영상→B로 옮기고, 근거 사용은 꺼진 채로 넣습니다. 같은 주소나 같은 본문은 다시 넣지 않습니다.
- **API**: `GET /api/source-library` · `GET /api/source-library/search` · `GET|PATCH|DELETE /api/source-library/items/{id}` · `POST /api/source-library/links|memos|files|evidence` · `POST /api/source-library/items/{id}/retry|text`. 산출물 보관함(`/api/library`)과는 다른 기능입니다.
- **검사**: `backend/tests/test_source_library.py`, `frontend/tests/source-library.test.ts`.

## 처음 사용하는 순서

1. **오늘의 뉴스**에서 공식 RSS의 발행일·선정 이유·수집 실패를 확인합니다. 최근 7일의 날짜가 확인된 후보 중 최대3편을 작업으로 만듭니다. 초기 실제 선정3편은 이미 원고 검토 상태로 준비했습니다.
2. **콘텐츠 작업실**에서 원문 링크, 주장별 근거, 한계, 원고와 영상 대본을 읽습니다. 원문 접근이 막힌 경우 허용된 공개 본문을 직접 넣을 수 있습니다. 이때 선택한 본문만 현재 선택한 글 모델로 전송해 근거·원고를 다시 만들며, 과거 기획서 전체를 업로드하지 않습니다. 기획 출신 작업은 제목·썸네일·후크를 먼저 정해야 원문 등록을 요청할 수 있습니다. 미확정 상태에서도 입력은 보존합니다.
3. 수정한 원고는 새 버전으로 저장하고 비평·평가를 다시 받습니다. 영상·글·카드·PDF를 선택한 뒤 사람이 **원고 승인①**을 합니다. 승인 전에는 음성·이미지·영상 제작을 시작하지 않습니다.
4. **선택 제작**을 실행합니다. 글과 영상은 승인한 같은 원고에서 나뉩니다. 영상 실패가 완성된 글의 출고를 막지 않으며, 출력별 완료/실패와 남은 행동을 확인합니다.
5. **제작·출고함**에서 완료된 출고 대상만 고릅니다. 영상은 실제 음성·화면·자막을 확인하고 썸네일5안 중 최종안을 선택합니다. **출고 승인②** 뒤 선택한 제작물만 ZIP으로 내려받습니다.
6. 패키지를 플랫폼 편집기에 직접 전달합니다. 앱의 다운로드·출고 승인은 외부 공개 완료를 뜻하지 않습니다. 계정·일정·상품 조건과 실제 게시 결과는 플랫폼에서 확인합니다.

작업이 실패하면 **운영 기록**에서 현재 버전의 실패/부분 완료를 명시적으로 재시도할 수 있습니다. 모델 응답이 불명인 경우는 먼저 비용·결과를 대사해야 합니다. 같은 불명 호출은 재시도 버튼을 눌러도 제공자 연결부에서 차단하며, 열린 예약을 자동으로 지우지 않습니다.

## 실제 구현한 파이프라인

```mermaid
flowchart TD
  A[공식 RSS · 발행일 · 이벤트 중복] --> B[본문 조사 · 문단 근거 · 한계]
  B --> C[한국어 원고 · 독자 기준]
  C --> D[별도 Critique + Eval · 형식과 수치 검사]
  D -->|수정 최대2회| C
  D --> E[사람 원고 승인① · 내용 해시 · 제작 선택]
  E --> F[블로그 HTML · Markdown · 네이버 텍스트]
  E --> G[음성 · 실제 길이 · 장면 · SRT · FFmpeg MP4]
  E --> H[선택 카드 · 요약 체크리스트 PDF]
  G --> I[썸네일5안 · 최종 선택 · 사람 영상 검토]
  F --> J[완료한 출력별 출고 승인②]
  H --> J
  I --> J
  J --> K[해시 확인 · 선택 제작물 ZIP · 수동 전달]
```

- **수집:** RSS/Atom, HTTPS 공개 주소, 응답 크기/리다이렉트 제한, 날짜 없음·미래 날짜 제외, URL 및 구체적 동일 이벤트 묶기. 실패 피드를 기사0개와 구분합니다.
- **조사:** 실제 본문에서 문단을 추출합니다. 모델의 근거 후보에 정확한 원문 문단을 붙이며, 단일 발행자 본문을 읽었다는 사실을 ‘독립 검증’으로 승격하지 않습니다. 링크 존재와 주장의 논리적 지지는 별도 검토 대상입니다.
- **작성:** Gen → 별도 Critique/Eval → Refine 최대2회. 두 검수 호출은 서로의 답변을 받지 않습니다. 현재 같은 모델의 별도 호출이므로 독립적인 외부 사실 증명으로 해석하지 않습니다.
- **버전:** 실제 모델 입력·schema·모델·옵션을 캐시에 묶습니다. 원고/제작 선택 변경은 관련 승인과 현재 제작물을 무효화합니다. 예전 원고는 버전 장부에 남습니다.
- **제작:** 블로그와 영상은 서로의 공개를 기다리지 않습니다. 성공한 음성은 즉시 보존하고 재사용합니다. 코드·폰트·음성 설정이 달라지면 새 제작 폴더에 보존합니다. 실제 음성60초 초과/무음/잘못된 스트림은 차단합니다.
- **출고:** 선택한 완료 출력에만 승인·ZIP을 적용합니다. 파일 내용 해시와 부모 원고를 다시 확인합니다. 영상 출고에는 썸네일 선택 및 음성·영상 검토 확인이 필요합니다.
- **운영:** SQLite WAL, 영속 큐, OS 단일 작업자 lock, 강제 종료 작업의 unknown 전환, 예산 원자 예약, 명시적 재시도, 고정 마감 감시를 구현했습니다.
- **과거 지식:** 원본111개 Markdown/고유103개/3,192절을 로컬 검색할 수 있습니다. 검색 결과는 과거 계획·근거이며 현재 지시나 실행 권한이 아닙니다.

세부 연결은 [이전 파이프라인→실제 구현표](docs/pipeline-traceability.md)를 참고합니다.

## 상품·쿠폰 캠페인을 앱에서 이어가는 방법

제작 전 독자 브리프 다음에서 `상품 안내 없음 / 상품 링크만 / 상품 링크 + 할인 쿠폰`을 선택합니다. 쿠폰은 할인율·종료일(한국 시간 말일 끝)·1인/전체 횟수를 입력하고, 상품 상세 URL에서 대상 상품을 정합니다. `이 조건으로 스토어 쿠폰 등록하기`는 heobrain.kr 관리자의 **미저장 초안**을 채우며 실제 등록은 스토어에서 확인합니다. 등록 조건 확인 후 안내를 저장하고 원고 승인①부터 진행합니다.

선택한 쿠폰은 글·소셜 문안·영상 설명·PDF 구매 링크의 `coupon` 파라미터로 전달됩니다. 마지막 카드에도 도메인·할인율·코드를 표시하며 카드 ZIP에는 `campaign.txt`를 포함합니다. 쿠폰 미선택 시 HeoBrain 링크에 남은 이전 코드를 제거합니다. 스토어는 상품 상세→결제→로그인에도 코드를 보존하고 ‘적용’에서 기존 서버 검증을 사용합니다. 링크 방문으로 할인·주문·구매 권한이 생기지 않습니다. Instagram 이미지 주소는 클릭되지 않으므로 프로필/DM을 사용합니다.

콘텐츠 작업실의 **구매 링크와 쿠폰**은 이 작업의 캠페인 스냅샷입니다. 스토어 가격·쿠폰을 발급하거나 결제를 실행하는 기능이 아닙니다. 쿠폰은 코드·할인율·시간대 있는 만료·사용 조건과 운영자 확인을 기록합니다. 조건 미정은 저장할 수 있지만 생성·승인·출고에 유효 쿠폰처럼 사용할 수 없습니다. 기준 가격의 할인 예상액은 계산값이며 실제 결제금액과 별개입니다.

오퍼 내용 변경·삭제는 현재 원고 해시와 관련 승인①②·현재 제작물을 무효화합니다. 다른 탭의 최신 조건을 덮어쓰지 않도록 `expected_offer_hash`를 요구합니다. 기존 승인 원고에 상품 안내가 없으면 상품 기록만 붙여 예전 영상을 전송할 수 없습니다. 새 조건을 반영한 원고와 영상 마지막 CTA 장면을 재검수한 뒤 사람이 다시 승인합니다. 생성 전에 입력한 캠페인은 글 모델의 근거·비평/평가 입력에도 전달됩니다.

블로그 선택에는 **블로그·소셜 검토초안**이 포함됩니다. 승인 본문의 문단을 그대로 발췌한 X·Threads·LinkedIn 문구와 Instagram 캡션5개 및 `channel-handoff.json`을 같은 원고 해시·제작 manifest에 연결합니다. 글자 수·언어·주소·영상/이미지 검토가 필요하면 `needs_review`로 남깁니다. 새 경험·주장·영어 번역을 만들지 않으며 플랫폼 임시저장함·예약 게시를 생성하지 않습니다. 출고 승인②에서 블로그를 선택한 경우에만 이 파일들이 ZIP에 들어갑니다.

제작·출고함의 채널 표에서 **제작 파일 없음 / 앱 검토 파일 있음 / 현재② 출고 묶음 / 외부 전송 결과**를 구분합니다. YouTube 비공개 업로드는 현재②·실제 채널 자격·발행 허용·원고 언어·작업 시간이 모두 필요합니다. 응답의 `privacyStatus=private`와 외부 ID를 확인하기 전에는 완료로 표시하지 않습니다. 불명 결과는 같은 영상을 새로 올리지 않고 기존 외부 ID·세션으로 대사합니다. 조건·쿠폰·원고·파일이 바뀌면 이전 승인으로 영상 바이트를 보내지 않습니다.

스토어 쿠폰 발급/실제 결제, 다른 플랫폼의 임시저장·예약·공개 API, 뉴스레터 자동 발송은 별도 운영 작업 또는 미구현입니다. 원고①·출고②·회차③을 에이전트가 대신 승인하지 않습니다. YouTube 채널 연결(OAuth 로그인)은 아래 "YouTube 채널 연결" 절에 구현돼 있으나 실제 Google 계정으로 끝까지 검증하지는 않았습니다.

2D 목록은 `/api/dashboard?compact=true`로 원고 본문 없이 필요한 작업 메타데이터만 받습니다. 기본 `/api/dashboard`의 기존 응답 계약은 유지하며 오래된 작업 ID를 목록에서 잘라내지 않습니다. 상세 원고는 선택한 작업 GET에서 읽습니다. 목록 갱신은 겹치지 않고, 화면 복귀·명시 갱신 뒤 예전 성공/실패 응답이 최신 상태를 덮지 못합니다. 이 변경의 전송량 감소는 실제 FPS·DB 속도 향상을 뜻하지 않습니다.

## 결과 파일

| 선택 | 생성되는 결과 |
|---|---|
| 블로그 | `tistory.md`, `tistory.html`, `naver.txt` |
| 영상 | `youtube-script.md`, `youtube-plan.json`, `description.txt`, 장면별 WAV/PNG, `captions.srt`, `short.mp4`, 가로 썸네일5안, 세로 `shorts-cover.png`, `media.json` |
| 카드 | 승인 장면별 PNG와 검수 메타데이터 |
| 무료 자료 | `summary-checklist.pdf` |
| 공통 | `asset-rights.json`, 출력별 상태·파일 해시·부모 원고를 가진 manifest |
| 출고 승인 후 | 선택 제작물과 `handoff.json`을 포함한 ZIP |
| 생성 배경·영상 선택 시 | 장면별 `background-NN.png`, 사진·영상 장면의 글자 레이어 `overlay-NN.png`, 생성/실사 장면의 `generated-NN.mp4`, 실사 영상 첫 프레임 `footage-frame-NN.png`, manifest의 `background`·`clips`(Pexels면 `attributions`)·`media.clip_issues` 고지 |
| YouTube 비공개 업로드 후 | 상태 폴더 설정의 업로드 장부(`deliveries`): 상태·외부 ID·자산 해시·대사 시각 |

출고 ZIP은 ②에서 승인하고 선택한 manifest 파일만 담습니다. 별도로 생성한 최신 퀴즈 JSON·카드뉴스 초안을 자동 첨부하지 않습니다. 카드뉴스의 **전체 ZIP 내려받기**는 현재 화면의 버전·원고 해시와 일치하는 6~8장 PNG 및 검토 명세를 묶는 별도 검토 ZIP입니다. 검사 경고는 명세에 남기고 출고 승인②를 대신하지 않습니다. 누락·중복 이미지·변조·이전 원고·버전 변경은 다운로드를 막습니다. 새 카드 PNG는 기존 글자 배치를 보존한 1080×1440(3:4)이며 미리보기는 이미지를 자르지 않습니다. 초안을 다시 만들거나 초안 파일이 손상돼도 이미 승인된 ZIP의 구성원별 내용 해시는 달라지지 않습니다.

MP4는1080×1920 H.264/AAC입니다. SRT는 실제 장면 음성 길이에 연결합니다. 생성된 커버·SRT 파일이 YouTube에 적용됐다는 뜻은 아닙니다. 썸네일 점수는 로컬 가독성·대비·원고 표현 일치 검사이며 실제 CTR 예측이나 성과 측정이 아닙니다.

기존 정사각형 카드가 있는 작업도 카드 전용 검토 ZIP에서는 원본 픽셀을 보존해 1080×1440 사본으로 받습니다. 원본 파일·작업·승인·통합 검토 ZIP은 그대로 유지하며, `review.json`에 원본 해시와 내려받은 사본 해시를 구분합니다.

## 실행과 종료

현재 작업실이 열려 있다면 중복으로 시작할 필요가 없습니다. Linux(EC2) 환경에서 서비스가 모두 종료된 뒤 시작하는 명령입니다. WSL은 더 이상 지원 대상이 아니며, Windows는 아래 PowerShell 절차를 따릅니다.

```bash
cd "<저장소 경로>/apps/content-office"
./scripts/start-local.sh
```

관리 스크립트는 자기 PID·시작 시각·명령과 포트 사용을 확인합니다. 기존에 수동으로 시작한 서비스를 강제로 빼앗지 않습니다. 전체 서비스 종료는 다음 명령입니다.

```bash
./scripts/stop-local.sh --all
```

`--worker`, `--watcher`로 관리 대상만 종료할 수도 있습니다. watcher를 수동 종료하는 것은 약속한 감시를 중단하는 일이므로, 이번08:20 종료 전에는 그대로 유지합니다.

08:20에는 작업자·자동 RSS 감시·새 유료 호출을 멈추고 검토 화면은 열어둡니다. 나중에 운영자가 새 작업 시간을 직접 지정할 수 있습니다. **기존 비용·불명 예약·총한도는 초기화하지 않습니다.** 현재 진행 중인 시간을 이 명령으로 조용히 연장할 수 없습니다.

```bash
cd "<저장소 경로>/apps/content-office/backend"
.venv/bin/python -m office.session status
# 기존 작업자와 감시의 종료를 확인한 뒤, 운영자가 직접 실행:
.venv/bin/python -m office.session start --minutes 60
```

그다음 별도 터미널에서 작업자와 감시를 시작합니다. 이미 열린 API·화면을 다시 시작할 필요는 없습니다.

```bash
cd "<저장소 경로>/apps/content-office/backend"
.venv/bin/python -m office.worker
```

```bash
cd "<저장소 경로>/apps/content-office"
backend/.venv/bin/python scripts/watch_window.py
```

### Windows PowerShell 5.1

Windows에서는 Linux 가상환경·`node_modules`를 재사용하지 않고 Python3.12+, Node22+, FFmpeg/ffprobe와 한국어 TTF를 준비합니다. 앱 폴더에서 네이티브 의존성과 화면 빌드를 설치합니다. 아래 자리표시자는 본인 로컬 절대 경로로 바꿉니다.

```powershell
Set-Location '<저장소 경로>\apps\content-office'
& 'C:\Python312\python.exe' -m venv backend\.venv
& .\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-lock.txt
Push-Location frontend
npm ci
npm run build
Pop-Location
$officeState = '<로컬 NTFS 상태 폴더 절대 경로>'
.\scripts\start-windows.ps1 -StateDir $officeState
.\scripts\status-windows.ps1 -StateDir $officeState
.\scripts\stop-windows.ps1 -StateDir $officeState
```

`-ProjectRoot`는 `backend`, `frontend`, `scripts`가 있는 앱 폴더이며 기본값은 스크립트 상위 폴더입니다. 모든 명령에서 같은 `-StateDir`를 명시합니다. 산출물 경로는 상태 폴더 아래로 약 160자가 더 붙으므로(`artifacts\job_<16자>\<64자 해시>\production-<24자>\파일`), Windows 긴 경로 설정이 꺼져 있으면 `-StateDir`는 99자 이하여야 하며 실행기가 더 길면 시작을 거부합니다. 더 긴 경로를 쓰려면 레지스트리 `HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem`의 `LongPathsEnabled`를 1로 두고 재시작합니다. 같은 이유로 저장소도 짧은 경로(예: `C:\dev\...`)에 두는 것이 안전합니다. API8510·화면3110은 `127.0.0.1`에만 열립니다. `-NodePath`로 네이티브 `node.exe`를 지정할 수 있습니다. 기본 검색 순서는 `C:\nvm4w\nodejs`, Program Files, PATH입니다. 실행기가 이미 관리하는 서비스는 중복 시작하지 않습니다. 수동 실행 서비스가 포트를 사용하면 그대로 두고 시작을 거부합니다.

시작 기본값은 API와 화면뿐입니다. **기존 승인 작업 시간이 열려 있을 때만** `-Worker`, `-Watcher`로 각각 명시적으로 추가합니다. 실행기는 작업 시간·비용·예약을 초기화하거나 연장하지 않습니다. 화면이 이미 열려 있어도 같은 명령으로 작업자·감시를 추가할 수 있습니다. 새 작업 시간은 위의 운영자 CLI 절차에 따라 따로 승인합니다. 작업자와 감시는 함께 실행하는 것을 권합니다.

```powershell
.\scripts\start-windows.ps1 -StateDir $officeState -Worker -Watcher
.\scripts\stop-windows.ps1 -StateDir $officeState -Service worker
```

`-Service all|api|frontend|worker|watcher`로 종료 대상을 고릅니다. 종료는 저장한 프로젝트·PID·네이티브 시작 시각·실행 파일·명령이 모두 일치할 때만 요청합니다. Windows 종료는 해당 프로세스를 강제 종료하므로 진행 중인 작업은 재시작 뒤 장부의 `unknown` 상태와 비용 예약을 먼저 확인합니다. 작업 시간이 끝나기 전에 감시를 직접 중지하면 약속한 감시도 중단됩니다. 관리 기록과 각 서비스의 stdout/stderr는 상태 폴더의 `runtime`에 보존됩니다. 상태 명령은 프로세스 소유권을 보여주며 HTTP 응답 성공은 별도로 확인합니다.

자격 정보가 필요하면 로컬에 보관한 UTF-8 환경 파일을 `-EnvFile '<로컬 환경 파일>'` 또는 `OFFICE_ENV_FILE`로 지정합니다. `KEY=value`, `export KEY=value`, 한 쌍의 따옴표와 `#` 주석 행을 지원하며 값은 문자 그대로 읽습니다. 셸 명령·변수 치환·여러 줄 값은 지원하지 않습니다. 기존 환경을 자식에게 전달하고 호출한 PowerShell의 환경은 복원합니다. 파일 내용과 전체 환경은 관리 기록에 저장하지 않습니다. 환경 파일·상태 폴더·로그는 공개 폴더나 저장소에 넣지 않습니다.

분리된 검증 포트에서는 화면이 연결할 API 주소도 함께 바꿉니다. Next.js의 production rewrite는 **빌드할 때** 정해지므로 아래 환경값으로 다시 빌드한 뒤 같은 포트로 시작합니다. `-FrontendMode development`를 명시하면 개발 화면을 사용할 수도 있습니다.

```powershell
$env:OFFICE_API_URL = 'http://127.0.0.1:18510'
Push-Location frontend
npm run build
Pop-Location
.\scripts\start-windows.ps1 -StateDir '<별도 검증 상태 폴더>' -ApiPort 18510 -FrontendPort 13110
```

운영 포트로 되돌릴 때는 `OFFICE_API_URL`을 제거하거나 `http://127.0.0.1:8510`으로 바꿔 다시 빌드합니다. 실행 중인 관리 서비스의 포트를 바꾸려면 먼저 해당 서비스들을 종료합니다. 실행기가 만든 프로세스는 시작 직후만 확인하므로 브라우저와 `/api/health`를 확인한 뒤 사용합니다.

### Linux(EC2)

Linux에서는 `scripts/start-local.sh`, `scripts/stop-local.sh`와 위의 `.venv/bin/python` 절차를 그대로 씁니다. 기본 음성은 Windows System.Speech(`Microsoft Heami Desktop`)라 Linux에서는 생성되지 않으므로, 영상을 만들기 전에 운영자가 `office.voice_selection set --profile openai-tts` 또는 `--profile gemini-kore`로 유료 음성 프로필을 명시적으로 선택해야 합니다. 생성 배경을 쓰려면 환경 파일에 운영자의 `OPENAI_API_KEY`를 넣고 `office.image_selection set --profile openai-gpt-image`를 선택합니다. 한국어 폰트는 TrueType(.ttf)이어야 합니다. PDF 생성기(reportlab)가 Noto Sans CJK 같은 TTC/OTF를 읽지 못하므로 `fonts-nanum` 패키지의 `/usr/share/fonts/truetype/nanum/NanumGothic.ttf`를 기본으로 찾고, 다른 폰트는 `CONTENT_OFFICE_FONT`에 TTF 경로로 지정합니다. FFmpeg/ffprobe는 PATH에 있어야 합니다. Ubuntu 기준 준비 명령은 다음과 같습니다.

```bash
sudo apt-get install -y ffmpeg fonts-nanum python3-venv
```

Node는 Ubuntu apt의 `nodejs` 대신 nodejs.org 공식 바이너리(v24 LTS)를 씁니다. apt 빌드는 TypeScript 지원 없이 컴파일돼 `npm test`(`--experimental-strip-types`)가 `ERR_NO_TYPESCRIPT`로 실패합니다. 사용자 홈에 풀어 PATH에 넣으면 시스템을 바꾸지 않습니다.

```bash
mkdir -p ~/.local/node && curl -fsSL https://nodejs.org/dist/v24.14.0/node-v24.14.0-linux-x64.tar.xz | tar -xJ -C ~/.local/node --strip-components=1
echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> ~/.profile
```

### 매일 아침 뉴스 자동 수집

2026-10-30 오너 결정으로, 운영자가 켜 두면 매일 아침 기사를 자동으로 모읍니다. 기본은 **꺼짐**입니다. "제작 설정 → 매일 자동 수집"에서 켜기, 시각(한국 시간 `HH:MM`, 기본 07:00), 작업 시간(5~30분, 기본 15분), 1회 비용 상한(10~1,000원, 기본 100원)을 정합니다. 설정 저장은 작업 시간을 열지 않고 `daily_collect_updated` 이벤트만 남깁니다.

- **하는 일:** 설정 시각부터 15분 안에 처음 도는 cron 실행이 `scheduled_daily_collect` 작업 시간을 열고(창 기록에 운영자 설정 사본 `operator_schedule`이 남음), RSS 수집과 한국어 카드 요약(`bootstrap.refresh`)만 한 뒤 그 창을 스스로 닫습니다(`closed_by: scheduled_daily_collect`). 결과는 `daily_collect_finished`(기사 수·새 기사 수·사용 비용·상태) 또는 `daily_collect_skipped`(이유) 이벤트와 `daily_collect_runs` 기록으로 남고 화면에 마지막 실행이 보입니다.
- **하지 않는 일:** 작업자 시작, 원고·제작·업로드, 기획 선택⓪·승인①②③, 발행. 그 시각에 운영자 작업 시간이 열려 있거나 종료가 확인되지 않았으면 그 창을 건드리지 않고 그날은 건너뜁니다. 작업자·감시·배포가 잠금을 쥐고 있어도 건너뜁니다. 하루 한 번만 돌며(같은 날 재실행 없음), 전용 잠금(`runtime/daily-collect.lock`)으로 동시 실행을 막습니다.
- **비용:** 이번 실행의 사용분(정산+예약)이 상한을 넘기 전에 요약을 멈추고 `stopped_cost_cap`으로 기록합니다. 다음 호출이 지금까지 가장 비싼 한 번만큼 든다고 보고 미리 멈추는 방식이라 실제 사용분은 상한 이하가 목표이며, 기존 총한도와 단가 유효기간 검사도 그대로 적용됩니다. EC2(Linux)에서는 창 마감 5초 전에 SIGALRM으로 수집을 끊습니다.
- **배포와의 관계:** 자동 수집 창이 열린 몇 분 동안은 배포 스크립트가 "작업 시간이 열려 있음"으로 멈춥니다. 수집이 끝나 창이 닫힌 뒤 다시 실행합니다.

EC2에는 앱 실행 계정(`ubuntu`)의 crontab에 한 줄을 등록해야 실제로 돕니다(`crontab -e`). 스크립트가 `OFFICE_ENV_FILE`의 키를 직접 읽으며 값은 출력하지 않습니다. 상태 폴더를 기본값과 다르게 쓰면 같은 줄에 `OFFICE_STATE_DIR=...`도 넣습니다.

```bash
*/15 * * * * cd "$HOME/ai_agent_office/apps/content-office/backend" && OFFICE_ENV_FILE=$HOME/office.env .venv/bin/python ../scripts/daily_collect.py >> $HOME/.local/state/heobrain-content-office/runtime/daily-collect.log 2>&1
```

cron은 15분마다 깨어나지만 꺼져 있거나 시각 밖이면 아무것도 하지 않고 한 줄만 로그에 남깁니다.

```bash
# API: GET /api/settings/daily-collect → {settings{enabled, time_kst, minutes, max_krw, updated_by, updated_at}, last_run, runs[최근 7], slot_minutes, source, limits}
# PUT /api/settings/daily-collect ({"enabled"?, "time_kst"?, "minutes"?, "max_krw"?}) → 같은 형태 · 잘못된 값은 409
```

### 기존 EC2에 검토한 커밋 배포하기

`scripts/deploy-ec2.sh`는 운영 중인 API·화면과 기존 의존성이 있는 Linux 환경용입니다. 처음 설치하거나 의존성을 갱신하는 도구가 아닙니다. 원격의 최신 브랜치를 자동 선택하지 않습니다. 먼저 변경을 검토하고 **승인한 40자리 커밋 SHA**를 지정합니다.

```bash
git fetch origin
reviewed_sha='검토하고 승인한 40자리 커밋 SHA로 바꾸세요'
OFFICE_ENV_FILE=~/office.env apps/content-office/scripts/deploy-ec2.sh "$reviewed_sha"
```

다음 조건이면 소스·기존 빌드·서비스를 바꾸기 전에 중단합니다. 추적 파일이 수정됐거나, 현재 HEAD가 대상 커밋의 조상이 아니거나, 의존성 선언/잠금 파일이 바뀌었거나, 기존 작업 시간이 끝나지 않았거나 확인되지 않은 경우입니다. 같은 Git 저장소의 다른 배포, 같은 상태 폴더의 작업자·감시 OS 잠금도 빼앗지 않습니다. 해당 오피스가 소유한 API·화면 두 서비스와 복구 가능한 기존 `.next/BUILD_ID`도 확인합니다.

검사는 detached Git worktree에서 진행합니다. 설치된 `.venv`와 `node_modules`를 참조하고, 키·운영 환경 파일을 전달하지 않은 임시 HOME·`OFFICE_STATE_DIR`로 백엔드 검사·화면 검사·3D 검사·타입 검사와 webpack 빌드를 수행합니다. 의존성 설치, 작업 시간 열기, 예산 초기화, 승인·결과 불명 상태의 변경은 하지 않습니다. 검사로 추적 소스가 바뀌어도 배포를 중단합니다.

검사가 끝나면 HEAD·작업 시간·소유 서비스와 업무 DB의 논리 해시를 다시 확인합니다. 이후에만 기존 시작/종료 스크립트로 소유 서비스를 멈추고, 지정 SHA까지 `git merge --ff-only`한 뒤 검증한 빌드를 교체합니다. 이전 빌드는 `frontend/.next.before-<배포 ID>`에, 기존 빌드 기록·검사 로그·검증 worktree·배포 판정은 설정된 상태 폴더의 `runtime/deployments/<배포 ID>/`에 남깁니다. 성공은 loopback API·화면 응답, 소유 프로세스와 업무 해시가 유지된 뒤 기록하며 실제 제작·게시 성공을 뜻하지 않습니다.

빌드 검사에 실패하면 운영 서비스는 유지합니다. 교체 후 시작·응답 검사에 실패한 경우에는 이번 배포가 소유한 서비스만 멈추고, HEAD가 이번 판본이며 추적 파일이 깨끗한지 확인한 뒤 **복구 예외로 `git checkout --detach <이전 SHA>`**를 사용합니다. 이전 `.next`와 빌드 기록을 복원해 같은 앱 경로에서 다시 시작합니다. `reset --hard`, 강제 checkout, 브랜치·커밋·업무 DB 복원은 사용하지 않습니다. 브랜치의 새 커밋은 남고 실제 실행 HEAD는 이전 SHA의 detached 상태임을 기록합니다. 도중 사용자 수정이나 다른 HEAD가 발견되면 덮지 않고 `manual_recovery_required`와 보존 경로를 남깁니다.

**복구 후에는 이전 SHA에 들어 있던 옛 `deploy-ec2.sh`를 다시 실행하지 마세요.** 안전한 실행기 자체도 `runtime/deployments/<배포 ID>/deploy_ec2.py`에 보존하며, 같은 폴더의 `deployment.json`에 원래 저장소·상태 경로와 다음 배포 명령 배열을 남깁니다. 운영자가 새 대상 SHA를 검토한 뒤 그 보존 실행기를 기존 가상환경 Python으로 실행하고 `--repo`에 원래 저장소의 절대 경로를 지정합니다. `OFFICE_STATE_DIR`도 기록된 원래 상태 경로를 유지합니다. 자동 복구가 실패했다면 이 명령을 무작정 재실행하지 말고 먼저 기록된 HEAD·사용자 수정·소유 프로세스를 확인합니다.

보존 worktree와 이전/실패 빌드는 자동 삭제하지 않으므로 디스크 여유를 확인해야 합니다. 현재 스크립트의 격리 검사는 임시 Git 저장소와 가짜 빌드·서비스·HTTP로 검증하며, 이 검사 통과를 실제 EC2 배포 성공으로 보고하지 않습니다.

```bash
apps/content-office/backend/.venv/bin/python -m unittest discover \
  -s apps/content-office/scripts/tests -p test_deploy_ec2.py -v
```

### 개발 팀 자동 배포 (검증 → 배포 → 확인)

- **① 검증은 서버 밖에서** 합니다. 모든 브랜치 푸시마다 GitHub Actions의 `verify`(`.github/workflows/verify.yml`)가 백엔드·배포 스크립트·화면 타입 검사·화면 테스트·3D 오피스 테스트·화면 빌드를 돌립니다. 검사 목록은 `deploy_ec2.py`의 격리 검사와 같습니다.
- **② 배포는 서버 감시기**가 합니다. cron이 10분마다 `scripts/auto_deploy.py`를 부르고, `origin/main`의 새 커밋이 `verify`를 통과했을 때만 `deploy-ec2.sh <SHA> --ci-verified-repo heotaewoong/ai_agent_office`를 낮은 우선순위(`nice`)로 실행합니다. 이 옵션은 배포 스크립트가 GitHub에 그 커밋의 `verify` 결과를 직접 확인한 경우에만 서버 안 테스트를 생략하고 빌드·상태 확인·자동 되돌리기는 그대로 합니다. 옵션 없이 부르면 기존처럼 전체 검사를 돌립니다.
- **③ 확인**은 기존 배포 스크립트의 상태 확인과 자동 되돌리기입니다. 빌드에서 실패하거나 되돌린 커밋은 다시 시도하지 않고 다음 커밋을 기다립니다. `manual_recovery_required`가 나오면 감시기가 스위치를 끄고 사람을 기다립니다. 의존성 목록이 바뀐 커밋은 배포하지 않고 `needs_dependencies`로 멈춥니다. 작업 시간이 열려 있거나 다른 배포가 잠금을 쥐면 다음 주기에 다시 봅니다.
- **스위치**는 3D 오피스 개발 팀 방의 "자동 배포 켜기/끄기" 또는 `POST /api/dev/auto-deploy {"enabled": true|false}`(운영자 세션 필요)입니다. 처음 설치 상태는 꺼짐입니다. 상태는 `GET /api/dev`, 기록은 상태 폴더의 `runtime/auto-deploy.json`과 `runtime/auto-deploy.log`에 있습니다. 콘텐츠 승인 ⓪①②③과는 별개입니다.

```bash
# 서버 cron (ubuntu 사용자). 스위치가 꺼져 있으면 상태만 기록하고 배포하지 않습니다.
*/10 * * * * cd "$HOME/ai_agent_office/apps/content-office" && OFFICE_ENV_FILE=$HOME/office.env backend/.venv/bin/python scripts/auto_deploy.py >> $HOME/.local/state/heobrain-content-office/runtime/auto-deploy.log 2>&1
```

### 주식 팀 (포트폴리오 점검 · 2026-11-03)

3D 오피스 5번 주식 팀 방은 서버 상태 폴더의 포트폴리오 파일을 읽어 사용자 원칙대로 점검합니다. 콘텐츠 승인 ⓪①②③과는 별개입니다.

- **데이터는 저장소에 넣지 않습니다.** 보유 종목은 `$OFFICE_STATE_DIR/stocks/`에만 둡니다(`holdings.json`, `targets.json`, 선택 `settings.json`·`history.json`). 형식은 주식 폴더 인계 문서 7-2의 대시보드 데이터와 같습니다. 이 저장소는 공개 저장소입니다.
- **가져오기:** `cd backend && .venv/bin/python -m office.stocks import <dashboard_*.json이 있는 폴더>`. 형식(유형 6개, 목표 합계 100%, 금액·수량)을 검사하고 그대로 복사합니다. 서버에 이미 쌓인 `history.json`은 덮어쓰지 않습니다.
- **화면에 보이는 것:** 유형 비중과 목표 차이(5%p 넘으면 사람 확인), 한 종목 쏠림(20% 기준, 레버리지 상품 표시), 이번 달 적립금 나누기(목표 비중대로·부족한 유형부터, 유형별 금액만), 52주 고점 대비 하락과 감내 범위(20~30%), 직전 거래일 움직임, 시장 한 줄(QQQ·VOO·SCHD·이더리움·비트코인·원달러), 데이터 한계. 3D 화면에는 비중·수익률(%)만 넣고 보유 평가금액(원)은 넣지 않습니다. 원화 상세는 `GET /api/stocks`에서만 돌려줍니다.
- **시세 확인:** 방의 "시세 새로 확인" 버튼 또는 `POST /api/stocks/refresh`(운영자 세션 필요, 202). 누를 때만 Yahoo Finance 공개 시세(한국 종목은 .KS→.KQ, 실패하면 네이버 증권)를 읽고 출처·기준일을 붙입니다. 자동 반복·유료 호출·매매·주문은 없습니다. `holdings.json`·`targets.json`은 고치지 않고 `quotes.json`과 오늘 날짜 `history.json` 행만 씁니다. 못 읽은 종목은 파일 값을 유지하고 "확인 못 함"으로 셉니다.
- 명령줄: `python -m office.stocks status`(화면 항목 출력), `python -m office.stocks refresh`(시세 한 번 확인).

시세 수집 성공과 최신 평가 가능 여부는 별개입니다. 주식 패널과 `GET /api/stocks`의 `data_quality`는 가격이 양수이고 통화가 맞으며, 출처·기준일·시간대가 있는 시각이 확인되는지 검사합니다. 기본 신뢰 범위는 조회 시각에서 7일 이내, 미래 시각 허용 오차는 2분입니다. 이는 대시보드 데이터 품질 정책이며 거래소 달력이나 매매 규칙이 아닙니다. 주말의 직전 종가는 범위 안에서 사용할 수 있고, 긴 휴장 때는 보수적으로 제외될 수 있습니다. `current`는 시세의 이 검사 통과를 뜻하며 보유 내역 갱신이나 체결가 확인을 뜻하지 않습니다.

`available_at`은 원본의 `refreshed_at` 수집 시각입니다. 가격과 환율 모두 이 시각의 시간대·미래 여부를 검사하고, 가격 시각이 수집 시각보다 2분 넘게 앞서면 검증 불가로 둡니다. 수집 시각이 없거나 잘못된 기존 캐시도 자동 보정하지 않고 파일 값과 경고로 남깁니다.

검증하지 못한 가격·환율은 현재 시세 계산에서 제외하고 보유 파일 값을 유지합니다. 일부만 확인되면 `partial`(혼합 기준 추정), 전부 확인하지 못하면 `invalid`(파일 기준 추정)이며 최신 평가액 미확인을 표시합니다. 합계·수익률·목표 비중 차이·월 적립 배분도 같은 추정 기준입니다. 상세에는 행별 제외 이유·출처·`as_of`·가격 시각과 수집 시각 `available_at`이 있습니다. 원본 보유·목표·시세 캐시·기존 이력은 평가와 GET 조회로 바뀌지 않습니다. 기존 환율 캐시에 통화 필드가 없다면 확인 불가로 두며, 사용자가 다음에 시세 버튼을 누를 때 새 통화 필드가 저장됩니다. 새 시세·이력 파일은 0600으로 쓰고 이력에도 계산 당시 품질을 기록합니다. 장기 확정봉 백테스트·수수료/배당을 포함한 성과 검증·주문·자동 반복은 포함하지 않습니다.

## 의존성과 설정

이 작업공간에는 Python 가상환경·Node 의존성과 FFmpeg가 준비됐습니다. 새 환경에 설치할 때는 Python3.12+, Node22+, FFmpeg/ffprobe, 한국어 TTF 폰트를 준비합니다. Windows 기본 음성 경로에는 PowerShell과 `Microsoft Heami Desktop` ko-KR 음성이 필요합니다.

```bash
cd apps/content-office
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-lock.txt
cd frontend
npm ci
npm run build
```

| 설정 | 의미 |
|---|---|
| `GEMINI_API_KEY` | 기존 Gemini 연결. 환경으로만 전달하며 UI·ZIP·저장소에 넣지 않습니다 |
| `OPENAI_API_KEY` | 배경 이미지 프로필 `openai-gpt-image`를 고른 경우에만 필요합니다. 실행하는 운영자가 자신의 키를 환경 파일에 넣으며, 영수증·UI·ZIP·저장소에 기록하지 않습니다 |
| `RUNWAYML_API_SECRET` | 생성 영상 프로필 `runway-*`를 고른 경우에만 필요합니다. 같은 규칙으로 환경으로만 전달합니다 |
| `PEXELS_API_KEY` | 무료 실사 영상 프로필 `pexels-stock`용 무료 키. 환경으로만 전달하며 영수증·이벤트·ZIP에 기록하지 않습니다 |
| `CODEX_HOME` · `CONTENT_OFFICE_CODEX_BIN` | 배경 이미지 프로필 `codex-subscription`용. 기본은 실행 계정의 `~/.codex`와 PATH의 `codex`입니다. 키가 아니라 ChatGPT 로그인을 쓰므로 환경 파일에 비밀값을 넣지 않습니다 |
| `YOUTUBE_CLIENT_ID` · `YOUTUBE_CLIENT_SECRET` · `YOUTUBE_<채널키>_REFRESH_TOKEN` | YouTube 비공개 업로드를 요청할 때만 필요한 채널 소유자의 OAuth 자격입니다. refresh token은 채널 키마다 따로 둡니다(`YOUTUBE_MAIN_KO_REFRESH_TOKEN`, `YOUTUBE_ENGLISH_REFRESH_TOKEN`). 예전 `YOUTUBE_REFRESH_TOKEN`은 `youtube_main_ko`로만 읽습니다. refresh token은 환경변수 대신 화면의 'YouTube 연결'로 받을 수도 있습니다(환경변수가 우선). 장부·이벤트·ZIP에 기록하지 않습니다 |
| `OFFICE_SECRETS_FILE` | 'YouTube 연결'로 받은 refresh token 파일. 기본 `~/.config/heobrain-content-office/youtube-tokens.json`. 상태 폴더(`OFFICE_STATE_DIR`)와 코드 저장소 안은 거부합니다. 0600으로 만들며 백업·복사 시 비밀값으로 다룹니다 |
| `OFFICE_STATE_DIR` | DB·자산·캐시 위치. 기본 `~/.local/state/heobrain-content-office` |
| `OFFICE_MODEL` | 새 장부의 명시적 모델 선택. 현재 실제 작성에 검증한 모델은 `gemini-3.5-flash-lite`이며 저장된 모델 설정이 우선합니다 |
| `CONTENT_OFFICE_FONT` | 한국어 TTF 경로. 이 환경은 Windows Malgun Gothic을 사용하며 폰트 파일을 배포하지 않습니다 |
| `OFFICE_LOCAL_VOICE` | 명시적인 설치 음성 이름. 기본 `Microsoft Heami Desktop`, rate0 |
| `OFFICE_ENV_FILE` | start-local에 필요한 본인 소유 환경 파일을 지정할 때만 사용합니다 |
| `OFFICE_PUBLIC_ORIGIN` | 외부 공개 시 브라우저가 여는 단일 HTTPS 주소(예: `https://office.example.com`). 앱에는 사용자 계정이 없으므로 모든 요청을 인증하는 리버스 프록시(nginx 기본 인증+TLS) 뒤에서만 설정합니다. 설정하면 세션 쿠키에 Secure가 붙습니다 |
| `OFFICE_LEAD_ALLOWED_ORIGINS` | 공개 리드 신청(`POST /api/public/leads`)만 추가로 받아들일 HTTPS 출처, 쉼표 구분(예: `https://www.heobrain.kr,https://heobrain.kr`). 경로·와일드카드·http는 시작 시 거부합니다. 운영자 경로에는 적용되지 않습니다 |

음성 프로필은 운영자가 명시적으로 선택합니다. 로컬 Heami와 실제 합성 자료에서 시험한 Gemini3.8 Flash TTS/Kore를 제공합니다. Gemini 경로도 원고 승인① 후 승인된3~7장면 대본에만 호출하며, 원고당1,000원 하위한도와 기존 총10,000원 한도를 함께 적용합니다. `openai-tts`(OpenAI `gpt-4o-mini-tts`, 음성 `marin`, 차분한 한국어 내레이션 지시)도 같은 규칙입니다: 원고 승인①과 현재 원고 버전, 실행 환경의 `OPENAI_API_KEY`(저장하지 않음), 작업 시간·단가 유효기간을 확인한 뒤 승인 장면 대본만 PCM 24kHz로 받아 모노 WAV로 저장하며, Gemini 음성과 합쳐 원고당 1,000원 하위한도를 적용합니다. 단가는 공식 가격표(https://developers.openai.com/api/docs/pricing, 2026-10-30 확인, 2026-11-06까지 유효) 기준 텍스트 입력 $0.60·오디오 출력 $12 / 100만 토큰입니다. 응답에 사용량이 없어 입력 UTF-8 바이트(토큰 상한)와 실제 음성 길이×가정 토큰율(초당 50, 공식 수치 아님)로 추정 정산하고 `provider_usage_estimate_pending_invoice`로 표시하므로 청구서 대사가 필요합니다. 4xx는 0원 정산, 네트워크 오류·5xx는 결과 불명으로 예약을 유지합니다. OpenAI 문서는 이 모델의 종료일을 2027-01-06으로 공지했습니다. 요청이 실패해도 다른 유료 음성으로 자동 전환하지 않습니다. 실제 음성/전사 비교는 아래 조사 폴더의 음성 품질 보고서에 있으며, 자동 전사 차이가 주관적 청취 품질 보증은 아닙니다.

```bash
cd "<저장소 경로>/apps/content-office/backend"
.venv/bin/python -m office.voice_selection status
# 선택 자체는 유료 호출을 하지 않습니다.
.venv/bin/python -m office.voice_selection set --profile gemini-kore
# EC2에서 OpenAI 음성을 쓰려면:
.venv/bin/python -m office.voice_selection set --profile openai-tts
# 로컬을 명시적으로 고르려면:
.venv/bin/python -m office.voice_selection set --profile windows-heami
```

배경 이미지 프로필도 같은 방식으로 운영자가 명시적으로 선택합니다. 기본값 `none`은 지금처럼 글자 카드만 그립니다. `openai-gpt-image`를 고르면 원고 승인① 후 영상·카드 출력의 장면마다 OpenAI `gpt-image-2.5-flare`(1024×1536, medium)로 배경 한 장을 받고, 제목·수치·단계 같은 한국어 글자는 그 위에 로컬 Pillow 레이어로 얹습니다. 생성 이미지에 글자를 맡기지 않습니다. 장당 200원을 예약하고 공식 사용량으로 정산하며, 업무당 2,000원 하위한도와 총 10,000원 한도를 함께 적용합니다. 키가 없거나 호출이 실패하면 해당 출력만 실패로 남기고 블로그 같은 독립 출력과 성공한 자산은 보존합니다. 다른 제공자로 자동 전환하지 않으며, 글자 카드로 돌아가려면 프로필을 `none`으로 바꾼 뒤 다시 제작을 요청합니다. 같은 장면의 완료 영수증이 있으면 재호출 없이 재사용합니다. 단가는 2026-10-28 공식 가격표 기준이고 2026-11-04까지 유효합니다.

```bash
cd "<저장소 경로>/apps/content-office/backend"
.venv/bin/python -m office.image_selection status
# 선택 자체는 유료 호출을 하지 않습니다. 키 존재 여부만 configured로 표시합니다.
.venv/bin/python -m office.image_selection set --profile openai-gpt-image
.venv/bin/python -m office.image_selection set --profile codex-subscription
.venv/bin/python -m office.image_selection set --profile none
```

`codex-subscription`은 API 키 대신 운영자의 Codex 구독(ChatGPT 로그인)으로 같은 장면 배경과 카드 이미지를 만듭니다. 이미지 한 장마다 `codex exec`를 읽기 전용 샌드박스·빈 임시 폴더에서 한 번 실행하고, Codex가 `$CODEX_HOME/generated_images/<실행 ID>/`에 저장한 PNG 한 장만 가져옵니다(가져온 뒤 Codex 쪽 사본은 지웁니다). 실행 환경에서 `OPENAI_API_KEY`·`CODEX_API_KEY`를 빼서 API 요금으로 넘어가지 않게 합니다. 추가 요금은 0원이라 비용 장부에 예약하지 않지만, 운영자의 Codex 사용 한도(개발 작업과 공유)에서 차감되므로 하루(한국 시간) 20장까지만 시도합니다. 실패·시간 초과(300초)도 1장으로 셉니다. 크기는 프롬프트로 요청하므로 실제 크기를 메타데이터의 `size`에 남깁니다. 실패하면 해당 출력만 실패로 남기고 OpenAI API로 자동 전환하지 않습니다. 앱을 실행하는 계정(EC2는 `ubuntu`)에 Codex CLI가 있고 그 계정으로 로그인해 두어야 `configured`가 참이 됩니다. 로그인 파일(`auth.json`)은 비밀번호처럼 다루며 앱은 존재 여부만 확인합니다.

```bash
# 앱 실행 계정에서 한 번만. 기기 코드가 나오면 운영자가 브라우저에서 승인합니다.
npm install -g @openai/codex
codex login --device-auth
codex login status
```

생성 영상 프로필은 세 번째 선택입니다. 기본값 `none`은 모든 장면을 정지 화면에 줌 효과로 만듭니다. `runway-gen4-turbo`(5초 25크레딧, 500원 예약) 또는 `runway-gen4.5`(5초 60크레딧, 1,200원 예약)를 고르면, 승인 원고의 장면 중 `"clip": "generated"`로 지정한 장면만 Runway image-to-video로 5초 720×1280 클립을 받습니다. 선택 사항인 `"motion"` 필드로 카메라 움직임을 지시할 수 있습니다. 입력 프레임은 그 장면의 생성 배경이므로 배경 이미지 프로필이 함께 켜져 있어야 하며, 없으면 유료 호출 전에 거부합니다. 글자는 투명한 로컬 레이어로 클립 위에 얹고 FFmpeg가 음성 길이만큼 반복·자릅니다. 한 업무의 장면 수와 하위한도는 아래 문단을 따릅니다. 작업이 제한 시간 안에 끝나지 않으면 결과 불명으로 남기고 영수증의 `task_id`로 나중에 대사합니다. 제공자 산출물 URL은 24~48시간 뒤 만료되므로 받은 파일을 상태 폴더에 보관합니다. 환경변수는 `RUNWAYML_API_SECRET`입니다.

2026-10-30 오후부터 Runway는 **모든 장면**이 기본입니다(사용자 지시: 제약 때문에 품질이 떨어지지 않게, 모델은 가장 싼 것 그대로). `"clip": "generated"`로 지정한 장면을 먼저, 나머지 장면을 순서대로 채워 영상당 최대 12장면(=쇼츠 최대 장면 수)까지 유료 클립으로 만듭니다. 가장 저렴한 `runway-grok-lite`(Grok Imagine 1.5 Lite, `ratio: auto_720p`, 3크레딧/초 + 시작 프레임 1크레딧)는 **장면 음성 길이만큼**(올림, 1~15초; Runway 검증 오류 응답으로 2026-10-30 확인) 클립을 요청하므로 클립이 반복되거나 끊기지 않습니다. 예: 8초 장면 = 25크레딧. Gen-4 계열은 5초 고정입니다. 운영자는 영상당 1~12개, 하루(한국 시간, 모든 업무 합계) 0~36개 한도를 정할 수 있습니다(기본 12개·15개). 업무당 하위한도는 5,000원(60초 쇼츠 상한 237크레딧 ≈ 4,740원 예약)입니다. 첫 유료 클립 전에 `GET /v1/organization`의 `creditBalance`를 확인해 잔액이 부족하거나 확인하지 못하면 호출하지 않습니다. 클립 캐시 키는 모델·첫 프레임 해시·프롬프트·비율·길이만 쓰므로, 장면이 같으면 원고를 다시 승인해도 다시 결제하지 않습니다. 화면의 제작 버튼은 유료 클립이 있으면 "유료: 영상 클립 5개(장면 길이에 맞춤) · 최대 …크레딧" 같은 상한 예상(제작 전에는 음성 길이를 모르므로 최대값)을 먼저 보여 주고 한 번 더 눌러야 시작하며, 서버도 확인 없는 유료 제작 요청(`confirm_paid_clips` 없음)과 확인 표시가 없는 작업자 작업을 거부합니다. 기본 프로필은 `none`이고 어떤 자동 경로도 바꾸지 않습니다.

```bash
.venv/bin/python -m office.video_selection status
.venv/bin/python -m office.video_selection set --profile runway-grok-lite
.venv/bin/python -m office.video_selection limits --per-video 1 --daily 3
```

#### Pexels 무료 실사 영상 (`pexels-stock`)

"PPT 그림 같다"는 피드백에 따라 실제 촬영 영상을 장면 배경으로 쓰는 무료 프로필입니다. 배경 이미지가 필요 없고 비용 예약도 없습니다.

1. https://www.pexels.com/api/ 에서 무료 계정으로 API 키를 받습니다(신청 사유에 내부 콘텐츠 제작 도구라고 적음).
2. 서버 환경 파일에 `PEXELS_API_KEY=...`를 넣고 앱을 다시 시작합니다. 키가 없으면 제작 설정 목록에 이 항목이 나오지 않습니다.
3. 제작 설정 → 생성 영상에서 "Pexels 무료 실사 영상"을 고릅니다.

동작: 장면마다 `GET https://api.pexels.com/videos/search?query=…&orientation=portrait&size=medium&per_page=15`(헤더 `Authorization: <키>`)로 검색해, 세로·가로 720px 이상 MP4 중 1080×1920을 우선 골라 60MB 한도·타임아웃으로 받고 MP4 머리말과 ffprobe로 영상인지 확인합니다. 검색어는 원고 장면의 `footage`(영어 2~4단어, 새 원고부터 모델이 작성) → 없으면 한국어 시각 지시의 흔한 사물 단어를 영어로 바꾼 작은 사전 → ASCII 자막 → `office desk laptop` 순입니다. 유료 모델로 검색어를 만들지 않습니다. 받은 파일은 검색어 해시로 상태 폴더 `stock-assets/`에 영수증(검색어·Pexels 영상 ID·페이지 URL·작가·라이선스 URL·SHA-256)과 함께 캐시하고, 업무당 새 다운로드는 최대 8개입니다. 검색·다운로드가 실패하면 그 장면만 정지 화면으로 만들고 `media.clip_issues`와 이벤트에 남깁니다(유료 대체 없음). FFmpeg가 음성 길이에 맞춰 자르거나 반복합니다.

라이선스(https://www.pexels.com/license/): 무료·상업 이용·편집 가능, 출처 표기는 필수는 아니지만 권장됩니다. 편집 없이 그대로 재판매하거나 다른 스톡 사이트에 재배포할 수 없고, 영상 속 인물·상표가 제품을 보증하는 것처럼 쓰면 안 됩니다. API 지침은 Pexels를 출처로 보여 주고 가능하면 작가를 표기하라고 하므로 `description.txt`와 YouTube 설명에 `영상 소스: Pexels (작가명) · https://www.pexels.com`을 넣고 `asset-rights.json`의 `external_visual_assets`에 영상별 기록을 남깁니다. 기본 한도는 시간당 200회·월 20,000회 요청입니다. 출고 전 영상 속 인물·상표·워터마크를 사람이 확인합니다.

#### 사진·영상 위 화면 구성

배경 사진(OpenAI/Codex)이나 영상이 있는 장면은 슬라이드 패널 대신 보도 영상형 레이어를 씁니다. 사진은 남색으로 덮지 않고 화면 전체에 보이며, 위·아래만 어둡게 그라데이션합니다. 장면 자막은 위쪽 1/3에 검은 외곽선이 있는 큰 흰 글씨로, 흐름·비교·숫자는 하단의 반투명 패널(rgba 8,12,24,170)로만 보입니다. 사진 장면은 글자를 고정한 채 사진만 7% 천천히 확대·축소(켄 번스)합니다. 배경 이미지 프롬프트는 2026-10-30부터 다큐멘터리 실사 사진 스타일이며(`PROMPT_VERSION=photoreal-documentary-v1`), 예전 일러스트 배경 캐시는 재사용하지 않습니다. 배경이 없는 장면은 기존 글자 카드 그대로입니다.

유료 모델을 사용할 수 없거나 단가 검증 기간이 지나면 보류합니다. 자동 유료 대체 호출은 없습니다. 외부 모델로 원본111문서·Windows 소스·자격 파일을 통째 전송하지 않습니다. 배경 이미지 프롬프트에는 승인된 장면의 자막과 시각 지시만 들어갑니다.

### 화면에서 설정하기

왼쪽 메뉴 "제작 설정"에서 음성·배경 이미지·생성 영상 프로필을 고르고, 서버 키의 연결 여부(값은 표시하지 않음)와 경고를 확인하고, 작업 시간을 열 수 있습니다. 같은 화면 아래 "채널" 표에서 채널 레지스트리(아래 절)를 봅니다. 작업 시간을 열면 Linux(EC2)에서는 작업자와 감시 프로세스도 함께 시작해 PID 장부에 기록하므로 `stop-local.sh`로 같이 멈춥니다. Windows는 기존처럼 `start-windows.ps1 -Worker -Watcher`를 씁니다. 사이드바의 남은 시간 표시를 누르면 이 화면으로 이동합니다. "제작·출고함"에서 영상을 고르면 아래에 YouTube 비공개 업로드 버튼과 업로드 기록·대사 버튼이 나옵니다.

제작 설정 목록에는 **지금 이 서버에서 실행할 수 있는 항목만** 보입니다(OpenAI 항목은 `OPENAI_API_KEY`, Gemini는 `GEMINI_API_KEY`, Windows Heami는 Windows에서만, Codex 구독은 앱 계정의 codex CLI와 로그인, Runway는 `RUNWAYML_API_SECRET`과 0보다 큰 크레딧 잔액(5분 캐시), Pexels는 `PEXELS_API_KEY`). 조건이 갖춰지면 자동으로 다시 보입니다. 서버도 실행할 수 없는 항목의 선택을 409로 거부합니다. 이미 저장된 선택이 실행할 수 없게 되면 경고 한 줄로 이름과 해결 방법을 보여 줍니다. 바꾼 설정은 다음 제작부터 적용되며, 이미 만든 영상은 작업실의 '현재 설정으로 다시 제작'으로 다시 만들 수 있습니다.

API: `GET`·`POST /api/settings/profiles` (`{"kind": "text|voice|image|clip", "profile": "..."}`, 응답의 `availability`), `POST /api/settings/clip-limits` (`{"max_clips_per_video": 1~12, "daily_paid_clips": 0~36}`), `GET /api/jobs/{id}/production-estimate`, `POST /api/jobs/{id}/produce` (`{"confirm_paid_clips": true}`는 유료 클립이 있을 때만), `POST /api/session/window` (`{"minutes": 1~360}`), `GET /api/channels`, `PUT /api/channels/{key}`.

### YouTube 비공개 업로드

출고 승인②를 받은 영상에 한해 운영자가 명시적으로 요청하면 채널 레지스트리에서 고른 YouTube 채널(기본 `youtube_main_ko`)에 `privacyStatus: private`로 올립니다. 작업 브리프의 언어와 채널 언어가 다르면 화면이 먼저 안내하고 서버도 요청 전에 거부합니다. 공개·예약 공개는 앱이 바꾸지 않으며 YouTube Studio에서 운영자가 결정합니다. 제목·태그는 승인 원고의 영상 계획, 설명은 제작물의 `description.txt`를 쓰고 합성 음성·생성 화면 고지를 덧붙입니다. 같은 영상(자산 해시·제작물 판본)은 한 번만 올리며, 결과 불명이면 자동 재전송 대신 대사(reconcile)로 세션을 이어 올리거나 외부 ID로 상태를 확인합니다. 업로드 결과의 공개 범위가 private가 아니면 `needs_review`로 표시합니다.

채널 소유자의 OAuth 자격은 `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`와 채널 키별 `YOUTUBE_<채널키>_REFRESH_TOKEN` 환경변수 또는 아래 웹 연결의 비밀 파일로 전달합니다. 업로드 응답의 `channelId`가 등록한 채널 ID와 다르면 `needs_review`(사유 `channel_mismatch`)로 남깁니다. 접근 토큰은 호출 동안만 메모리에 있고 장부·이벤트에 기록하지 않습니다. 2026-10-28 기준 YouTube Data API는 업로드 전용 일일 버킷(100회)과 기타 메서드 10,000단위를 따로 둡니다.

```bash
.venv/bin/python -m office.youtube_delivery status --job <job_id>
.venv/bin/python -m office.youtube_delivery deliver --job <job_id>
.venv/bin/python -m office.youtube_delivery reconcile --job <job_id> --delivery <delivery_id>
# API: GET /api/jobs/{id}/deliveries · POST /api/jobs/{id}/deliveries/youtube ({"channel_key": "youtube_main_ko"}) · POST /api/jobs/{id}/deliveries/{delivery_id}/reconcile
```

### YouTube 채널 연결 (OAuth 로그인)

refresh token을 환경 파일에 손으로 복사하는 대신, 채널 소유자가 "제작 설정 → 채널" 표의 **YouTube 연결** 버튼으로 Google에 로그인해 연결할 수 있습니다. 연결은 발행이 아닙니다. 승인⓪①②③, 출고 승인② 뒤 운영자 요청, `privacyStatus: private` 업로드 규칙은 그대로입니다.

1. Google Cloud 콘솔에서 프로젝트를 고르고 **API 및 서비스 → 라이브러리**에서 **YouTube Data API v3**를 사용 설정합니다.
2. **OAuth 동의 화면**을 만듭니다. 게시 상태가 '테스트'인 동안에는 채널 소유 Google 계정을 **테스트 사용자**로 추가해야 하고, Google 문서상 이 상태에서 받은 refresh token은 **7일 뒤 만료**됩니다(https://developers.google.com/identity/protocols/oauth2). 오래 쓰려면 앱을 '프로덕션'으로 게시하고 필요한 확인 절차를 따르세요.
3. **사용자 인증 정보 → OAuth 클라이언트 ID → 웹 애플리케이션**을 만들고 **승인된 리디렉션 URI**에 `OFFICE_PUBLIC_ORIGIN + /api/youtube/oauth/callback`(예: `https://office.example.com/api/youtube/oauth/callback`)을 정확히 넣습니다. 화면의 채널 표 위에도 서버가 계산한 값이 표시됩니다.
4. 서버 실행 환경 파일에 `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `OFFICE_PUBLIC_ORIGIN`(https)을 넣고, 필요하면 `OFFICE_SECRETS_FILE`로 토큰 파일 위치를 바꾼 뒤 API를 다시 시작합니다. 셋 중 하나라도 없으면 버튼이 이유와 함께 비활성화됩니다.
5. 채널 행의 **YouTube 연결**을 누르면 Google 동의 화면(`youtube.upload`·`youtube.readonly` 권한, `access_type=offline`, `prompt=consent select_account`)으로 이동합니다. 브랜드 계정 채널이면 계정 선택에서 그 채널을 고르고 두 권한을 모두 허용합니다.
6. 돌아오면 서버가 코드를 토큰으로 바꾸고 `channels.list?mine=true`로 채널 ID를 확인합니다. 이 키에 등록된 채널 ID와 다르거나 다른 YouTube 키에 이미 등록된 채널이면 아무것도 저장하지 않고 이유를 보여 줍니다. 맞으면 refresh token을 비밀 파일에 저장하고, 채널 ID가 비어 있던 키는 그 ID로 등록하며, 이벤트 `youtube_channel_connected`(채널 키·ID만)를 남깁니다.

토큰 파일은 상태 폴더 **밖**(기본 `~/.config/heobrain-content-office/youtube-tokens.json`, 0600)에만 있고 DB·이벤트·API 응답·화면·로그에는 들어가지 않습니다. 같은 채널 키에 환경변수 refresh token이 있으면 환경변수가 우선하며 화면에서는 연결 버튼 대신 "환경 파일 토큰"으로 표시합니다. **연결 해제**는 비밀 파일의 토큰만 지우고(이벤트 `youtube_channel_disconnected`) 등록 채널 ID와 환경 파일 토큰은 그대로 둡니다. Google 쪽 권한까지 없애려면 Google 계정의 "서드 파티 앱 및 서비스"에서 이 앱을 지우세요.

연결 요청의 `state`는 10분짜리 1회용 값이며 DB에는 해시만 남깁니다. Google에서 돌아오는 요청은 사이트 간 이동이라 `SameSite=Strict` 세션 쿠키가 오지 않으므로, CSRF 검증을 거친 시작 요청이 `/api/youtube/oauth` 경로 전용 `HttpOnly; Secure; SameSite=Lax` 쿠키로 같은 브라우저인지 묶습니다. 콜백은 Next.js의 `/api/*` 프록시와 nginx 기본 인증을 그대로 지나며, 결과는 `/?youtube=connected|error&reason=…&channel=…`로 돌려보내 첫 화면이 한 번 알린 뒤 주소창에서 지웁니다.

```bash
# API: GET /api/youtube/oauth/status → {client_configured, public_origin_configured, redirect_uri, secrets_location_ok, channels[{key, label, source: env|file|null, connected, file_stored, channel_id, connected_at}]}
# POST /api/youtube/oauth/start ({"channel_key"}) → {authorize_url, expires_in} · GET /api/youtube/oauth/callback?code&state → 303 /?youtube=…
# POST /api/youtube/oauth/disconnect ({"channel_key"}) → 위 channels 항목 하나
```

### 글 모델 (원고·검수·퀴즈·카드 문구)

제작 설정 → 제작 프로필 → "글 모델"에서 고른다. 선택은 무료이며 새 요청부터 적용된다. 실패해도 다른 제공자로 자동 전환하지 않는다.

| 프로필 | 제공자 | 키 | 단가(100만 토큰, 입력/출력) |
|---|---|---|---|
| `gpt-5.4-mini` | OpenAI | `OPENAI_API_KEY` | $0.75 / $4.50 |
| `gpt-5.5` | OpenAI | `OPENAI_API_KEY` | $5 / $30 |
| `gemini-3.8-flash` (기본) | Gemini | `GEMINI_API_KEY` | $0.75 / $3.75 |
| `gemini-3.5-flash-lite` | Gemini | `GEMINI_API_KEY` | $0.30 / $2.50 |

OpenAI는 Chat Completions + JSON schema 응답 형식, `reasoning_effort: low`로 호출한다. 4xx는 과금 없음으로 정산하고 5xx는 예약을 유지한다. CLI: `python -m office.text_selection status|set --profile gpt-5.4-mini`. 단가 출처: https://developers.openai.com/api/docs/pricing (2026-10-30 확인).

### 독자 브리프 프리셋

원고 생성·비평·평가·수정은 모두 같은 독자 브리프를 읽습니다. 프리셋은 `backend/office/briefs.py`에 있고 `GET /api/briefs`가 그대로 돌려줍니다. 기본값은 `ai-agent`이며, RSS에서 만든 작업과 브리프 없이 등록한 기획에는 기본 프리셋이 적용됩니다.

| 프리셋 | 축 | 이름 | 언어 |
|---|---|---|---|
| `ai-agent` (기본) | B · AI·자동화 | AI·에이전트 실무 | ko |
| `productivity-automation` | B · AI·자동화 | 생산성·업무 자동화 | ko |
| `exam-opic` | A · 시험·편입 | 오픽(OPIc) 등급 올리기 | ko |
| `exam-info-processing` | A · 시험·편입 | 정보처리기사 합격 | ko |
| `transfer-admission` | A · 시험·편입 | 대학 편입 준비 | ko |
| `learning-memory` · `learning-focus` · `learning-habit` · `learning-sleep-exercise` | C · 학습법과 뇌과학 | 공부법과 기억 · 집중력 · 습관과 동기 · 수면과 운동 | ko |
| `growth-mindset` · `growth-time` · `growth-career` | D · 자기계발 | 마인드셋 · 시간 관리 · 취업과 면접 | ko |
| `tips-life` · `tips-tools` | E · 일상생활 꿀팁 | 생활 정보 · 도구 추천 | ko |

축이 화면의 큰 분야이고 프리셋이 세부 항목입니다. 화면 표시 이름은 A 시험과 자격증, B AI 활용과 자동화입니다. `GET /api/briefs`의 `axes`는 분야 이름과 근거 안내 문구를 돌려줍니다. 이 문구는 안내용이며 승인이나 검증을 대신하지 않습니다. C·D·E 축 프리셋은 CTA 기본값이 비어 있고, 뉴스레터는 CTA가 비어 있으면 CTA 줄을 쓰지 않습니다.

"내 글이나 아이디어로 콘텐츠 만들기"의 **내 경험 중심** 체크는 주제 프리셋과 별개입니다. 켜면 고른 프리셋은 그대로 두고 말투(`tone`) 칸 끝에 원문 우선·경험 창작 금지 규칙(`EXPERIENCE_FIRST_TONE`)을 붙입니다. 새 저장 필드는 없습니다.

공개 원문 근거 검색(`public_evidence.py`)은 예전 공개 색인(MiniLM)에서 유사도 0.40 미만, 자료 창고(전용 모델)에서 0.38 미만인 문단을 후보로 내지 않습니다. 0.40은 2026-11-23 운영 색인에서 주제가 다른 기획의 최고 유사도가 0.32~0.38, 관련 문단이 0.47~0.60이었던 측정에 맞춘 값입니다. 0.38은 2026-11-24 골든셋 v3 연습 문제에서 정답 문단을 하나도 잃지 않는 가장 높은 값입니다(0.40이면 한 문항을 잃고, 0.38에서 주제 밖 질문의 95%는 후보가 없습니다). 후보가 없으면 화면은 "현재 공개 원문에서 관련 근거를 찾지 못했습니다"를 보여 주고, 1차 출처 없음 차단 규칙은 그대로입니다.

덮어쓸 수 있는 칸은 `reader`(독자)·`problem`(문제)·`outcome`(약속한 결과)·`cta`·`language`(ko/en)·`topic`·`prior_knowledge`·`tone`입니다. 빈 문자열은 프리셋 값을 그대로 씁니다. 화면에서는 "기획 직접 등록"의 독자 브리프 칸(프리셋 선택 + 독자·문제·약속한 결과·CTA·언어)과 작업실 상단의 "독자 브리프" 카드에서 바꿉니다. 작업의 브리프를 바꾸면 다음 원고 생성부터 적용되고, 이미 만든 원고를 고치지는 않습니다.

기획 카드의 **저장된 기획 읽기**를 펼치면 서버에 저장한 주제·독자·막힌 점·약속한 결과·문체·언어·CTA를 다시 확인할 수 있습니다. 쿠폰 조건처럼 긴 안내도 여기서 읽고 기획 선택⓪를 판단합니다. 펼치기는 읽기 동작이며 승인·제작 요청을 실행하지 않습니다. 기획에 브리프가 없거나 값이 비어 있으면 미기록으로 표시합니다.

### 승인② 뒤 채널별 배포 대기

출고 승인②가 성공하면 기존 작업 기록 안에 채널별 로컬 준비 스냅샷을 자동으로 남깁니다. 별도 큐나 운영 DB 표를 만들지 않습니다. 제작·출고함의 **채널별로 어디까지 준비됐나요?**에서 현재 원고·오퍼·승인·파일 해시·채널 언어를 다시 검사하며, 기록이 낡거나 자동 기록에 실패하면 현재 판본을 명시적으로 다시 기록할 수 있습니다. 이 목록의 준비 완료는 앱 안의 파일 준비이고 플랫폼 임시저장함에 올렸다는 뜻이 아닙니다. X는 사용자 요청으로 보류하며 Slack·Discord 연락처와 스토어는 외부 배포 대상으로 섞지 않습니다.

YouTube만 기존 private 업로드 전송기를 사용합니다. 채널 허용이 정확한 `true`여야 초기 요청·OAuth 이후·첫 전송·재개 전송이 통과하며, 허용이 꺼져도 기존 외부 ID 조회와 읽기 대사는 보존합니다. 자동 배포 대기 기록이 외부 업로드를 실행하지는 않습니다. 실제 전송은 연결한 소유 채널·현재②·파일·작업 시간 조건을 확인한 별도 요청입니다.

배포 대기 조회 `GET /api/jobs/{id}/staging`은 원고①·출고②·오퍼·선택 파일 SHA-256·채널 설정을 묶은 `stage_hash`를 반환합니다. `POST` 기록은 이 값을 `expected_hash`로 보내고 쓰기 트랜잭션에서 판본과 파일을 다시 확인합니다. 다른 판본은409, 토큰 누락·오형식은422로 거부합니다. 조회 실패·빈 응답·다른 작업의 응답은 기록 가능한 준비표로 사용하지 않습니다. YouTube 비공개 기록의 외부 ID·업로드 상태·영상 처리 상태를 따로 표시하며, 비공개 확인은 처리·재생 완료를 뜻하지 않습니다.

작업실의 미저장 브리프는 작업별로 보존하므로 다른 작업이나 출고함으로 이동했다가 돌아와도 입력과 편집 기준 판본이 유지됩니다. 같은 탭의 메모리 안에서 보존하며 새로고침·종료에는 이탈 경고만 제공합니다. 저장 중 추가한 입력은 늦은 완료 응답으로 지우지 않습니다. 이미 승인된 원고·파일과 다음 원고용 브리프 초안은 구분합니다.

브리프 저장은 `GET /api/jobs/{id}` 응답의 `brief_hash`를 필수 `expected_brief_hash`로 보냅니다. 기존 쓰기 트랜잭션 안에서 판본을 비교하며 다른 탭이 먼저 저장했으면409, 토큰 누락/형식 오류는422입니다. 편집 중 입력은 유지하고 "최신 브리프로 다시 불러오기"를 명시적으로 선택합니다. 서버와 화면을 함께 갱신해야 하며 토큰이 없는 이전 화면은 저장을 통과시키지 않습니다. DB 스키마·기존 승인①②는 바꾸지 않습니다.

```bash
# API: GET /api/briefs · POST /api/ideas (brief_preset, brief: {reader, problem, outcome, cta, language, ...})
# GET /api/jobs/{id} → brief_hash를 읽은 뒤 PUT /api/jobs/{id}/brief
# {"preset": "...", "overrides": {...}, "expected_brief_hash": "<화면에서 읽은 64자리 brief_hash>"}
```

### 문체 규칙

브랜드 보이스는 `backend/config/brand/voice.md`가 정본이고, 금지 표현은 같은 폴더의 `banned_claims.json`에 있습니다. 생성·비평·평가·수정 프롬프트가 같은 파일을 읽습니다. 모델 판단과 별도로 `office/editorial.py`의 결정적 문체 검사가 다음을 걸러 수정 루프로 보냅니다.

- 줄표(—, –)로 문장을 잇는 것
- "~라고 생각합니다" 반복
- 훈계 표현("포기하지 마세요", "노력하면 됩니다" 등)
- 과장 광고("무조건 합격", "3일 완성", "100% 합격", "뇌과학으로 입증" 등)
- 해요체 비율: 습니다체 문장이 해요체보다 많으면 지적

검사 결과는 원고 품질의 `deterministic_checks`에 사유와 함께 남고, 사람의 ① 원고 승인을 대신하지 않습니다.

### 채널 레지스트리

채널 목록은 `backend/office/channels.py`에 고정돼 있고, 운영자가 바꿀 수 있는 값(`external_account_id`·`publication_enabled`·`public_url`)만 설정 `channel_registry`에 저장합니다. 공개 주소는 오너가 준 값이며 주소 존재·소유권·발행 권한·실제 게시 성공은 각각 별개 상태입니다. `publication_enabled`는 기본 `false`입니다.

| 채널 키 | 플랫폼 | 언어 | 전달 |
|---|---|---|---|
| `youtube_main_ko` | YouTube 메인 | ko | 공식 API 비공개 업로드 |
| `youtube_english` | YouTube 영어 | en | 공식 API 비공개 업로드 |
| `instagram_main` · `instagram_english` | Instagram | ko · en | 수동 |
| `threads_main` · `x_main` · `linkedin_personal` | Threads · X · LinkedIn 개인 | ko | 수동 |
| `tistory_main` · `naver_blog_main` | 블로그 | ko | 수동(HTML/MD/TXT 묶음) |
| `slack_internal` · `discord_contact` | 내부 알림 | ko | 검토 알림만 |
| `store` | heobrain.kr | ko | 스토어 서버가 판정, 오피스는 가격을 바꾸지 않음 |

YouTube 자격은 공통 `YOUTUBE_CLIENT_ID`·`YOUTUBE_CLIENT_SECRET`와 채널 키별 `YOUTUBE_<KEY>_REFRESH_TOKEN`(예: `YOUTUBE_MAIN_KO_REFRESH_TOKEN`, `YOUTUBE_ENGLISH_REFRESH_TOKEN`)으로 전달합니다. 예전 `YOUTUBE_REFRESH_TOKEN`은 `youtube_main_ko`로만 읽습니다. 화면 "제작 설정 → 채널"에서는 공개 주소 링크, YouTube 채널 ID(`UC`로 시작하는 24자, 화면에서 형식 검사), 발행 허용, 토큰 연결 여부와 'YouTube 연결'·'연결 해제' 버튼만 보이고 토큰 값은 표시하거나 입력받지 않습니다. 업로드 패널은 YouTube 채널을 고르며 브리프 언어와 채널 언어가 다르면 보내기 전에 막고, 응답 `channelId`가 등록값과 다르면 업로드 기록을 `needs_review`로 둡니다. 업로드 기록에는 `channel_key`와 `locale`이 함께 남습니다.

```bash
# API: GET /api/channels · PUT /api/channels/{key} ({"external_account_id"?, "publication_enabled"?, "public_url"?})
```

### 퀴즈 JSON

① 원고 승인을 받은 원고에서 4지선다 5문항을 JSON으로 만듭니다. 문제만 만들고 풀기·채점은 스토어의 기존 퀴즈 도구가 합니다. 작업실의 "퀴즈 JSON" 카드에서 "퀴즈 생성"을 누르면 요청이 202로 수락되고, 작업자가 저장하면 화면이 4초마다 읽어 표시합니다(제작 시작 뒤에는 자동 생성). 문항마다 정답 번호·해설·근거 ID(`E1`)가 붙고, 결정적 검사 결과(`checks.passed`, `issues`)를 함께 보여줍니다. 만든 퀴즈의 `source_hash`가 현재 원고와 다르면 이전 버전 경고가 뜹니다. JSON은 복사·다운로드할 수 있고, 저장된 파일은 `GET /api/artifacts/{artifact_id}`입니다.

```bash
# API: POST /api/jobs/{id}/quiz → 202 {"task_id"} · GET /api/jobs/{id}/quiz → {"quiz": null | {version, generated_at, source_hash, questions[], checks, artifact_id}}
```

### 카드뉴스

같은 조건(① 승인 원고)에서 6~8장의 카드를 만듭니다. 작업실 "카드뉴스" 카드에서 생성·새로고침하며, 장마다 제목·본문·이미지(`artifact_id`)가 미리보기 격자로 보입니다. 글자 넘침·오탈자·장수 범위는 `checks.issues`로 돌아오고 6~8장이 아니면 장수 배지가 주황색입니다. 배경은 제작 설정의 배경 이미지 프로필을 따르고 한국어 글자는 로컬에서 얹습니다. 화면의 배경 이미지 체크를 유지하면 현재 프로필을 따르며, `none`이면 키가 있어도 글자 카드만 만듭니다. 체크를 끄면 배경을 만들지 않습니다. API의 생략/`null`도 프로필을 따르고 `false`는 끄기, 명시적 `true`는 기존 이미지 사용 허용(Codex 선택 시 구독, 그 외 OpenAI API)을 유지합니다. 글 모델의 카드 문구 작성은 배경 이미지 생성과 별개입니다.

```bash
# API: POST /api/jobs/{id}/cards → 202 {"task_id"} · GET /api/jobs/{id}/cards → {"cards": null | {version, generated_at, source_hash, slides[{index, title, body, artifact_id}], checks}}
```

### 시험 일정 · 시의성

프리셋별 공식 시험 일정(이름·날짜·종류·출처 URL·검증 여부)에서 다음 시험과 시의성 점수(0~1)를 계산합니다. 기획 은행의 각 기획에는 `next_exam`·`timeliness`가 붙어 "정보처리기사 필기 D-32" 배지와 시의성 막대로 보입니다. 날짜는 출처 URL로 직접 확인한 것만 `verified: true`입니다.

위 D-day·시의성 막대는 같은 최근 일정에 정확한 `verified: true`와 공개 HTTPS 출처가 있는 경우에만 표시합니다. 미확인·추정 일정은 주의 문구와 기록된 출처를 보여주며 확정 D-day나 일정 가산점으로 바꾸지 않습니다. 저장된 확인 표시는 오늘 공식 공고를 새로 읽었다는 뜻이 아닙니다. 특정 일정이 없는 기존 편집 기준값도 확인된 시험일 점수와 구분합니다.

```bash
# API: GET /api/calendar?preset=exam-opic → {preset, exams[{name, date, kind, source_url, verified}], next: null | {name, date, kind, days_left}, timeliness}
```

### 독자 질문

홈페이지·댓글·DM·이메일에서 받은 질문을 "기획·독자 질문 → 독자 질문"에서 기록합니다. 같은 질문은 `group_key`로 묶어 건수를 세고, 묶음의 "기획으로 보내기"에서 독자 브리프 프리셋과 제목을 골라 ⓪ 기획 은행에 넣습니다. 기획 선택은 여전히 사람이 합니다. 질문 본문에 이름·이메일 같은 개인정보를 적지 않습니다.

```bash
# API: POST /api/questions ({"source": "homepage|comment|dm|email|other", "text", "channel_key": null|키}) · GET /api/questions → {questions[], groups[{group_key, sample_text, count, question_ids}]} · POST /api/questions/{id}/idea ({"brief_preset": null|프리셋, "title": null|제목})
```

### 리드마그넷 동의 장부

무료 자료(예: 시험 D-30 복습 플래너)를 신청한 독자의 이메일과 동의 기록입니다. 개인정보 위치: 이메일 원문은 서버의 리드 장부에만 있고, API와 화면·내보내기에는 마스킹된 값(`email_masked`)만 나옵니다. 화면 "제작 설정 → 리드마그넷 동의 장부"에서 전체·동의 유지·철회·자료별·출처별 수를 보고, 오프라인으로 받은 신청을 수동 등록(이메일 형식만 화면에서 검사)하며, 동의 철회와 "전달 완료"(자료를 직접 보낸 뒤 표시)를 기록합니다. 철회는 되돌리지 않고, 다음 뉴스레터 회차의 수신자에서 빠집니다. 동의 문구와 버전은 독자가 본 그대로 저장합니다.

```bash
# API: POST /api/leads ({email, magnet_key, source, consent_version, consent_text}) · GET /api/leads · GET /api/leads/summary · POST /api/leads/{id}/withdraw · POST /api/leads/{id}/sent
```

출처(`source`)는 `homepage · youtube · instagram · threads · blog · newsletter · other`입니다.

### 공개 리드 신청 폼

독자가 `/lead?m=<자료 키>&src=<출처>`에서 이메일과 동의를 직접 남기면 위 동의 장부에 같은 방식(이메일은 `leads` 표에만, 나머지는 마스킹, 같은 이메일+자료는 한 건)으로 기록됩니다. **자료는 자동으로 보내지지 않습니다.** 완료 화면도 "운영자가 확인 후 이메일로 보내 드려요"라고만 안내합니다. 운영자 화면 "리드마그넷 동의 장부 → 공개 신청 링크"에서 출처별 링크와 heobrain.kr에 붙일 링크 버튼 HTML(iframe·스크립트 없음)을 복사합니다. 링크는 `OFFICE_PUBLIC_ORIGIN` 기준이며, 없으면 지금 화면 주소로 만들고 경고를 표시합니다.

화면은 마스킹된 이메일만 보여 주므로, 실제 발송 주소는 서버에서 운영자가 직접 확인합니다(예: `sqlite3 "$OFFICE_STATE_DIR/office.sqlite3" "SELECT email, magnet_key, created_at FROM leads WHERE json_extract(data,'$.delivery.state')='pending' AND json_extract(data,'$.consent.withdrawn_at') IS NULL"`). 결과를 저장소·채팅·공개 산출물에 붙이지 않습니다.

자료 카탈로그는 `backend/config/lead_magnets.json`입니다(`key, title, description, consent_version, consent_text, public`). **첫 자료 `exam-d30-planner`(시험 D-30 복습 플래너)의 설명과 동의 문구(`2026-10-30-draft1`: 목적 자료 발송과 관련 안내 · 항목 이메일 · 보유 철회 시까지 또는 1년 · 거부 권리)는 초안이며 오너가 확인해야 합니다.** 문구를 바꾸면 `consent_version`도 반드시 바꿉니다. 화면에 보인 버전과 서버의 현재 버전이 다르면 신청을 받지 않으므로, 옛 화면을 연 독자는 새로고침 안내를 받습니다. 이 동의는 광고성 뉴스레터 수신 동의가 아닙니다. 현재 뉴스레터 ③의 수신자 수는 동의가 살아 있는 모든 리드를 세므로, 공개 폼 신청자를 뉴스레터 수신자로 볼지는 오너가 결정해야 합니다.

```bash
# 공개(운영자 세션 없음) — api.py 미들웨어가 이 두 경로만 세션·CSRF 검사에서 뺍니다(public_leads.PUBLIC_ROUTES)
# GET  /api/public/magnets → 200 {magnets: [{key, title, description, consent_version, consent_text}]}  (public: true만, 건수 없음)
# POST /api/public/leads ({email, magnet_key, source, consent_version, consent_checked: true, hp: ""})
#   → 202 {"status": "received", "message": "신청을 받았어요. 자료는 운영자가 확인 후 이메일로 보내 드려요."}
#     (새 신청·이미 신청한 이메일·함정 칸(hp)에 값이 있는 요청 모두 같은 본문, 함정 칸이면 저장하지 않음)
#   → 403 허용되지 않은 Origin(없음 포함) · 413 본문 2KB 초과 · 422 동의 미체크·버전 불일치·없거나 비공개 자료·출처 오류·이메일 형식·추가 필드(consent_text 등)
#   → 429 같은 IP 시간당 5건·하루 20건 초과
# 운영자: GET /api/leads/public-form → {public_origin, magnets, sources}
```

보호 장치: Origin은 `OFFICE_PUBLIC_ORIGIN`, 로컬 화면 주소, `OFFICE_LEAD_ALLOWED_ORIGINS`만 허용합니다(이 추가 출처는 운영자 경로에 쓰이지 않습니다). 동의 문구는 서버 카탈로그 원문을 저장하고 클라이언트가 보낸 문구는 받지 않습니다. IP 한도는 같은 컴퓨터의 프록시(127.0.0.1)를 거친 요청에서만 `X-Forwarded-For`를 오른쪽부터 읽고, 세션 비밀키로 만든 HMAC 해시로만 `public_lead_hits` 표에 하루 동안 남깁니다(원본 IP는 저장하지 않음. 단, uvicorn·nginx 접근 로그에는 평소처럼 남습니다). 이벤트는 `lead_public_signup {magnet_key, source}`이며 이메일을 담지 않습니다.

nginx는 호스트 전체에 기본 인증이 걸려 있으므로, 공개 폼을 열려면 아래 네 위치만 인증을 끕니다. `/lead` 페이지가 실제로 불러오는 것은 `/_next/static/` 아래 JS·CSS뿐이며(파비콘은 `data:`로 막아 `/favicon.ico` 요청 없음), 이 정적 파일은 빌드된 화면 코드로 운영 데이터·이메일·키를 담지 않습니다. 다른 화면과 다른 `/api/*`(GET 포함)는 그대로 기본 인증 뒤에 있습니다. `X-Forwarded-For`는 `$remote_addr`로 덮어써야 독자가 위조한 값이 한도 계산에 섞이지 않습니다. `proxy_pass`는 기존 `location /`과 같은 화면 서버(기본 `127.0.0.1:3110`)를 가리킵니다.

```nginx
# server { ... auth_basic ...; location / { ... } } 블록 안에 추가
location = /lead {
    auth_basic off;
    proxy_pass http://127.0.0.1:3110;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location ^~ /_next/static/ {
    auth_basic off;
    proxy_pass http://127.0.0.1:3110;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location = /api/public/leads {
    auth_basic off;
    client_max_body_size 4k;
    proxy_pass http://127.0.0.1:3110;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location = /api/public/magnets {
    auth_basic off;
    proxy_pass http://127.0.0.1:3110;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### 뉴스레터 ③

현재 원고와 제작물에 맞는 **② 출고 승인 뒤** 회차를 만들 수 있습니다. ③은 회차 내용의 사람 검토 기록이며 발송이 아닙니다. 앱은 메일을 보내지 않습니다. 오너가 승인한 Markdown을 자기 메일러에서 직접 보낸 뒤에만 "발송 완료로 표시"합니다.

제작·출고함의 "뉴스레터 회차 · ③"에서 회차 키(`YYYY-MM-wN`)와 제목으로 초안을 만들거나, ② 뒤 자동으로 만들어진 초안을 읽습니다. GET의 `review_hash`는 회차 ID·내용 `hash`·저장된 `recipients_hash`를 묶습니다. 승인·반려 요청은 화면에서 읽은 `review_hash`를 `expected_hash`로 보내며, 재작성으로 내용/수신자 스냅샷이 달라졌으면 409로 거부합니다. 토큰 없는 옛 요청은 422로 막고, 판본을 읽지 못한 화면의 승인 버튼은 켜지지 않습니다.

③이 실시간 동의목록을 고정한다는 뜻은 아닙니다. 현재 동의는 rebuild·발송 표시 때 다시 계산합니다. 수신자만 바뀌면 기존 내용 승인은 유지하고, 내용이 바뀌면 다시 검토합니다. 회차에 이메일 원문을 넣지 않습니다. 실제 발송 기능·고객 수신 성공은 별도 범위입니다.

```text
POST /api/jobs/{id}/newsletter ({"issue_key", "subject"})
GET /api/newsletters
GET /api/newsletters/{id}/export (text/markdown)
POST /api/newsletters/{id}/review ({"decision": "approve|reject", "note", "expected_hash": "GET의 review_hash"})
POST /api/newsletters/{id}/rebuild
POST /api/newsletters/{id}/sent
```

### 오퍼 스냅샷

콘텐츠가 가리키는 상품(이름·가격·https URL·메모)을 작업에 기록합니다. 작업실의 "오퍼 스냅샷" 카드에서 저장·삭제하며 기록 시각과 행위자가 남습니다. 기록일 뿐이며 스토어의 가격·쿠폰·다운로드 권한은 바꾸지 않습니다.

```bash
# API: PUT /api/jobs/{id}/offer ({product, price_krw, url, note}) → job(offer{..., captured_at, actor}) · DELETE /api/jobs/{id}/offer → job
```

## 검사와 증거

```bash
cd apps/content-office/backend
.venv/bin/python -m pytest -q
# Windows 실제 한국어 음성·FFmpeg까지 포함하는 별도 합성 자료 검사:
OFFICE_REAL_MEDIA_E2E=1 .venv/bin/python -m pytest tests/test_e2e_workflow.py -q
```

```bash
cd apps/content-office/frontend
npm test
npm run typecheck
npm run test:ui
npm run build
```

Windows 실행기 회귀 검사는 PowerShell 5.1에서 임시 폴더와 유료 호출 없는 가짜 서비스만 사용합니다. `-NodePath`를 주면 기본 실행·작업자/감시 추가·선택 종료까지 검사하며, 생략하면 환경·인수·잠금·포트·경로 길이·프로세스 소유권을 검사합니다.

백엔드 테스트는 로케일에 의존하지 않도록 모든 텍스트 입출력에 UTF-8을 명시하므로 한국어 Windows(cp949)에서도 `PYTHONUTF8` 없이 통과합니다. FFmpeg/ffprobe가 없으면 영상 렌더링 테스트 7개가 이유와 함께 스킵되고, Windows 개발자 모드가 꺼져 있으면 symlink 테스트 3개가 스킵됩니다. 영상 경로까지 검증하려면 FFmpeg를 PATH에 두고 다시 실행합니다.

```powershell
.\scripts\tests\windows-launchers.test.ps1 -TestRoot $env:TEMP -PythonPath 'C:\Python312\python.exe' -NodePath '<네이티브 node.exe 절대 경로>'
```

검증 기록은 프로젝트 `research/content-office-2026-10-26/`에 있습니다. 실제 합성 자료의 브라우저→API→SQLite→음성/MP4→출고→ZIP→재시작 증거는 `e2e-report.md`, 원본 문서/참고 소스 범위는 `md-audit.md`, `research-md-audit.md`, `source-audit.md`에 있습니다. 검사는 실제 뉴스3편의 승인·제작·공개 완료를 대신하지 않습니다.

## 이번 경계

현재는 한 컴퓨터의 단일 운영자용입니다. 로컬 세션·Origin/CSRF·경로·파일 해시를 검사하지만, 원격 고객의 계정 인증·다중 사용자 자료 격리를 구현한 서비스는 아닙니다. YouTube private 전달·외부 ID·불명 결과 대사 코드는 있으며 실제 계정 성공은 별도 확인이 필요합니다. 일반 공개/예약 공개·다른 플랫폼, Hermes native runtime의 앱 연계, 기존 Windows 엔진 전체, 뉴스레터 발송, Marketplace 상품/쿠폰/주문 쓰기는 별도 범위입니다. 이 연결 없이도 선택·원고 검토·승인·제작·수동 전달을 사용할 수 있습니다.

판매 자료·타사 자산·폰트·음성의 실제 사용 조건은 출고 목적에 맞춰 검토합니다. 상품을 임의로 끼워 넣거나 가격·쿠폰·다운로드 권한을 AI가 바꾸지 않습니다. 현재 기능과 전체 장기 계획을 구분한 범위는 두 연결 문서에 기록했습니다.

v6 편집 통제실은 화면에서 끝까지 이어집니다. 기획에서 시작한 작업은 패키지(제목 3안·썸네일 3안·훅)를 확정하기 전에는 원고를 만들지 않고, 게이트에 걸리면 원고 품질을 blocked로 표시할 뿐 사람의 승인을 대신하지 않습니다. 기획 선택에는 https 출처 URL이 필요합니다. 포맷 분기·TTS 발음 사전은 아직 연결되지 않았습니다.

1. **기획·독자 질문 → 기획 은행**: "기획 직접 등록"에 제목·출처 URL(https)·조회수·수요·1차 출처 수·적합도를 넣으면 점수와 막힌 이유가 붙습니다. "이 기획으로 작업 만들기"가 ⓪ 기획 선택입니다.
2. **콘텐츠 작업실 → 패키지 카드**: 제목 3안·썸네일 3안·훅·로그라인·통할 이유를 넣고 확정합니다. 확정 전에는 "원고 생성 시작"이 눌리지 않습니다. 원고 승인 뒤 패키지를 바꾸면 원고가 이전 패키지로 작성됐다는 안내가 뜹니다.
3. **원고 생성 → 독립 검수 패널**: 품질·정책 게이트 결과(통과·경고·차단)와 사유가 보입니다. ① 원고 승인은 여기서 사람이 합니다.
4. **운영 기록 → 성과**: YouTube Studio "콘텐츠" 표 CSV를 채널·기간과 함께 올리면 스냅샷이 저장되고 교훈 후보가 생깁니다. 교훈은 "승인"을 눌러야만 기획 점수 가중치에 반영됩니다.

**오피스 월드**(메뉴 "오피스 월드")는 같은 앱이 `/world/`로 제공하는 3D 관제 공간입니다. 백엔드 `GET /api/space`가 방 5개(오늘의 뉴스·원고 작업실·제작 스튜디오·제작·출고함·운영 기록)와 동료·이벤트·흐름을 제목·상태·담당만으로 투영하고, 공간은 10초마다 다시 읽습니다. 앱에서 작업을 고르면 공간이 그 방으로 이동하고, 공간의 "오피스에서 열기"는 앱의 해당 화면으로 돌아옵니다. 공간의 버튼은 원고 생성·제작 시작 같은 요청만 앱에 보내며, 승인(⓪·①·②·③)은 앱 화면에서만 합니다. 투영에는 원문·근거·파일 경로가 들어가지 않습니다.

월드는 활성 탭에서만 폴링하며 요청과 JSON 읽기 전체에 요청당12초 제한을 둡니다. 첫 API와 예시 모두 실패해도 재조회할 수 있고, 중첩·오래된 응답은 최신 상태를 덮지 않습니다. 연결 실패 후에는 마지막 기록/예시를 구분하고 서버 실행 요청을 닫습니다. 실시간으로 복구하면 예시용 타이머가 섞이지 않습니다. 같은 내용의 폴링은 패널·동료 DOM을 유지하고, 실제 변경 시 같은 안전 식별자가 남은 경우에만 내부 초점을 복원합니다.

‘작업·결과’에서 읽는 목록은 `GET /api/jobs/summaries?limit=80`의 제한 메타데이터만 사용합니다. 서버에서 본문·근거·경로·행위자를 제외하며, 원본 작업 상세 조회는 유지합니다. 한국어 상태·다음 검토 안내와 원본 job ID로 해당 검토 화면에 연결합니다. 생성초안 기록이 없다는 것은 현재 원고가 없다는 뜻이 아닙니다. 구형 서버의404를 빈 목록이나 예시 성공으로 대체하지 않으므로 서버와 월드를 함께 갱신합니다.

무료 차량 시승은 ‘도시 탐험·차량 시승’을 펼쳐 사용합니다. 접기/펼치기는 차량 선택·관광 진행을 유지하고, 탑승 중에는 하차 버튼이 남습니다. 게임·크레딧·탐험은 업무 승인과 별개입니다. 앱의 월드 위에는 원고 작업실/출고함 버튼이 있어3D가 열리지 않는 경우에도 검토 화면으로 이동할 수 있습니다.

선택 작업의 실행 이력은 해당 작업으로 먼저 필터링한 최근100개를 표시합니다. 퀴즈/카드뉴스의 재요청 시도 집계는 화면 제한과 분리한 SQL COUNT를 쓰며, 같은 유형·작업·원고의 `unknown`이 남으면 명시 요청을409로 차단합니다. 자동 보조 요청은 해당 유형만 생략하여 다른 출력과 주 제작을 막지 않습니다. 결과 불명·비용 예약을 자동 해제하지 않습니다. 3D의 실행 상태는 이력100개 대신 종류별 실행 중 우선/그 외 최신의 제한 메타데이터를 읽고 결과 불명을 대기 상태로 숨기지 않습니다.

리드 동의 장부는 ‘제작 설정’에서 사용합니다. 홈페이지/YouTube/Instagram/Threads/기타 중 실제 신청 출처를 고르고, 독자가 본 동의 문구와 버전을 직접 적은 뒤 확인합니다. 기본값으로 동의 사실을 만들지 않습니다. 운영자 확인은 입력 실수 방지이며 법률 준수나 실제 동의의 독립 증명이 아닙니다. 등록·전달 완료 표시는 이메일을 보내지 않습니다.

### 독자 질문의 출처를 보완하고 기획 선택하기

독자 질문을 기획으로 바꾸면 같은 기획 카드의 **출처 확인·보완**에서 직접 확인한 공개 HTTPS 주소를 한 줄에 하나씩 저장합니다(최대10개). 기획 ID·질문 연결·독자 브리프는 보존합니다. 첫 주소를 기존 원문 수집 대상으로 쓰며 추가 주소는 참고 목록으로 저장합니다. URL 개수는 운영자의 확인 기록이며 독립 검증 수·서버의 본문 열람 완료를 뜻하지 않습니다. 출처를 저장해도 선택⓪나 원고 승인이 생기지 않습니다.

출처 수정과 기획 선택은 화면이 읽은 `edit_hash`를 서버 트랜잭션에서 비교합니다. `PUT /api/ideas/{id}/sources`와 `POST /api/ideas/{id}/select` 모두 `expected_hash`가 필요합니다. 토큰 누락/오형식은422, 다른 판본·이미 선택한 기획은409입니다. 같은 ID의 후보만 수정할 수 있고, 새 URL이 다른 기획과 충돌하면 자동 합치지 않습니다. 입력 중 다른 판본을 받으면 입력을 남기고 저장을 막습니다. 다시 불러오기는 입력을 버리는 명시적 행동입니다.

기획 출신 작업의 공개 본문 등록은 서버도 패키징 여부를 먼저 검사합니다. 제목·썸네일·후크가 없으면 원고·승인·이벤트·큐를 바꾸기 전에409로 거부합니다. UI의 이동 버튼은 해당 기획 카드로 초점을 옮깁니다. 연구 모델은 학습·편입·생산성 등 실제 원문의 주제를 따르며 개인 경험을 합격 보장으로 확대하지 않도록 지시합니다. 실제 모델 산출물 품질은 별도 검수 대상입니다.

설정 화면의 키 표시는 연결 여부 메타데이터이며 실제 인증/호출 성공이 아닙니다. 프로필 선택만으로 호출하지 않습니다. **① 전 원고·근거·비평·검수 글 API**와 **① 후 선택한 음성·이미지·영상 제작**의 비용을 구분합니다. 승인 자체는 유료 제작 시작 명령이 아닙니다.


## 본인이 수동으로 연결하는 Desktop OAuth 보조 도구

기존 Google Desktop client가 있고 EC2 Web client는 아직 없는 경우, Windows에서 `python -X utf8 -m office.youtube_oauth_desktop --client-file "<기존 Desktop JSON>" --output-env "<Git 밖 본인 전용 폴더의 새 env>" --channel-key youtube_main_ko`를 실행할 수 있습니다. 기본 대기는30분이며 자동으로 외부 브라우저를 열지 않습니다. 출력된127.0.0.1의 `/health` 준비 응답을 확인한 뒤 같은 PC의 일반 브라우저에서 `/start`를 수동으로 엽니다. 키·인증 URL·코드를 채팅이나 보고서에 붙이지 않습니다.

도구는 PKCE·일회용state·권한·대상 채널을 검증한 뒤 새 비공개 파일만 저장합니다. EC2 환경 병합·채널 전송 허용·승인·업로드는 자동으로 수행하지 않습니다. Desktop client를 기존 Web callback에 그대로 넣으면 redirect URI가 맞지 않습니다. 명시적인 installed client 표시가 있는 경우 Web 연결 준비 상태와 업로드용 토큰 재사용 상태를 구분합니다.

연결 후에는 저장한 refresh token으로 access token을 갱신해 반복 로그인을 줄입니다. Google OAuth 앱이 External/Testing 상태이고 YouTube 권한을 요청하면 refresh token은7일 뒤 만료될 수 있습니다. 운영 상태·권한 취소·만료·계정 정책을 별도로 확인해야 하며 영구 로그인은 보장하지 않습니다. 근거: https://developers.google.com/identity/protocols/oauth2 .


## 자료 전달 동의와 뉴스레터 수신 동의

공개 무료자료 신청은 `lead_magnet_delivery` 목적의 동의로만 기록합니다. 뉴스레터 회차는 명시적으로 `newsletter` 목적이 기록되고 철회하지 않은 이메일만 중복 없이 계산합니다. 목적 없는 과거 기록은 원문·전달 장부를 보존하며 뉴스레터 대상에서는 제외합니다. 동의 문구의 특정 단어로 목적을 자동 추정하지 않습니다. 운영자 수동 등록의 '뉴스레터 수신 동의를 별도로 확인했습니다'는 이미 받은 동의를 기록하는 확인이며 실제 독자의 동의를 대신하지 않습니다.

동의 목적·문구·버전이 바뀌면 기존③ 승인과 발송 표시를 재사용하지 못합니다. 새 회차를 만들거나 다시 구성한 뒤 사람이 새 판본을 검토해야 합니다. 무료자료 전달·뉴스레터 초안·수동 발송 완료 기록은 실제 자동 메일 발송과 구분합니다.

일일 수집의 `max_krw`는 이전 호출의 실비 예측으로 판단하지 않습니다. 제공자 호출 전 최대 예약액과 해당 회차의 정산·예약·결과 불명을 기존 SQLite 원자 트랜잭션 안에서 검사합니다. 전체 예산과 작업별 상한도 동시에 유지하며 다른 업무의 정산으로 회차 비용을 상쇄하지 않습니다. 실제 제공자 요금의 예약 초과는 숨기지 않고 후속 호출을 차단합니다. 이 구현이 cron 설치·일정 활성화·새 제작 시간 허가를 의미하지는 않습니다.


### 내 원고 입력과 승인 뒤 자동 제작·전달

`/plans`의 **내 글이나 아이디어로 콘텐츠 만들기**에서 공개 티스토리 URL을 가져오거나 직접 원고를 입력한다. 가져온 사진·표·코드를 확인하고 자료 사용 권한을 확인한 뒤 작업실로 이동한다. 저장만으로 AI 호출·승인·외부 전송을 실행하지 않는다. 짧은 주제만 있다면 같은 화면의 독자 질문·기획 직접 등록을 사용한다. 가져오기 지원 범위는 HTTPS 티스토리 블로그이며 로그인 글·다른 스킨은 직접 붙여 넣는다.

작업실에서 독자·기획·원고 검수를 마친 뒤 **이 원고 승인·자동 제작**을 누르면 승인①와 같은 판본의 제작 요청이 한 트랜잭션으로 저장된다. 작업 시간이 열려 있어야 하며 기존 프로필·작업별/전체 비용 상한을 사용한다. 선택한 블로그·쇼츠·6~8장 카드뉴스를 만든다. 정상 카드가 있으면 SHA를 확인해 재사용하고, 텍스트 검사가 실패한 카드 계획에는 새 유료 배경 이미지를 생성하지 않는다. 중복 이미지·검사 실패 카드는 정식 카드 제작물에 넣지 않는다. 일부 출력 실패는 다른 정상 출력과 구분한다.

출고 확인에서는 연결된 YouTube 채널의 **비공개 업로드**를 함께 선택할 수 있다. 승인②와 대상/판본에 고정된 전송 요청을 저장한다. Google 연결 구성·본인 OAuth·채널 전송 허용·원고 언어·영상/음성/자막 검토가 필요하다. 계정·원고·승인이 바뀌면 대기 중 요청을 보내지 않으며 자동 재시도하지 않는다. 완료 여부는 실제 전송 기록의 외부 ID·private 응답으로 판단한다. 오피스 내 채널 준비 기록은 Tistory/Instagram 등 외부 플랫폼의 임시저장을 의미하지 않는다. 이들 플랫폼의 인증된 브라우저 저장 경로는 아직 구현하지 않았다.

편집자가 별도로 만든 개정 파일은 미승인 초안의 `assets`로 연결해 오피스에서 검토할 수 있다. 승인된 원고·제작물은 대체하지 않는다. 채택하려면 초안을 편집기로 불러와 저장하고 검수·승인을 다시 진행한다.


## Codex 구독으로 제작하기

글 모델의 **Codex 구독 · 글·검수**는 앱 실행 계정에서 ChatGPT로 로그인한 공식 Codex CLI를 사용합니다. 원고·비평·평가·국어 검수·퀴즈·카드 문구의 기존 Provider 경로에 연결되며 API 키로 자동 전환하지 않습니다. 작업 시간·현재 원고·사람 승인·결과 JSON 검사는 유지합니다. 0원 비용 행은 추가 API 과금이 없다는 뜻이며 구독료·구독 사용 한도는 별개입니다. 응답 불명은 0원 예약이어도 대사 전 중복 호출을 막습니다.

| 항목 | 구독 선택 | 실제 역할 |
|---|---|---|
| 글 | 지원 | 공식 `codex exec --output-schema`로 생성·검수 |
| 배경·카드 이미지 | 기존 지원 | 내장 이미지 생성, 구독 한도 사용·앱의 하루20장 상한 |
| 음성 | 직접 연결 미지원 | Codex는 대본 작성. 실제 WAV 합성은 Windows 로컬 또는 별도 TTS API |
| 생성 영상 | 직접 연결 미지원 | 일반 이미지 줌·자막 MP4는 기존 FFmpeg, 새 장면 생성은 별도 제공자 |

설정은 구독 한도/API 과금/추가 과금 없음/미지원으로 구분하며 미지원 선택은 비활성화합니다. PC와EC2 로그인은 별개입니다. 서버의 CLI 설치·ChatGPT 로그인을 확인해야 실제 자동 생성이 가능합니다. 알려진 사용자 설치 경로도 탐색하고, Node 형제 실행 경로를 자식 프로세스에 전달하여 서비스 PATH 누락으로 CLI가 보이지 않는 문제를 처리합니다. 운영 프로필을 자동으로 바꾸거나 승인·작업 시간을 대신 열지 않습니다.

공식 출처: [CLI 자동화](https://learn.chatgpt.com/docs/non-interactive-mode), [구독 인증](https://learn.chatgpt.com/docs/auth), [이미지 생성](https://learn.chatgpt.com/docs/image-generation), [Speech API](https://developers.openai.com/api/docs/guides/text-to-speech). 구독 음성/영상의 무제한 자동화를 제공한다고 주장하지 않습니다.


## 콘텐츠 품질·학습 개선 기록

작업실과 제작·출고함에서 같은 작업의 품질·설명 장면·학습·경험·채널 성과를 확인합니다.

- 원고/파일 판본에 묶인 다섯 항목의 사람 품질 평가와 반려 사유. 평가 기록은 승인①②③을 바꾸지 않습니다. 대표 사례20개는 개발14/최종 확인6의 **평가 전 시나리오**입니다. 실제 좋은 예시/평가 결과를 채워야 합니다.
- 승인 원고 대본의 비교·순서·수치 구조와 근거/읽는 시간 점검. 추정 시간은 실제 음성 길이·사람 청취를 대신하지 않습니다. 기존 미디어 렌더러를 유지합니다.
- 현재 검사 통과 퀴즈의 근거별 개념 후보와 스토어 검토용 JSON 계약. 수동 익명 관측은 같은 키로 중복 기록되지 않으며, 오답을 미선택 기획 후보로 연결할 수 있습니다. 스토어 자동 동기화/복습 발송은 실행하지 않습니다.
- 직접 확인·사용 허용한 관련 경험만 다음 생성 모델에 최대3개 참고 데이터로 전달합니다. 사용 중지는 이후 생성에 적용하며 기존 원고를 지우지 않습니다. 기존 개인 자료를 자동 수집하지 않습니다.
- 실제 채널의 조회·저장·퀴즈 완료·자료 수령·무료 주문·유료 주문/매출을 수동 기록하고 CSV로 내려받습니다. 수동 값은 플랫폼 영수증·결제 대사가 아닙니다. 겹치는 관측을 합산하지 않습니다.
- 기존 미승인 편집 검토본은 제작·출고함에서도 볼 수 있습니다. 등록된 원본 사진은 해시 확인 파일 경로로 미리 보여 주며, 현재 제작 manifest·원고·승인을 대체하지 않습니다.

운영 기록은 기존 SQLite settings의 `improvement:` 키 공간을 사용합니다. 조회/앱 시작은 새 테이블·예산·작업·승인을 만들지 않습니다. 쓰기는 기존 세션/출처/CSRF 검사와 판본 확인을 거칩니다. 각 분류의 최근500개를 조회합니다. 원고·제작물·문항이 바뀌면 기존 입력을 자동으로 새 판본에 재연결하지 않습니다.


## 콘텐츠 개선과 버전 보관

작업실과 제작·출고함의 **이전 버전과 새 개선본 → 버전 보관함 열기**에서 원고·제작 결과·별도 개선 검토본을 확인합니다. 현재 원고·현재 제작물과 가장 최근 개선 검토본을 구분하며, 두 원고 전체를 나란히 비교하고 추가/누락 줄 수(빈 줄 제외, 이동 의미 분석 아님)를 확인할 수 있습니다. 휴대폰에서는 비교 본문을 위아래로 배치합니다.

새 원고 저장과 재제작은 기존 원고 이력·검토본을 지우지 않습니다. 제작 manifest는 작업 갱신 트랜잭션에서 보관하며, 실제 새 렌더링은 매번 고유 경로를 사용합니다. 전체 결과를 캐시에서 재사용하면 기존 파일·제작 hash를 유지합니다. `GET /api/jobs/{id}/history`는 읽기 전용이며, 보관 파일도 경로·SHA를 검증한 인증 경로로 내려받습니다. 승인을 새로 만들거나 과거 승인을 현재 판본에 적용하지 않습니다.

이전 원고를 다시 쓰려면 내용을 현재 편집기에 새 버전으로 저장하고 재검수·승인①을 받습니다. 이 기능 도입 전에 이미 덮어써졌거나 삭제된 결과 파일의 자동 복구는 제공하지 않습니다. 디스크에 출처가 불명확한 파일을 찾아 자동으로 승인/보관 목록에 끼워 넣지 않습니다.


## 뉴스 확장과 게시 대상별 트렌드 조사

오늘의 뉴스의 **게시할 곳에 맞춰 소식과 트렌드 조사**에서 대상·주제·지역·공개 YouTube 채널을 정합니다. 선택을 저장하면 `discover` 작업이 자동 대기열에 들어가고, 운영자가 확인한 작업 시간에 기존 worker가 실행합니다. 시간이 종료돼 있으면 새 창을 만들지 않고 기다립니다. 설정 저장은 원고·출고·게시 승인이 아니며 기존 원고/버전/승인/비용 상한을 바꾸지 않습니다.

기존 공식 피드·교육부 공지에 OpenAI/Google Developers YouTube 공개 피드, HN 공식 API(상위24게시물 제한), Google 뉴스 RSS, Google Trends 지역별 급상승 RSS를 추가했습니다. YouTube/HN은 기본 수집원이며 Google 뉴스·급상승 검색은 선택한 게시 대상에 필요한 조합으로 조회합니다. 여러 게시 대상을 선택하면 중복 조회를 합칩니다. 채널별 추천은 출처 종류·주제 일치·날짜의 규칙으로 계산하고, 누적 조회/커뮤니티 점수/근사 검색량을 각각 구분합니다. 한 번의 관찰로 증가율·시장 전체 순위·흥행 확률을 만들지 않습니다. 최신 후보 첫 화면에서도 출처를 순환 배치해 한 논문 피드가 다른 출처를 가리지 않게 합니다.

`GET /api/discovery`는 읽기 전용입니다. `PUT /api/discovery`는 `expected_hash`로 충돌을 검사해 조사 조건과 대기 요청만 저장합니다. 같은 조건의 결과는15분 재사용합니다. `POST /api/discovery/refresh`도 대기열 요청일 뿐 작업 시간이나 worker를 새로 열지 않습니다. 조사 실행은 공개 메타데이터만 수집하며 모델 호출/이미지/음성/원고 생성이 없습니다. 기존 RSS 새로 수집·매일 수집의 한국어 요약은 기존 비용 장부/상한을 그대로 따릅니다.

출처 조회 실패와 조회 성공 후 주제 일치0건은 다르게 표시합니다. YouTube 영상 전사·시청, HN 댓글 전체 분석, Google Trends 알파 시계열 API, ViewStats/vling/블랙키위/NAVER API HUB, 각 SNS 내부 인기 순위/계정성과 API는 자동 연결돼 있지 않습니다. 앱에 미연동 상태를 표시하며 계약·권한·비용 확인 없이 유료 제공자나 비공개 API로 우회하지 않습니다. 공식 참고: https://github.com/HackerNews/API , https://developers.google.com/search/apis/trends , https://developers.naver.com/notice/article/32530 . 새 패키지 의존성은 없으며, 기능 제거 시 새 조사 패널/API 등록/worker `discover` 분기와 추가 출처를 함께 제거하고 기존 원고·DB는 유지합니다.

## 콘텐츠 제작 API 전용 모드

`office.content_api_mode.activate(store, text_model="gpt-5.4-mini", actor="명시 승인한 운영자")`는 운영자가 요청한 전환에만 사용합니다. 기존 서버의 API 키를 확인하고, 실행 작업·제작 대기·응답 대기 중인 비용 예약을 검사한 뒤 모델·이미지·음성을 한 트랜잭션에서 API 경로로 선택합니다. 모델이 고정되지 않은 대기 뉴스 새로고침은 보존합니다. 종료된 작업 시간보다 이전에 남은 예약은 확인한 ID를 `preserve_dormant_cost_ids`에 명시한 경우에만 그대로 보존하며 전환할 수 있습니다. 예약을 해제하거나 재호출하지 않습니다. 기존 OpenAI 음성 선택 기록은 보존합니다. 선택 자체는 모델을 호출하지 않습니다.

활성화된 `content_api_only` 모드에서는 Codex 구독 글/이미지와 Windows 로컬 음성을 새로 선택할 수 없고, 구독 provider를 직접 호출해도 차단합니다. 종료한 경로는 설정에서 제외하고, 키 연결이 없는 API는 선택지와 실행 불가 이유를 표시합니다. 이미 제작한 구독 결과·원고·과거 승인·비용·불명 예약·API 키/개발용 Codex 로그인은 삭제하지 않습니다. Gemini/Runway/Pexels 등 기존 API 선택은 유지하며 실패 시 다른 API/구독으로 자동 대체하지 않습니다. FFmpeg/로컬 글자 조판은 AI 모델 호출이 아니라 파일 조립이므로 그대로 사용합니다.

기존 검증 단가와 작업/일일/전체 예산 상한은 유지합니다. 작업 결과 불명·응답 누락·상한 초과는 자동 초기화/무한 재호출하지 않습니다. API 전환은 이미지·음성·글의 종량 비용이 발생하는 새 요청부터 적용하며, 기존 제작 파일의 provider 표시는 역사적 실제 경로를 유지합니다.

## 기존 편집 영상의 정식 검토 인계

EC2에 보관한 완성 영상은 재렌더 없이 원문·SRT·표지·설명과 함께 검증해 가져옵니다. prepare는 파일 해시·자막 전체 문장/시간·코덱을 검사하고 새 원고 검토 버전만 저장합니다. quality는 external_review_required이며 모델 검수 통과가 아닙니다. 사람은 원문·음성·자막·권리·미확정 혜택 표현을 확인한 뒤 별도 화면에서 원고①를 승인합니다. 승인 뒤 원본 바이트 복사/전체decode를 완료한 파일만 imported_edited_media 제작물로 기록합니다. 표지 선택·출고②·비공개 전송은 기존 별도 검사와 승인을 그대로 거칩니다. API/화면 오류 때 자동 재시도하지 않습니다.

새 API는 /api/jobs/{job_id}/external-media/prepare 와 /adopt이며 현재 source_hash에 묶입니다. CSRF·원문/자산 변조·원고 변경 검사를 유지합니다. 일반 미검수 원고는 이 경로로 승인할 수 없습니다. 제거할 때는 external_media 모듈/API/검토 패널과 Store의 명시적 외부검토 분기를 함께 제거하고 이전 원고·승인·manifest·원본 파일은 보존합니다. 새 의존성/새 모델 호출·로컬영상 다운로드는 없습니다.


### 영상 목적지 선택 · 2026-10-31

콘텐츠 작업실의 영상 항목은 ‘세로 영상 · 멀티플랫폼’이며 YouTube Shorts·Instagram Reels를 한 개 또는 둘 다 선택할 수 있다. 선택 저장 API는 무료이며 작업을 큐에 넣지 않는다. 목적지는 원고 판본 해시에 포함되고 변경 시 이전 원고①·출고②·정식manifest가 무효화된다. 원문과 영상 바이트·과거 기록은 보존한다. 미저장 본문/진행 작업에서는 변경을 막는다.

기존 목적지 미기록 작업은 YouTube Shorts로 해석한다. 새 원고 생성에도 선택을 보존한다. 명시적으로 선택한 새 제작에는 video-platforms.json을 남기고, Reels 선택 시 instagram-reels-caption.txt를 만든다. 같은 세로 MP4 마스터를 재사용하며 별도 영상 렌더가 아니다. 음성 CTA·자막 위치·표지와 실제 플랫폼 수용 여부는 별도 검토한다.

제작·출고함의 목적지 요약과 채널별 준비 상태가 선택을 반영한다. Reels의 영상+캡션은 blog 출력 없이 video 승인②로 준비할 수 있고, 제작 당시 대상 채널 스냅샷과 현재 설정을 대조한다. YouTube 미선택 시 서버/PC공통 전송 게이트가 거절한다. 채널 선택은 공개/업로드 권한 부여가 아니다. Instagram 외부 임시저장/게시 API는 미연결이며, X 보류·언어 구분·기존 사람 승인 규칙은 유지한다.


### 3D 오피스 배경음악 (명시적 재생)

기존 Babylon.js 장면은 유지하며 네이티브 HTMLAudioElement로 배경음악을 재생합니다. 추가 패키지는 없습니다. 매 방문 기본 꺼짐, 상단 **음악 켜기**, 환경의 음량 조절, 탭 숨김/페이지 종료 시 정지를 제공합니다. 자동 재개·소셜 인증·제작 승인·비용 장부는 변경하지 않습니다.

음원은 공개 Git에 포함하지 않습니다. 운영 상태 폴더의 `world-media/titan.mp3`만 허용하며 SHA-256 `fb921a09cc6181228b14945c7a6b90b50a83f4f38a37644a383bf7c70ea83729`와 크기/경로를 검증합니다. `/api/world/music/status`와 `/api/world/music/audio`는 기존 인증 경계를 유지하는 읽기 전용 경로입니다. 누락·변조 시 사용 불가로 표시하며 다른 파일이나 제공자로 대체하지 않습니다.

음원: [Titan — Scott Buckley](https://www.scottbuckley.com.au/library/titan/), [공식 사용 조건](https://www.scottbuckley.com.au/library/using-this-music/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 표기: 'Titan' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au. 오피스에서는 원곡을 반복 재생하고 음량을 조절합니다. 영상 발췌·페이드·음량 조정은 별도 영상 제작 기록에 남깁니다. 공개 영상 승인 시에는 설명에도 출처를 표기해야 합니다.

검사: `node --test sites/office-world/tests/music.test.mjs`, 백엔드 `python -m pytest -q tests/test_api_world_music.py`. 제거는 버튼/오디오/모듈 import와 API register를 함께 되돌립니다. 음원 원본과 기존 영상은 임의 삭제하지 않습니다.

## 뉴스 점수 정렬 · 2026-11-01

오늘의 뉴스에서 ‘점수 높은 순’과 ‘점수 낮은 순’을 선택합니다. 처음에는 높은 순으로 표시합니다. 분류를 바꿔도 현재 정렬과 선택한 기사 ID를 유지하며, URL의 `sort=score-desc|score-asc`로 정렬을 복원합니다. 동점은 기존 순서를 유지하고 유효하지 않은 점수는 마지막에 둡니다. 원본 기사·편집 점수·조사 추천 순위·승인·API 비용을 변경하지 않는 화면 정렬입니다.

## 뉴스 작업 열기·원고 자동 요청 · 2026-11-01

같은 뉴스의 작업은 기존 ID를 다시 열며, 뉴스에서 진입하면 검색 조건을 해제하고 현재 작업을 목록 맨 위에 표시합니다. 생성 응답을 목록에 즉시 반영한 뒤 같은 ID의 작업실로 이동합니다. 기존 원고와 승인·파일을 새 작업처럼 덮어쓰지 않습니다.

‘원고 자동 생성·검수’를 선택해 콘텐츠 작업을 만들면, 명시적으로 열린 원고 제작 시간 안에서 최초 원고의 생성·비평·평가를 한 번만 요청합니다. 시간이 닫혔거나 수집 전용 예약이면 작업은 열고 작업 시간 필요 상태를 반환합니다. ‘원고 생성 시작’의 실행 확인에서 기존 예산과 모델을 확인하고 작업 시간을 열어 원고를 요청할 수 있습니다. 원고 승인①은 사람이 하며, 기존 승인·자동 제작 흐름을 사용합니다. 출고 승인②와 외부 실제 저장은 별도입니다.

현재 소셜 인증은 `owner_pc` 모드에서 본인 PC의 암호화 저장소를 쓰며 서버는 연결 상태만 받습니다. YouTube 비공개 전송과 다른 플랫폼의 로컬 파일 준비/실제 웹 임시저장을 구분합니다. 로그인만 등록하면 모든 플랫폼의 네이티브 임시저장 API가 연결되는 기능은 아닙니다.

### 원문 주제와 현재 검수 판본 보호

내 원고 등록은 주제·독자를 직접 선택합니다. 이전 클라이언트가 선택 없이 등록해도 AI 실무 기획을 붙이지 않고 원문 제목을 주제로 삼는 `source-faithful` 기획을 사용합니다. 직접 기획 등록도 같은 중립 기본값을 쓰며, 뉴스의 기존 기본값은 유지합니다. 같은 원문 작업에 다른 기획이 이미 있으면 자동 교체하지 않고 작업실에서 확인하도록 알립니다.

검수 결과 저장 시 시작 시점의 브리프 해시를 대조합니다. 편집 원고의 모델 검수 입력에서는 과거 외부 편집본의 채널 문구를 현재 본문과 섞지 않습니다. 원래 보관본과 파일 해시는 보존하며, 실제 영상·이미지 검수 완료로 취급하지 않습니다. 비평은 선택한 독자·주제의 목표를 따르며 모든 글에 AI 자동화 사례를 요구하지 않습니다. 원고①·출고②와 기존 예산 상한은 그대로입니다.

## 규칙 검사는 경고, 막는 것은 무결성만 · 2026-11-02

면접 시연 전 운영자 지시("규칙 때문에 오류가 나지 않게, 뉴스 하나 클릭하면 끝까지")로 바꾼 정책입니다. 사람 승인 ①②는 그대로 사람이 누릅니다.

- 원고 기계 검사: 막는 것은 무결성 두 가지뿐입니다(검토 가능한 HTTPS 원출처 없음, 등록한 원문 해시 변경). 분량·소제목·근거 ID 연결·장면 수·문체·국어 규칙은 `deterministic_checks()['warnings']`로 화면에 보입니다. 모델 검수(비평·평가·국어)의 지적도 `quality.advisories`로 남고 승인을 막지 않습니다. 수정(refine)은 지적이 있으면 그대로 최대 2회 돕니다.
- 생성·수정 지시에 코드가 읽는 형식을 숫자로 적습니다(1,350~1,650자, `## ` 소제목 3~5개, `[E1]` 근거 표기). 모델이 쓴 `(E1, E2)`는 같은 ID일 때만 `[E1][E2]`로 통일합니다.
- 게이트: 숫자 대조·대본 유사도·금지 표현은 경고입니다. 실존 인물 AI 페르소나의 금융·법률·건강 발언만 차단합니다.
- 카드뉴스: 장 수 6~8장 아님, 빈 카드, 최소 글자 크기에서도 넘침만 차단합니다. 글자 수·중복·표기·국어 규칙은 경고입니다.
- 뉴스 후보: 수집할 때 사이트별로 원문을 한 번 열어 보고(`office/source_access.py`), 구글 뉴스 중계·유튜브·자동 열기 거부(예: openai.com 403)는 목록에서 숨기고 작업 생성 전에 거절합니다. 네트워크 오류는 판정하지 않습니다. 원문을 못 연 원고 작업은 비용이 없으므로 '결과 불명'이 아니라 일반 실패(`DefiniteFailure`)로 남아 다시 시도할 수 있습니다.
- 뉴스 화면에서 원고 자동 생성을 켠 채 작업 시간이 닫혀 있으면 버튼이 "작업 시간 120분 열고 작업 만들기"로 바뀌어 한 번에 진행합니다.
- 출고 승인②: 썸네일을 따로 고르지 않았으면 추천(없으면 첫) 후보를 같은 승인에서 확정하고 `recommended_default_confirmed_at_release`로 기록합니다. 영상·음성·자막 검토 확인은 여전히 사람이 체크합니다.
- 요금 단가는 2026-11-02 공식 페이지에서 다시 확인했고(변동 없음) 유효기간을 2026-12-01로 늘렸습니다. 운영 전체 예산 상한은 운영자 권한 위임으로 30,000원까지 허용합니다(`runtime.BUDGET_CEILING_KRW`).

검증: 백엔드 `tests/test_loose_rules.py`, `tests/test_source_access.py`, 프론트 `tests/navigation-news.test.ts`. EC2 분리 시험 환경(별도 코드·상태 폴더·포트)에서 실제 모델로 뉴스 클릭→원고→승인①→블로그·영상·카드 제작→승인②를 완주했습니다.


## 고화질 편집 검토 영상 · 2026-11-02

고화질 가로판을 검토용 파일로 연결할 때 MP4는 정식 가져오기와 공통으로 160,000,000바이트까지 지원합니다. 32MiB를 넘는 MP4는 기존 가져오기 검사로 H.264/AAC·180초 이하·4096픽셀 이하를 확인합니다. 이미지와 문서는 파일당32MiB·기본 묶음64MiB를 유지하고, 큰 MP4가 포함된 묶음만192MiB까지 허용합니다. 원고 해시·파일 해시·경로와 기존 읽기 인증을 유지하며, 파일 종류의 판정은 표시 이름을 기준으로 합니다.

편집 검토본 추가는 원고 승인①·출고 승인②나 기존 제작물 변경이 아닙니다. 큰 파일을 공식 제작물로 채택하려면 기존 사람 검토·승인 흐름을 그대로 거칩니다. 업로드·공개·로그인 설정을 자동 변경하지 않습니다. 이전 크기로 되돌릴 때는 이 변경 커밋을 되돌리고 기존 원본/검토 파일은 보존합니다. 설치·새 의존성은 없습니다.

## 한국어 보수적 윤문 · 2026-11-02

한국어 원고의 기존 국어 검토와 수정 단계에 `humanizer-ko`의 편집 규칙을 보수적으로 적용합니다. 주술·조사 호응, 번역투와 과도한 명사화를 다루되 저자의 격식·비유·의미 있는 Markdown 강조를 유지합니다. 이미 자연스러운 문장은 유지하며 숫자·근거·인용·주장·한계를 임의로 고치지 않습니다.

이 변경은 앞으로 명시적으로 생성/검토하는 한국어 원고에만 적용합니다. 기존 원고를 자동 재작성하거나 승인①②를 변경하지 않습니다. 원문 보존 모드의 본문은 서버에서 그대로 유지하며, 영어 브리프에는 새 정책을 넣지 않습니다. 별도 모델 호출 단계나 의존성은 추가하지 않습니다. 새 응답의 `quality.korean.writing_policy`에서 적용 정책을 확인할 수 있습니다.

출처: [IsaacEryn/humanizer-ko](https://github.com/IsaacEryn/humanizer-ko/tree/b1562c26315b8d264d7830cd98d280e4d92333ea), MIT. 전체 플러그인 설치가 아니라 `office/writing_style.py`의 앱 전용 규칙 적응본입니다. [라이선스](backend/office/WRITING_STYLE_LICENSE.txt)를 보존합니다. 실제 한국어 원고 10개를 같은 모델에서 비교한 표본 선택이며, 사람 평가나 모든 장르의 우열을 입증하지 않습니다. 원문과 비교 원고는 공개 저장소에 포함하지 않습니다. 되돌릴 때는 이 변경 커밋을 되돌리며, 저장된 원고·승인은 그대로 둡니다.

## 만들기 → 완성본 승인② → 채널 전달 · 2026-11-02

일반 작업실은 만들 글·영상·카드·PDF만 선택한다. 새 원고 승인① 요청에는 초안 전달 계정을 지정하지 않으며 기존 저장 원고·제작 선택·허용 정책·승인·대기 장부를 마이그레이션하거나 재작성하지 않는다. 제작비 확인과 현재 판본 검사는 그대로 유지한다.

제작·출고함은 완성본 상태와 승인 범위를 요약하고, 일부만 승인할 때 ‘승인할 항목 바꾸기’를 펼친다. 완료 표시는 승인②와 다르며 실패 출력은 승인하지 못한다. 이 확인 화면에서 새 YouTube 전송 계정을 지정하지 않는다. 계정 복수 선택과 개별 명시적 비공개·임시저장 요청은 다음 ‘채널 전달’에 모은다. 현재 파일/출력/계정/언어·작업창/중복·불명 결과 검사는 기존 서버 경로 그대로다.

이전 원고 승인에서 사용자가 명시한 초안 정책과 이미 대기 중인 요청은 보존한다. 기존 정책에 따른 자동 준비는 계속될 수 있으므로 새 UI에서 새 계정을 고르지 않는 것과 기존 정책을 해제하는 것을 혼동하지 않는다. 그 기록은 채널 전달의 ‘기존 전달 요청·저장 결과’에서 확인한다.

기존 Reels 전용 판본은 YouTube 계정 체크만으로 승인 범위를 확대하지 않는다. 해당 작업에만 채널 전달의 ‘이전 영상 목적지 수정 · 재승인 필요’ 호환 경로를 제공한다. 사용자가 명시적으로 저장하면 기존 영상 목적지 변경 API와 재승인 절차를 따른다. 원고·파일을 자동 변경하거나 새 승인·전송을 만들지 않는다. 기존 API 호출자는 호환성을 유지한다.

검증: discovery.spec.ts의 만들기 PC/모바일 계약, delivery-multi.spec.ts의 부분 승인·전송 분리·이전 Reels 복구 경로, 기존 owner_drafts 정책/대기 보존 회귀. 실제 운영 배포·GUI 검수 상태는 해당 배포 영수증으로 별도 확인한다. Instagram 외부 native draft와 웹 글 실행기의 영상 첨부·YouTube 표지 자동 전송 미지원은 이 UI 정리로 바뀌지 않는다.


### 멀티플랫폼 임시저장 결과의 위치 검증 · 2026-11-02

웹 실행기는 저장 후보를 만든 뒤 재열기 화면의 계정·본문을 확인하고, 실제 관찰한 `location.href`를 영수증에 보냅니다. 사무실 작업 ID로 `/draft/od_...` 주소를 만들지 않습니다. 서버는 웹 성공 영수증의 HTTPS·대상 플랫폼/블로그 호스트·포트·인증정보 부재를 검사하고, 합성 사무실 ID·다른 사이트·다른 티스토리 블로그 주소를 거절합니다. Threads의 `.net`/`.com` 이동은 허용합니다. YouTube의 별도 비공개 재조회 경로는 유지합니다.

주소는 재열기 확인 화면의 위치이며 플랫폼 고유 초안 ID나 영구 딥링크를 항상 뜻하지 않습니다. 주소만으로 실제 저장을 증명하지 않으며, PC 실행기의 계정·본문 재열기 관찰과 기존 승인/파일/claim 검사를 함께 사용합니다. 기존 저장 기록을 소급 취소하지 않습니다. 실제 플랫폼 UI·로그인·네이티브 초안 지원은 별도 E2E 확인이 필요하며, Instagram은 현재 실행기에서 미구현입니다. 공개 발행과 사람 승인 대행은 추가하지 않습니다.

개발본 확장 버전은0.1.3입니다. 설치·갱신은 이번 코드 수정만으로 수행되지 않습니다. 기존 버전에 묶인 웹 어댑터 검증 표시는 새 버전에서 자동 사용하지 않고 실제 계정·저장·재열기 검증을 다시 요구합니다.


## 원고 판본 변경 뒤 웹 임시저장 다시 요청 · 2026-11-03

현재 원고의 완성본 승인② 후 채널 전달에서 계정·파일을 확인하고 명시적으로 웹 임시저장을 요청할 수 있습니다. 이전 원고에 묶인 전달 선택이 남아 있더라도 현재 승인/파일/계정 검사를 통과한 **이번 한 계정**만 새 판본의 전달 정책으로 등록합니다. 예전 정책은 감사 이벤트에 보존하고, 이전 대기·처리 중·결과 불명·완료 영수증은 변경하거나 새 판본으로 옮겨 실행하지 않습니다. 같은 현재 판본의 재요청은 기존 기록을 재사용합니다. 사람 승인①②·원고·제작 파일·예산을 변경하지 않습니다.

이 요청은 실제 저장 완료가 아닙니다. 유효 작업 시간·소유자 PC 실행기·각 플랫폼 계정 확인과 저장·재열기 영수증이 필요합니다. Instagram native draft 미지원은 그대로이며 공개·예약 발행으로 대체하지 않습니다. YouTube는 별도의 비공개 전송 경로를 사용합니다. 관련 회귀는 test_release_draft_request.py의 과거 판본/계정/HTTP/이전 장부 보존 검사입니다. 새 의존성·DB스키마·자동 전송 정책은 추가하지 않았습니다.


## 뉴스 본문 확보와 주제 검수

첨부형 공지에서 제목·파일명·게시일은 기사 본문으로 취급하지 않습니다. 현재 교육부의 `synapTextWrap` 구조는 같은 출처의 명시적 HWPX 첨부를 읽고 문서 URL·SHA를 근거에 연결합니다. 읽기 실패·지원하지 않는 첨부는 모델 호출 전에 보류하며 메뉴 글로 대체하지 않습니다. 다운로드와 XML/ZIP 해제에는 출처·용량·섹션 제한이 있습니다. 다른 형식 전체를 지원한다는 뜻은 아닙니다.

연구는 `source_sufficient/source_reason`, 뉴스 비평·평가는 `content_checks.source_sufficient/topic_matches/reason`을 반환합니다. 뉴스 본문 부족·주제 이탈·판정 누락은 수정 한도 이후에도 차단합니다. 문체·분량 점수 의견과 이 차단은 구분합니다. 수험·공식 공지는 발표 내용·대상·조건·조치를 설명하며 일반 AI 업무 사례를 강요하지 않습니다.

옛 제목·파일명 근거는 새 본문으로 수집·재검수해야 합니다. 재검수와 재시도는 갱신한 근거를 사용하고, 새 기사 근거만 확보됐다는 이유로 기존 잘못된 원고를 승인하지 않습니다. 기존 원고·사람 승인·제작물을 자동 교체하거나 유료 재생성하지 않습니다.


### 산출물 보관함

`/publish`는 영상·카드뉴스·썸네일을 종류·제목·용량으로 찾아 미리 보는 보관함입니다. 작업별 승인 화면은 `/publish?mode=jobs` 또는 `/publish?job=<ID>`로 유지합니다. 최대 100개를 선택해 휴지통 이동·복원하고, 휴지통에서 별도 확인 후 영구삭제합니다. 원고·승인·이력 DB 행은 삭제하지 않습니다.

- 입력·참조 원본, 등록된 편집 자산, 현재 출고 파일과 진행·전송·비용 확인 중인 작업은 정리에서 보호합니다. 배포 보관본과 runtime은 대상이 아닙니다. 카드 이미지는 같은 폴더의 묶음으로 처리합니다.
- 휴지통은 파일을 보존하는 상태 기록이며, 기존 파일 조회·외부 자산 재사용은 차단됩니다. 복원은 생성·발송을 시작하지 않습니다. 영구삭제만 실제 파일을 제거하며, 공유 하드링크의 마지막 연결만 확보 용량에 계산합니다. EBS 할당 용량의 요금은 자동으로 줄지 않습니다.
- 확인 정보는 5분간 유효하며 파일 식별 정보·사용 상태가 바뀌면 차단합니다. 동일 요청 ID의 응답을 재사용하고, 부분 삭제 실패는 확인 필요 상태로 기록합니다. 결과가 불명확하면 새 요청을 보내지 말고 목록을 확인합니다.
- API: `GET /api/library`, `POST /api/library/quote`, `POST /api/library/change`. 기존 운영자 세션·CSRF 보호를 사용하고 상태는 기존 settings/events에 저장합니다. 새 패키지·DB 스키마 변경은 없습니다.

## 외부 조사 — 2026-11-24

기획 카드마다 "이 주제는 외부 조사가 필요한가"를 기준으로 알려 주고, 누르면 무료 공개 출처에서 근거 후보를 찾는다. 찾은 것은 후보일 뿐이고, 운영자가 고른 것만 자료 창고에 들어가 근거로 켜진다. 유료 호출은 한글 주제를 영어 검색어로 바꿀 때 한 번뿐이다.

**자동 보충 조사와 자료 창고 판정 — 2026-11-25** 기획을 열면 화면이 자동 조사를 한 번 부른다(`POST /api/source-library/research`에 `auto: true`와 기획 ID). 서버는 자료 창고를 먼저 보고 1등 후보의 유사도로 판정을 붙인다: 0.62 이상 **맞음**, 0.48 미만이거나 후보 없음 **틀림**, 그 사이 **애매**. 기준은 골든셋 v4 Dev 50문항을 운영 창고에 돌려 정했다(정답 문서가 창고에 없는 27문항 중 0.62를 넘은 것 0개, 있는 23문항 중 0.48 미만 1개. 하한을 넘은 후보 수는 두 집단이 갈리지 않아 쓰지 않는다). 맞음이면 밖으로 찾지 않고(발표·공고 글 W2는 창고에 있어도 최신 원문을 확인), 애매와 틀림이면 무료 공개 출처와 Tavily 1회를 대신 돈다. 틀림인데 사실 근거 후보가 하나도 없으면 "근거 부족, 보류"를 알린다. 내 경험(W4)과 범위 밖(W5)은 판정도 조사도 하지 않고, 창고를 못 봤으면 예전 기준(주장 종류)을 따른다. Tavily 자동 호출은 기획마다 한 번, 하루(한국 시간) 30회, 월 900회까지이고 넘으면 버튼으로만 부른다. 같은 기획(제목, 요약, 고른 유형과 분야가 같을 때)은 `research_auto` 표에 저장한 결과를 돌려준다. 사람이 누른 "다시 찾기"와 Tavily 버튼은 예전과 같고 판정만 같이 보여 준다.

**판정 채점** 기획 선택⓪ 위에 "자료 창고 판정이 맞았나요?" 칸이 생긴다. 사람이 **맞음, 틀림, 연습** 중 하나를 고르고, 기획을 선택할 때 `PUT /api/source-library/research/labels/{기획 ID}`로 저장한다. 미리 골라 둔 값은 제안이다('맞음' 판정인데 조사 후보를 창고에 넣었거나, '애매·틀림' 판정인데 넣지 않았으면 틀림). 연습은 채점에서 빠진다. 판정별 맞음과 틀림 수는 `GET /api/source-library/research/labels`로 본다. 조사 기록(`research_clicks`)에는 판정, 자동 여부, 1등 유사도가 같이 남는다. 이 기록과 답은 승인⓪①②③을 만들거나 대신하지 않는다. 구현: `office/research_auto.py`, `office/research_choices.py`, 검사: `tests/test_research_auto.py`.

**기준 (`office/external_research.py`의 `research_plan`)** 분야보다 주제가 하는 주장의 종류를 먼저 본다.

| 주장 종류 | 조사 칸 | 찾는 곳 |
|---|---|---|
| 연구·효과 (뇌, 기억, 효과, 연구) | 사실 근거 필수 | PubMed, OpenAlex |
| 최신 정보 (버전, 가격, 출시, 비교, 차이) | 사실 근거 필수 | 공식 출처 RSS, GitHub |
| 일정·기준 (일정, 접수, 합격 기준) | 사실 근거 필수 | 공식 출처 RSS |
| 수치 (30%, 2배) | 사실 근거 필수 | 분야 기본 출처 |
| 방법·사례 (방법, 루틴, 후기) | 사례·참고 권장 | 등록한 크리에이터 RSS |

주장 종류가 안 잡히면 분야 기본값을 쓴다. 학습법과 뇌과학은 논문 필수, AI 활용과 시험은 공식 출처 권장, 자기계발과 일상 꿀팁은 사례만 권장이다. '내 경험 중심' 글은 조사하지 않고, 수치나 연구 주장이 보이면 경고만 한다. 자료 창고에 서로 다른 출처의 사실 근거가 2곳 이상 맞으면 사실 조사는 건너뛴다.

**두 칸** 자료마다 쓰임새(`lane`)가 있다. `fact`(사실 근거)는 주장을 받치고, `example`(사례·참고)은 출처를 밝혀 소개만 한다. 사례·참고 자료가 초안 근거로 넘어갈 때는 "사실 주장의 근거로 쓰지 않음"이라는 범위 표시가 함께 간다. 이 표시는 글 쓰는 쪽에 주는 지시이고, 기계 검사로 막는 장치는 아니다.

**믿는 출처** 자료 창고 화면에서 유튜브 채널, 블로그, RSS 주소를 분야와 쓰임새를 정해 등록한다. 외부 조사의 공식 출처와 크리에이터 후보는 등록한 곳(과 `config/feeds.json`의 공식 RSS)의 새 글에서만 나온다. RSS에는 최근 글만 있어서 오래된 글은 못 찾는다.

**API** `POST /api/source-library/research`(후보 찾기), `GET·POST·DELETE /api/source-library/trusted`(믿는 출처), `POST /api/source-library/links`의 `lane`·`use_as_evidence`(고른 후보 저장). `GET /api/ideas`의 각 기획에는 `research`(기준 계산 결과)가 붙는다. 저장된 기획은 바뀌지 않는다.

**한계** 한글 주제의 영어 검색어는 `office/research_query.py`가 키가 있는 가장 싼 모델 하나만 한 번 불러 만든다(`gemini-3.5-flash-lite`, 그 키가 없을 때만 `gpt-5.4-nano`. 한 번에 1원 미만이고 같은 주제는 저장한 결과를 다시 쓴다). 부른 모델이 실패하거나 키가 거절되면 다른 모델로 넘어가지 않는다(자동 대체 금지). 다른 모델을 쓰려면 운영자가 `OFFICE_RESEARCH_QUERY_MODEL`로 직접 고른다. 달마다 `OFFICE_RESEARCH_QUERY_CAP_KRW`(기본 300원)까지만 쓰고, 0으로 두면 꺼진다. 전체 제작 예산과 작업 시간 설정과는 따로 움직이며, 호출은 운영 기록의 `research_query_translated` 이벤트와 자료 창고 DB의 `research_query_calls`에 남는다. 한도를 넘거나 실패하거나 단가 유효기간(`price_valid_until`)이 지나면 작은 낱말표로 대신 찾고 그 사실을 화면에 알린다. 운영자가 검색어를 직접 적으면 모델을 부르지 않는다. GitHub 검색은 로그인 없이 분당 10번까지다. 유튜브 영상은 제목만 가져오고 자막은 붙여 넣어야 한다. 근거 검색에서 논문 참고문헌 목록처럼 저자와 연도만 늘어선 문단은 뺀다.
