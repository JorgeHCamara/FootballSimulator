"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { FlagCode } from "../../config/leagues.ts";
import {
  CAREER_CARD_FILENAME,
  CAREER_CARD_SIZE,
  careerShareAbsoluteUrl,
  careerShareCopyText,
  careerShareDisplayUrl,
  careerShareXHref,
} from "../../lib/career/careerShare.ts";
import { summary } from "../../lib/career/game.ts";
import { BrandLogo } from "../BrandMark.tsx";
import { Flag } from "../Flag.tsx";
import { Icon } from "../Icon.tsx";
import type { CareerView } from "./CareerParts.tsx";
import styles from "./CareerCard.module.css";

export interface CareerCardProps {
  view: CareerView;
  score: number;
  tier: string;
  badges: string[];
}

export function CareerCard(props: CareerCardProps) {
  const t = useTranslations("Career");
  const tc = useTranslations("Countries");
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const [image, setImage] = useState<{ url: string; file?: File }>();
  const [error, setError] = useState<"error" | "shareError">();
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const { country, name } = props.view.state.setup;
  const flag = props.view.flagOf(country);
  const locale = props.view.locale;
  const career = summary(props.view.state);
  const player = name || t("namePlaceholder");
  const shareUrl = careerShareDisplayUrl(locale);
  const shareText = t(props.view.state.retired ? "legacy.card.shareText" : "legacy.card.shareTextLive", {
    name: player,
    apps: career.apps,
    goals: career.goals,
    trophies: career.titles.length,
    peak: career.peakOvr,
    url: shareUrl,
  });
  const copyText = careerShareCopyText(shareText, locale);
  const xHref = careerShareXHref(shareText, locale);

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  async function open() {
    const id = ++request.current;
    setError(undefined);
    setSharing(false);
    setCopied(false);
    dialog.current!.showModal();
    try {
      const { drawCareerCard } = await import("./drawCareerCard.ts");
      if (id !== request.current || !art.current) return;
      const png = await drawCareerCard(props, t, tc(country), art.current);
      if (id !== request.current || !dialog.current?.open) return;
      let file;
      try {
        const candidate = new File([png], CAREER_CARD_FILENAME, { type: "image/png" });
        if (typeof navigator.share === "function" && navigator.canShare?.({ files: [candidate] })) file = candidate;
      } catch { /* Text sharing and download still work without file sharing. */ }
      setImage({ url: URL.createObjectURL(png), file });
    } catch {
      if (id === request.current) setError("error");
    }
  }

  async function share() {
    if (sharing) return;
    const id = request.current;
    setSharing(true);
    setError(undefined);
    const payload = {
      title: t("legacy.card.open"),
      text: shareText,
      url: careerShareAbsoluteUrl(locale, window.location.origin),
    };
    try {
      if (image?.file) {
        await navigator.share({ ...payload, files: [image.file] });
      } else if (typeof navigator.share === "function") {
        await navigator.share(payload);
      } else {
        await copy();
      }
    } catch (err) {
      const name = (err as Error)?.name;
      if (id !== request.current || name === "AbortError") return;
      try {
        if (typeof navigator.share === "function" && image?.file) {
          await navigator.share(payload);
          return;
        }
      } catch (fallback) {
        if ((fallback as Error)?.name === "AbortError") return;
      }
      if (id === request.current) setError("shareError");
    } finally {
      if (id === request.current) setSharing(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
    } catch {
      window.prompt(t("legacy.card.copy"), copyText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button type="button" className={styles.open} data-testid="career-card-open" aria-haspopup="dialog" onClick={open}>
        <Icon name="image" size={18} />{t("legacy.card.open")}
      </button>
      <dialog ref={dialog} data-testid="career-card" className={styles.dialog} aria-labelledby={titleId}
        onClose={() => { request.current++; setImage(undefined); setCopied(false); }}>
        <div ref={art} hidden>
          <BrandLogo height={44} />
          {flag && <Flag code={flag as FlagCode} width={72} />}
        </div>
        <div className={styles.heading}>
          <strong id={titleId}>{t("legacy.card.open")}</strong>
          <button type="button" onClick={() => dialog.current?.close()} data-testid="career-card-close" aria-label={t("close")}>
            <Icon name="x" size={21} />
          </button>
        </div>
        {image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- The local preview and download use the very same PNG. */}
            <img src={image.url} data-testid="career-card-preview" width={CAREER_CARD_SIZE.width} height={CAREER_CARD_SIZE.height}
              alt={`${player} · ${tc(country)} · ${props.tier} · ${career.peakOvr} ${t("ovr")}`} />
            <div className={styles.actions}>
              <a download={CAREER_CARD_FILENAME} href={image.url} data-testid="career-card-download">
                <Icon name="download" size={17} />{t("legacy.card.download")}
              </a>
              <button type="button" disabled={sharing} onClick={share} data-testid="career-card-share">
                <Icon name="share" size={17} />{t("legacy.card.share")}
              </button>
              <a href={xHref} target="_blank" rel="noopener noreferrer" data-testid="career-card-x">
                <Icon name="send" size={17} />{t("legacy.card.shareX")}
              </a>
              <button type="button" onClick={copy} data-testid="career-card-copy">
                <Icon name={copied ? "check" : "link"} size={17} />{copied ? t("legacy.card.copied") : t("legacy.card.copy")}
              </button>
            </div>
          </>
        ) : !error && <p role="status">{t("legacy.card.preparing")}</p>}
        {error && <p data-testid="career-card-error" role="alert">{t(`legacy.card.${error}`)}</p>}
      </dialog>
    </>
  );
}
