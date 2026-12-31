import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { COUNTRY_FLAG, clubCountry, worldSeasonLabel, type World, type WorldCountry } from "../lib/myWorld.ts";
import { worldNews, type WorldStory } from "../lib/worldNews.ts";
import { Flag } from "./Flag.tsx";
import { Icon } from "./Icon.tsx";
import { TeamBadge } from "./TeamBadge.tsx";
import styles from "./WorldNews.module.css";

type SaveCoverage = (countries?: WorldCountry[]) => void;

function Coverage({ world, onSave, onCancel }: { world: World; onSave: SaveCoverage; onCancel: () => void }) {
  const t = useTranslations("World");
  const home = clubCountry(world.clubs[world.userClub]!);
  const [selected, setSelected] = useState(world.newsCountries ?? world.countries);
  const all = selected.length === world.countries.length;
  return (
    <>
      <div className={styles.scroll}>
        <div className={styles.choices}>
          <p>{t("news.prompt")}</p>
          <label>
            <Icon name="globe" size={21} />{t("news.all")}
            <input type="checkbox" data-testid="world-news-all" checked={all}
              ref={el => { if (el) el.indeterminate = !all && selected.length > 0; }}
              onChange={() => setSelected(all ? [] : world.countries)} />
          </label>
          {world.countries.map(country =>
            <label key={country}>
              <Flag code={COUNTRY_FLAG[country]} width={22} />
              {t(`countries.${country}`)}
              {country === home && <small>{t("yourClub")}</small>}
              <input type="checkbox" data-testid={`world-news-country-${country}`} checked={selected.includes(country)}
                onChange={() => setSelected(world.countries.filter(c => c === country ? !selected.includes(c) : selected.includes(c)))} />
            </label>
          )}
          <p role="status">{!selected.length ? t("news.mute") : t("news.hint")}</p>
        </div>
      </div>
      <footer className={styles.actions}>
        <button type="button" onClick={onCancel}>{t("news.cancel")}</button>
        <button type="button" data-testid="world-news-save" onClick={() => onSave(all ? undefined : selected)}>
          {t("news.save")}<Icon name="check" size={18} />
        </button>
      </footer>
    </>
  );
}

function Story({ story, world, lead }: { story: WorldStory; world: World; lead: boolean }) {
  const t = useTranslations("World");
  const n = useTranslations("ClubNews");
  const team = world.clubs[story.club]!;
  const title = story.type === "breakthrough" ? t("news.champions") : n(story.revival ? "revival" : story.kind);
  const detail = story.type === "breakthrough" ? n("breakthrough") :
    story.type === "followup" ? n(story.reason) : n(`effect.${story.kind}`);
  return (
    <article data-testid="world-news-story" className={lead ? styles.lead : styles.story}>
      <div className={styles.crest}><TeamBadge team={team} size={lead ? 80 : 40} textless eager={lead} /></div>
      <div className={styles.source}>
        <Flag code={COUNTRY_FLAG[story.country]} width={17} />
        {t(`countries.${story.country}`)}
        {story.mine && <strong>{t("yourClub")}</strong>}
      </div>
      <h3><span>{team.name}</span>{title}</h3>
      <p>{detail}</p>
      {story.type !== "breakthrough" && <div className={styles.duration}>
        <span aria-hidden>{Array.from({ length: story.total }, (_, i) => <i key={i} data-active={i < story.year} />)}</span>
        {story.type === "start" ? t("news.start", { count: story.total }) : n("year", { year: story.year, total: story.total })}
      </div>}
    </article>
  );
}

export function WorldNews({ world, index, warning, onSave, onClose }: {
  world: World; index: number; warning: ReactNode; onSave: SaveCoverage; onClose: () => void;
}) {
  const t = useTranslations("World");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const [editing, setEditing] = useState(false);
  const [issue, setIssue] = useState(index);
  const stories = worldNews(world, issue);
  const count = (world.newsCountries ?? world.countries).length;
  const season = worldSeasonLabel(world, world.history[issue]!.year);
  const cancel = () => editing ? setEditing(false) : onClose();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [editing]);
  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby={title} data-testid="world-news"
      onCancel={event => { event.preventDefault(); cancel(); }}
      onClick={event => { if (event.target === event.currentTarget) cancel(); }}>
      <header className={styles.mast}>
        <div>
          <p><Icon name="globe" size={15} />{t("title")}</p>
          <h2 id={title} ref={heading} tabIndex={-1}>{t(editing ? "news.countries" : "news.title")}</h2>
        </div>
        {!editing && <div className={styles.issue}>
          <Icon name="calendar-days" size={16} />{season}
          {world.history.length > 1 && <>
            <Icon name="chevron-down" size={15} />
            <select value={issue} aria-label={t("news.season")} onChange={event => setIssue(Number(event.target.value))}>
              {world.history.map((record, i) => <option key={record.year} value={i}>
                {worldSeasonLabel(world, record.year)}
              </option>).reverse()}
            </select>
          </>}
        </div>}
      </header>
      {warning}
      {editing ? <Coverage world={world} onSave={choice => { onSave(choice); setEditing(false); }} onCancel={cancel} /> : <>
        <div key={issue} className={styles.scroll} tabIndex={0}>
          {stories.length ? <div className={styles.feed}>
            {stories.map((story, i) => <Story key={`${story.club}-${story.type}`} story={story} world={world} lead={i === 0} />)}
          </div> : <div className={styles.empty}>
            <Icon name="messages-square" size={32} />
            <h3>{t(count ? "news.quiet" : "news.muted")}</h3>
            <p>{t("news.change")}</p>
          </div>}
        </div>
        <footer className={styles.actions}>
          <button type="button" data-testid="world-news-edit" onClick={() => setEditing(true)}>
            <Icon name="globe" size={17} />{t("news.countries")}<span>{count}/{world.countries.length}</span>
          </button>
          <button type="button" data-testid="world-news-close" onClick={onClose}>
            {t("news.continue")}<Icon name="arrow-right" size={18} />
          </button>
        </footer>
      </>}
    </dialog>
  );
}
