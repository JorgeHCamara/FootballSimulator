"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { FlagCode } from "../../config/leagues.ts";
import { BrandMark } from "../BrandMark.tsx";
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

const filename = "footsimu-career.png";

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
  const { country, name } = props.view.state.setup;
  const flag = props.view.flagOf(country);

  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  async function open() {
    const id = ++request.current;
    setError(undefined);
    setSharing(false);
    dialog.current!.showModal();
    try {
      const { drawCareerCard } = await import("./drawCareerCard.ts");
      if (id !== request.current || !art.current) return;
      const png = await drawCareerCard(props, t, tc(country), art.current);
      if (id !== request.current || !dialog.current?.open) return;
      // File sharing is optional even on browsers that support sharing text.
      let file;
      try {
        const candidate = new File([png], filename, { type: "image/png" });
        if (typeof navigator.share === "function" && navigator.canShare?.({ files: [candidate] })) file = candidate;
      } catch { /* A download works without the Web Share API. */ }
      setImage({ url: URL.createObjectURL(png), file });
    } catch {
      if (id === request.current) setError("error");
    }
  }

  async function share() {
    if (!image?.file || sharing) return;
    const id = request.current;
    setSharing(true);
    setError(undefined);
    try {
      await navigator.share({ files: [image.file] });
    } catch (err) {
      if (id === request.current && (err as Error)?.name !== "AbortError") setError("shareError");
    } finally {
      if (id === request.current) setSharing(false);
    }
  }

  return (
    <>
      <button type="button" className={styles.open} data-testid="career-card-open" aria-haspopup="dialog" onClick={open}>
        <Icon name="image" size={18} />{t("legacy.card.open")}
      </button>
      <dialog ref={dialog} data-testid="career-card" className={styles.dialog} aria-labelledby={titleId}
        onClose={() => { request.current++; setImage(undefined); }}>
        <div ref={art} hidden>
          <BrandMark size={64} />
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
            <img src={image.url} data-testid="career-card-preview" width={1080} height={1350}
              alt={`${name || t("namePlaceholder")} · ${tc(country)} · ${props.tier} · ${props.score}/100`} />
            <div className={styles.actions}>
              <a download={filename} href={image.url} data-testid="career-card-download">
                <Icon name="download" size={17} />{t("legacy.card.download")}
              </a>
              {image.file && <button type="button" disabled={sharing} onClick={share} data-testid="career-card-share">
                <Icon name="share" size={17} />{t("legacy.card.share")}
              </button>}
            </div>
          </>
        ) : !error && <p role="status">{t("legacy.card.preparing")}</p>}
        {error && <p data-testid="career-card-error" role="alert">{t(`legacy.card.${error}`)}</p>}
      </dialog>
    </>
  );
}
