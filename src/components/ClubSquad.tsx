"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { seasonSquad, type CountrySquads, type Player } from "../lib/squads.ts";
import { Icon } from "./Icon.tsx";
import styles from "./ClubSquad.module.css";

interface Props {
  file: string;
  clubId: number;
  seasons?: number;
  qualityChange?: number;
}

// Public overviews only load the country once the visitor opens the squad.
export function PublicSquad(props: Props) {
  const t = useTranslations("Squad");
  const [opened, setOpened] = useState(false);
  return (
    <details className={styles.panel} onToggle={event => { if (event.currentTarget.open) setOpened(true); }} data-testid="public-squad">
      <summary><Icon name="shield" size={18} />{t("title")}<Icon name="chevron-down" size={18} /></summary>
      {opened && <ClubSquad {...props} />}
    </details>
  );
}

// Share in-flight and completed loads when switching between clubs in a country.
const countries = new Map<string, Promise<CountrySquads>>();
function readCountry(file: string) {
  let pending = countries.get(file);
  if (!pending) {
    pending = fetch(file).then(response => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<CountrySquads>;
    }).catch(() => {
      countries.delete(file);
      return {};
    });
    countries.set(file, pending);
  }
  return pending;
}

export function ClubSquad({ file, clubId, seasons = 0, qualityChange }: Props) {
  const t = useTranslations("Squad");
  const locale = useLocale();
  const [data, setData] = useState<{ file: string; teams: CountrySquads }>();
  useEffect(() => {
    let active = true;
    readCountry(file).then(teams => { if (active) setData({ file, teams }); });
    return () => { active = false; };
  }, [file]);

  if (data?.file !== file) return <p role="status" className="p-4 text-sm text-zinc-400">{t("loading")}</p>;
  const base = data.teams[clubId];
  if (!base?.length) return null;
  const players = seasonSquad(base, seasons, qualityChange);
  const regions = new Intl.DisplayNames(locale, { type: "region" });
  const nationality = (code: string) => code === "BES" ? "Bonaire" : code.length === 3 ? t(code) : regions.of(code);
  const mean = (column: 1 | 4) => players.reduce((sum, p) => sum + p[column], 0) / players.length;
  const row = ([name, age, country, pos, ovr]: Player, i: number) => (
    <tr key={i}>
      <td><abbr title={t(`role.${pos}`)}>{t(`abbr.${pos}`)}</abbr></td>
      <th scope="row">{name}</th>
      <td>{nationality(country)}</td>
      <td>{age}</td>
      <td><strong>{ovr}</strong></td>
    </tr>
  );
  return (
    <div className={styles.squad} data-testid="club-squad">
      <div className={styles.stats}>
        <b>{t("count", { count: players.length })}</b>
        <span>{t("meanAge")} <b>{mean(1).toLocaleString(locale, { maximumFractionDigits: 1 })}</b></span>
        <span>{t("meanOvr")} <b>{mean(4).toLocaleString(locale, { maximumFractionDigits: 1 })}</b></span>
      </div>
      <table aria-label={t("title")}>
        <thead><tr>
          <th scope="col">{t("position")}</th>
          <th scope="col">{t("player")}</th>
          <th scope="col">{t("nationality")}</th>
          <th scope="col">{t("age")}</th>
          <th scope="col">OVR</th>
        </tr></thead>
        <tbody>{players.map(row)}</tbody>
      </table>
    </div>
  );
}
