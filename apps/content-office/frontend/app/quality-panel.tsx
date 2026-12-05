"use client";
import type { Job, WriterChecks } from "../lib/types";
import { Icon } from "./icons";

/** 0원 글 검사: 걸린 말, 알림, 숫자 출처 표. 승인을 막지 않고 사람이 원문을 다시 찾는 시간을 줄여요. */
function WriterChecksSummary({ checks }: { checks?: WriterChecks }) {
  if (!checks) return null;
  const issues = Object.values(checks.issues ?? {}).flat();
  const trace = checks.number_trace ?? [];
  const missing = trace.filter((row) => !row.found_in).length;
  if (!issues.length && !(checks.notes ?? []).length && !trace.length) return null;
  return (
    <details className="quality-advisories" open={missing > 0 || issues.length > 0}>
      <summary>0원 글 검사 · 걸린 말 {issues.length}개 · 숫자 {trace.length}개 중 근거 못 찾음 {missing}개</summary>
      {issues.length > 0 && <ul>{issues.map((issue, index) => <li key={`i${index}`}>{issue}</li>)}</ul>}
      {(checks.notes ?? []).length > 0 && <p className="muted">알림: {(checks.notes ?? []).join(" · ")}</p>}
      {trace.length > 0 && (
        <table className="number-trace">
          <thead><tr><th>숫자</th><th>문장</th><th>단 근거</th><th>근거에 있나</th></tr></thead>
          <tbody>{trace.map((row, index) => (
            <tr key={`n${index}`} className={row.found_in ? undefined : "critical-issue"}>
              <td>{row.number}</td><td>{row.sentence}</td><td>{row.cited.join(", ") || "없음"}</td><td>{row.found_in ?? "못 찾음"}</td>
            </tr>))}</tbody>
        </table>
      )}
    </details>
  );
}

export function QualityPanel({ job }: { job: Job }) {
  const quality = job.source_packet?.quality;
  const gateItems = quality?.gates?.items ?? [];
  const gateWarnings = gateItems.filter((item) => item.level === "warn");
  // 2026-11-02: only integrity failures block. Older packets without `blocking` keep their stored verdict.
  const checks = quality?.deterministic_checks;
  const blockingChecks = checks?.blocking ?? (quality?.status === "blocked" ? checks?.issues ?? [] : []);
  const criticalIssues = [
    ...new Set([
      ...blockingChecks,
      ...gateItems
        .filter((item) => item.level === "block")
        .map((item) => item.message),
    ]),
  ];
  const advisoryIssues = [
    ...new Set([
      ...(checks?.warnings ?? (quality?.status === "blocked" ? [] : checks?.issues ?? [])),
      ...(quality?.reviews?.flatMap((review) => review.critical_issues ?? []) ?? []),
    ]),
  ].filter((issue) => !criticalIssues.includes(issue));
  return (
    <section className="quality-panel">
      <div className="section-heading">
        <h3>독립 검수 결과</h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {quality?.gates && (
            <span
              className={`badge ${quality.gates.status === "pass" ? "green" : quality.gates.status === "warn" ? "orange" : "red"}`}
            >
              {quality.gates.status === "pass"
                ? "게이트 통과"
                : quality.gates.status === "warn"
                  ? "게이트 경고"
                  : "게이트 차단"}
            </span>
          )}
          <span
            className={`badge ${quality?.status === "passed" && !quality.critical ? "green" : "orange"}`}
          >
            {quality?.status === "passed" && !quality.critical
              ? "검수 통과"
              : quality?.status === "blocked"
                ? "수정 필요"
                : quality?.status === "needs_review"
                  ? "검토 대기"
                  : "검수 미완료"}
          </span>
        </div>
      </div>
      {criticalIssues.length > 0 && (
        <div className="quality-issues" role="alert">
          <strong>
            <Icon name="alert" size={15} />
            중대 수정 사항 {criticalIssues.length}개
          </strong>
          <ul>
            {criticalIssues.map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      <WriterChecksSummary checks={quality?.writer_checks ?? quality?.harness?.writer_checks} />
      {advisoryIssues.length > 0 && (
        <details className="quality-advisories">
          <summary>확인 의견 {advisoryIssues.length}개 · 승인을 막지 않아요</summary>
          <p className="muted">사실·숫자에 관한 의견은 승인 전에 원고에서 한 번 확인하세요. 형식 의견은 참고용이에요.</p>
          <ul>
            {advisoryIssues.map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
        </details>
      )}
      {gateWarnings.length > 0 && (
        <details>
          <summary>게이트 경고 {gateWarnings.length}개</summary>
          <ul>
            {gateWarnings.map((item, index) => (
              <li key={index}>{item.message}</li>
            ))}
          </ul>
        </details>
      )}
      {quality?.reviews?.length ? (
        <div className="review-grid">
          {quality.reviews.map((review, index) => (
            <div className="review-card" key={`${review.role}-${index}`}>
              <div>
                <span>
                  {review.role === "critique"
                    ? "CRITIQUE · 비평"
                    : review.role === "eval"
                      ? "EVAL · 평가"
                      : review.role === "korean"
                        ? "KOREAN · 국어 검수"
                        : review.role === "judge"
                          ? "JUDGE · 교차 판정(6축)"
                          : review.role}
                </span>
                {review.score != null && (
                  <strong>
                    {review.score}
                    <small>점</small>
                  </strong>
                )}
              </div>
              <p>
                {review.summary ||
                  (review.passed
                    ? "검수를 통과했습니다."
                    : "검수 내용을 확인하세요.")}
              </p>
              {review.critical_issues?.map((issue, i) => (
                <p className="critical-issue" key={i}>
                  <Icon name="alert" size={13} />
                  {issue}
                </p>
              ))}
              {review.minor_issues?.length ? (
                <details>
                  <summary>추가 의견 {review.minor_issues.length}개</summary>
                  <ul>
                    {review.minor_issues.map((issue, i) => (
                      <li key={i}>{issue}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {review.corrections?.length ? (
                <details open={!review.passed}>
                  <summary>교정 제안 {review.corrections.length}개</summary>
                  <ul className="korean-fixes">
                    {review.corrections.map((fix, i) => (
                      <li key={i}>
                        <del>{fix.original}</del>
                        <br />→ <ins>{fix.revised}</ins>
                        <br />
                        <small>{fix.reason}</small>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">
          현재 원고 버전에 연결된 검수 결과가 없습니다. 검수 중이거나 제공자
          연결 확인이 필요할 수 있습니다.
        </p>
      )}
      {quality?.refine_count != null && (
        <p className="quality-foot">
          수정 {quality.refine_count} / 최대 2회 · 비평과 평가는 서로의 답변을
          받지 않습니다.
        </p>
      )}
      <p className="quality-foot">
        {quality?.note ||
          "모델의 검수 결과입니다. 원고와 근거를 직접 읽고 최종 판단해 주세요."}
      </p>
    </section>
  );
}
