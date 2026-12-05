"use client";
import { ActionFeedback } from "./action-feedback";
import { JobTrash, jobTrashWorking, type JobTrashRequest } from "./job-trash";
import ArtifactLibrary from "./artifact-library";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { officeHref, officeRoute, type View } from "../lib/navigation";
import { draftableNews, filterNews, newsSegment, newsSegments, newsEmptyState, newsSort, newsSorts, sortNews, newsHref, newsTab } from "../lib/news";
import { DecisionHome } from "./decision-home";
import { CreateWizard } from "./create-wizard";
import { BenchmarkWorkspace } from "./benchmark-workspace";
import { api, OfficeApiError } from "../lib/api";
import { createDashboardRefreshGuard } from "../lib/dashboard-refresh";
import type { Dashboard, Job } from "../lib/types";
import { createJobRefreshGuard, formatDate, remainingWindow, statusInfo, toggleArticle, workWindowBlockedReason } from "../lib/workflow";
import { Icon } from "./icons";
import { PageOutline } from "./page-outline";
import { CommandPalette, ThemeSwitch } from "./command-palette";
import { WorldView } from "./world-view";
import { reuseUnchangedJob } from "../lib/job-snapshot";
import { filterJobs, jobFilterStates, includeOpenedJobs, prioritizeActiveJob } from "../lib/job-filters";
import { SettingsPanel } from "./settings-panel";
import { PipelineStudio as ArchitectureView } from "./pipeline-studio";
import { updateBriefDrafts, type BriefDraft, type BriefDraftUpdate } from "../lib/briefs";
import { updateOfferDrafts, type OfferDraft, type OfferDraftUpdate } from "../lib/offer";
import type { IdeaSourcesDraft } from "../lib/ideas";
import { QuestionsPanel } from "./questions-panel";
import { OwnedSourceIntake } from "./owned-source-intake";
import { SourceLibraryPanel } from "./source-library-panel";
import { withoutOAuthParams, youtubeOAuthResult } from "../lib/youtube-oauth";
import { IdeaBank, KnowledgeDrawer, type IntakeDraft } from "./support-panels";
import { Badge, Empty, BudgetStrip } from "./office-parts";
import { ArticleCard } from "./article-card";
import { Studio, type LocalDraft } from "./studio";
import { Delivery } from "./delivery-workspace";
import { Activity } from "./activity-log";

const views: { id: View; title: string; icon: string; en: string; group: string; hint: string }[] = [
  { id: "home", title: "내 결정 대기", icon: "inbox", en: "DECISIONS", group: "오늘", hint: "승인과 검토가 필요한 일" },
  { id: "create", title: "새 글 만들기", icon: "pen", en: "CREATE", group: "만들기", hint: "주제부터 원고까지 다섯 단계" },
  { id: "plans", title: "기획·독자 질문", icon: "idea", en: "PLANNING", group: "만들기", hint: "기획 은행과 독자 질문" },
  { id: "news", title: "오늘의 뉴스", icon: "news", en: "DAILY BRIEFING", group: "만들기", hint: "공식 뉴스와 플랫폼 소식" },
  { id: "studio", title: "콘텐츠 작업실", icon: "studio", en: "CONTENT STUDIO", group: "만들기", hint: "원고 편집과 검수" },
  { id: "delivery", title: "제작·출고함", icon: "package", en: "PRODUCTION & DELIVERY", group: "만들기", hint: "완성본 승인과 채널 전달" },
  { id: "sources", title: "자료 창고", icon: "library", en: "SOURCE LIBRARY", group: "자료", hint: "근거로 쓸 링크와 메모" },
  { id: "world", title: "오피스 월드", icon: "map", en: "OFFICE WORLD", group: "운영", hint: "팀과 진행 중인 작업 한눈에" },
  { id: "settings", title: "제작 설정", icon: "sliders", en: "SETTINGS & CONNECTIONS", group: "운영", hint: "음성, 이미지, 키, 작업 시간" },
  { id: "activity", title: "운영 기록", icon: "history", en: "OFFICE LOG", group: "운영", hint: "오피스가 실제로 한 일" },
  { id: "architecture", title: "파이프라인", icon: "workflow", en: "PIPELINE", group: "운영", hint: "기획부터 출고까지 흐름" },
];

// Draft (~3 min) + review + production (~10-15 min) fit comfortably; same default as the settings page.
const NEWS_WINDOW_MINUTES = 120;

export default function Office({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const route = officeRoute(pathname);
  const view = route.view;
  const libraryActive = view === 'delivery' && !search.get('job') && search.get('mode') !== 'jobs';
  const segment = newsSegment(search.get("seg"));
  const articleSort = newsSort(search.get("sort"));
  const officialNews = newsTab(search.get("tab")) === "official";
  const managePlatformSources = search.get("tab") === "competitors";
  const benchmarkActive = view === "news" && !officialNews;
  const [newsVisited, setNewsVisited] = useState(view === "news");
  const [plansVisited, setPlansVisited] = useState(view === "plans");
  const [benchmarkVisited, setBenchmarkVisited] = useState(benchmarkActive);
  useEffect(() => {
    // On phones the menu is one sideways row; keep the current screen's tab in view.
    if (!window.matchMedia("(max-width: 740px)").matches) return;
    document.querySelector<HTMLElement>(".sidebar nav .nav-item.active")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [view]);

  useEffect(() => {
    if (view === "news") setNewsVisited(true);
    if (view === "plans") setPlansVisited(true);
    if (benchmarkActive) setBenchmarkVisited(true);
  }, [view, benchmarkActive]);
  const [localDrafts, setLocalDrafts] = useState<Record<string, LocalDraft>>(
    {},
  );
  const [intakeDrafts, setIntakeDrafts] = useState<Record<string, IntakeDraft>>(
    {},
  );
  const [briefDrafts, setBriefDrafts] = useState<Record<string, BriefDraft>>({});
  const [offerDrafts, setOfferDrafts] = useState<Record<string, OfferDraft>>({});
  const [ideaSourcesDrafts, setIdeaSourcesDrafts] = useState<Record<string, IdeaSourcesDraft>>({});
  const [trashRequest,setTrashRequest]=useState<JobTrashRequest>();
  const updateIdeaSourcesDraft = useCallback((id: string, draft: IdeaSourcesDraft | null) => {
    setIdeaSourcesDrafts((previous) => {
      if (!draft && !previous[id]) return previous;
      if (draft === previous[id]) return previous;
      const next = { ...previous };
      if (draft) next[id] = draft;
      else delete next[id];
      return next;
    });
  }, []);
  const updateBriefDraft = useCallback((job: Job, update: BriefDraftUpdate) => {
    setBriefDrafts((current) => updateBriefDrafts(current, job, update));
  }, []);
  const updateOfferDraft = useCallback((job: Job, update: OfferDraftUpdate) => {
    setOfferDrafts((current) => updateOfferDrafts(current, job, update));
  }, []);
  const hasUnsavedDrafts =
    Object.keys(localDrafts).length > 0 || Object.keys(intakeDrafts).length > 0 || Object.keys(briefDrafts).length > 0 || Object.keys(ideaSourcesDrafts).length > 0 || Object.keys(offerDrafts).length > 0;
  useEffect(() => {
    if (!hasUnsavedDrafts) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedDrafts]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [autoDraftNews, setAutoDraftNews] = useState(true);
  const [activeId, setActiveId] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [dashboardError, setDashboardError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [articleLimit, setArticleLimit] = useState(9);
  const newsGrid = useRef<HTMLDivElement>(null);
  const newsFocusIndex = useRef<number | null>(null);
  const showNews = (limit: number, focusIndex: number) => {
    newsFocusIndex.current = focusIndex;
    setArticleLimit(limit);
  };
  useEffect(() => {
    const index = newsFocusIndex.current;
    if (index === null) return;
    newsFocusIndex.current = null;
    const target = index < 0 ? document.getElementById('news-heading') : newsGrid.current?.children[index] as HTMLElement | undefined;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [articleLimit]);
  const [jobQuery, setJobQuery] = useState("");
  const [jobStateFilter, setJobStateFilter] = useState("all");
  const [jobOutputFilter, setJobOutputFilter] = useState("all");
  const [now, setNow] = useState(Date.now());
  const [lastLoaded, setLastLoaded] = useState<string>();
  const [ideaRefresh, setIdeaRefresh] = useState(0);
  const alive = useRef(true);
  const dashboardRefresh = useRef(createDashboardRefreshGuard());
  const jobRefresh = useRef(createJobRefreshGuard());
  const sourceReviewTarget = useRef<string | null>(null);
  const selectJob = useCallback((id: string) => {
    if (id !== jobRefresh.current.activeId) {
      jobRefresh.current.select(id);
      setJob(null);
    }
    setActiveId(id);
  }, []);

  const setView = (next: View) => router.push(officeHref(next, jobRefresh.current.activeId));
  const routeJob = route.jobId || (view === "delivery" ? search.get("job") : null);
  useEffect(() => { if (routeJob) selectJob(routeJob); }, [routeJob, selectJob]);
  useEffect(() => {
    if (view !== "news" || pathname !== '/news' || !officialNews) return;
    if (search.has("seg")) {
      try { localStorage.setItem("heobrain-news-segment-v1", segment); } catch { /* Storage can be disabled. */ }
    } else {
      let remembered = newsSegment(null);
      try { remembered = newsSegment(localStorage.getItem("heobrain-news-segment-v1")); } catch { /* URL still works. */ }
      if (remembered !== "all") router.replace(newsHref(remembered, articleSort), { scroll: false });
    }
  }, [view, pathname, officialNews, segment, articleSort, search, router]);
  useEffect(() => {
    if (view !== 'plans') return;
    const moveLegacyCompetitors = () => {
      if (window.location.hash === '#competitors') router.replace('/news?tab=competitors');
    };
    moveLegacyCompetitors();
    window.addEventListener('hashchange', moveLegacyCompetitors);
    return () => window.removeEventListener('hashchange', moveLegacyCompetitors);
  }, [view, router]);
  const loadDashboard = useCallback(async (force = false) => {
    const ticket = dashboardRefresh.current.begin(force);
    if (!ticket) return;
    try {
      const data = await dashboardRefresh.current.wait(ticket, api.dashboard());
      if (!alive.current || !dashboardRefresh.current.isCurrent(ticket)) return;
      setDashboard(data);
      setConnected(true);
      setDashboardError("");
      setLastLoaded(new Date().toISOString());
      if (!jobRefresh.current.activeId) selectJob(data.jobs?.[0]?.id || "");
      setSelected((current) =>
        current.filter((id) =>
          data.articles.some((article) => article.id === id && article.source_readable !== false),
        ),
      );
    } catch (cause) {
      if (alive.current && dashboardRefresh.current.isCurrent(ticket)) {
        setConnected(false);
        setDashboardError(
          cause instanceof Error
            ? cause.message
            : "오피스에 연결하지 못했습니다.",
        );
      }
    } finally {
      if (dashboardRefresh.current.settle(ticket) && alive.current) setLoading(false);
    }
  }, [selectJob]);

  // YouTube 채널 연결(OAuth) 콜백이 /?youtube=… 로 돌려보내면 결과를 한 번 알리고 주소창을 정리합니다.
  useEffect(() => {
    const result = youtubeOAuthResult(window.location.search);
    if (!result) return;
    if (result.kind === "success") setNotice(result.message);
    else setError(result.message);
    const clean = new URL(withoutOAuthParams(window.location.href), window.location.origin);
    router.replace(`/settings${clean.search}${clean.hash}`);
  }, [router]);

  useEffect(() => {
    alive.current = true;
    dashboardRefresh.current.activate(!document.hidden);
    void loadDashboard();
    const visibilityChanged = () => {
      dashboardRefresh.current.setVisible(!document.hidden);
      if (!document.hidden) {
        setNow(Date.now());
        void loadDashboard(true);
      }
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    const timer = setInterval(() => {
      if (document.hidden) return;
      void loadDashboard();
      setNow(Date.now());
    }, 5_000);
    return () => {
      alive.current = false;
      dashboardRefresh.current.deactivate();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [loadDashboard]);

  const loadJob = useCallback(async (id = jobRefresh.current.activeId) => {
    const ticket = jobRefresh.current.begin(id);
    if (!ticket) return;
    try {
      const data = await api.job(id);
      const current = jobRefresh.current.settle(ticket);
      if (alive.current && current) setJob(previous => reuseUnchangedJob(previous, data));
    } catch (cause) {
      if (jobRefresh.current.settle(ticket) && alive.current) throw cause;
    }
  }, []);

  useEffect(() => {
    if (!activeId) return;
    let current = true;
    const fetchJob = async () => {
      if (!current || document.hidden) return;
      try {
        await loadJob(activeId);
      } catch (cause) {
        if (current)
          setError(
            cause instanceof Error ? cause.message : "작업을 읽지 못했습니다.",
          );
      }
    };
    setJob(null);
    void fetchJob();
    document.addEventListener("visibilitychange", fetchJob);
    const timer = setInterval(() => void fetchJob(), 4_000);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", fetchJob);
    };
  }, [activeId, loadJob]);

  async function action(
    label: string,
    execute: () => Promise<unknown>,
    success: string,
  ): Promise<true | string> {
    if (busy) return "이미 처리 중입니다";
    if (!connected) { setError("오피스 연결이 끊겨 요청을 보내지 않았습니다. 연결을 확인해 주세요."); return "연결을 확인해 주세요"; }
    const targetJobId = jobRefresh.current.activeId;
    setBusy(label);
    setError("");
    setNotice("");
    let saved = false;
    try {
      await execute();
      saved = true;
      jobRefresh.current.invalidate(targetJobId);
      await Promise.all([loadDashboard(true), loadJob()]);
      setNotice(success);
      return true;
    } catch (cause) {
      jobRefresh.current.invalidate(targetJobId);
      const message =
        cause instanceof Error ? cause.message : "요청을 처리하지 못했습니다.";
      if (saved) {
        setNotice(`${success} 화면 새로고침에 실패했습니다. 저장된 요청을 다시 보내지 말고 상태를 새로 조회하세요.`);
        return true;
      }
      if (cause instanceof OfficeApiError && cause.status === 409) {
        try {
          await loadJob();
          setError(
            `${message} 최신 작업을 조회했습니다. 수정 내용을 보존한 채 새 버전을 확인하세요.`,
          );
        } catch {
          setError(
            `${message} 최신 작업 조회도 실패했습니다. 연결을 확인해 주세요.`,
          );
        }
      } else setError(message);
      return message;
    } finally {
      setBusy("");
    }
  }

  async function createJobs() {
    let openedNotice = "선택한 뉴스의 작업을 열었습니다.";
    const ok = await action(
      "작업 만들기",
      async () => {
        // One click: when auto drafting is on and the work window is closed, the button says it opens 120 minutes.
        if (autoDraftNews && requestBlockedReason) await api.startWindow(NEWS_WINDOW_MINUTES);
        const result = await api.createJobs(selected, autoDraftNews);
        const reused = result.jobs.some(item => dashboard?.jobs.some(old => old.id === item.id));
        const states = result.draft_requests ?? [];
        const next = states.find(item => item.reason);
        openedNotice = `${reused ? "같은 뉴스의 기존 작업을 다시 열었습니다." : "뉴스 작업을 만들었습니다."} ${next?.reason ?? (states.some(item => item.state === "queued" || item.state === "running") ? "원고 생성·비평·평가를 자동 요청했습니다. 아래 진행 상태를 확인하세요." : "원고와 검수 결과는 현재 작업에서 확인하세요.")}`;
        const opened = result.jobs[0];
        if (!opened) throw new Error("열 작업을 확인하지 못했습니다. 선택한 뉴스는 유지했습니다.");
        openCreatedJobs(result.jobs);
        setSelected([]);
      },
      "선택한 뉴스의 작업을 맨 위로 열었습니다. 같은 뉴스는 기존 작업을 이어갑니다. 원고 생성은 작업 시간을 연 뒤 시작하세요.",
    );
    if (ok === true) setNotice(openedNotice);
  }

  const jobs = dashboard?.jobs ?? [];
  const visibleJobs = prioritizeActiveJob(filterJobs(jobs, jobQuery, jobStateFilter, jobOutputFilter), activeId);
  const clearJobFilters = () => { setJobQuery(""); setJobStateFilter("all"); setJobOutputFilter("all"); };
  function openCreatedJobs(opened: Job[]) {
    if (!opened.length) return;
    setDashboard(current => current ? {...current, jobs:includeOpenedJobs(current.jobs, opened)} : current);
    clearJobFilters();
    selectJob(opened[0].id);
    router.push(officeHref("studio", opened[0].id));
  }
  const draftable = draftableNews(dashboard?.articles ?? []);
  const articles = draftable.rows;
  const visibleArticles = sortNews(filterNews(articles, segment), articleSort);
  const sources = dashboard?.source_registry ?? [];
  const relevantSources = sources.filter(source => segment === "all" || source.segment === segment);
  const emptyNews = newsEmptyState(segment, articles.length, relevantSources.length, Boolean(dashboard?.feed_report?.checked_at), Boolean(dashboard?.feed_report?.partial_failure));
  const reviewCount = jobs.filter(
    (item) => item.state === "source_review" || item.state === "release_review",
  ).length;
  const end =
    dashboard?.window?.authorized_end ??
    dashboard?.window?.end ??
    dashboard?.window?.ends_at ??
    dashboard?.window?.end_at;
  const currentView = views.find((item) => item.id === view)!;
  const budget = dashboard?.budget;
  const visibleError = error || dashboardError;
  const requestBlockedReason = workWindowBlockedReason(dashboard?.window, now);

  return (
    <div className="office-shell">
      <a href="#main-content" className="skip-link">
        본문으로 이동
      </a>
      <aside className="sidebar">
        <button
          className="brand"
          onClick={() => setView("home")}
          aria-label="HeoBrain 내 결정 대기"
        >
          <span className="brand-mark">
            h<span>•</span>
          </span>
          <span>
            HeoBrain<small>콘텐츠 오피스</small>
          </span>
        </button>
        <nav aria-label="오피스 메뉴">
          {views.map((item, index) => (<Fragment key={item.id}>
            {item.group !== views[index - 1]?.group && <div className="nav-group-label" aria-hidden="true">{item.group}</div>}
            <Link
              href={officeHref(item.id, item.id === 'delivery' ? '' : activeId)}
              prefetch={false}
              className={`nav-item ${item.id === "create" ? "nav-create" : ""} ${view === item.id ? "active" : ""}`}
              aria-current={view === item.id ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.title}</span>
              {item.id === "studio" && reviewCount > 0 && (
                <span className="nav-count">{reviewCount}</span>
              )}
              {view === item.id && <span className="nav-active-dot" />}
            </Link>
          </Fragment>))}
          <a className="nav-item detail-lab-link" href="/detail-lab/" target="_blank" rel="noopener noreferrer"><Icon name="grid" /><span>상세페이지 제작실<small>새 탭에서 열려요</small></span><Icon name="external" size={14} /></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="local-status">
            <span className={`status-dot ${connected ? "live" : ""}`} />
            <span>
              {connected
                ? "오피스 연결됨"
                : loading
                  ? "오피스 연결 중"
                  : "연결 확인 필요"}
            </span>
          </div>
          <button
            type="button"
            className="sidebar-window"
            onClick={() => setView("settings")}
            title="작업 시간과 제작 설정 확인"
          >
            <Icon name="clock" size={16} />
            <span>{remainingWindow(end, now)}</span>
            <small>설정</small>
          </button>
          <ThemeSwitch />
          <div className="operator">
            <span className="avatar">H</span>
            <span>
              나의 편집실<small>운영자</small>
            </span>
            <span className="operator-dot">↗</span>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div>
            <span className="breadcrumb">{currentView.group}</span>
            <span className="slash">/</span>
            <span>{currentView.title}</span>
          </div>
          <div className="topbar-right">
            <span className="today-date">
              {new Intl.DateTimeFormat("ko-KR", {
                timeZone: "Asia/Seoul",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                weekday: "short",
              }).format(now)}
            </span>
            {dashboard?.leads?.consented != null && (
              <span className="local-chip summary-chip" title="리드마그넷 동의 장부 · 동의 유지">
                리드 동의 {dashboard.leads.consented}
              </span>
            )}
            {dashboard?.newsletters && (
              <span className="local-chip summary-chip" title="뉴스레터 회차 · 초안과 ③ 승인">
                뉴스레터 초안 {dashboard.newsletters.draft ?? 0} · ③ {dashboard.newsletters.approved ?? 0}
              </span>
            )}
            <CommandPalette views={views} jobs={jobs.map((item) => ({ id: item.id, title: item.title, state: item.state }))} />
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {view !== "architecture" && <div className="page-heading">
            <div>
              <h1>
                {libraryActive ? '산출물 보관함' : currentView.title}
              </h1>
              <p className="page-description">
                {view === "create"
                  ? "주제 하나만 고르면 근거, 제목, 원고까지 차례로 이어져요."
                  : view === "home"
                  ? "내 검토가 필요한 작업과 다음 행동을 확인하세요."
                  : view === "plans"
                    ? "근거가 갖춰진 기획을 골라 작업으로 넘기고, 독자 질문과 내 글도 여기서 기획으로 만들어요."
                    : view === "news"
                  ? "공식 뉴스와 플랫폼 소식을 살펴보고 기획 후보를 정리하세요."
                  : view === "sources"
                  ? "글의 재료가 될 링크와 메모를 모으고, 초안 근거로 쓸 자료를 고르세요."
                  : view === "studio"
                    ? "근거를 살피고, 문장을 다듬고, 다음 제작을 결정하세요."
                    : view === "delivery"
                      ? "완성된 결과를 확인하고, 내가 승인한 버전으로 출고하세요."
                      : view === "world"
                        ? "지금 진행 중인 모든 작업을 한 공간에서 보고, 바로 이동하거나 요청하세요."
                        : view === "settings"
                          ? "음성·배경 이미지·생성 영상과 키 연결, 작업 시간을 한곳에서 정하세요."
                          : "수집부터 검수까지, 오피스가 실제로 수행한 기록입니다."}
              </p>
            </div>
            <div className="heading-actions">
              {view === "home" && <Link className="button primary" href="/create" prefetch={false}><Icon name="pen" size={17} />새 글 만들기</Link>}
              <KnowledgeDrawer />
              {(view === "studio" || view === "delivery") && <a className="button secondary" href="/detail-lab/" target="_blank" rel="noopener noreferrer">상세페이지 만들기 ↗</a>}
              {view === "news" && (
                <button
                  className="button secondary"
                  disabled={!!busy || !connected}
                  onClick={() =>
                    void action(
                      "RSS 수집 요청",
                      () => api.refresh(),
                      "RSS 수집을 요청했습니다. 실제 수집 결과가 들어오면 목록이 갱신됩니다.",
                    )
                  }
                >
                  <Icon
                    name="refresh"
                    size={17}
                    className={busy === "RSS 수집 요청" ? "spin" : ""}
                  />
                  뉴스 새로 수집
                </button>
              )}
            </div>
          </div>}

          {view !== "world" && view !== "architecture" && view !== "create" && !libraryActive && !(view === 'news' && !officialNews) && <PageOutline scope={`${view}-${activeId}`} curated={view === "studio" || view === "delivery"} />}

          <ActionFeedback busy={busy} error={visibleError} notice={notice} onDismiss={() => { setError(""); setDashboardError(""); setNotice(""); }} />
          {visibleError && (
            <div className="notice error" role="alert">
              <Icon name="alert" size={18} />
              <span>{visibleError}</span>
              <button aria-label="오류 알림 닫기" onClick={() => { setError(""); setDashboardError(""); }}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="notice success" role="status">
              <Icon name="check" size={18} />
              <span>{notice}</span>
              <button aria-label="알림 닫기" onClick={() => setNotice("")}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {view !== "news" && Object.keys(ideaSourcesDrafts).length > 0 && (
            <div className="notice" role="status">
              <span>기획 출처 입력 {Object.keys(ideaSourcesDrafts).length}건을 이 탭에 임시 보관 중입니다. 새로고침 전에 저장하세요.</span>
              <button className="button text" onClick={() => setView("plans")}>기획 은행으로 돌아가기</button>
            </div>
          )}
          {Object.keys(offerDrafts).length > 0 && (
            <div className="notice" role="status">
              <span>캠페인·쿠폰 입력 {Object.keys(offerDrafts).length}건을 이 탭에 임시 보관 중입니다. 현재 원고·승인에는 반영되지 않았습니다. 새로고침 전에 저장하세요.</span>
              <button className="button text" onClick={() => { selectJob(Object.keys(offerDrafts)[0]); setView("studio"); }}>미저장 캠페인으로 돌아가기</button>
            </div>
          )}
          {busy && (
            <div className="busy-line" role="status">
              <span className="spinner" />
              {busy} 처리 중… 서버의 저장 결과를 확인하고 있어요.
            </div>
          )}

          {children}
          {libraryActive ? <ArtifactLibrary active /> : loading ? (
            <div className="loading-panel" role="status">
              <span className="spinner" />
              <h2>오늘의 오피스를 불러오고 있어요</h2>
              <p>실제 RSS 수집 기록과 저장된 작업을 확인합니다.</p>
            </div>
          ) : !dashboard ? (
            <Empty title="오피스에 연결할 수 없어요" icon="activity">
              오피스 API 주소와 연결 상태를 확인한 뒤{" "}
              <button
                className="inline-button"
                onClick={() => void loadDashboard(true)}
              >
                다시 연결
              </button>
              해 주세요.
            </Empty>
          ) : (
            <>
              {view === "home" && <DecisionHome dashboard={dashboard} />}
              {view === "create" && <CreateWizard />}
              <div hidden={view!=="plans"}>
              {(view === "plans" || plansVisited) && <>
                  <IdeaBank
                    active={view === "plans"}
                    drafts={ideaSourcesDrafts}
                    onDraftChange={updateIdeaSourcesDraft}
                    refreshKey={ideaRefresh}
                    onSelected={(j) => {
                      openCreatedJobs([j]);
                      void loadDashboard(true);
                    }}
                  />
                  <QuestionsPanel onConverted={() => setIdeaRefresh((n) => n + 1)} />
              </>}
                <OwnedSourceIntake onCreated={(j)=>{openCreatedJobs([j]);void loadDashboard(true);}} />
              </div>
              {view === "news" && <nav className="news-segments" aria-label="소식 보기" style={{ marginBottom: 24 }}>
                <Link href={search.has('seg') ? newsHref(segment, articleSort) : `/news?sort=${articleSort}`} scroll={false} prefetch={false} aria-current={officialNews ? 'page' : undefined}>공식 뉴스</Link>
                <Link href={search.has('seg') ? newsHref(segment, articleSort, 'platforms') : `/news?tab=platforms&sort=${articleSort}`} scroll={false} prefetch={false} aria-current={!officialNews ? 'page' : undefined}>플랫폼 소식</Link>
              </nav>}
              <div hidden={view !== "news" || !officialNews}>
              {(view === "news" || newsVisited) && (
                <>
                  <section className="brief-banner" aria-label="수집 현황">
                    <div className="brief-copy">
                      <span className="brief-label">
                        <span className="orange-star">✳</span> 오늘의 에디터
                        노트
                      </span>
                      <h2>
                        흩어진 질문과 소식이
                        <br />
                        <span>나만의 콘텐츠가 되는 곳.</span>
                      </h2>
                      <p>
                        공식 소식을 고르거나, 학습·편입·생산성 질문을 기획으로 옮겨 보세요.
                        <br className="desktop-break" /> 원고와 제작의 결정은
                        언제나 내 손에 있습니다.
                      </p>
                      <div className="brief-foot">
                        <span className="status-dot live" />
                        실제 수집 데이터<span className="dot-divider">·</span>
                        <span>Asia/Seoul</span>
                      </div>
                    </div>
                    <div className="brief-stats">
                      <div>
                        <span className="stat-label">수집된 기사</span>
                        <strong>
                          {articles.length.toString().padStart(2, "0")}
                          <small>건</small>
                        </strong>
                        <span className="stat-note">선정 가능한 뉴스 후보</span>
                      </div>
                      <div>
                        <span className="stat-label">연결한 수집 출처</span>
                        <strong>
                          {dashboard.feeds.length.toString().padStart(2, "0")}
                          <small>개</small>
                        </strong>
                        <span className="stat-note">
                          실패·빈 출처는 운영 기록에
                        </span>
                      </div>
                    </div>
                  </section>
                  <div className="news-workflow">
                  <section
                    className="news-section"
                    aria-labelledby="news-heading"
                  >
                    <div className="section-heading">
                      <div className="section-title">
                        <h2 id="news-heading" tabIndex={-1}>오늘 주목할 뉴스</h2>
                        <span className="count-pill">{visibleArticles.length}</span>
                      </div>
                      <span className="section-meta">
                        최대 3개 선택 · 점수는 편집 기준
                      </span>
                    </div>
                    <div className="news-toolbar"><nav className="news-segments" aria-label="뉴스 분류">{newsSegments.map(item => <Link key={item.id} href={newsHref(item.id, articleSort)} scroll={false} prefetch={false} aria-current={segment === item.id ? "page" : undefined} onClick={() => setArticleLimit(9)}>{item.label} <span>{filterNews(articles, item.id).length}</span></Link>)}</nav><label className="news-order">정렬<select aria-label="뉴스 정렬" value={articleSort} onChange={event => { setArticleLimit(9); router.push(newsHref(segment, newsSort(event.target.value)), { scroll: false }); }}>{newsSorts.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label></div>
                    <p className="news-scope">최근 7일의 선정 후보 · 분류별 전체 후보 수이며 오늘 새 기사 수가 아닙니다. 분류를 바꿔도 선택한 기사 {selected.length}건은 유지됩니다.{draftable.hidden > 0 ? ` 원문을 자동으로 열 수 없는 기사 ${draftable.hidden}건(구글 뉴스 중계·영상·접근 차단)은 원고를 만들 수 없어 목록에서 뺐어요.` : ""}</p>
                    {dashboard.feed_report?.partial_failure && <p className="notice" role="status">일부 출처 수집에 실패했어요. 보이는 기사는 보존했습니다. 운영 기록에서 출처별 결과를 확인하세요.</p>}
                    {visibleArticles.length === 0 ? (
                      <Empty title={emptyNews.title}>{emptyNews.text} <Link href={emptyNews.kind === "failure" ? "/runs" : "/plans"}>{emptyNews.kind === "failure" ? "운영 기록 확인" : "기획·독자 질문 열기"}</Link></Empty>
                    ) : (
                      <div className="article-grid" ref={newsGrid} id="news-candidates">
                        {visibleArticles.slice(0, articleLimit).map(
                          (article) => (
                            <ArticleCard
                              key={article.id}
                              article={article}
                              checked={selected.includes(article.id)}
                              disabled={
                                !!busy ||
                                !connected ||
                                (selected.length >= 3 &&
                                  !selected.includes(article.id))
                              }
                              onToggle={() =>
                                setSelected((current) =>
                                  toggleArticle(current, article.id),
                                )
                              }
                            />
                          ),
                        )}
                      </div>
                    )}
                    <div className="news-browse-actions" role="group" aria-label="뉴스 후보 더 보기">
                      <p role="status">후보 {visibleArticles.length}건 중 {Math.min(articleLimit, visibleArticles.length)}건 표시</p>
                      {articleLimit < visibleArticles.length && <>
                        <button type="button" className="button secondary" aria-controls="news-candidates" onClick={() => showNews(articleLimit + 9, articleLimit)}>후보 {Math.min(9, visibleArticles.length - articleLimit)}건 더 살펴보기<Icon name="chevron" size={16} /></button>
                        <button type="button" className="inline-button" aria-controls="news-candidates" onClick={() => showNews(visibleArticles.length, articleLimit)}>남은 {visibleArticles.length - articleLimit}건 모두 보기</button>
                      </>}
                      {articleLimit > 9 && <button type="button" className="inline-button" aria-controls="news-candidates" onClick={() => showNews(9, -1)}>주요 뉴스 9건만 보기</button>}
                    </div>
                  </section>
                  <section className="selection-bar news-selection-dock" aria-label="뉴스 선택과 작업 만들기">
                    <div>
                      <span className="selection-icon">
                        <Icon name="check" size={18} />
                      </span>
                      <div>
                        <strong>
                          {selected.length > 0
                            ? `${selected.length}개의 뉴스를 골랐어요`
                            : "오늘 전할 뉴스를 골라 주세요"}
                        </strong>
                        <p>
                          {selected.length === 3
                            ? "선택을 마쳤습니다. 콘텐츠 작업실에서 이어 가세요."
                            : `원고로 만들 뉴스를 최대 3개까지 선택할 수 있어요.`}
                        </p>
                      </div>
                    </div>
                    <label className="news-auto-draft"><input aria-label="뉴스 원고 자동 생성" type="checkbox" checked={autoDraftNews} disabled={Boolean(busy) || !connected} onChange={event => setAutoDraftNews(event.target.checked)} />원고 자동 생성·검수<span>{requestBlockedReason ? `작업 시간이 닫혀 있으면 ${NEWS_WINDOW_MINUTES}분 열고 바로 시작` : "작업 시간 안에서 바로 실행"} · 기존 원고는 보존</span></label>
                    <button
                      className="button primary"
                      disabled={selected.length === 0 || !!busy || !connected}
                      onClick={() => void createJobs()}
                    >
                      {autoDraftNews && requestBlockedReason ? `작업 시간 ${NEWS_WINDOW_MINUTES}분 열고 작업 만들기` : "콘텐츠 작업 만들기"}
                      <Icon name="arrow" size={18} />
                    </button>
                  </section>
                  </div>
                  <BudgetStrip budget={dashboard.budget} />
                </>
              )}
              </div>
              {(benchmarkActive || benchmarkVisited) && <BenchmarkWorkspace connected={connected} active={benchmarkActive} manageSources={managePlatformSources} officialUrls={articles.map(article => article.url)} onIdeaSaved={() => setIdeaRefresh(value => value + 1)} />}

              {(view === "studio" || view === "delivery") && (
                <div className="studio-layout">
                  <section
                    className="job-sidebar"
                    aria-label="콘텐츠 작업 목록"
                  >
                    <div className="section-heading">
                      <h2>내 작업</h2>
                      <span className="count-pill">{jobs.length}</span>
                    </div>
                    {jobs.length > 0 && <div className="job-filters">
                      <label>작업 검색<input type="search" value={jobQuery} onChange={e => setJobQuery(e.target.value)} placeholder="제목 또는 작업 ID" /></label>
                      <div className="job-filter-selects">
                        <label>진행 상태<select aria-label="진행 상태" value={jobStateFilter} onChange={e => setJobStateFilter(e.target.value)}><option value="all">모든 상태</option>{jobFilterStates(jobs, jobStateFilter).map(state => <option key={state} value={state}>{statusInfo(state).label}</option>)}</select></label>
                        <label>제작 종류<select aria-label="제작 종류" value={jobOutputFilter} onChange={e => setJobOutputFilter(e.target.value)}><option value="all">모든 종류</option><option value="blog">블로그</option><option value="video">영상</option><option value="cards">카드뉴스</option><option value="pdf">PDF</option><option value="unspecified">미지정</option></select></label>
                      </div>
                      <p className="muted">제작할 때 선택한 종류를 기준으로 찾습니다.</p>
                      <div className="job-filter-summary"><span role="status" aria-live="polite">{jobs.length}개 중 {visibleJobs.length}개</span><button type="button" className="inline-button" disabled={!jobQuery && jobStateFilter === 'all' && jobOutputFilter === 'all'} onClick={clearJobFilters}>조건 지우기</button></div>
                      {activeId && !visibleJobs.some(item => item.id === activeId) && <p className="job-filter-current">현재 편집 중인 작업은 계속 열려 있습니다.</p>}
                    </div>}
                    <div className="job-list">{jobs.length === 0 ? (
                      <div className="small-empty">
                        <p>진행 중인 작업이 없어요.</p>
                        <button
                          className="inline-button"
                          onClick={() => setView("news")}
                        >
                          오늘의 뉴스 고르기 →
                        </button>
                        <button className="inline-button" onClick={() => setView("plans")}>
                          질문·직접 기획으로 시작하기 →
                        </button>
                      </div>
                    ) : (
                      visibleJobs.length === 0 ? <div className="small-empty"><p>조건에 맞는 작업이 없습니다.</p><button type="button" className="inline-button" onClick={clearJobFilters}>검색 조건 지우기</button></div> : visibleJobs.map((item) => (
                        <div className="job-list-row" key={item.id}>
                        <button
                          className={`job-item ${item.id === activeId ? "active" : ""}`}
                          aria-current={item.id === activeId ? "page" : undefined}
                          onClick={() => { selectJob(item.id); router.push(officeHref(view === "delivery" ? "delivery" : "studio", item.id)); }}
                        >
                          <Badge state={item.state} />
                          <strong>
                            {item.title || item.id}
                          </strong>
                          <span>
                            {briefDrafts[item.id] && "브리프 수정 중 · "}
                            {offerDrafts[item.id] && "캠페인 수정 중 · "}
                            {formatDate(item.updated_at, true)}
                            <Icon name="chevron" size={14} />
                          </span>
                        </button>
                        <button type="button" className="job-list-delete button text small"
                          aria-label={`${item.title || item.id} 삭제`}
                          disabled={!!busy||!connected||jobTrashWorking(item)||!item.updated_at||Boolean(localDrafts[item.id]||intakeDrafts[item.id]||briefDrafts[item.id]||offerDrafts[item.id]||ideaSourcesDrafts[item.id])}
                          title={jobTrashWorking(item)?'처리 중이거나 결과 불명인 작업은 삭제할 수 없습니다.':'휴지통으로 이동 · 원고·파일·승인 기록 보존'}
                          onClick={event=>setTrashRequest({job:item,trigger:event.currentTarget})}>삭제</button>
                        </div>
                      ))
                    )}</div>
                  </section>
                  <section className="job-content">
                    <JobTrash job={job??undefined} items={jobs} deleteRequest={trashRequest} onDeleteRequestHandled={()=>setTrashRequest(undefined)} busy={!!busy||!connected}
                      unsaved={Boolean(job&&(localDrafts[job.id]||intakeDrafts[job.id]||briefDrafts[job.id]||offerDrafts[job.id]||ideaSourcesDrafts[job.id]))}
                      onChanged={async deletedId=>{
                        if(deletedId){
                          if(deletedId===activeId){
                            const next=dashboard.jobs.find(item=>item.id!==deletedId)?.id||'';
                            selectJob(next);
                            router.replace(view === 'delivery' && !next ? '/publish?mode=jobs' : officeHref(view==='delivery'?'delivery':'studio',next||undefined));
                          }
                          setDashboard(previous=>previous?{...previous,jobs:previous.jobs.filter(item=>item.id!==deletedId)}:previous);
                        }
                        await loadDashboard(true);
                      }}/>
                    {!activeId ? (
                      <Empty title="첫 콘텐츠를 만들어 보세요" icon="pen">
                        뉴스 기사, 독자 질문, 직접 등록한 기획에서 시작할 수 있어요.
                        오늘의 뉴스 화면 위쪽의 질문·기획 은행에 편입 경험이나 학습·생산성 소재를 넣어 보세요.
                        <button className="button secondary" onClick={() => setView("news")}>
                          질문·기획 은행 열기
                        </button>
                      </Empty>
                    ) : !job ? (
                      <div className="loading-panel" role="status">
                        <span className="spinner" />
                        작업을 불러오는 중…
                      </div>
                    ) : view === "studio" ? (
                      <>
                      <Studio
                        key={job.id}
                        job={job}
                        globalCap={dashboard.budget.cap_krw}
                        remainingBudget={dashboard.budget.remaining_krw}
                        model={dashboard.provider?.model}
                        requestBlockedReason={requestBlockedReason}
                        intake={intakeDrafts[job.id]}
                        onIntakeChange={(value) =>
                          setIntakeDrafts((current) => {
                            const next = { ...current };
                            if (value) next[job.id] = value;
                            else delete next[job.id];
                            return next;
                          })
                        }
                        cached={localDrafts[job.id]}
                        cachedBrief={briefDrafts[job.id]}
                        cachedOffer={offerDrafts[job.id]}
                        sourceReviewTarget={sourceReviewTarget}
                        onBriefDraftChange={updateBriefDraft}
                        onOfferDraftChange={updateOfferDraft}
                        onDraftChange={(id, value) =>
                          setLocalDrafts((current) => {
                            const next = { ...current };
                            if (value) next[id] = value;
                            else delete next[id];
                            return next;
                          })
                        }
                        busy={!!busy || !connected}
                        action={action}
                        onSaved={(value) => {
                          if (jobRefresh.current.invalidate(value.id)) setJob(value);
                        }}
                        onDelivery={() => setView("delivery")}
                      />
                      </>
                    ) : (
                      <>
                        {briefDrafts[job.id] && (
                          <div className="notice" role="status">
                            <span>다음 원고용 브리프에 저장하지 않은 변경이 있습니다. 기존 승인 원고·출고물은 그대로 사용할 수 있습니다.</span>
                            <button className="button text" type="button" onClick={() => setView("studio")}>브리프 확인</button>
                          </div>
                        )}
                        {localDrafts[job.id] && (
                          <div className="notice error" role="alert">
                            <Icon name="alert" size={18} />
                            <span>
                              작업실에 저장하지 않은 원고 변경이 있습니다.
                              저장과 재검수를 마친 뒤 제작·출고를 진행하세요.
                            </span>
                          </div>
                        )}
                        <Delivery
                          youtubeConfigured={Boolean(dashboard.provider?.youtube?.configured)}
                          voice={dashboard.provider?.voice}
                          requestBlockedReason={requestBlockedReason}
                          key={job.id}
                          job={job}
                          busy={
                            !!busy || !connected || Boolean(localDrafts[job.id])
                          }
                          action={action}
                          onSourceReview={() => {
                            sourceReviewTarget.current = job.id;
                            router.push(officeHref("studio", job.id), { scroll: false });
                          }}
                        />
                      </>
                    )}
                  </section>
                </div>
              )}

              {view === "world" && (
                <WorldView
                  activeId={activeId}
                  busy={!!busy}
                  connected={connected}
                  onOpen={(v, id) => {
                    if (id && dashboard?.jobs.some((j) => j.id === id))
                      selectJob(id);
                    setView(v);
                  }}
                  onAction={async (a, id) => {
                    const ok = await action(
                      a === "draft" ? "원고 생성" : "제작 시작",
                      () => (a === "draft" ? api.draft(id) : api.produce(id)),
                      a === "draft"
                        ? "원고 생성 작업을 요청했습니다."
                        : "제작을 요청했습니다.",
                    );
                    if (ok !== true)
                      throw new Error(typeof ok === "string" ? ok : "요청을 처리하지 못했습니다.");
                  }}
                />
              )}

              {view === "settings" && (
                <SettingsPanel
                  dashboard={dashboard}
                  windowLabel={remainingWindow(end, now)}
                  busy={!!busy || !connected}
                  action={action}
                />
              )}

              {view === "architecture" && <ArchitectureView />}

              <div hidden={view !== "sources"}><SourceLibraryPanel active={view === "sources"} /></div>

              {view === "activity" && (
                <Activity
                  dashboard={dashboard}
                  job={job}
                  onChoose={selectJob}
                  activeId={activeId}
                  busy={!!busy || !connected}
                  action={action}
                />
              )}
            </>
          )}
          <footer className="page-footer">
            <span>
              HeoBrain <span className="footer-slash">/</span> 내 생각을
              콘텐츠로.
            </span>
            <span>
              {lastLoaded
                ? `화면 조회 ${formatDate(lastLoaded, true)} KST`
                : "연결을 기다리는 중"}
              <span className="dot-divider">·</span>직접 검토하고 승인하는
              오피스
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
