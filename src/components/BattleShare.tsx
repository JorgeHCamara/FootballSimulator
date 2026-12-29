"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { battleShares, type Battle } from "../config/battles.ts";
import type { PollState } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import { BrandLogo } from "./BrandMark.tsx";
import { Icon } from "./Icon.tsx";

type Props = { battle: Battle; state?: PollState; onClose: () => void };
type CardCopy = { title: string; name: string; question: string; invitation: string; locale: string };

async function image(src?: string) {
  if (!src) return;
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

async function renderCard(canvas: HTMLCanvasElement, logo: SVGSVGElement, battle: Battle, state: PollState | undefined, copy: CardCopy) {
  const svg = new XMLSerializer().serializeToString(logo);
  const [background, brand, crests] = await Promise.all([
    image(battle.id === "el-clasico" ? "/battles/clasico.webp" : "/my-world-match.webp"),
    image("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)),
    Promise.all(battle.clubs.map(club =>
      image(process.env.NEXT_PUBLIC_SHOW_CRESTS === "false" ? undefined : localCrest(String(club.id), 160)))),
    document.fonts.ready,
  ]);
  const ctx = canvas.getContext("2d");
  if (!ctx || !background || !brand) throw new Error("Card unavailable");

  const style = getComputedStyle(canvas);
  const display = style.getPropertyValue("--font-sport");
  const body = style.getPropertyValue("--font-inter-tight");
  const lime = "#c0fa4d";
  const text = (value: string, x: number, y: number, size: number, width: number, color = "white", heading = true) => {
    const label = heading ? value.toUpperCase() : value;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    if (heading) ctx.transform(1, 0, -.14, 1, 0, 0);
    const font = (px: number) => heading ? `800 ${px}px ${display}` : `700 ${px}px ${body}`;
    ctx.font = font(size);
    const measured = ctx.measureText(label).width;
    if (measured > width) ctx.font = font(Math.floor(size * width / measured));
    ctx.fillText(label, 0, 0, width);
    ctx.restore();
  };

  ctx.drawImage(background, 0, 0, 1200, 630);
  const shade = ctx.createLinearGradient(0, 0, 0, 630);
  shade.addColorStop(0, "#060814f2");
  shade.addColorStop(.56, "#06081455");
  shade.addColorStop(1, "#060814fd");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.drawImage(brand, 35, 24, 204, 50);
  text(copy.title.toUpperCase(), 1026, 58, 20, 280, lime, false);
  text(copy.name, 600, 82, 22, 620, lime, false);
  text(copy.question, 600, 161, 80, 1080);
  text("VS", 600, 334, 92, 140, lime);
  const shares = state?.vote && state.counts && state.total ? battleShares(battle, state) : undefined;
  const percent = new Intl.NumberFormat(copy.locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  battle.clubs.forEach((club, i) => {
    const x = i ? 855 : 345;
    const crest = crests[i];
    if (crest) ctx.drawImage(crest, x - 87, 194, 174, 174);
    else text(club.name.slice(0, 3), x, 318, 95, 210, club.color);
    text(club.name, x, 423, 53, 440);
    if (shares) text(percent.format(shares[i]!), x, 503, 74, 440, club.id === state?.vote ? lime : "white");
  });
  if (!shares) {
    text(copy.invitation, 600, 553, 50, 1080, lime, false);
  } else {
    ctx.fillStyle = battle.clubs[1].color;
    ctx.fillRect(162, 528, 876, 13);
    ctx.fillStyle = battle.clubs[0].color;
    ctx.fillRect(162, 528, 876 * shares[0], 13);
    text(copy.invitation, 600, 595, 30, 1080, "white", false);
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")), "image/png");
  });
}

export function BattleShare({ battle, state: currentState, onClose }: Props) {
  const locale = useLocale();
  const t = useTranslations("Battles");
  const polls = useTranslations("Polls");
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The downloaded card must match the preview even if votes refresh while it is open.
  const [state] = useState(currentState);
  const [download, setDownload] = useState("");
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  const [native, setNative] = useState(false);
  const picked = battle.clubs.find(c => c.id === state?.vote);
  const name = t(`names.${battle.id}`);
  const question = t(`questions.${battle.id}`);
  const invitation = picked ? t("picked", { club: picked.name }) : t("challenge");
  const title = polls("title");

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    setNative(typeof navigator.share === "function");
    return () => modal.close();
  }, []);

  useEffect(() => {
    let stale = false;
    let link: string | undefined;
    const logo = dialog.current!.querySelector<SVGSVGElement>("[hidden] svg")!;
    renderCard(canvas.current!, logo, battle, state, { name, title, question, invitation, locale })
      .then(blob => {
        if (stale) return;
        link = URL.createObjectURL(blob);
        setDownload(link);
      })
      .catch(() => { if (!stale) setFailed(true); });
    return () => {
      stale = true;
      if (link) URL.revokeObjectURL(link);
    };
  }, [battle, state, name, title, question, invitation, locale]);

  async function share() {
    const url = `${location.origin}/${locale}/polls#${battle.id}`;
    try {
      if (native) return await navigator.share({ title: name, text: `${question} ${invitation}`, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setManual(url);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="battle-share-title"
      onClose={e => { if (!e.currentTarget.open) onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
          event.currentTarget.close();
        }
      }}>
      <div hidden><BrandLogo height={50} /></div>
      <div className="dialoghead">
        <h2 id="battle-share-title">{t(picked ? "shareResult" : "shareBattle")}</h2>
        <button type="button" className="close" aria-label={t("close")} onClick={() => dialog.current?.close()}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <canvas ref={canvas} hidden={failed} width={1200} height={630} aria-label={`${name}. ${question} ${invitation}`} />
      {failed ? <p role="alert">{t("cardError")}</p> : (
        <a className="lime" href={download || undefined} aria-disabled={!download} download={`FootSimu-${battle.id}.png`}>
          <Icon name="download" size={17} />{t("download")}
        </a>
      )}
      <button type="button" className="change" onClick={share} aria-live="polite">
        <Icon name={copied ? "check" : native ? "share-2" : "link"} size={16} />
        {copied ? polls("copied") : t(native ? "shareLink" : "copyLink")}
      </button>
      {manual && <input aria-label={t("copyLink")} readOnly value={manual} autoFocus onFocus={e => e.target.select()} />}
    </dialog>
  );
}
