"use client";
import { RejectSourceButton } from "./reject-source";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import type { Action, Job, Selections, SourcePacket } from "../lib/types";
import { approvalIsCurrent, canApproveSource, formatMoney, statusInfo, draftStatus, videoLater, sourceApproved } from "../lib/workflow";
import { Icon } from "./icons";
import { validWindowMinutes } from "../lib/settings";
import { ProduceButton } from "./produce-button";
import { BriefPanel } from "./brief-panel";
import type { BriefDraft, BriefDraftUpdate } from "../lib/briefs";
import type { OfferDraft, OfferDraftUpdate } from "../lib/offer";
import { PackagingPanel } from "./packaging-panel";
import { QuizPanel } from "./quiz-panel";
import { MemoryStoryPanel } from "./memory-story-panel";
import { CardsPanel } from "./cards-panel";
import { ContentDiagnosticsPanel } from "./content-diagnostics-panel";
import { OfferPanel } from "./offer-panel";
import { EditorialAssetsPanel } from "./editorial-assets-panel";
import { VersionHistoryPanel } from "./version-history-panel";
import { ImprovementPanel } from "./improvement-panel";
import { JobClipProfile } from "./job-clip-profile";
import { packagingRequired } from "../lib/packaging";
import { EvidenceIntake, JobBudgetPanel, type IntakeDraft } from "./support-panels";
import { Badge, Empty, TaskProgress } from "./office-parts";
import { QualityPanel } from "./quality-panel";

export type LocalDraft = { title: string; body: string; baseHash?: string };

const defaultSelections: Selections = {
  blog: true,
  video: true,
  pdf: false,
  cards: true,
};

function DraftTaskStatus({ job }: { job: Job }) {
  const status = draftStatus(job.tasks, job);
  if (status.state === "idle") return null;
  return (
    <p className={`task-status task-status-${status.state}`} role="status" aria-live="polite">
      <span className="task-status-dot" aria-hidden="true" />
      <strong>원고 작업: {status.label}</strong>
      {status.detail && <span className="task-status-detail">{status.detail}</span>}
      {status.state === "failed" && <span className="task-status-detail">다시 "원고 생성 시작"을 누르면 새 작업이 들어갑니다.</span>}
    </p>
  );
}

export function Studio({
  job,
  globalCap,
  remainingBudget,
  model,
  requestBlockedReason,
  intake,
  onIntakeChange,
  cached,
  cachedBrief,
  cachedOffer,
  onBriefDraftChange,
  onOfferDraftChange,
  onDraftChange,
  busy,
  action,
  onSaved,
  onDelivery,
  sourceReviewTarget,
}: {
  job: Job;
  globalCap: number;
  remainingBudget?: number;
  model?: string;
  requestBlockedReason?: string;
  intake?: IntakeDraft;
  onIntakeChange: (value: IntakeDraft | null) => void;
  cached?: LocalDraft;
  cachedBrief?: BriefDraft;
  cachedOffer?: OfferDraft;
  onBriefDraftChange: (job: Job, update: BriefDraftUpdate) => void;
  onOfferDraftChange: (job: Job, update: OfferDraftUpdate) => void;
  onDraftChange: (id: string, value: LocalDraft | null) => void;
  busy: boolean;
  action: Action;
  onSaved: (job: Job) => void;
  onDelivery: () => void;
  sourceReviewTarget?: { current: string | null };
}) {
  const [title, setTitle] = useState(
    cached?.title ?? job.source_packet?.title ?? job.title,
  );
  const [body, setBody] = useState(
    cached?.body ?? job.source_packet?.body ?? "",
  );
  const [dirty, setDirty] = useState(Boolean(cached));
  const [baseHash, setBaseHash] = useState(cached?.baseHash ?? job.source_hash);
  const [selections, setSelections] = useState<Selections>(
    job.selections ?? defaultSelections,
  );
  const [editorTab, setEditorTab] = useState<"write" | "evidence">(
    "write",
  );
  const [approvalVersion, setApprovalVersion] = useState<string>();
  const [approvalError, setApprovalError] = useState("");
  const [draftStartOpen, setDraftStartOpen] = useState(false);
  // Same default as the settings page: draft + review + production can take longer than 30 minutes.
  const [draftWindowMinutes, setDraftWindowMinutes] = useState("120");
  const packagingPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = document.getElementById(`studio-blog-${job.id}`);
    const requested = sourceReviewTarget?.current === job.id;
    if (!target || (!requested && window.location.hash !== `#${target.id}`)) return;
    if (requested) {
      sourceReviewTarget.current = null;
      window.history.replaceState(null, "", `#${target.id}`);
    }
    // Set the fragment only after the page mounts: Next 16.4.3 can cache an initial hash and append it twice.
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }, [job.id, sourceReviewTarget]);
  const stale = baseHash !== job.source_hash && dirty;
  useEffect(() => {
    if (!dirty) {
      setTitle(job.source_packet?.title ?? job.title);
      setBody(job.source_packet?.body ?? "");
      setBaseHash(job.source_hash);
    }
  }, [
    job.source_hash,
    job.title,
    job.source_packet?.title,
    job.source_packet?.body,
    dirty,
  ]);
  const quality = job.source_packet?.quality;
  const locked =
    busy ||
    [
      "drafting",
      "production_queued",
      "producing",
      "needs_reconciliation",
    ].includes(job.state);
  const sourceReady = Boolean(job.source_packet?.body);
  const initialOwnedSource = job.article.preserve_original === true &&
    quality?.status === "unverified" && !job.source_packet?.audience?.language;
  const evidenceItems =
    job.source_packet?.evidence ?? job.article?.evidence ?? [];
  const passed = canApproveSource(job, dirty || stale);
  const selectionCount = Object.values(selections).filter(Boolean).length;

  function edit(nextTitle: string, nextBody: string) {
    setTitle(nextTitle);
    setBody(nextBody);
    setDirty(true);
    setApprovalVersion(undefined);
    onDraftChange(job.id, { title: nextTitle, body: nextBody, baseHash });
  }
  function resetEditor() {
    onDraftChange(job.id, null);
    setDirty(false);
    setTitle(job.source_packet?.title ?? job.title);
    setBody(job.source_packet?.body ?? "");
    setBaseHash(job.source_hash);
  }
  async function save() {
    const packet: SourcePacket = { ...job.source_packet, title, body };
    await action(
      "원고 저장",
      async () => {
        const updated = await api.saveSource(job.id, packet, baseHash ?? null);
        onSaved(updated);
        onDraftChange(job.id, null);
        setDirty(false);
        setBaseHash(updated.source_hash);
      },
      requestBlockedReason
        ? "편집한 원고를 새 버전으로 저장했습니다. 원본은 그대로입니다. 작업 시간을 시작한 뒤 같은 원고 재검수를 눌러 주세요."
        : "편집한 원고를 새 버전으로 저장하고 재검수를 요청했습니다. 원본은 그대로이며 이전 승인은 해제됩니다.",
    );
  }

  return (
    <>
      <div className="job-heading">
        <div>
          <Badge state={job.state} />
          <h2>
            {job.title || job.article?.editorial_title || job.article?.title}
          </h2>
          <p>{statusInfo(job.state).next}</p>
        </div>
        <a
          href={job.article?.url}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-button"
          aria-label="기사 원문 새 창으로 열기"
        >
          <Icon name="external" size={18} />
        </a>
      </div>
      <WorkflowSteps state={job.state} />
      {requestBlockedReason && <p className="notice" role="status">{requestBlockedReason} 제작물 검토와 다운로드는 계속할 수 있습니다.</p>}
      {job.error && (
        <div className="notice error" role="alert">
          <Icon name="alert" size={18} />
          <span>{job.error}</span>
        </div>
      )}
      <section className="studio-section" aria-labelledby={`studio-setup-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">01</span><div><h2 id={`studio-setup-${job.id}`} data-outline-title="제작 설정">제작 설정</h2><p>독자와 혜택을 먼저 정하세요. 비용 상한과 기존 설정을 확인할 수 있어요.</p></div></header>
        <details className="studio-disclosure"><summary>제작 비용과 상한 확인</summary>
          <JobBudgetPanel key={`budget-${job.id}`} jobId={job.id} globalCap={globalCap} refreshKey={job.updated_at} busy={busy} />
        </details>
        <details className="studio-disclosure"><summary>대상 독자·해결할 문제·기대 결과</summary>
      <BriefPanel key={`brief-${job.id}`} job={job} busy={locked} action={action} cached={cachedBrief} onDraftChange={onBriefDraftChange} />
        </details>
        <details className="studio-disclosure"><summary>무료 PDF·상품 링크·쿠폰 선택</summary>
      <OfferPanel
        key={`offer-${job.id}`}
        job={job}
        cached={cachedOffer}
        onDraftChange={onOfferDraftChange}
        busy={locked}
        action={action}
      />
        </details>
      {job.article?.origin === "idea" && (
        <div ref={packagingPanel} className="outline-target" tabIndex={-1} aria-label="제목·썸네일·후크 기획">
          <PackagingPanel
            key={job.packaging?.packaging_hash ?? "new"}
            job={job}
            busy={locked}
            action={action}
          />
        </div>
      )}
      <EvidenceIntake
        job={job}
        model={model}
        requestBlockedReason={requestBlockedReason}
        draft={intake}
        onChange={onIntakeChange}
        onPackaging={() => {
          packagingPanel.current?.focus();
          packagingPanel.current?.scrollIntoView({ block: "start" });
        }}
        busy={busy}
        dirty={dirty}
        action={action}
      />
      </section>
      <section className="studio-section" aria-labelledby={`studio-blog-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">02</span><div><h2 id={`studio-blog-${job.id}`} tabIndex={-1} data-outline-title="블로그 글·제목">블로그 글·제목</h2><p>제목과 본문을 읽고 수정하세요. 저장·검수 후 승인①을 하면 선택한 제작물을 만들어요.</p></div></header>
      <div className="editor-panel">
        {job.article?.operator_source_text && <p className="muted" role="status">
          현재 등록 방식: {job.article.preserve_original === true ? "원문 보존 · 영상 파생" : "요약·재작성"} · 등록 원문 {job.article.operator_source_text.length.toLocaleString("ko-KR")}자 · 현재 본문 {body.length.toLocaleString("ko-KR")}자.
          {job.article.preserve_original === true && (body === job.article.operator_source_text ? " 등록 원문과 현재 본문이 일치합니다. 검수·승인은 별도로 확인하세요." : " 원문은 보존되어 있고 현재 본문은 별도 편집본입니다. 저장·재검수 후 승인①을 받아 제작하세요.")}
        </p>}
        <div className="editor-toolbar">
          <div className="tabs" aria-label="원고와 근거">
            <button
              className={editorTab === "write" ? "active" : ""}
              onClick={() => setEditorTab("write")}
            >
              <Icon name="pen" size={16} />
              원고 편집
            </button>
            <button
              className={editorTab === "evidence" ? "active" : ""}
              onClick={() => setEditorTab("evidence")}
            >
              <Icon name="source" size={16} />
              근거 {evidenceItems.length}
            </button>
          </div>
          <span className="editor-save-state">
            {dirty
              ? "저장하지 않은 변경"
              : sourceReady
                ? `버전 ${job.source_hash?.slice(0, 8) || "미확인"}`
                : "원고 준비 전"}
          </span>
        </div>
        {editorTab === "write" ? (
          <>
          {(!sourceReady || initialOwnedSource) && (
            <Empty title={initialOwnedSource ? "등록한 원문을 보존하고 파생 원고를 준비하세요" : "근거에서 첫 원고를 시작하세요"} icon="pen">
              뉴스 원문을 다시 붙여 넣지 않아도 근거에서 원고를 자동 생성하고 비평·평가·수정을 진행합니다.
              검수가 끝나면 직접 원고 승인①을 하세요. 이후 선택한 글·영상 제작이 자동으로 이어집니다.
              <button
                className="button primary"
                disabled={locked || dirty || packagingRequired(job)}
                onClick={() => setDraftStartOpen(true)}
              >
                원고 생성 시작
                <Icon name="arrow" size={17} />
              </button>
              {draftStartOpen && <section className="confirm-panel draft-start-confirm" aria-label="원고 자동 생성 실행 확인">
                <h3>원고 생성·검수를 자동으로 시작할까요?</h3>
                <p>현재 글 모델: {model || "제작 설정에서 선택한 모델"}. 새 원고만 만들며 기존 원고 승인·출고 승인·공개 발행을 대신하지 않습니다.</p>
                <p>전체 잔여 예산 {formatMoney(remainingBudget ?? globalCap)}원 안에서 실행합니다. 기존 전체·작업별 비용 상한과 선택한 모델을 유지합니다.</p>
                {requestBlockedReason && <label>허용할 작업 시간(분)<input type="number" min="1" max="360" value={draftWindowMinutes} disabled={locked} onChange={event => setDraftWindowMinutes(event.target.value)} /></label>}
                <div className="action-row"><button type="button" className="button primary" disabled={locked || (Boolean(requestBlockedReason) && validWindowMinutes(draftWindowMinutes) == null)} onClick={async () => {
                  const ok = await action("원고 자동 생성", async () => {
                    if (requestBlockedReason) await api.startWindow(validWindowMinutes(draftWindowMinutes)!);
                    await api.draft(job.id);
                  }, "원고 자동 생성·비평·평가를 요청했습니다. 진행이 끝나면 현재 원고를 직접 승인①해 주세요.");
                  if (ok === true) setDraftStartOpen(false);
                }}>{requestBlockedReason ? "작업 시간 열고 원고 생성" : "원고 생성 요청"}</button><button type="button" className="button secondary" disabled={locked} onClick={() => setDraftStartOpen(false)}>취소</button></div>
              </section>}
              {requestBlockedReason && <p className="notice" role="status">{requestBlockedReason} <Link href="/settings">작업 시간 열고 계속하기 →</Link></p>}
              <DraftTaskStatus job={job} />
              {packagingRequired(job) && (
                <p className="muted">패키지(제목·썸네일·훅)를 먼저 확정하세요.</p>
              )}
            </Empty>
          )}
          {sourceReady && (
            <div className="editor-fields">
              <label htmlFor="draft-title">콘텐츠 제목</label>
              <input
                id="draft-title"
                className="title-input"
                value={title}
                disabled={locked}
                onChange={(event) => edit(event.target.value, body)}
              />
              <div className="body-label">
                <label htmlFor="draft-body">본문 · Markdown</label>
                <span>{body.length.toLocaleString("ko-KR")}자</span>
              </div>
              <textarea
                id="draft-body"
                value={body}
                disabled={locked}
                readOnly={false}
                aria-describedby={job.article?.preserve_original === true ? `original-edit-${job.id}` : undefined}
                spellCheck={false}
                onChange={(event) => edit(title, event.target.value)}
              />
              {job.article?.preserve_original === true && <p className="muted" id={`original-edit-${job.id}`}>가져온 원문과 원래 게시물·파일은 변경하지 않습니다. 여기서 수정한 내용은 별도 제작 원고로 저장됩니다. 재검수 후 원고 승인①을 하면 수정본으로 선택한 글·영상·카드를 제작합니다.</p>}
              <div className="editor-foot">
                <p>
                  변경 내용을 저장하면 같은 원고를 다시 검수하고, 이전 승인은
                  해제됩니다.
                </p>
                <button
                  className="button secondary small"
                  disabled={
                    !dirty || locked || stale || !body.trim() || !title.trim()
                  }
                  onClick={() => void save()}
                >
                  {requestBlockedReason ? "새 버전 저장" : "저장하고 재검수"}
                </button>
              </div>
            </div>
          )}
          </>
        ) : (
          <div className="evidence-list">
            {evidenceItems.length ? (
              evidenceItems.map((evidence, index) => {
                const url =
                  evidence.evidence_url || evidence.url || evidence.source_url;
                return (
                  <div className="evidence-item" key={evidence.id || index}>
                    <span className="evidence-number">
                      {(index + 1).toString().padStart(2, "0")}
                    </span>
                    <div>
                      <h3>
                        {evidence.claim ||
                          evidence.statement_ko ||
                          evidence.statement ||
                          "확인된 근거"}
                      </h3>
                      {(evidence.scope || evidence.limitation) && (
                        <p>{evidence.scope || evidence.limitation}</p>
                      )}
                      {typeof url === "string" && /^https:\/\//.test(url) && (
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          근거 원문 확인
                          <Icon name="external" size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <Empty title="저장된 근거가 아직 없어요" icon="source">
                기사 원문과 검증된 주장 연결이 준비되면 표시됩니다.
              </Empty>
            )}
          </div>
        )}
      </div>
      {stale && (
        <div className="notice error" role="alert">
          <Icon name="alert" size={18} />
          <span>
            다른 원고 버전이 저장됐습니다. 현재 입력을 복사한 뒤 최신 원고를
            다시 불러오세요.
          </span>
          <button className="text-action" onClick={resetEditor}>
            저장된 원고 불러오기
          </button>
        </div>
      )}
      {sourceReady && (
        <>
          <details className="studio-disclosure"><summary>원고 검수 결과 · {quality?.status === "passed" && !quality.critical ? "통과" : "확인 필요"}</summary><QualityPanel job={job} /></details>
          <section className="channel-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">MAKE IT YOURS</p>
                <h3>무엇을 만들까요?</h3>
              </div>
              <span className="muted">
                제작물 종류만 고릅니다. 채널은 제작·출고함에서 선택하세요.
              </span>
            </div>
            <div className="channel-options">
              {(
                [
                  {
                    id: "blog",
                    icon: "file",
                    title: "블로그·소셜 검토 초안",
                    description: "티스토리 · 네이버 · 소셜 문구 5종 (전송 없음)",
                  },
                  {
                    id: "video",
                    icon: "play",
                    title: "세로 영상 · 멀티플랫폼",
                    description: "Shorts · Reels · 자막 · 표지",
                  },
                  {
                    id: "pdf",
                    icon: "download",
                    title: "PDF 자료",
                    description: "요약 · 체크리스트",
                  },
                  {
                    id: "cards",
                    icon: "grid",
                    title: "카드 콘텐츠",
                    description: "선택 제작",
                  },
                ] as const
              ).map((channel) => (
                <label
                  className={`channel-option ${selections[channel.id] ? "selected" : ""}`}
                  key={channel.id}
                >
                  <input
                    type="checkbox"
                    checked={selections[channel.id]}
                    disabled={
                      locked ||
                      [
                        "source_approved",
                        "release_review",
                        "partial_release_review",
                        "release_approved",
                      ].includes(job.state)
                    }
                    onChange={(event) => {
                      setSelections((current) => ({
                        ...current,
                        [channel.id]: event.target.checked,
                      }));
                      setApprovalVersion(undefined);
                    }}
                  />
                  <Icon name={channel.icon} size={21} />
                  <strong>{channel.title}</strong>
                  <span>{channel.description}</span>
                  {channel.id === "video" && videoLater(selections) && <span>블로그와 카드 다음에 비용을 보고 따로 만들어요</span>}
                  <span className="channel-check">
                    <Icon name="check" size={12} />
                  </span>
                </label>
              ))}
            </div>
          </section>
          <div className="approval-panel">
            <div>
              <h3>
                {job.state === "source_approved"
                  ? "이 원고로 제작할 준비가 됐어요"
                  : job.state === "release_review" || job.state === "partial_release_review"
                    ? "제작을 마쳤어요. 설정을 바꿨다면 다시 만들 수 있어요"
                    : "읽고 확인한 원고만 다음으로"}
              </h3>
              <p>
                {dirty
                  ? "변경 내용을 먼저 저장하고 재검수를 기다려 주세요."
                  : quality?.status !== "passed" || quality.critical
                    ? "독립 검수 통과와 중대 오류 해소가 필요합니다."
                    : job.state === "source_approved"
                      ? "원고 승인이 끝났습니다. 선택 항목과 비용을 확인한 뒤 제작을 시작하세요."
                      : ["release_review", "partial_release_review"].includes(job.state)
                        ? "완성본은 제작·출고함에서 확인하세요. 다시 제작하려면 현재 설정과 비용을 확인하세요."
                        : "근거·숫자·표현을 확인했다면 현재 버전을 승인하세요."}
              </p>
            </div>
            <div className="approval-actions">
              {["source_approved", "release_review", "partial_release_review"].includes(job.state) ? (
                <ProduceButton
                  key={`produce-${job.source_hash}-${job.clip_profile_override?.selected_at??'global'}`}
                  jobId={job.id}
                  className={job.state === "source_approved" ? "button primary" : "button secondary"}
                  disabled={locked || dirty || stale || Boolean(requestBlockedReason)}
                  onProduce={(confirmPaidClips) =>
                    void action(
                      "콘텐츠 제작",
                      async () => {
                        await api.produce(job.id, confirmPaidClips);
                        onDelivery();
                      },
                      "콘텐츠 제작을 요청했습니다. 제작·출고함에서 진행 상황을 확인하세요.",
                    )
                  }
                >
                  {job.state === "source_approved" ? "선택 항목 제작 시작" : "현재 설정으로 다시 제작"}
                  <Icon name="arrow" size={17} />
                </ProduceButton>
              ) : (
                <>
                  <RejectSourceButton
                    disabled={locked || !job.source_hash || dirty || job.state !== "source_review"}
                    onReject={(reasons, note) =>
                      void action(
                        "원고 거절",
                        () => api.reviewSource(job.id, job.source_hash!, "rejected", selections, false, false, undefined, reasons, note),
                        "원고를 거절했습니다. 고른 이유는 다음 시험지(출력 골든셋)의 재료가 돼요.",
                      )
                    }
                  />
                  <button
                    className="button primary"
                    disabled={locked || !passed || selectionCount === 0 || Boolean(requestBlockedReason)}
                    onClick={() => { setApprovalError(""); setApprovalVersion(job.source_hash); }}
                  >
                    <Icon name="check" size={17} />
                    원고 승인
                  </button>
                </>
              )}
            </div>
          </div>
          {approvalVersion && (
            <div
              className="confirm-panel"
              role="region"
              aria-label="원고 승인 최종 확인"
            >
              <h3>현재 원고를 승인하고 선택한 항목을 제작할까요?</h3>
              {approvalError && <p className="critical-issue" role="alert">{approvalError}</p>}
              <p>승인하면 현재 제작 프로필과 기존 작업별·전체 비용 상한으로 선택한 제작물을 만듭니다. 실행 시간이 열려 있어야 합니다. 전달할 계정과 요청은 완성본 승인② 후 제작·출고함의 ‘채널 전달’에서 정합니다. 기존에 허용한 전달 정책과 대기 기록은 그대로 유지합니다.</p>
              <p>
                원고 {approvalVersion.slice(0, 12)} ·{" "}
                {Object.entries(selections)
                  .filter(([, value]) => value)
                  .map(
                    ([key]) =>
                      ({
                        blog: "블로그·소셜 검토 초안",
                        video: "세로 영상",
                        pdf: "PDF",
                        cards: "카드",
                      })[key],
                  )
                  .join(", ")}
                . {videoLater(selections) && "영상은 블로그와 카드를 만든 뒤 제작·출고함에서 예상 비용을 보고 따로 눌러야 만들어요. "}외부 게시와 출고는 별도 검토 단계입니다.
              </p>
              {!approvalIsCurrent(approvalVersion, job.source_hash) && (
                <p className="critical-issue">
                  원고 버전이 변경됐습니다. 돌아가서 새 원고를 읽은 뒤 다시
                  승인하세요.
                </p>
              )}
              <div>
                <button
                  className="button secondary small"
                  onClick={() => setApprovalVersion(undefined)}
                >
                  돌아가기
                </button>
                <ProduceButton
                  jobId={job.id}
                  video={selections.video && !videoLater(selections)}
                  className="button primary small"
                  disabled={
                    locked ||
                    !passed ||
                    Boolean(requestBlockedReason) ||
                    !approvalIsCurrent(approvalVersion, job.source_hash)
                  }
                  onProduce={async (confirmPaid) => {
                    setApprovalError("");
                    const result = await action(
                      "원고 승인",
                      async () => {
                        await api.reviewSource(
                          job.id,
                          approvalVersion,
                          "approved",
                          selections,
                          true,
                          confirmPaid,
                        );
                        setApprovalVersion(undefined);
                        onDelivery();
                      },
                      "원고 승인과 제작 요청을 함께 저장했습니다. 제작·출고함에서 진행 상황을 확인하세요.",
                    );
                    if (result !== true) setApprovalError(typeof result === "string" ? result : "승인 결과를 확인하지 못했습니다. 현재 작업 상태와 운영 기록을 확인해 주세요.");
                  }}
                >
                  이 원고 승인·자동 제작
                </ProduceButton>
              </div>
            </div>
          )}
          {["blocked", "source_rejected", "failed"].includes(job.state) && (
            <div className="recovery-actions">
              <button
                className="button secondary small"
                disabled={locked || dirty || Boolean(requestBlockedReason)}
                onClick={() =>
                  void action(
                    "원고 재검수",
                    () => api.evaluate(job.id),
                    "현재 원고의 독립 재검수를 요청했습니다.",
                  )
                }
              >
                같은 원고 재검수
              </button>
              <button
                className="button text small"
                disabled={locked || dirty || Boolean(requestBlockedReason)}
                onClick={() =>
                  void action(
                    "새 원고 생성",
                    () => api.draft(job.id),
                    "새 원고 생성을 요청했습니다. 기존 원고를 바탕으로 한 승인은 다시 필요합니다.",
                  )
                }
              >
                새 원고 생성
              </button>
            </div>
          )}
        </>
      )}
      {requestBlockedReason && <p className="notice" role="status">{requestBlockedReason} 원고 읽기·기획 편집·저장은 계속할 수 있습니다. 원고 승인과 자동 제작은 작업 시간을 연 뒤 함께 요청하세요. <Link href="/settings">작업 시간 열고 승인·자동 제작 계속하기</Link></p>}
      <ContentDiagnosticsPanel key={`${job.id}-${job.source_hash}`} job={job}/>
      {sourceApproved(job.state) && (
        <p className="derived-note" role="status">
          <Icon name="check" size={14} />
          원고 승인①이 끝났습니다. 퀴즈·카드뉴스는 제작 시 자동 생성됩니다. 아래에서
          바로 만들거나 다시 만들 수도 있어요.
        </p>
      )}
      </section>
      <section className="studio-section" aria-labelledby={`studio-cards-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">03</span><div><h2 id={`studio-cards-${job.id}`} data-outline-title="카드뉴스">카드뉴스</h2><p>이미지와 문구를 검토하고 내려받으세요. 제작·재제작에는 승인 원고가 필요해요.</p></div></header>
        <CardsPanel job={job} busy={locked} action={action} blockedReason={requestBlockedReason} />
      </section>
      <section className="studio-section" aria-labelledby={`studio-video-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">04</span><div><h2 id={`studio-video-${job.id}`} data-outline-title="영상">영상</h2><p>장면별 대본과 추가 클립 설정을 확인하세요. 완성 영상은 제작·출고함에서 재생해요.</p></div><button className="button secondary small" onClick={onDelivery}>완성 영상 확인</button></header>
        <VideoPlan packet={job.source_packet} />
        <JobClipProfile key={`clip-${job.id}`} job={job} busy={busy} action={action} />
        {job.source_packet?.channel_posts && <details className="studio-disclosure"><summary>채널별 SNS 문구 확인</summary>
          <p className="muted">블로그 상세 본문과 별도로 만든 문구입니다. 승인① 전에 함께 확인하세요.</p>
          {Object.entries(job.source_packet.channel_posts).map(([key, text]) => <details key={key} className="studio-disclosure">
            <summary>{({threads_main: "Threads", linkedin_personal: "LinkedIn", instagram_main: "Instagram", x_main: "X"} as Record<string, string>)[key] ?? key} · {text.length}자</summary>
            <p style={{whiteSpace: "pre-wrap", overflowWrap: "anywhere"}}>{text}</p>
          </details>)}
        </details>}
      </section>
      <section className="studio-section" aria-labelledby={`studio-quiz-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">05</span><div><h2 id={`studio-quiz-${job.id}`} data-outline-title="퀴즈">퀴즈</h2><p>승인 원고를 바탕으로 만든 문제와 정답·해설을 확인하세요.</p></div></header>
        <QuizPanel job={job} busy={locked || Boolean(requestBlockedReason)} action={action} />
      </section>
      <section className="studio-section" aria-labelledby={`studio-story-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">06</span><div><h2 id={`studio-story-${job.id}`} data-outline-title="그림 기억 이야기">그림 기억 이야기</h2><p>승인 원고에서 기억할 것을 골라 뇌리가 주인공인 장면으로 그려요. 그림은 코드로 그려 이미지 비용이 없어요.</p></div></header>
        <MemoryStoryPanel job={job} busy={locked || Boolean(requestBlockedReason)} action={action} />
      </section>
      <section className="studio-section" aria-labelledby={`studio-history-${job.id}`}>
        <header className="studio-section-heading"><span className="studio-section-number">07</span><div><h2 id={`studio-history-${job.id}`} data-outline-title="버전·작업 기록">버전·작업 기록</h2><p>이전 원고와 새 편집본, 개선 요청 및 진행 상태를 확인하세요.</p></div></header>
      <VersionHistoryPanel key={`history-${job.id}`} job={job} />
      <EditorialAssetsPanel job={job} editLocked={locked || dirty} onLoadDraft={(draft) => {
        if (locked || dirty) return;
        edit(draft.title, draft.body);
        setEditorTab("write");
        requestAnimationFrame(() => document.getElementById("draft-body")?.focus());
      }} />
      <ImprovementPanel key={job.id} job={job} />
      <TaskProgress job={job} busy={busy} requestBlockedReason={requestBlockedReason} action={action} />
      </section>
    </>
  );
}

function VideoPlan({ packet }: { packet?: SourcePacket | null }) {
  const video = packet?.video;
  if (!video?.scenes?.length)
    return (
      <Empty title="영상 대본이 아직 없어요" icon="play">
        원고 생성과 함께 준비된 장면별 대본이 이곳에 표시됩니다.
      </Empty>
    );
  return (
    <div className="video-plan">
      <p className="eyebrow">세로 영상 · 제작 계획</p>
      <h3>{video.title || packet?.title}</h3>
      <p className="muted">새 영상은 영어 주 자막·한국어 보조 자막을 같은 음성 시간에 표시합니다. 기존 영상은 자동으로 바뀌지 않습니다.</p>
      {video.description && (
        <p className="video-description">{video.description}</p>
      )}
      <ol className="scene-list">
        {video.scenes.map((scene, index) => (
          <li key={index}>
            <span className="scene-number">
              SCENE {(index + 1).toString().padStart(2, "0")}
            </span>
            <h4>{scene.caption || `장면 ${index + 1}`}</h4>
            {scene.subtitle_en && scene.subtitle_ko ? <div><span>영어 주 자막 / 한국어 보조 자막</span><p lang="en">{scene.subtitle_en}</p><p lang="ko">{scene.subtitle_ko}</p></div> : <p className="notice">영한 자막 문장이 아직 없습니다. 새 영상 제작 전에 양언어 대본을 준비·검수해야 합니다.</p>}
            <div>
              <span>말하기</span>
              <p>{scene.narration || "말하기 대본 없음"}</p>
            </div>
            <div>
              <span>화면</span>
              <p>{scene.visual || "화면 계획 없음"}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="plan-note">
        장면과 말하기 대본을 검토하는 단계입니다. 실제 음성 길이와 자막은 제작
        후 확인합니다.
      </p>
    </div>
  );
}

function WorkflowSteps({ state }: { state: string }) {
  const stage =
    state === "release_approved"
      ? 4
      : ["release_review", "partial_release_review"].includes(state)
        ? 3
        : ["producing", "production_queued", "source_approved"].includes(state)
          ? 2
          : ["source_review", "source_rejected", "blocked"].includes(state)
            ? 1
            : 0;
  return (
    <ol className="workflow-steps" aria-label="콘텐츠 제작 단계">
      {["근거·원고", "원고 승인", "콘텐츠 제작", "출고 검토"].map(
        (label, index) => (
          <li
            key={label}
            className={
              index < stage ? "done" : index === stage ? "current" : ""
            }
          >
            <span>
              {index < stage ? <Icon name="check" size={12} /> : index + 1}
            </span>
            {label}
          </li>
        ),
      )}
    </ol>
  );
}
