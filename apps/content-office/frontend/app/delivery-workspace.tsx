"use client";
import { DeliveryConsole } from "./delivery-console";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import type { Action, Artifact, Job, OutputKind, VoiceProfile } from "../lib/types";
import { completedOutputs, validReleaseOutputs, approvalIsCurrent, formatBytes, formatMoney, safeArtifactUrl, statusInfo, thumbnailArtifact, mainVideoFile, videoAwaitingClick } from "../lib/workflow";
import { Icon } from "./icons";
import deliveryStyles from "./delivery-view.module.css";
import { ProduceButton } from "./produce-button";
import { ThumbnailStudio } from "./thumbnail-studio";
import { InstagramPreview } from "./instagram-preview";
import { SaveToSourceLibrary } from "./save-to-source-library";
import { EditorialAssetsPanel } from "./editorial-assets-panel";
import { VersionHistoryPanel } from "./version-history-panel";
import { ImprovementPanel } from "./improvement-panel";
import { JobClipProfile } from "./job-clip-profile";
import { productionNext } from "../lib/production-next";
import { NewsletterPanel } from "./newsletter-panel";
import { OutputChoices, outputNames } from "./support-panels";
import { Badge, Empty, TaskProgress } from "./office-parts";

export function Delivery({
  youtubeConfigured,
  requestBlockedReason,
  voice,
  job,
  busy,
  action,
  onSourceReview,
}: {
  youtubeConfigured: boolean;
  requestBlockedReason?: string;
  voice?: VoiceProfile;
  job: Job;
  busy: boolean;
  action: (label: string, execute: () => Promise<unknown>, success: string) => Promise<true | string>;
  onSourceReview: () => void;
}) {
  const [preview, setPreview] = useState<string>();
  const [releaseVersion, setReleaseVersion] = useState<string>();
  const [mediaReviewed, setMediaReviewed] = useState(false);
  const [releaseOutputs, setReleaseOutputs] = useState<OutputKind[]>(() =>
    completedOutputs(job),
  );
  const [confirmedOutputs, setConfirmedOutputs] = useState<OutputKind[]>([]);
  const initializedOutputs = useRef(Boolean(job.manifest));
  useEffect(() => {
    if (!job.manifest) return;
    const allowed = completedOutputs(job);
    if (!initializedOutputs.current) {
      setReleaseOutputs(allowed);
      initializedOutputs.current = true;
    } else
      setReleaseOutputs((current) =>
        current.filter((key) => allowed.includes(key)),
      );
  }, [job.manifest?.hash, job.manifest?.completed_outputs?.join("|")]);
  const requiresMediaReview = confirmedOutputs.includes("video");
  const requiresThumbnail = releaseOutputs.includes("video");
  // 2026-11-02: an unclicked thumbnail no longer blocks approval②; the server confirms the recommended one.
  const thumbnailReady = !requiresThumbnail || Boolean(job.manifest?.selected_thumbnail_id) || Boolean(job.manifest?.thumbnail_candidates?.length);
  const files = job.manifest?.files ?? [];
  const nextProduction = productionNext(job);
  const blogFormats = [
    { name: "tistory.html", label: "HTML", format: "html" },
    { name: "tistory.md", label: "Markdown", format: "markdown" },
    { name: "naver.txt", label: "네이버 텍스트", format: "naver" },
  ].flatMap((format) => {
    const file = files.find((file) => file.name === format.name);
    return file ? [{ ...format, file }] : [];
  });
  const videoFile = mainVideoFile(files);
  const socialFormats = [
    { name: 'linkedin-personal.txt', label: 'LinkedIn', format: 'linkedin' },
    { name: 'threads-main.txt', label: 'Threads', format: 'threads' },
    { name: 'instagram-main-caption.txt', label: 'Instagram', format: 'instagram' },
  ].flatMap(format => {
    const file = files.find(file => file.name === format.name);
    return file ? [{ ...format, file }] : [];
  });
  const firstThumbnail = job.manifest?.thumbnail_candidates?.[0];
  const selected =
    files.find((file) => file.id === preview) ??
    blogFormats[0]?.file ??
    videoFile ??
    files[0];
  const current = selected && safeArtifactUrl(selected.url);
  const blogFormat = blogFormats.find((format) => format.file.id === selected?.id);
  const socialFormat = socialFormats.find(format => format.file.id === selected?.id);
  const textFormat = blogFormat ?? socialFormat;
  const previewUrl =
    textFormat && current
      ? `/api/jobs/${encodeURIComponent(job.id)}/blog-preview${textFormat.format === "html" ? "" : `?format=${textFormat.format}`}`
      : current;
  const isVideo =
    selected && (selected.kind === "video" || /\.mp4$/i.test(selected.name));
  const isImage = selected && /\.(png|jpg|jpeg|webp)$/i.test(selected.name);
  const instagramPreview = preview === 'instagram-cards-preview';
  return (
    <div className={deliveryStyles.root}>
      <div className="job-heading">
        <div>
          <Badge state={job.state} />
          <h2>{job.title}</h2>
          <p>{statusInfo(job.state).next}</p>
          {job.source_packet?.body && <SaveToSourceLibrary memo={{ title: job.source_packet.title || job.title, text: job.source_packet.body }} origin="artifact" originRef={job.id} mine />}
        </div>
        <span className="count-pill">제작 {files.length}개 · 검토 {(job.drafts??[]).reduce((n,d)=>n+(d.assets?.length??0),0)}개</span>
      </div>
      <nav aria-label="제작·전달 3단계"><ol className="delivery-flow">
        <li><button type="button" onClick={onSourceReview}>1 만들기</button></li>
        <li><a href={`#delivery-release-${job.id}`} aria-current={files.length && job.state !== 'release_approved' ? 'step' : undefined}>2 완성본 승인②</a></li>
        <li><a href={`#delivery-channels-${job.id}`} aria-current={job.state === 'release_approved' ? 'step' : undefined}>3 채널 전달</a></li>
      </ol></nav>
      <section className={deliveryStyles.overview} aria-label="출고 준비 요약">
        <div><p className={deliveryStyles.kicker}>내 콘텐츠 출고 데스크</p><h2>완성본을 확인하고, 출고를 결정하세요</h2><p>{!files.length ? nextProduction?.title || statusInfo(job.state).next : job.state === "release_approved" ? "승인된 패키지를 내려받고 채널별 전달 상태를 확인하세요." : "현재 제작물과 미승인 편집본을 구분해 살핀 뒤, 출고할 항목을 선택하세요."}</p></div>
        <dl className={deliveryStyles.metrics}><div><dt>현재 제작 파일</dt><dd>{files.length}<small>개</small></dd></div><div><dt>제작 완료 항목</dt><dd>{completedOutputs(job).length}<small>종</small></dd></div><div><dt>출고 승인②</dt><dd className={deliveryStyles.state}>{job.state === "release_approved" ? "승인 완료" : "확인 필요"}</dd></div></dl>
        <div className={deliveryStyles.quickActions}><a href={`#delivery-preview-${job.id}`} className="button primary">제작물 확인 <Icon name="arrow" size={16}/></a><a href={`#delivery-release-${job.id}`} className="button secondary">출고 단계로 이동</a><Link href={`/scripts/${encodeURIComponent(job.id)}`} className="button text">원고 수정</Link></div>
      </section>
      {requestBlockedReason && <p className="notice" role="status">{requestBlockedReason} 제작물 검토와 다운로드는 계속할 수 있습니다.</p>}
      {job.error && (
        <div className="notice error" role="alert">
          <Icon name="alert" size={18} />
          <span>{job.error}</span>
        </div>
      )}
      <ThumbnailStudio key={job.id} job={job} blockedReason={requestBlockedReason} action={action}/>
      <section className={deliveryStyles.section} aria-labelledby={`delivery-preview-${job.id}`}>
      <header className={deliveryStyles.sectionHeading}><span>01</span><div><h2 id={`delivery-preview-${job.id}`} data-outline-title="현재 제작물">현재 제작물</h2><p>지금 제작된 글·영상·이미지를 읽고 내려받으세요.</p></div></header>
      {files.length === 0 ? (
        <Empty
          title={
            job.state === "producing" || job.state === "production_queued"
              ? "콘텐츠를 제작하고 있어요"
              : "제작된 파일이 아직 없어요"
          }
          icon="package"
        >
          <strong>{nextProduction?.title}</strong>
          <span>{nextProduction?.detail}</span>
          {nextProduction?.href && <Link className="button primary" href={nextProduction.href} onNavigate={(event) => {
            if (nextProduction.href === "/settings") return;
            event.preventDefault();
            onSourceReview();
          }}>
            {nextProduction.href === "/settings" ? "작업 시간 열기" : "현재 원고 검토·승인①으로 이동"}
          </Link>}
          {job.state === "source_approved" && (
            <ProduceButton
              key={`produce-${job.source_hash}-${job.clip_profile_override?.selected_at??'global'}`}
              jobId={job.id}
              className="button primary"
              disabled={busy || Boolean(requestBlockedReason)}
              onProduce={(confirmPaidClips) =>
                void action(
                  "콘텐츠 제작",
                  () => api.produce(job.id, confirmPaidClips),
                  "선택한 콘텐츠 제작을 요청했습니다.",
                )
              }
            >
              제작 시작
              <Icon name="arrow" size={17} />
            </ProduceButton>
          )}
        </Empty>
      ) : (
        <>
          <section className="preview-toolbar" aria-label="제작물 읽기">
            <h3>현재 제작물 미리보기</h3>
            <div className="preview-output-buttons" role="group" aria-label="제작물 보기">
              {socialFormats.filter(format => format.format !== 'instagram').map(format => <button key={format.file.id} type="button"
                className={`button ${!instagramPreview && socialFormat?.file.id === format.file.id ? 'primary' : 'secondary'}`}
                aria-pressed={!instagramPreview && socialFormat?.file.id === format.file.id}
                onClick={() => setPreview(format.file.id)}>{format.label} 글 읽기</button>)}
              <button type="button" className={`button ${instagramPreview ? 'primary' : 'secondary'}`} aria-pressed={instagramPreview}
                onClick={() => setPreview('instagram-cards-preview')}>Instagram 카드뉴스</button>
              {blogFormats.length > 0 && (
                <button
                  className={`button ${!instagramPreview && blogFormat ? "primary" : "secondary"}`}
                  aria-pressed={!instagramPreview && Boolean(blogFormat)}
                  onClick={() => setPreview(blogFormats[0].file.id)}
                >
                  <Icon name="file" size={18} />블로그 읽기
                </button>
              )}
              {videoFile && (
                <button
                  className={`button ${!instagramPreview && isVideo ? "primary" : "secondary"}`}
                  aria-pressed={!instagramPreview && Boolean(isVideo)}
                  onClick={() => setPreview(videoFile.id)}
                >
                  <Icon name="play" size={18} />영상 보기
                </button>
              )}
            </div>
            {!instagramPreview && blogFormat && (
              <div className="preview-formats" role="group" aria-label="블로그 파일 형식">
                {blogFormats.map(({ file, label }) => (
                  <button
                    key={file.id}
                    aria-pressed={selected?.id === file.id}
                    onClick={() => setPreview(file.id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {!instagramPreview && <div className="preview-heading">
              <div>
                <strong>{socialFormat ? `${socialFormat.label}에 전달할 원고` : blogFormat ? "제작된 블로그 본문" : selected?.name}</strong>
                <p>출고 승인 전에도 읽고 내려받을 수 있습니다.</p>
              </div>
              {current && (
                <div className="preview-file-actions">
                  <a href={current} target="_blank" rel="noopener noreferrer" aria-label="원본 파일 새 창에서 보기">
                    원본 보기<Icon name="arrow" size={14} />
                  </a>
                  <a href={current} download={selected.name} aria-label="현재 파일 다운로드">
                    다운로드<Icon name="download" size={15} />
                  </a>
                </div>
              )}
            </div>}
          </section>
          <div className="delivery-note">
            <Icon name="source" size={16} />
            <span>
              현재 파일 버전 <code>{job.manifest?.hash.slice(0, 12)}</code> ·
              미리보기로 내용을 확인한 후 출고를 승인하세요.
            </span>
          </div>
          {instagramPreview ? <InstagramPreview key={`${job.id}-${job.manifest?.hash}`} job={job}/> : <div className={`artifact-preview ${textFormat ? "blog-preview" : ""}`}>
            {!current ? (
              <p>허용된 로컬 파일 주소를 확인할 수 없습니다.</p>
            ) : isVideo ? (
              <video
                controls
                preload="metadata"
                src={current}
                aria-label={selected.name}
              />
            ) : isImage ? (
              <img src={current} alt={selected.name} />
            ) : (
              <iframe
                sandbox=""
                title={textFormat ? `${job.title} · ${textFormat.label}` : selected.name}
                src={previewUrl ?? undefined}
              />
            )}
          </div>}
          {!instagramPreview && !textFormat && (
            <ThumbnailChoices
              job={job}
              busy={busy}
              action={action}
              onPreview={setPreview}
            />
          )}
          {isVideo && voice?.name && <section className="voice-profile" aria-label="음성 제작 설정"><Icon name="play" size={18}/><div><strong>새 영상의 음성 설정: {voice.name}</strong><p>{voice.paid?"유료 음성 프로필":"유료 음성 호출 없음"}{voice.job_cap_krw!=null?` · 음성 작업당 상한 ${formatMoney(voice.job_cap_krw)}원`:""}{voice.automatic_fallback===false?" · 자동 대체 없음":""}</p>{voice.note&&<p>{voice.note}</p>}</div></section>}
          <details className="delivery-files">
            <summary>전체 제작 파일 {files.length}개 보기</summary>
            <div className="file-list">
              {files.map((file) => (
                <ArtifactRow
                  file={file}
                  key={file.id}
                  active={file.id === selected?.id}
                  onPreview={() => setPreview(file.id)}
                />
              ))}
            </div>
          </details>
        </>
      )}
      </section>
      <section className={deliveryStyles.section} aria-labelledby={`delivery-release-${job.id}`}>
      <header className={deliveryStyles.sectionHeading}><span>02</span><div><h2 id={`delivery-release-${job.id}`} data-outline-title="완성본 승인②">완성본 승인②</h2><p>완성본과 승인할 파일 범위를 확인하세요. 계정 선택과 전송 요청은 다음 ‘채널 전달’에서 진행합니다.</p></div></header>
      {files.length === 0 ? <p className={deliveryStyles.empty}>제작물이 준비되면 이곳에서 출고 항목을 선택할 수 있어요.</p> : <>
          {requiresThumbnail && !job.manifest?.selected_thumbnail_id && <div className={deliveryStyles.attention} role="status">
            <strong>{thumbnailReady ? "추천 썸네일로 출고돼요." : "썸네일 후보가 아직 없어요."}</strong>
            <p>{thumbnailReady ? "★ 추천 표시된 썸네일이 출고 승인 때 함께 확정돼요. 다른 썸네일을 쓰려면 먼저 골라 주세요." : "영상을 다시 제작하면 썸네일 후보가 만들어져요."}</p>
            <a className="button secondary small" href={`#delivery-preview-${job.id}`}
              onClick={() => setPreview(videoFile?.id ?? (firstThumbnail ? thumbnailArtifact(firstThumbnail).id : undefined))}>
              영상·썸네일 확인
            </a>
          </div>}
          {videoAwaitingClick(job) && <div className={deliveryStyles.attention} role="status">
            <strong>영상은 아직 만들지 않았어요</strong>
            <p>블로그와 카드는 준비됐어요. 영상은 예상 비용을 확인하고 눌러야 만들어요. 영상을 만들면 출고 승인②를 한 번 더 받아요.</p>
            <ProduceButton
              key={`video-stage-${job.source_hash}-${job.clip_profile_override?.selected_at??'global'}`}
              jobId={job.id}
              stage="video"
              className="button primary small"
              disabled={busy || Boolean(requestBlockedReason) || !["release_review", "partial_release_review", "release_approved"].includes(job.state)}
              onProduce={(confirmPaidClips) =>
                void action(
                  "영상 만들기",
                  () => api.produce(job.id, confirmPaidClips, "video"),
                  "영상 제작을 요청했어요. 끝나면 출고 승인②에서 같이 확인해요.",
                )
              }
            >
              영상 만들기
            </ProduceButton>
          </div>}
          <OutputChoices
            job={job}
            selected={releaseOutputs}
            onChange={(outputs) => {
              setReleaseOutputs(outputs);
              setReleaseVersion(undefined);
              setMediaReviewed(false);
            }}
            busy={busy || !["release_review", "partial_release_review"].includes(job.state)}
          />
          <div className="approval-panel">
            <div>
              <h3>
                {job.state === "release_approved"
                  ? "완성본 승인②를 마쳤습니다"
                  : "완성본을 확인하고 승인하세요"}
              </h3>
              <p>
                이 승인은 현재 파일 판본과 사용 범위를 확인합니다. 외부 전달은
                아래 ‘채널 전달’에서 별도로 요청하세요. 기존에 허용한 자동 준비 정책과 대기 요청은 유지됩니다.
              </p>
              {job.state === "release_approved" &&
                job.release_approval?.outputs && (
                  <p>
                    승인된 출고 범위:{" "}
                    {job.release_approval.outputs
                      .map((key) => outputNames[key])
                      .join(", ")}
                  </p>
                )}
            </div>
            <div className="approval-actions">
              {["release_review", "partial_release_review"].includes(
                job.state,
              ) && (
                <>
                  <button
                    className="button text"
                    disabled={busy}
                    onClick={() =>
                      void action(
                        "출고 거절",
                        () =>
                          api.reviewRelease(
                            job.id,
                            job.manifest!.hash,
                            "rejected",
                          ),
                        "출고를 거절했습니다. 운영 기록에서 다음 조치를 확인하세요.",
                      )
                    }
                  >
                    출고 거절
                  </button>
                  <button
                    className="button primary"
                    disabled={
                      busy ||
                      !validReleaseOutputs(job, releaseOutputs) ||
                      !thumbnailReady
                    }
                    onClick={() => {
                      setMediaReviewed(false);
                      setConfirmedOutputs([...releaseOutputs]);
                      setReleaseVersion(job.manifest?.hash);
                    }}
                  >
                    <Icon name="check" size={17} />
                    출고 승인
                  </button>
                </>
              )}
              {job.state === "release_approved" && (
                <>
                  <span className="badge green">
                    <Icon name="check" size={14} />
                    완성본 승인 완료
                  </span>
                  <a className="button primary" href={`#delivery-channels-${job.id}`}>채널 전달로 이동 <Icon name="arrow" size={16}/></a>
                  <a
                    className="button secondary"
                    href={`/api/jobs/${encodeURIComponent(job.id)}/package`}
                    download
                  >
                    <Icon name="download" size={17} />
                    출고 패키지 다운로드
                  </a>
                </>
              )}
            </div>
          </div>
          {releaseVersion && (
            <div
              className="confirm-panel"
              role="region"
              aria-label="출고 승인 확인"
            >
              <h3>현재 파일 버전을 출고 승인할까요?</h3>
              <p>
                파일 목록과 버전 {releaseVersion.slice(0, 12)}에 대한
                승인입니다. 이 화면에서 새 계정은 지정하지 않습니다. 기존 허용 정책과 대기 요청은 유지되며, 새 계정의 전달은 승인 후 ‘채널 전달’에서 진행합니다. 출고
                항목:{" "}
                {confirmedOutputs.map((key) => outputNames[key]).join(", ")}
              </p>
              {!approvalIsCurrent(releaseVersion, job.manifest?.hash) && (
                <p className="critical-issue">
                  파일 버전이 변경됐습니다. 새 파일을 확인한 뒤 다시 승인하세요.
                </p>
              )}
              {requiresMediaReview && (
                <label className="media-review-check">
                  <input
                    type="checkbox"
                    checked={mediaReviewed}
                    disabled={
                      busy ||
                      !approvalIsCurrent(releaseVersion, job.manifest?.hash)
                    }
                    onChange={(event) => setMediaReviewed(event.target.checked)}
                  />
                  <span>영상 재생·음성·자막을 확인했습니다</span>
                </label>
              )}
              <div>
                <button
                  className="button secondary small"
                  onClick={() => setReleaseVersion(undefined)}
                >
                  돌아가기
                </button>
                <button
                  className="button primary small"
                  disabled={
                    busy ||
                    !["release_review", "partial_release_review"].includes(
                      job.state,
                    ) ||
                    !validReleaseOutputs(job, confirmedOutputs) ||
                    (requiresMediaReview && !mediaReviewed) ||
                    !thumbnailReady ||
                    !approvalIsCurrent(releaseVersion, job.manifest?.hash)
                  }
                  onClick={() =>
                    void action(
                      "출고 승인",
                      async () => {
                        await api.reviewRelease(
                          job.id,
                          releaseVersion,
                          "approved",
                          mediaReviewed,
                          confirmedOutputs,
                        );
                        setReleaseVersion(undefined);
                      },
                      "완성본 승인②를 저장했습니다. ‘채널 전달’에서 계정과 전달 방식을 확인하세요. 이 화면에서 새 계정은 지정하지 않았습니다. 기존 허용 정책과 대기 요청은 유지됩니다.",
                    )
                  }
                >
                  {busy ? "출고 승인 저장 중…" : "이 파일 버전 승인하기"}
                </button>
              </div>
            </div>
          )}
        </>}
      </section>
      <section className={deliveryStyles.section} aria-labelledby={`delivery-channels-${job.id}`}>
      <header className={deliveryStyles.sectionHeading}><span>03</span><div><h2 id={`delivery-channels-${job.id}`} data-outline-title="채널 전달">채널 전달</h2><p>출고 승인과 실제 플랫폼 전달 상태를 각각 확인하세요.</p></div></header>
        <DeliveryConsole key={`delivery-console-${job.id}`} job={job} youtubeConfigured={youtubeConfigured} requestBlockedReason={requestBlockedReason} busy={busy} action={action} />
        <details className={deliveryStyles.disclosure}><summary>뉴스레터 회차 · 별도 승인③</summary><NewsletterPanel key={`newsletter-${job.id}`} job={job} busy={busy} action={action} /></details>
      </section>
      <section className={deliveryStyles.section} aria-labelledby={`delivery-history-${job.id}`}>
      <header className={deliveryStyles.sectionHeading}><span>04</span><div><h2 id={`delivery-history-${job.id}`} data-outline-title="편집본·이전 기록">편집본·이전 기록</h2><p>미승인 새 편집본은 현재 제작물과 구분해서 검토하세요.</p></div></header>
      <EditorialAssetsPanel job={job} />
      <VersionHistoryPanel key={`history-${job.id}`} job={job} />
      <details className={deliveryStyles.disclosure}><summary>개선 요청과 추가 영상 설정</summary><ImprovementPanel key={job.id} job={job} /><JobClipProfile key={`clip-${job.id}`} job={job} busy={busy} action={action} /></details>
      <TaskProgress job={job} busy={busy} requestBlockedReason={requestBlockedReason} action={action} />
      </section>
    </div>
  );
}

function ThumbnailChoices({
  job,
  busy,
  action,
  onPreview,
}: {
  job: Job;
  busy: boolean;
  action: Action;
  onPreview: (id: string) => void;
}) {
  const candidates = job.manifest?.thumbnail_candidates ?? [];
  if (job.thumbnail_studio?.source_hash === job.source_hash && job.thumbnail_studio?.candidates?.length) return null;
  if (!candidates.length) return null;
  const scoreLabels: Record<string, string> = {
    readability: "가독성",
    clarity: "명확성",
    relevance: "관련성",
    hook: "후크",
    total: "종합",
    compliance: "근거 준수",
    visual: "시각 구성",
    layout: "구성",
    text_fit: "텍스트 배치",
    contrast: "대비",
    overall: "종합",
  };
  return (
    <section className="thumbnail-section">
      <div className="section-heading">
        <div>
          <p className="eyebrow">THUMBNAIL CONTACT SHEET</p>
          <h3>어떤 첫인상을 전할까요?</h3>
        </div>
        <span className="count-pill">{candidates.length}안 비교</span>
      </div>
      <p className="thumbnail-note">
        이미지를 눌러 크게 보고, 출고할 썸네일 한 안을 선택하세요. 점수는 로컬
        편집 기준이며 클릭 성과 예측이 아닙니다.
      </p>
      <div className="thumbnail-grid">
        {candidates.map((candidate, index) => {
          const artifact = thumbnailArtifact(candidate);
          const url = safeArtifactUrl(artifact.url);
          const selected = artifact.id === job.manifest?.selected_thumbnail_id;
          return (
            <article
              className={`thumbnail-card ${selected ? "selected" : ""}`}
              key={artifact.id}
            >
              <button
                className="thumbnail-image"
                disabled={!url}
                onClick={() => onPreview(artifact.id)}
                aria-label={`썸네일 ${index + 1} 크게 보기`}
              >
                {url ? (
                  <img
                    src={url}
                    alt={candidate.title || `썸네일 후보 ${index + 1}`}
                    loading="lazy"
                  />
                ) : (
                  <span>파일 주소 확인 필요</span>
                )}
              </button>
              <div className="thumbnail-card-body">
                <div className="thumbnail-badges">
                  <span className="thumbnail-number">
                    {(index + 1).toString().padStart(2, "0")}
                  </span>
                  {selected ? (
                    <span className="badge green">최종 선택</span>
                  ) : artifact.id === job.manifest?.best_candidate_id ? (
                    <span className="badge neutral">편집 추천</span>
                  ) : null}
                </div>
                <h4>{candidate.title || artifact.name}</h4>
                {candidate.subtitle && <p>{candidate.subtitle}</p>}
                <span className="thumbnail-angle">
                  {[candidate.angle, candidate.layout]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {candidate.scores && (
                  <div className="thumbnail-scores">
                    {Object.entries(candidate.scores).map(([key, score]) => (
                      <span key={key}>
                        {scoreLabels[key] || key} <b>{score}</b>
                      </span>
                    ))}
                  </div>
                )}
                <button
                  className={`button small ${selected ? "secondary" : "primary"}`}
                  disabled={
                    busy ||
                    selected ||
                    !["release_review", "partial_release_review"].includes(
                      job.state,
                    )
                  }
                  aria-label={`썸네일 ${index + 1} 선택`}
                  onClick={() =>
                    void action(
                      "최종 썸네일 선택",
                      () => api.selectThumbnail(job.id, artifact.id),
                      "최종 썸네일을 저장했습니다. 파일 버전이 바뀌어 현재 패키지로 출고 검토가 필요합니다.",
                    )
                  }
                >
                  {selected ? (
                    <>
                      <Icon name="check" size={13} />
                      선택한 썸네일
                    </>
                  ) : (
                    "이 안으로 선택"
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!job.manifest?.selected_thumbnail_id && (
        <p className="thumbnail-pending">
          고르지 않으면 ★ 추천 썸네일이 출고 승인 때 확정돼요.
        </p>
      )}
    </section>
  );
}

function ArtifactRow({
  file,
  active,
  onPreview,
}: {
  file: Artifact;
  active: boolean;
  onPreview: () => void;
}) {
  const url = safeArtifactUrl(file.url);
  return (
    <div className={`file-row ${active ? "active" : ""}`}>
      <span className="file-icon">
        <Icon name={/\.mp4$/i.test(file.name) ? "play" : "file"} size={18} />
      </span>
      <button className="file-name" onClick={onPreview}>
        <strong>{file.name}</strong>
        <span>
          {file.kind} · {formatBytes(file.size)}
          {file.sha256 ? ` · SHA256 ${file.sha256.slice(0, 10)}` : ""}
        </span>
      </button>
      {url ? (
        <a
          href={url}
          download={file.name}
          className="icon-button"
          aria-label={`${file.name} 다운로드`}
        >
          <Icon name="download" size={18} />
        </a>
      ) : (
        <span className="muted">파일 경로 확인 필요</span>
      )}
    </div>
  );
}
