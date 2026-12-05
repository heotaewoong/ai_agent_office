"use client";
import type { Action, Dashboard, Job } from "../lib/types";
import { formatDate, workWindowBlockedReason } from "../lib/workflow";
import { Icon } from "./icons";
import { PerformancePanel } from "./performance-panel";
import { Empty, TaskProgress, BudgetStrip } from "./office-parts";

export function Activity({
  dashboard,
  job,
  onChoose,
  activeId,
  busy,
  action,
}: {
  dashboard: Dashboard;
  job: Job | null;
  onChoose: (id: string) => void;
  activeId: string;
  busy: boolean;
  action: Action;
}) {
  return (
    <div className="activity-page">
      <BudgetStrip budget={dashboard.budget} />
      <PerformancePanel />
      <section className="feed-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">SOURCE HEALTH</p>
            <h2>피드 수집 기록</h2>
          </div>
          <span className="section-meta">실패와 기사 없음은 구분합니다</span>
        </div>
        {dashboard.feeds.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>공식 피드</th>
                  <th>수집 상태</th>
                  <th>항목</th>
                  <th>조회 시각 · KST</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.feeds.map((feed, index) => (
                  <tr key={feed.id || index}>
                    <td>
                      <strong>{feed.name || feed.id || "공식 피드"}</strong>
                      {feed.url && (
                        <a
                          href={feed.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          RSS 원문
                          <Icon name="external" size={12} />
                        </a>
                      )}
                    </td>
                    <td>
                      <span
                        className={`feed-status ${feed.error ? "has-error" : ""}`}
                      >
                        {feed.error
                          ? "수집 실패"
                          : feed.state === "ok" ||
                              feed.status === 200 ||
                              feed.status === "ok" ||
                              feed.status === "success"
                            ? "수집 성공"
                            : String(
                                feed.state ?? feed.status ?? "상태 미확인",
                              )}
                      </span>
                      {feed.error && (
                        <small className="feed-error">{feed.error}</small>
                      )}
                    </td>
                    <td>{feed.item_count ?? feed.count ?? "—"}</td>
                    <td>
                      {formatDate(
                        feed.checked_at || feed.retrieved_at || feed.fetched_at,
                        true,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="수집 기록이 없어요" icon="activity">
            RSS 수집 후 실제 상태와 실패 원인이 기록됩니다.
          </Empty>
        )}
      </section>
      <section className="agent-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RESPONSIBILITIES</p>
            <h2>담당 에이전트</h2>
          </div>
        </div>
        {dashboard.agents.length ? (
          <div className="agent-grid">
            {dashboard.agents.map((agent, index) => (
              <div className="agent-card" key={agent.name || index}>
                <span className="agent-avatar">
                  {(agent.name || agent.role || "A").slice(0, 1)}
                </span>
                <strong>{agent.name || agent.role}</strong>
                <span>
                  {agent.state ||
                    agent.status ||
                    agent.mode ||
                    "실행 상태 미제공"}
                </span>
                {(agent.detail || agent.description) && (
                  <p>{agent.detail || agent.description}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">
            등록된 에이전트 실행 상태가 없습니다. 실행되지 않은 역할을 완료로
            표시하지 않습니다.
          </p>
        )}
      </section>
      <section className="event-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">PERSISTENT ACTIVITY</p>
            <h2>작업별 이벤트</h2>
          </div>
          <select
            aria-label="기록을 볼 작업 선택"
            value={activeId}
            onChange={(event) => onChoose(event.target.value)}
          >
            <option value="">작업 선택</option>
            {dashboard.jobs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </div>
        {activeId && !job ? (
          <p className="muted" role="status">선택한 작업의 실행 기록을 불러오고 있어요.</p>
        ) : job?.events?.length ? (
          <div className="timeline">
            {job.events
              .slice()
              .reverse()
              .map((event, index) => (
                <div className="timeline-item" key={event.id || index}>
                  <span className="timeline-dot" />
                  <time>{formatDate(event.created_at || event.at, true)}</time>
                  <div>
                    <strong>
                      {event.message ||
                        event.kind ||
                        event.event ||
                        event.state ||
                        "작업 이벤트"}
                    </strong>
                    {(event.payload ?? event.data) != null && (
                      <details>
                        <summary>상세 기록</summary>
                        <pre>
                          {JSON.stringify(event.payload ?? event.data, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <p className="muted">선택한 작업의 저장된 이벤트가 아직 없습니다.</p>
        )}
        {(!activeId || job) && (
          <TaskProgress
            tasks={job?.tasks ?? dashboard.tasks ?? []}
            requestBlockedReason={workWindowBlockedReason(dashboard.window)}
            jobs={job ? [job, ...dashboard.jobs.filter((item) => item.id !== job.id)] : dashboard.jobs}
            busy={busy}
            action={action}
          />
        )}
      </section>
    </div>
  );
}
