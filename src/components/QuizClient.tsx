"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "../i18n/navigation.ts";
import { Icon } from "./Icon.tsx";

/** One question as the page shows it: its words worked out on the server, in the visitor's language. */
export interface QuizItem {
  id: string;
  /** "Who won the title?" */
  prompt: string;
  /** "Premier League · 2018/19" or "Premier League · this season". */
  context: string;
  flag?: string;
  /** Each option's name, and what's shown once answered ("1st · 98 pts", "61%"). */
  options: { name: string; detail: string; crest?: string }[];
  answer: number;
  /** The sentence after the answer ("Manchester City won it with 98 points."). */
  reveal: string;
}

export interface QuizLabels {
  question: string;
  right: string;
  wrong: string;
  next: string;
  finish: string;
  scorecard: string;
  correct: string;
  incorrect: string;
  review: string;
  yourPick: string;
  answer: string;
  yourScore: string;
  score: string;
  perfect: string;
  good: string;
  tryAgain: string;
  tomorrow: string;
  share: string;
  shareText: string;
  copied: string;
  simulate: string;
  playedElsewhere: string;
  startedElsewhere: string;
  continueIn: string;
  /** Each site language's name, in the visitor's language ("Portuguese"). */
  languages: Record<string, string>;
}

interface Props {
  date: string;
  locale: string;
  items: QuizItem[];
  labels: QuizLabels;
}

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

const LOCALES = ["en", "pt", "es"] as const;
type Locale = (typeof LOCALES)[number];

/** What this browser keeps for a day: the language it was played in, its answers, and whether each was right. */
interface Saved {
  locale: Locale;
  answers: (number | null)[];
  /** Missing when kept by an older version (by language), until it's opened in that language again. */
  correct?: (boolean | null)[];
}

/** One quiz a day, whatever the language: the key has the date only. */
export const quizKey = (date: string) => `footsimu:quiz:${date}`;
/** The key before: one per date and language, so each language could be played once more. Read for the day it shipped. */
const legacyKey = (date: string, locale: string) => `footsimu:quiz:${date}:${locale}`;

const isAnswers = (value: unknown): value is (number | null)[] => Array.isArray(value) && value.every((a) => a === null || typeof a === "number");
const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);
const correctOf = (items: QuizItem[], answers: (number | null)[]) => items.map((q, i) => (answers[i] === null || answers[i] === undefined ? null : answers[i] === q.answer));

/** The day's play in this browser, in whichever language: the new key, else the old per-language ones (this language first). */
function readSaved(date: string, locale: Locale, items: QuizItem[]): Saved | null {
  const saved = JSON.parse(localStorage.getItem(quizKey(date)) ?? "null") as Partial<Saved> | null;
  if (saved && isLocale(saved.locale) && isAnswers(saved.answers)) return { locale: saved.locale, answers: saved.answers, correct: Array.isArray(saved.correct) ? saved.correct : undefined };
  for (const l of [locale, ...LOCALES.filter((l) => l !== locale)]) {
    const answers = JSON.parse(localStorage.getItem(legacyKey(date, l)) ?? "null") as unknown;
    if (!isAnswers(answers) || answers.every((a) => a === null)) continue;
    return { locale: l, answers, correct: l === locale && answers.length === items.length ? correctOf(items, answers) : undefined };
  }
  return null;
}

/**
 * The day's quiz: one question at a time, right or wrong at once with the
 * answer explained, then the score. The answers are kept in this browser for
 * the day (a reload shows where the visitor got to), and it's one quiz a day
 * whatever the language: each language asks its own set, so once started in
 * one, the others show the score, or send the visitor back to finish it.
 */
export function QuizClient({ date, locale: lang, items, labels }: Props) {
  const locale: Locale = isLocale(lang) ? lang : "en";
  const [answers, setAnswers] = useState<(number | null)[]>(() => items.map(() => null));
  const [index, setIndex] = useState(0);
  /** Today's quiz, played (or started) in another language, or as a set that has since changed. */
  const [elsewhere, setElsewhere] = useState<Saved | null>(null);

  // Today's answers so far, from this browser (none in a private window: the quiz still works).
  useEffect(() => {
    try {
      const saved = readSaved(date, locale, items);
      if (!saved) return;
      if (saved.locale === locale && saved.answers.length === items.length) {
        setAnswers(saved.answers);
        const next = saved.answers.findIndex((a) => a === null);
        setIndex(next === -1 ? items.length : next);
        // Moved over from the old key, so the other languages see it too.
        localStorage.setItem(quizKey(date), JSON.stringify({ ...saved, correct: correctOf(items, saved.answers) }));
        return;
      }
      const complete = saved.answers.every((a) => a !== null);
      // This language's set changed since (its live questions): a finished one keeps its score, an unfinished one starts again.
      if (saved.locale === locale && !(complete && saved.correct)) return;
      setElsewhere({ ...saved });
    } catch {
      // Storage unavailable: start afresh.
    }
  }, [date, locale, items]);

  const feedback = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Keep the prompt and controls visible on small screens. Never scroll or focus on restore.
  const interaction = useRef<"keyboard" | "pointer" | null>(null);
  useEffect(() => {
    if (!interaction.current) return;
    (feedback.current ?? heading.current)?.scrollIntoView({ block: "nearest" });
    if (interaction.current === "keyboard") {
      const target = feedback.current?.querySelector("button") ?? heading.current;
      target?.focus({ preventScroll: true });
    }
    interaction.current = null;
  }, [answers, index]);

  const choose = (option: number) => {
    if (answers[index] !== null || elsewhere) return;
    const next = answers.map((a, i) => (i === index ? option : a));
    setAnswers(next);
    try {
      localStorage.setItem(quizKey(date), JSON.stringify({ locale, answers: next, correct: correctOf(items, next) } satisfies Saved));
    } catch {
      // Not kept: fine.
    }
  };

  if (elsewhere) {
    const language = labels.languages[elsewhere.locale] ?? elsewhere.locale;
    const complete = elsewhere.answers.every((a) => a !== null);
    const marks = elsewhere.correct;
    if (complete && marks && marks.length) {
      const note = elsewhere.locale === locale ? undefined : fill(labels.playedElsewhere, { language });
      return <Score marks={marks.map(Boolean)} labels={labels} note={note} />;
    }
    return (
      <section className="quiz-panel quiz-summary" data-testid="quiz-elsewhere" data-locale={elsewhere.locale}>
        <Icon name={complete ? "trophy" : "circle-help"} size={40} />
        <p>{fill(complete ? labels.playedElsewhere : labels.startedElsewhere, { language })}</p>
        <Link href="/quiz" locale={elsewhere.locale} className="quiz-primary">
          {complete ? labels.finish : fill(labels.continueIn, { language })}
          <Icon name="arrow-right" size={18} />
        </Link>
        <p className="quiz-note">{labels.tomorrow}</p>
      </section>
    );
  }

  const marks = correctOf(items, answers);
  if (index >= items.length) {
    return (
      <div className="quiz-stage quiz-final">
        <Score heading={heading} marks={marks.map(Boolean)} labels={labels} />
        <Scorecard items={items} labels={labels} answers={answers} marks={marks} index={index} />
      </div>
    );
  }

  const q = items[index]!;
  const chosen = answers[index];
  const answered = chosen != null;
  const right = chosen === q.answer;
  return (
    <div className="quiz-stage">
      <section className="quiz-panel quiz-play" data-testid="quiz-question" data-index={index} aria-labelledby="quiz-prompt">
        <div className="quiz-progress">
          <span>{fill(labels.question, { n: index + 1, total: items.length })}</span>
          <ol className="quiz-track" aria-hidden>
            {marks.map((mark, i) => (
              <li key={i} data-mark={mark == null ? (i === index ? "active" : "waiting") : mark ? "right" : "wrong"} />
            ))}
          </ol>
          <span className="quiz-tally">
            <Icon name="trophy" size={16} />
            <span className="sr-only">{labels.yourScore}</span>
            <b>{marks.filter(Boolean).length}</b> / {items.length}
          </span>
        </div>
        <div className="quiz-round" key={q.id}>
          <h2 id="quiz-prompt" tabIndex={-1} ref={heading}>
            <span className="quiz-context"><LeagueFlag item={q} /> {q.context}</span>
            {q.prompt}
          </h2>
          <ul className="quiz-options" data-count={q.options.length}>
            {q.options.map((option, i) => {
              const isAnswer = i === q.answer;
              const marked = answered && (isAnswer || i === chosen);
              return (
                <li key={option.name}>
                  <button
                    type="button"
                    onClick={event => {
                      interaction.current = event.detail === 0 ? "keyboard" : "pointer";
                      choose(i);
                    }}
                    disabled={answered}
                    className="quiz-option"
                    data-testid="quiz-option"
                    data-result={answered ? (isAnswer ? "right" : i === chosen ? "wrong" : "other") : undefined}
                  >
                    <span className="quiz-letter" aria-hidden>
                      {marked ? <Icon name={isAnswer ? "check" : "x"} size={18} strokeWidth={3} /> : String.fromCharCode(65 + i)}
                    </span>
                    <ClubCrest crest={option.crest} />
                    <span>
                      {option.name}
                      {marked && <span className="sr-only"> {isAnswer ? labels.right : labels.wrong}</span>}
                      {answered && <span className="quiz-detail">{option.detail}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {answered && (
          <div className="quiz-feedback" ref={feedback} data-testid="quiz-feedback" data-correct={right}>
            <p id="quiz-reveal" role="status">
              <strong><Icon name={right ? "check" : "x"} size={17} strokeWidth={3} />{right ? labels.right : labels.wrong}</strong>
              {q.reveal}
            </p>
            <button
              type="button"
              onClick={event => {
                interaction.current = event.detail === 0 ? "keyboard" : "pointer";
                setIndex(index + 1);
              }}
              className="quiz-primary"
              data-testid="quiz-next"
              aria-describedby="quiz-reveal"
            >
              {index === items.length - 1 ? labels.finish : labels.next}
              <Icon name="arrow-right" size={18} />
            </button>
          </div>
        )}
      </section>
      <Scorecard items={items} labels={labels} answers={answers} marks={marks} index={index} />
    </div>
  );
}

function ClubCrest({ crest }: { crest?: string }) {
  if (!crest) return <Icon className="quiz-crest" name="shield" size={44} />;
  // eslint-disable-next-line @next/next/no-img-element -- pre-sized local WebP badge
  return <img className="quiz-crest" src={crest} alt="" width={44} height={44} />;
}

function LeagueFlag({ item }: { item: QuizItem }) {
  return item.flag ? (
    <svg viewBox="0 0 30 20" width={21} height={14} aria-hidden>
      <use href={item.flag} />
    </svg>
  ) : null;
}

/** A fixture list while playing. Only finished questions can expand to show their answers. */
function Scorecard({ items, answers, labels, marks, index }: Pick<Props, "items" | "labels"> & {
  answers: Saved["answers"];
  marks: (boolean | null)[];
  index: number;
}) {
  const done = index >= items.length;
  return (
    <section className="quiz-panel quiz-card">
      <div className="quiz-card-head">
        <h3>{done ? labels.review : labels.scorecard}</h3>
        <div className="quiz-stats">
          {[true, false].map((right) => (
            <span key={String(right)} data-mark={right ? "right" : "wrong"}>
              <Icon name={right ? "check" : "x"} size={16} strokeWidth={3} />
              <span className="sr-only">{right ? labels.correct : labels.incorrect}</span>
              {marks.filter(mark => mark === right).length}
            </span>
          ))}
        </div>
      </div>
      <ol>
        {items.map((item, i) => {
          const mark = marks[i];
          const choice = answers[i];
          const label = (
            <>
              <span className="quiz-number">{String(i + 1).padStart(2, "0")}</span>
              <LeagueFlag item={item} />
              <span className="quiz-fixture">
                {item.context}
                {done && <b>{item.prompt}</b>}
              </span>
            </>
          );
          return (
            <li key={item.id} aria-current={i === index ? "step" : undefined}>
              {mark == null || choice == null ? (
                <div className="quiz-row">
                  {label}
                  {i === index ? <Icon name="arrow-right" size={17} /> : <span aria-hidden>–</span>}
                </div>
              ) : (
                <details>
                  <summary className="quiz-row">
                    {label}
                    <span data-mark={mark ? "right" : "wrong"}>
                      <Icon name={mark ? "check" : "x"} size={16} strokeWidth={3} />
                      <span className="sr-only">{mark ? labels.right : labels.wrong}</span>
                    </span>
                    <Icon name="chevron-down" size={16} />
                  </summary>
                  <div className="quiz-review">
                    {!done && <b>{item.prompt}</b>}
                    <p>{labels.yourPick} <strong>{item.options[choice]?.name}</strong></p>
                    {!mark && <p>{labels.answer} <strong>{item.options[item.answer]?.name}</strong></p>}
                    <p>{item.reveal}</p>
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The shareable score is also available when this language's questions differ. */
function Score({ marks, labels, note, heading }: {
  marks: boolean[];
  labels: QuizLabels;
  note?: string;
  heading?: React.Ref<HTMLHeadingElement>;
}) {
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState("");
  const score = marks.filter(Boolean).length;
  const total = marks.length;
  const verdict = score === total ? labels.perfect : score >= Math.ceil(total * 0.6) ? labels.good : labels.tryAgain;
  const shareText = fill(labels.shareText, { score, total });
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) return await navigator.share({ text: shareText, url });
      await navigator.clipboard.writeText(`${shareText} ${url}`);
      setCopied(true);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setManualCopy(`${shareText} ${url}`);
    }
  };
  return (
    <section className="quiz-panel quiz-summary" data-testid="quiz-score">
      <h2 ref={heading} tabIndex={-1}>
        <span className="quiz-context"><Icon name="trophy" size={19} /> {labels.yourScore}</span>
        {fill(labels.score, { score, total })}
      </h2>
      <ol className="quiz-marks" aria-hidden>
        {marks.map((right, i) => (
          <li key={i} data-mark={right ? "right" : "wrong"}>
            <Icon name={right ? "check" : "x"} size={18} strokeWidth={3} />
          </li>
        ))}
      </ol>
      <p className="quiz-verdict">{verdict}</p>
      {note && <p data-testid="quiz-played-elsewhere">{note}</p>}
      <p className="quiz-note">{labels.tomorrow}</p>
      <div className="quiz-actions">
        <button type="button" onClick={share} className="quiz-primary" data-testid="quiz-share">
          <Icon name={copied ? "check" : "share-2"} size={18} />
          <span aria-live="polite">{copied ? labels.copied : labels.share}</span>
        </button>
        {manualCopy && (
          <input
            className="quiz-copy"
            aria-label={labels.share}
            value={manualCopy}
            readOnly
            autoFocus
            onFocus={e => e.target.select()}
            onBlur={() => setManualCopy("")}
          />
        )}
        <Link href="/" className="quiz-secondary">
          <Icon name="dices" size={18} />
          {labels.simulate}
        </Link>
      </div>
    </section>
  );
}
