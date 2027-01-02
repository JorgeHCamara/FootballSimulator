import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { seasons } from "../../lib/career/game.ts";
import { historicalMoments, historicalRecords, recordKey, type HistoricalRecord } from "../../lib/career/historicalRecords.ts";
import { Icon, type IconName } from "../Icon.tsx";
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

type TabKey = number | "national" | "league" | "awards";

function tabKey({ scope }: HistoricalRecord): TabKey {
  if (scope.kind === "club") return scope.id;
  if (scope.kind === "award") return "awards";
  if (scope.kind === "country" || (scope.kind === "cup" && scope.id === "world")) return "national";
  return "league";
}

function Comparison({ row, label, retired }: { row: HistoricalRecord; label: string; retired: boolean }) {
  const t = useTranslations("Career");
  const { status, reference, total, brokenAge, equalAge, bestAge } = row;
  const age = brokenAge ?? equalAge;
  const progress = Math.min(1, total / reference.value);
  const close = status === "chasing" && progress >= 0.8;
  const icon = status === "broken" ? "trophy" : status === "equal" ? "equal" : close ? "flame" : "target";
  return (
    <li data-testid="historical-row" data-status={status} data-close={close || undefined}>
      <div className={styles.heading}>
        <strong>{label}</strong>
        {(!retired || status !== "chasing") && (
          <span>
            <Icon name={icon} size={16} />
            {close && t("records.close") + " · "}
            {status === "chasing" ? t("records.toMatch", { count: reference.value - total }) : t(`records.${statusKey(row)}`)}
          </span>
        )}
      </div>
      <div className={styles.comparison}>
        <div>
          <b>{total}</b>
          <div>{t("records.you")}{bestAge && <small>{t("age", { age: bestAge })}</small>}</div>
        </div>
        <span aria-hidden="true">VS</span>
        <div>
          <b>{reference.value}</b>
          <div>
            {reference.holder}
            {reference.season && <small>{reference.season}</small>}
          </div>
        </div>
      </div>
      <div className={styles.track} role="progressbar" aria-label={label}
        aria-valuenow={Math.min(total, reference.value)} aria-valuemin={0} aria-valuemax={reference.value}>
        <div style={{ width: progress * 100 + "%" }} />
      </div>
      {(age || reference.coverage) && <small className={styles.note}>
        {age && t("records.reached", { age })}
        {age && reference.coverage && " · "}
        {reference.coverage && t("records.period", { period: reference.coverage })}
      </small>}
    </li>
  );
}

export function HistoricalRecords({ view }: { view: CareerView }) {
  const t = useTranslations("Career");
  const label = useRecordLabel(view);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<TabKey>();
  const rows = historicalRecords(view.state);
  if (!rows.length) return null;

  // Include unlisted clubs, combine repeat spells and fall back to the last club after release.
  const clubs = new Set<number>();
  if (view.state.club !== null) clubs.add(view.state.club);
  for (const year of seasons(view.state).reverse()) clubs.add(year.club);
  const tabs: { key: TabKey; name: string; icon: IconName }[] = [
    ...[...clubs].map(key => ({ key, name: view.data.club.get(key)?.name ?? "?", icon: "shield" as const })),
    { key: "national", name: t("nationalTeam"), icon: "flag" },
    { key: "league", name: t("records.league"), icon: "table-2" },
    { key: "awards", name: t("records.awards"), icon: "trophy" },
  ];
  const index = Math.max(0, tabs.findIndex(tab => tab.key === selection));
  const active = tabs[index]!;
  const previous = (index + tabs.length - 1) % tabs.length;
  const next = (index + 1) % tabs.length;
  const visible = rows.filter(row => tabKey(row) === active.key);
  const beaten = rows.filter(row => row.status === "broken").length;
  const matched = rows.filter(row => row.status === "equal").length;

  function select(position: number) {
    const button = list.current?.querySelectorAll("button")[position];
    setSelection(tabs[position]!.key);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", inline: "center" });
  }

  return (
    <details open data-testid="historical-records" className={styles.book}>
      <summary>
        <Icon name="trophy" size={28} />
        <strong>{t("records.title")}</strong>
        <span>{beaten || matched ? t("records.summary", { beaten, matched }) : t("records.compare")}</span>
        <Icon name="chevron-down" size={19} />
      </summary>
      <div className={styles.navigation}>
        <button type="button" aria-label={tabs[previous]!.name} onClick={() => select(previous)}>
          <Icon name="chevron-left" />
        </button>
        <div className={styles.tabs} role="tablist" ref={list} aria-label={t("records.title")}
          onKeyDown={event => {
            const position = { ArrowLeft: previous, ArrowRight: next, Home: 0, End: tabs.length - 1 }[event.key];
            if (position === undefined) return;
            event.preventDefault();
            select(position);
          }}>
          {tabs.map(({ key, name, icon }, i) => (
            <button key={key} type="button" role="tab" id={`${id}-${key}`} aria-controls={`${id}-panel`}
              aria-selected={index === i} tabIndex={index === i ? 0 : -1} onClick={() => select(i)}>
              <Icon name={icon} size={16} />{name}
            </button>
          ))}
        </div>
        <button type="button" aria-label={tabs[next]!.name} onClick={() => select(next)}>
          <Icon name="chevron-right" />
        </button>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${active.key}`}>
        {visible.length ? <ul>
          {visible.map(row => (
            <Comparison key={recordKey(row.scope, row.stat)} row={row} label={label(row)} retired={view.state.retired} />
          ))}
        </ul> : <p className={styles.empty}>{t("records.empty")}</p>}
      </div>
      <p className={styles.about}>{t("records.about")}</p>
    </details>
  );
}
