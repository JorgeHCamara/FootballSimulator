"use client";

import { useTranslations } from "next-intl";
import { useRef, type ReactNode } from "react";
import type { Poll } from "../config/polls.ts";
import { FanPolls } from "./FanPolls.tsx";
import { HeadToHead, BattleIcon } from "./HeadToHead.tsx";
import { Icon } from "./Icon.tsx";
import { selectPoll, usePollHash } from "./usePollHash.ts";
import "./battles.css";
import "./playerBattles.css";

export function PollHub({ polls, children }: { polls: Poll[]; children: ReactNode }) {
  const t = useTranslations("Battles");
  const p = useTranslations("Polls");
  const hash = usePollHash();
  const leagues = polls.some(poll => poll.id === hash);
  const help = useRef<HTMLDialogElement>(null);

  return <>
    <div className="battles">
      <div className="pagehead">
        <h1>{p("first")} <em>{p("accent")}</em></h1>
        <div className="tabs">
          <button aria-pressed={!leagues} onClick={() => selectPoll("head-to-head")}>
            <BattleIcon name="swords" />{t("tab")}
          </button>
          <button aria-pressed={leagues} onClick={() => { if (!leagues) selectPoll(polls[0]!.id); }}>
            <Icon name="chart-column" />{t("league")}
          </button>
        </div>
        <button className="help" onClick={() => help.current?.showModal()}>
          <Icon name="circle-help" size={17} /><span>{t("help")}</span>
        </button>
      </div>
      <dialog ref={help} aria-labelledby="poll-help-title">
        <div className="dialoghead">
          <h2 id="poll-help-title">{t("help")}</h2>
          <button className="close" aria-label={t("close")} onClick={() => help.current?.close()}><Icon name="x" /></button>
        </div>
        {leagues ? <><p>{p("intro")}</p><p>{p("guide.voting.text")}</p><p>{p("guide.results.text")}</p></>
          : <><p>{t("howVote")}</p><p>{t("howWeek")}</p><p>{t("howShare")}</p></>}
      </dialog>
      {!leagues && <HeadToHead hash={hash} />}
    </div>
    {(leagues || hash === null) && <div className={leagues ? undefined : "league-ballots-static"}>
      <FanPolls polls={polls} embedded standby={!leagues} />
      {children}
    </div>}
  </>;
}
