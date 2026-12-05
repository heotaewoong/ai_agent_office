"use client";
import type { Action, Dashboard, Job, JobMetadata, Task } from "../lib/types";
import { formatMoney, statusInfo } from "../lib/workflow";
import { Icon } from "./icons";
import { TaskHistory } from "./support-panels";

export function Badge({ state }: { state: string }) {
  const info = statusInfo(state);
  return (
    <span className={`badge ${info.tone}`}>
      <span className="status-dot" />
      {info.label}
    </span>
  );
}

export function Empty({
  title,
  children,
  icon = "news",
}: {
  title: string;
  children: React.ReactNode;
  icon?: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-symbol">
        <Icon name={icon} size={28} />
      </span>
      <h3>{title}</h3>
      <div className="empty-state-body">{children}</div>
    </div>
  );
}

export function BudgetStrip({ budget }: { budget: Dashboard["budget"] }) {
  const used =
    budget.cap_krw > 0
      ? Math.min(
          100,
          ((budget.spent_krw + budget.reserved_krw) / budget.cap_krw) * 100,
        )
      : 0;
  return (
    <section
      className="budget-strip"
      aria-label="외부 API 사용량 원가 추정과 예산"
    >
      <div>
        <span className="budget-icon">₩</span>
        <div>
          <strong>오늘의 API 예산</strong>
          <span>확인한 사용량의 원가 추정치와 열린 예약</span>
        </div>
      </div>
      <div className="budget-meter">
        <span className="budget-estimate-label">확인 사용량 원가(추정)</span>
        <div className="budget-numbers">
          <span>
            <b>{formatMoney(budget.spent_krw)}</b>원{" "}
            <small>+ {formatMoney(budget.reserved_krw)}원 예약</small>
          </span>
          <span>한도 {formatMoney(budget.cap_krw)}원</span>
        </div>
        <div className="progress-track">
          <span style={{ width: `${used}%` }} />
        </div>
      </div>
      <span className="remaining-budget">
        {formatMoney(budget.remaining_krw)}
        <small>원 남음</small>
      </span>
      {budget.remaining_krw <= 0 && (
        <p className="notice error" role="alert" style={{ gridColumn: "1 / -1", margin: 0 }}>
          <Icon name="alert" size={18} />
          <span>
            유료 호출이 멈춰 있어요. 예산 상한 {formatMoney(budget.cap_krw)}원, 남은 예산 {formatMoney(budget.remaining_krw)}원이라 원고, 이미지, 영상, 음성 호출이 모두 막혀요. 일부러 멈춘 게 아니면 제작 설정에서 상한을 올려 주세요.
          </span>
        </p>
      )}
      <p className="budget-note">
        실제 청구액이 아닌 사용량 기준 원가 추정치입니다. {budget.fx_note || ""}
        {budget.pricing_as_of ? ` · 단가 기준 ${budget.pricing_as_of}` : ""}
      </p>
    </section>
  );
}

export function TaskProgress({
  requestBlockedReason,
  job,
  tasks,
  jobs,
  busy,
  action,
}: {
  job?: Job;
  tasks?: Task[];
  jobs?: JobMetadata[];
  requestBlockedReason?: string;
  busy: boolean;
  action: Action;
}) {
  return (
    <TaskHistory
      tasks={tasks ?? job?.tasks ?? []}
      jobs={jobs ?? (job ? [job] : [])}
      requestBlockedReason={requestBlockedReason}
      busy={busy}
      action={action}
    />
  );
}
