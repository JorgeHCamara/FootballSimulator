import { useTranslations } from "next-intl";
import { historicalMoments, historicalRecords, recordKey, type HistoricalRecord } from "../../lib/career/historicalRecords.ts";
import { Icon } from "../Icon.tsx";
import type { CareerView } from "./CareerParts.tsx";
import styles from "./HistoricalRecords.module.css";

function useRecordLabel(view: CareerView) {
  const t = useTranslations("Career");
  const country = useTranslations("Countries");
  return ({ scope, stat, reference }: HistoricalRecord) => {
    const name = scope.kind === "club" ? view.data.club.get(scope.id)?.name
      : scope.kind === "league" ? view.data.league.get(scope.id)?.name
      : scope.kind === "country" ? country(scope.id)
      : scope.kind === "award" ? t("ballon")
      : scope.id === "world" ? t("tournaments.world") : scope.id;
    const metric = stat === "season" && scope.id === "world" ? "edition" : stat;
    const division = reference.leagueOnly;
    const competition = division === "all" ? t("records.leagueOnly")
      : division ? view.data.league.get(division)?.name : undefined;
    return [name, competition, t(`records.${metric}`)].filter(Boolean).join(" · ");
  };
}

function statusKey({ reference, status }: HistoricalRecord) {
  if (reference.coverage && status !== "chasing") return status === "equal" ? "matchedMark" : "passedMark";
  return status;
}

/** Only the two crossing seasons get a recap. Later seasons can still
 * improve the player's total on the comparison screen. */
export function HistoricalMoments({ view, age }: { view: CareerView; age: number }) {
  const t = useTranslations("Career.records");
  const label = useRecordLabel(view);
  return historicalMoments(view.state, age).map(row =>
    <div className={styles.moment} data-testid="historical-moment" data-status={row.status} key={recordKey(row.scope, row.stat)}>
      <Icon name="trophy" size={20} />
      <div>
        <strong>{t(statusKey(row))} · {label(row)}</strong>
        <span>{row.reference.holder} · {row.reference.value}
          {row.reference.coverage && " · " + t("period", { period: row.reference.coverage })}
        </span>
      </div>
      <b>{row.total}</b>
    </div>
  );
}

export function HistoricalRecords({ view }: { view: CareerView }) {
  const t = useTranslations("Career");
  const label = useRecordLabel(view);
  const rows = historicalRecords(view.state);
  const beaten = rows.filter(row => row.status === "broken").length;
  const matched = rows.filter(row => row.status === "equal").length;
  if (!rows.length) return null;
  return (
    <details data-testid="historical-records" className={styles.book}>
      <summary>
        <Icon name="trophy" size={19} />
        <strong>{t("records.title")}</strong>
        <span>{beaten || matched ? t("records.summary", { beaten, matched }) : t("records.compare")}</span>
        <Icon name="chevron-down" size={17} />
      </summary>
      <p>{t("records.about")}</p>
      <ul>
        {rows.map(row => {
          const { status, reference, total, brokenAge, equalAge, bestAge } = row;
          const age = brokenAge ?? equalAge;
          return (
            <li data-testid="historical-row" key={recordKey(row.scope, row.stat)} data-status={status}>
              <div className={styles.heading}>
                <strong>{label(row)}</strong>
                <span>{status === "chasing" ? t("records.toMatch", { count: reference.value - total }) : t(`records.${statusKey(row)}`)}</span>
              </div>
              <div className={styles.comparison}>
                <div>
                  <a href={reference.source} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                    aria-label={t("records.source", { player: reference.holder })}>
                    {reference.holder} <Icon name="link" size={12} />
                  </a>
                  {reference.season && <small>{reference.season}</small>}
                  <b>{reference.value}</b>
                </div>
                <div>
                  <span>{t("records.you")}</span>
                  {bestAge && <small>{t("age", { age: bestAge })}</small>}
                  <b>{total}</b>
                </div>
              </div>
              <div aria-hidden="true" className={styles.track}>
                <div style={{ width: Math.min(100, 100 * total / reference.value) + "%" }} />
              </div>
              {(age || reference.coverage) && <small className={styles.note}>
                {age && t("records.reached", { age })}
                {age && reference.coverage && " · "}
                {reference.coverage && t("records.period", { period: reference.coverage })}
              </small>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
