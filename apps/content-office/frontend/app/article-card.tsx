"use client";
import type { Article } from "../lib/types";
import { formatDate } from "../lib/workflow";
import { Icon } from "./icons";
import { SaveToSourceLibrary } from "./save-to-source-library";
import { areaForSegment } from "../lib/source-library";

export function ArticleCard({
  article,
  checked,
  disabled,
  onToggle,
}: {
  article: Article;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const card = article.card_ko;
  const reasons = [
    ...(card?.why ? [card.why] : []),
    ...(article.score_reasons ?? []),
  ];
  // 사람이 다듬은 편집 선정 제목(국어 규칙 테스트로 고정)을 먼저 쓰고, 없으면 국어 검수를 거친 카드 제목, 그다음 원제.
  const headline = article.editorial_title || card?.headline || article.title;
  const issues = card?.check?.issues ?? [];
  return (
    <article tabIndex={-1} className={`article-card ${checked ? "selected" : ""}`}>
      <div className="card-top">
        <span className="article-source">
          <span className="source-letter source-0">
            {article.feed_name?.slice(0, 1) || "R"}
          </span>
          {article.feed_name || "공식 RSS"}
        </span>
        <label
          className={`select-box ${disabled && !checked ? "disabled" : ""}`}
        >
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={onToggle}
            aria-label={`${headline} 선택`}
          />
          <span>
            <Icon name="check" size={13} />
          </span>
        </label>
      </div>
      <div className="article-tags">
        <span>
          {article.segment === "exam" ? "자격증·수험생" : article.segment === "ai" ? "AI·자동화" : "분류 미확인"}
        </span>
        <time dateTime={article.published_at}>
          {formatDate(article.published_at)}
        </time>
      </div>
      <h3>{headline}</h3>
      {headline !== article.title && (
        <p className="article-original" title={article.title}>
          {article.title}
        </p>
      )}
      {card?.summary ? (
        <p className="article-summary ko">{card.summary}</p>
      ) : (
        <p className="article-summary pending">
          한국어 요약을 아직 만들지 않았어요. 아래에서 원문 설명을 볼 수
          있어요.
        </p>
      )}
      {card && (
        <span
          className={`ko-check ${card.check?.passed ? "ok" : "warn"}`}
          title={issues.join("\n")}
        >
          {card.check?.passed
            ? "국어 검수 통과"
            : `국어 확인 필요 ${issues.length}건`}
        </span>
      )}
      {article.summary && (
        <details className="article-raw">
          <summary>원문 설명 보기</summary>
          <p>{article.summary}</p>
        </details>
      )}
      <div className="why-picked">
        <span className="why-label">선정 이유</span>
        {reasons.length ? (
          <ul>
            {reasons.slice(0, 2).map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        ) : (
          <p>별도 선정 이유가 제공되지 않았습니다.</p>
        )}
        {reasons.length > 2 && (
          <details>
            <summary>근거 {reasons.length - 2}개 더 보기</summary>
            <ul>
              {reasons.slice(2).map((reason, i) => (
                <li key={i}>{reason}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="card-bottom">
        <span className="editor-score">
          <strong>{article.score}</strong>
          <small>편집 점수</small>
        </span>
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="source-link"
        >
          원문 읽기
          <Icon name="external" size={14} />
        </a>
        <SaveToSourceLibrary links={[article.url]} title={headline} origin="news" originRef={article.id} defaultArea={areaForSegment(article.segment)} />
      </div>
    </article>
  );
}
