"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "../i18n/navigation.ts";
import { Icon } from "./Icon.tsx";

/** One question as the page shows it: its words worked out on the server, in the visitor's language. */
export interface QuizItem {
  id: string;
  /** "Premier League 2018/19: who won it?" */
  prompt: string;
  /** "2018/19 · Premier League" or "This season · Premier League". */
  context: string;
  /** Each option's name, and what's shown once answered ("1st · 98 pts", "61%"). */
  options: { name: string; detail: string }[];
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
  const [copied, setCopied] = useState(false);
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
  // Move keyboard focus only on an explicit answer or advance, never when restoring a saved quiz.
  const moveFocus = useRef(false);
  useEffect(() => {
    feedback.current?.scrollIntoView({ block: "nearest" });
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const target = feedback.current?.querySelector("button") ?? heading.current;
    target?.focus({ preventScroll: true });
    if (!feedback.current) target?.scrollIntoView({ block: "nearest" });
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
      return <Score marks={marks.map(Boolean)} labels={labels} note={note} copied={copied} setCopied={setCopied} />;
    }
    return (
      <div className="quiz-summary" data-testid="quiz-elsewhere" data-locale={elsewhere.locale}>
        <Icon name={complete ? "trophy" : "circle-help"} size={36} />
        <p>{fill(complete ? labels.playedElsewhere : labels.startedElsewhere, { language })}</p>
        <Link href="/quiz" locale={elsewhere.locale} className="quiz-primary">
          {complete ? labels.finish : fill(labels.continueIn, { language })}
          <Icon name="chevron-right" size={18} />
        </Link>
        <p className="quiz-note">{labels.tomorrow}</p>
      </div>
    );
  }

  if (index >= items.length) return <Score heading={heading} marks={items.map((q, i) => answers[i] === q.answer)} labels={labels} copied={copied} setCopied={setCopied} />;

  const q = items[index]!;
  const chosen = answers[index];
  const answered = chosen !== null && chosen !== undefined;
  const right = answered && chosen === q.answer;
  return (
    <div className="quiz-play" data-testid="quiz-question" data-index={index}>
      <div className="quiz-context">
        <span>{fill(labels.question, { n: index + 1, total: items.length })}</span>
        <span>{q.context}</span>
      </div>
      <ol className="quiz-track" aria-hidden>
        {items.map((item, i) => {
          const marked = answers[i] != null;
          const correct = answers[i] === item.answer;
          return (
            <li key={item.id} data-mark={marked ? (correct ? "right" : "wrong") : i === index ? "active" : "waiting"}>
              {marked ? <Icon name={correct ? "check" : "x"} size={16} /> : i + 1}
            </li>
          );
        })}
      </ol>
      <h2 key={q.id} tabIndex={-1} ref={heading}>{q.prompt}</h2>
      <ul key={index} className="grid sm:grid-cols-2">
        {q.options.map((option, i) => {
          const isAnswer = i === q.answer;
          return (
            <li key={option.name}>
              <button
                type="button"
                onClick={event => {
                  moveFocus.current = event.detail === 0;
                  choose(i);
                }}
                disabled={answered}
                className="flex w-full items-center gap-3 px-4 py-3 text-left"
                data-testid="quiz-option"
                data-result={answered ? (isAnswer ? "right" : i === chosen ? "wrong" : "other") : undefined}
              >
                <span className="quiz-letter" aria-hidden>{String.fromCharCode(65 + i)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{option.name}</span>
                  {answered && <span className="block text-xs">{option.detail}</span>}
                </span>
                {answered && isAnswer && <Icon name="check" size={20} strokeWidth={3} className="shrink-0 text-pitch-700 dark:text-pitch-100" />}
                {answered && !isAnswer && i === chosen && <Icon name="x" size={20} strokeWidth={3} className="shrink-0 text-red-600" />}
              </button>
            </li>
          );
        })}
      </ul>
      {answered && (
        <div className="quiz-feedback flex flex-col gap-3 sm:flex-row sm:items-center" ref={feedback} role="status" data-testid="quiz-feedback" data-correct={right}>
          <p className="min-w-0 flex-1 text-sm leading-relaxed">
            <span className="font-bold">{right ? labels.right : labels.wrong}</span> {q.reveal}
          </p>
          <button
            type="button"
            onClick={event => {
              moveFocus.current = event.detail === 0;
              setIndex(index + 1);
            }}
            className="quiz-primary"
            data-testid="quiz-next"
          >
            {index === items.length - 1 ? labels.finish : labels.next}
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

/** The score: how many were right, one mark per question, and the share button. `note` says where it was played, when not here. */
function Score({ marks, labels, note, copied, setCopied, heading }: { marks: boolean[]; labels: QuizLabels; note?: string; copied: boolean; setCopied: (copied: boolean) => void; heading?: React.Ref<HTMLHeadingElement> }) {
  const score = marks.filter(Boolean).length;
  const total = marks.length;
  const verdict = score === total ? labels.perfect : score >= Math.ceil(total * 0.6) ? labels.good : labels.tryAgain;
  const shareText = fill(labels.shareText, { score, total });
  const share = async () => {
    const url = typeof window === "undefined" ? "" : window.location.href;
    try {
      if (navigator.share) await navigator.share({ text: shareText, url });
      else {
        await navigator.clipboard.writeText(`${shareText} ${url}`);
        setCopied(true);
      }
    } catch {
      // Cancelled: nothing to do.
    }
  };
  return (
    <div className="quiz-summary" data-testid="quiz-score">
      <Icon name="trophy" size={54} />
      <h2 ref={heading} tabIndex={-1}>{fill(labels.score, { score, total })}</h2>
      <p>{verdict}</p>
      <ol className="flex justify-center gap-2" aria-hidden>
        {marks.map((right, i) => (
          <li key={i} className="grid size-8 place-items-center rounded-full" data-mark={right ? "right" : "wrong"}>
            <Icon name={right ? "check" : "x"} size={14} strokeWidth={3} />
          </li>
        ))}
      </ol>
      {note && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400" data-testid="quiz-played-elsewhere">
          {note}
        </p>
      )}
      <p className="quiz-note">{labels.tomorrow}</p>
      <div className="flex w-full flex-col justify-center gap-2 sm:flex-row sm:items-center">
        <button type="button" onClick={share} className="quiz-primary" data-testid="quiz-share">
          <Icon name="share" size={18} />
          {copied ? labels.copied : labels.share}
        </button>
        <Link href="/" className="quiz-secondary">
          <Icon name="dices" size={18} />
          {labels.simulate}
        </Link>
      </div>
    </div>
  );
}
