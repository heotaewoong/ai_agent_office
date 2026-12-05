# HeoBrain AI 콘텐츠 오피스

> 사람이 승인하는 AI 콘텐츠 자동화 시스템. 조사부터 원고, 제작, 채널 전달까지 AI가 일하고, 돈이 들거나 밖으로 나가는 순간마다 사람이 결정합니다.

[![verify](https://github.com/heotaewoong/ai_agent_office/actions/workflows/verify.yml/badge.svg)](https://github.com/heotaewoong/ai_agent_office/actions/workflows/verify.yml)
![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.162-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1C3C3C)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)

![AWS EC2에서 실제로 돌고 있는 3D 오피스. 콘텐츠, 마케팅·상품, 데이터, 개발 네 팀이 가운데 총괄실을 둘러싸고 있고, 오른쪽에 그날 진행 중인 작업 22건과 막힌 작업 3건이 보인다](docs/images/live-office-world.jpg)
<sub>실제 운영 화면이에요(2026년 12월 5일, AWS EC2). 오른쪽 숫자는 그날 서버에 있던 실제 작업 수예요.</sub>

**English summary.** A human-in-the-loop content automation office for a one-person learning brand. AI agents research official sources, draft Korean articles through a LangGraph review loop, and produce blog posts, card news, PDFs and short videos. Four human approval gates (plan, draft, release, newsletter) sit between the agents and anything that costs money or leaves the server. FastAPI + SQLite backend, Next.js operator console, a 3D office world for live status, and CI-gated auto-deploy to AWS EC2.

---

## 왜 만들었나

혼자 학습 콘텐츠 브랜드를 운영하면 하루가 조사, 글쓰기, 카드뉴스, 영상, 업로드로 쪼개집니다. AI에 통째로 맡기면 빠르지만 근거 없는 숫자, 의도치 않은 유료 호출, 확인 안 된 게시가 섞입니다.

그래서 기준을 이렇게 잡았습니다.

- **AI는 일하고, 사람은 결정한다.** 에이전트는 승인을 만들 수 없습니다. 승인은 ⓪ 기획 선택, ① 원고, ② 출고, ③ 회차(뉴스레터, 홍보 발송) 네 곳이고 모두 사람이 누릅니다.
- **돈은 미리 잡고, 모르면 멈춘다.** 유료 호출은 예산을 먼저 예약하고 끝나면 정산합니다. 응답이 불분명하면 자동 재시도하지 않고 사람이 확인할 때까지 막습니다.
- **근거 없는 글은 나가지 않는다.** 원고의 숫자와 인용은 근거 문단과 대조하고, 모델 판정 전에 0원 규칙 검사로 먼저 거릅니다.

## 주요 기능

| 영역 | 하는 일 |
|---|---|
| 오늘의 뉴스 | 공식 RSS와 플랫폼 소식을 모아 발행일과 선정 이유를 보여 주고, 실패한 피드는 "기사 0개"와 구분합니다 |
| 기획 은행 | 독자 질문, 트렌드 신호(검색 자동완성, 위키백과 조회수)로 기획 후보를 만들고 사람이 ⓪으로 고릅니다 |
| 원고 작업실 | 생성 → 비평 → 평가 → 수정(최대 2회)을 LangGraph로 돌리고, 근거 문단, 한계, 숫자 출처 표를 같이 보여 줍니다 |
| 제작 | 승인① 원고 한 편에서 블로그(HTML, Markdown, 네이버), 카드뉴스, PDF, 60초 영상(음성, 자막, FFmpeg)을 나눠 만듭니다 |
| 제작·출고함 | 썸네일 5안 중 최종 선택, 출력별 출고 승인②, 채널별 전달 대기(유튜브 비공개 업로드, 본인 PC 임시저장) |
| 자료 창고 | 믿는 출처를 등록하고 웹 본문을 구조 그대로 추출해 근거로 씁니다. 개인 책 자료는 서버 밖으로 보내지 않습니다 |
| 오피스 월드 | 팀과 진행 중인 작업을 3D 공간에서 보여 주고, 공간 안에서 총괄 비서(Hermes 기반)에게 업무를 맡깁니다 |
| 파이프라인 | 기획부터 출고까지의 흐름, 단계별 실제 비용, 운영 상태, 기술 결정 기록을 한 화면에서 봅니다 |

## 화면

**실제 운영 화면.** AWS EC2에서 돌고 있는 오피스를 2026년 12월 5일에 그대로 찍었어요. 운영 화면은 개인 VPN(Tailscale) 안에서만 열리게 해 두어서 주소는 싣지 않았어요.

![원고 검토 8건, 출고 검토 4건, 뉴스레터 초안 2건이 쌓여 있는 실제 첫 화면. 사람이 결정할 일만 모아 보여 준다](docs/images/live-console-home.jpg)

**예시 데이터 화면.** 공정 지도와 판단 기록은 시험용 데이터로 띄웠어요.

| 파이프라인 | 기술 결정 기록 |
|---|---|
| ![예산, 작업 시간, 작업자 상태와 공정 지도](docs/images/console-pipeline.png) | ![기능을 넣을지 말지 판단한 기록](docs/images/console-decisions.png) |

3D 오피스는 빌드 없이 열려요. `sites/office-world`에서 정적 서버를 띄우고 `orbit/index.html?preview=1`을 열면 앱 없이 예시 데이터로 움직입니다.

## 콘텐츠가 흐르는 길

```mermaid
flowchart LR
  A[조사<br/>공식 RSS, 자료 창고, 트렌드 신호] --> G0{{⓪ 기획 선택}}
  G0 --> B[원고<br/>LangGraph 검수 루프]
  B --> C[0원 규칙 검사<br/>인용, 숫자, AI 말투]
  C -->|고칠 점| B
  C --> G1{{① 원고 승인}}
  G1 --> D[글, 카드, PDF<br/>먼저 제작]
  G1 -.영상은 비용 확인 후 따로.-> E[음성, 장면, 자막<br/>FFmpeg 영상]
  D --> G2{{② 출고 승인}}
  E --> G2
  G2 --> F[채널 전달<br/>유튜브 비공개, 블로그 임시저장]
  F --> G3{{③ 회차 승인}}
  G3 --> H[뉴스레터, 홍보]
```

## 시스템 구조

```mermaid
flowchart TB
  subgraph Client[운영자 브라우저]
    UI[Next.js 운영 화면 :3110]
    W[3D 오피스 월드<br/>Babylon.js, Three.js]
  end
  subgraph EC2[AWS EC2]
    NG[nginx<br/>TLS, 기본 인증] --> UI
    UI --> API[FastAPI :8510<br/>세션, Origin/CSRF, 승인, 예산]
    API --> DB[(SQLite WAL<br/>작업 큐, 승인 장부, 비용 장부)]
    WK[작업자<br/>단일 실행 잠금, 작업 시간 창] --> DB
    WK --> LG[LangGraph<br/>체크포인트로 중단 후 재개]
    WK --> MED[제작<br/>Pillow, FFmpeg, 음성]
    API --> RL[Hermes 중계<br/>Unix 소켓, 고정된 범위]
  end
  LG --> P[(모델 제공자<br/>Gemini, OpenAI)]
  MED --> P2[(이미지, 영상, 음성 API<br/>프로필을 고른 경우만)]
  W -->|읽기 전용 투영 /api/space| API
  GH[GitHub Actions verify] -->|통과한 main 커밋만| AD[자동 배포 감시<br/>격리 빌드, 상태 확인, 실패 시 되돌림]
  AD --> EC2
```

## 기술 결정 몇 가지

| 결정 | 이유 |
|---|---|
| 원고 루프를 LangGraph로 돌리고 단계마다 SQLite 체크포인트를 남김 | 서버가 중간에 죽어도 끝난 모델 호출을 다시 사지 않고 남은 단계만 이어 갑니다. 응답이 불명확한 호출은 재개하지 않고 막습니다 |
| 영상은 승인① 때 자동으로 만들지 않음 | 실제 비용 기록(11/27)에서 영상 1편은 클립 포함 약 2,700원, 카드뉴스는 약 55원이었습니다. 글과 카드를 먼저 만들고, 영상은 예상 비용을 보여 준 뒤 따로 누를 때만 만듭니다 |
| 모델 판정 전에 0원 규칙 검사 | 인용 원문 대조, 숫자 방향 대조, AI 말투 점수, 원문 베끼기를 규칙으로 먼저 잡습니다. 고장 낸 시험 원고 30개를 모두 잡았고 정상 원고 10개에서 오탐이 없었습니다 |
| 단가에 유효기간을 둠 | 확인한 가격이 오래되면 유료 호출을 멈추고 운영자가 다시 확인하게 합니다. 시험은 날짜와 무관하게 돌도록 분리했습니다 |
| 개인 자료는 무료 등급 판정 모델에 보내지 않음 | 입력이 학습에 쓰일 수 있는 등급에는 책 문단 원문 대신 서지 정보만 보냅니다 |
| 운영자 목록과 작업 도면은 저장소 밖 | 구독 블로그, 벤치마킹 대상, 작업 도면은 서버 상태 폴더에서 읽습니다. 공개 코드는 중립 기본값만 가집니다 |

더 긴 기록은 화면의 **파이프라인 → 기술 결정** 탭과 [`docs/superpowers/specs/`](docs/superpowers/specs/)에 있습니다.

## 기술 스택

| 구분 | 사용 |
|---|---|
| 백엔드 | Python 3.14, FastAPI, SQLite(WAL), LangGraph 1.2(StateGraph, SqliteSaver), Pillow, FFmpeg, trafilatura |
| 화면 | Next.js 16, React 19, TypeScript 5.9, Playwright, axe-core 접근성 검사 |
| 3D | Babylon.js 7.54, Three.js 0.180 (빌드 도구 없는 정적 페이지) |
| AI | Gemini, OpenAI(글, 이미지, 음성), 선택형 영상 생성 API, Hermes 에이전트(총괄 비서) |
| 운영 | AWS EC2, nginx, systemd, GitHub Actions, CI를 통과한 커밋만 배포하는 자동 배포 감시기 |

## 폴더 구조

```text
apps/content-office/
  backend/office/      FastAPI 앱, 작업자, 원고 그래프, 제작, 채널 전달 (모듈 약 140개)
  backend/tests/       pytest
  frontend/app/        Next.js 운영 화면
  frontend/tests/      단위 시험과 Playwright 브라우저 계약 시험
  scripts/             로컬 실행, EC2 배포, 자동 배포 감시, 본인 PC 임시저장 실행기
sites/office-world/    3D 오피스 월드(정적), orbit/ 이 현재 화면
docs/superpowers/      설계서(specs)와 구현 계획(plans)
scripts/               공개 저장소 검사(public_guard.py)와 Git 훅 설치
```

## 로컬에서 돌려 보기

필요한 것: Python 3.12 이상(CI는 3.14), Node 22 이상, FFmpeg, 한국어 TTF 폰트.

```bash
# 백엔드 시험
cd apps/content-office
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements-lock.txt
cd backend && .venv/bin/python -m pytest -q

# 화면 시험과 빌드
cd ../frontend
npm ci
npm run typecheck && npm test
npm run build

# 3D 오피스 월드(정적 페이지, 앱 없이 미리보기)
cd ../../../sites/office-world
python3 -m http.server 8080   # http://127.0.0.1:8080/orbit/index.html?preview=1
```

API 키가 없어도 시험은 모두 돕니다. 실제 실행(`apps/content-office/scripts/start-local.sh`)과 환경 변수는 [앱 안내](apps/content-office/README.md)에 있습니다.

## 품질 관리

- **시험**: 백엔드 pytest 약 2,450개, 화면 단위 시험 약 400개, Playwright 브라우저 계약 시험 14개 파일, 3D 오피스 시험 약 200개. 모두 실제 API 키와 외부 호출 없이 돕니다.
- **CI**: 푸시마다 `verify`가 공개 저장소 검사, 백엔드, 배포 스크립트, 화면 타입 검사, 단위 시험, 3D 시험, 빌드, 브라우저 시험을 돌립니다.
- **배포**: 서버의 감시기가 10분마다 `verify`를 통과한 main 커밋만 격리된 작업 트리에서 빌드하고, 상태 확인에 실패하면 이전 판으로 되돌립니다.
- **공개 범위**: 비공개 자료, 비밀값, 서버 주소가 커밋되지 않도록 로컬 훅과 CI가 함께 막습니다. 규칙은 [저장소 공개 범위](docs/repository-sharing.md)에 있습니다.

## 저장소에 없는 것

이 저장소는 코드와 직접 쓴 설계 문서만 공개합니다. 운영 DB, 원고, 제작물, 키, 개인 자료, 조사 노트, 운영자 전용 목록과 작업 도면은 서버와 작업 PC에만 있습니다. 그래서 일부 화면은 로컬에서 빈 상태나 안내 화면으로 보입니다.

## 만든 사람

허태웅, [HeoBrain](https://heobrain.kr) 운영  
[포트폴리오](https://portfolio-kappa-two-cwjjr0t5rs.vercel.app/) | [LinkedIn](https://www.linkedin.com/in/taewoong-heo-323b34366)

AI 작업자(Claude Code, Codex, Hermes)와 함께 개발하며, 작업 규칙은 [AGENTS.md](AGENTS.md)에 있습니다.
