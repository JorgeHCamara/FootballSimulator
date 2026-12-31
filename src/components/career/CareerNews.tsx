import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CONTINENTS, continentOf } from "../../config/continents.ts";
import { seasons } from "../../lib/career/game.ts";
import { careerNews, type CareerStory } from "../../lib/career/news.ts";
import { defaultNewsCountries, needsNewsPicker, type NewsCountries, type NewsPreferences } from "../../lib/career/newsPreferences.ts";
import { Icon } from "../Icon.tsx";
import { CrestBadge, SpriteFlag, type CareerView } from "./CareerParts.tsx";
import styles from "./CareerNews.module.css";

type Context = { view: CareerView; country: string };

function Check({ checked, mixed = false, testId, children, toggle }: {
  checked: boolean; mixed?: boolean; testId: string; children: ReactNode; toggle: () => void;
}) {
  return (
    <label className={styles.check}>
      <input type="checkbox" data-testid={testId} checked={checked} onChange={toggle}
        ref={el => { if (el) el.indeterminate = mixed; }} />
      <span aria-hidden><Icon name={mixed ? "minus" : "check"} size={14} /></span>
      {children}
    </label>
  );
}

function CountryPicker({ view, country, onConfirm, onCancel }: Context & {
  onConfirm: (countries: NewsCountries) => void; onCancel?: () => void;
}) {
  const t = useTranslations("Career.news");
  const tc = useTranslations("Countries");
  const tr = useTranslations("Continents");
  const { data, state, locale } = view;
  const home = continentOf(country);
  const moving = !!state.news && state.news.clubCountry !== country;
  const [expanded, setExpanded] = useState<string | null>(home);
  const [selected, setSelected] = useState(() => {
    const choice = state.news?.countries;
    if (choice === "all") return data.countries;
    return !choice || moving ? defaultNewsCountries(data, country) : data.countries.filter(c => choice.includes(c));
  });
  const all = selected.length === data.countries.length;
  function toggle(group: string[]) {
    const remove = group.every(c => selected.includes(c));
    setSelected(data.countries.filter(c => group.includes(c) ? !remove : selected.includes(c)));
  }
  const regions = [home, ...CONTINENTS.filter(r => r !== home)];
  return (
    <>
      <div className={styles.body}>
        <p className={styles.question}>{moving ? t("move", { country: tc(country) }) : t("ask")}</p>
        <div className={styles.choices}>
          <Check testId="career-news-world" checked={all} toggle={() => toggle(data.countries)}>
            <Icon name="globe" size={17} />{t("world")}
          </Check>
          {regions.map(region => {
            const group = data.countries.filter(c => continentOf(c) === region);
            if (!group.length) return null;
            const count = group.filter(c => selected.includes(c)).length;
            const open = expanded === region;
            return (
              <div key={region}>
                <div className={styles.region}>
                  <Check testId={`career-news-region-${region}`} checked={count === group.length}
                    mixed={count > 0 && count !== group.length} toggle={() => toggle(group)}>
                    {tr(region)}
                  </Check>
                  <button type="button" aria-expanded={open} aria-label={tr(region)}
                    data-testid={`career-news-expand-${region}`} onClick={() => setExpanded(open ? null : region)}>
                    {count}/{group.length}<Icon name="chevron-down" size={16} />
                  </button>
                </div>
                {open && <div className={styles.countries}>
                  {group.sort((a,b) => Number(b === country) - Number(a === country) || tc(a).localeCompare(tc(b), locale)).map(c =>
                    <Check key={c} testId={`career-news-country-${c}`} checked={selected.includes(c)} toggle={() => toggle([c])}>
                      <SpriteFlag sprite={view.sprite} code={view.flagOf(c)} />
                      {tc(c)}
                    </Check>
                  )}
                </div>}
              </div>
            );
          })}
        </div>
      </div>
      <footer className={styles.footer}>
        {onCancel && <button type="button" onClick={onCancel}>{t("cancel")}</button>}
        <button type="button" className={styles.primary} data-testid="career-news-confirm" disabled={!selected.length}
          onClick={() => onConfirm(all ? "all" : selected)}>
          {t("confirm")} <Icon name="check" size={18} />
        </button>
      </footer>
    </>
  );
}

function Story({ view, story }: { view: CareerView; story: CareerStory }) {
  const t = useTranslations("Career.news");
  const news = useTranslations("ClubNews");
  const tc = useTranslations("Countries");
  const name = view.data.club.get(story.club)!.name;
  const title = story.type === "breakthrough" ? t("breakthrough") : news(story.revival ? "revival" : story.kind);
  const detail = story.type === "breakthrough" ? t("win") :
    story.type === "start" ? news(`effect.${story.kind}`) : news(story.reason);
  const agentKey = story.type === "breakthrough" ? "win" : story.type === "start" ? story.kind : story.reason;
  return (
    <article data-testid="career-news-story" className={styles.story} data-own={story.mine}>
      <CrestBadge data={view.data} id={story.club} size={32} />
      <div>
        <div className={styles.byline}>
          {story.mine && <strong><Icon name="message-circle" size={14} />{t("agent")}</strong>}
          <b>{name}</b>
          <span>{tc(story.country)}</span>
        </div>
        <h3>{title}</h3>
        <p>{story.mine ? t(`message.${agentKey}`) : detail}</p>
        {story.type !== "breakthrough" && <small>
          <Icon name="calendar-days" size={13} />
          {story.type === "start" ? t("starts", { count: story.total }) : news("year", { year: story.year, total: story.total })}
        </small>}
      </div>
    </article>
  );
}

export function CareerNews({ view, country, manual, onSave, onDone }: Context & {
  manual: boolean; onSave: (choice: NewsPreferences) => void; onDone: () => void;
}) {
  const t = useTranslations("Career");
  const { data, state } = view;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const required = needsNewsPicker(data, state);
  const [editing, setEditing] = useState(required);
  const [showAll, setShowAll] = useState(false);
  const feed = useRef<HTMLDivElement>(null);
  const stories = editing ? [] : careerNews(data, state, state.news!.countries);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [editing]);
  useEffect(() => {
    if (showAll) feed.current?.children[3]?.scrollIntoView({ block: "nearest" });
  }, [showAll]);

  function confirm(countries: NewsCountries) {
    onSave({ countries, clubCountry: country });
    if (!manual && !careerNews(data, state, countries).length) return onDone();
    setEditing(false);
    setShowAll(false);
  }

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby={id}
      data-testid={editing ? "career-news-picker" : "career-news"}
      onCancel={event => {
        event.preventDefault();
        if (!editing) onDone();
        else if (!required) setEditing(false);
        else if (manual) onDone();
      }}>
      <header className={styles.cover}>
        <div>
          <p><Icon name={editing ? "message-circle" : "calendar-days"} size={15} />
            {editing ? t("news.agent") : t("seasonNumber", { number: seasons(state).length })}
          </p>
          <h2 ref={heading} tabIndex={-1} id={id}>{t(editing ? "news.picker" : "news.title")}</h2>
        </div>
        {!editing && <button type="button" data-testid="career-news-edit" onClick={() => setEditing(true)}>
          <Icon name="globe" size={16} />{t("news.countries")}
        </button>}
      </header>
      {editing ? <CountryPicker view={view} country={country} onConfirm={confirm}
        onCancel={!required ? () => setEditing(false) : manual ? onDone : undefined} /> : <>
        <div className={styles.body} ref={feed}>
          {!stories.length && <p className={styles.empty}>{t("news.empty")}</p>}
          {stories.slice(0, showAll ? undefined : 3).map((story, i) =>
            <Story key={i} story={story} view={view} />
          )}
        </div>
        <footer className={styles.footer}>
          {stories.length > 3 && !showAll && <button type="button" className={styles.more}
            data-testid="career-news-all" onClick={() => setShowAll(true)}>
            {t("news.all", { count: stories.length })}<Icon name="chevron-down" size={16} />
          </button>}
          <button type="button" className={styles.primary} data-testid="career-news-next" onClick={onDone}>
            {t("continue")} <Icon name="arrow-right" size={18} />
          </button>
        </footer>
      </>}
    </dialog>
  );
}
