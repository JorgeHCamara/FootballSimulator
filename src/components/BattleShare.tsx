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
      image(process.env.NEXT_PUBLIC_SHOW_CRESTS === "false" ? undefined : localCrest(String(club.id), 160)).catch(() => undefined))),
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

  const ink = "#040b18";
  const shares = state?.vote && state.counts && state.total ? battleShares(battle, state) : undefined;
  const percent = new Intl.NumberFormat(copy.locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // The slant follows the display lettering and bisects the two terraces.
  const stripe = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0, -.17, 1, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  };
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(background, 0, 0, 1200, 630);
  battle.clubs.forEach((club, i) => {
    const glow = ctx.createRadialGradient(i ? -126 : 126, -25, 0, i ? -126 : 126, -25, 510);
    glow.addColorStop(0, "#ffffffda");
    glow.addColorStop(.22, "#ffffff99");
    glow.addColorStop(.38, club.color + "77");
    glow.addColorStop(1, club.color + "15");
    stripe(i ? 1000 : 200, 315, 800, 630, glow);
  });
  const shade = ctx.createLinearGradient(0, 0, 0, 630);
  shade.addColorStop(0, ink + "fa");
  shade.addColorStop(.23, ink + "ad");
  shade.addColorStop(.47, ink + "15");
  shade.addColorStop(.72, ink + "cf");
  shade.addColorStop(1, ink);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1200, 630);

  ctx.drawImage(brand, 36, 25, 225, 55);
  const category = copy.title.toUpperCase();
  ctx.font = `700 21px ${body}`;
  const labelWidth = Math.min(282, ctx.measureText(category).width);
  text(category, 1156 - labelWidth / 2, 60, 21, 282, lime, false);
  ctx.fillStyle = lime;
  [14, 24, 19].forEach((height, i) => ctx.fillRect(1114 - labelWidth + i * 10, 63 - height, 6, height));
  text(copy.name.toUpperCase(), 600, 63, 28, 515, lime, false);
  text(copy.question, 592, 161, 96, 1080);

  const mid = shares ? 285 : 302;
  const line = ctx.createLinearGradient(0, -132, 0, 156);
  line.addColorStop(0, "#ffffff00");
  line.addColorStop(.5, "#ffffffee");
  line.addColorStop(1, "#ffffff00");
  stripe(600, mid, 4, 312, line);
  stripe(600, mid, 115, 88, lime);
  text("VS", 595, mid + 27, 78, 105, ink);

  battle.clubs.forEach((club, i) => {
    const x = i ? 874 : 326;
    const crest = crests[i];
    const size = shares ? 207 : 232;
    ctx.save();
    ctx.shadowColor = "#000b";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 7;
    if (crest) ctx.drawImage(crest, x - size / 2, mid - size / 2, size, size);
    else text(club.name.slice(0, 3), x, mid + 40, 120, 270, "white");
    ctx.restore();
    text(club.name, x - 4, shares ? 439 : 478, 63, 493);
    if (shares) text(percent.format(shares[i]!), x - 4, 509, 78, 440, club.id === state?.vote ? lime : "white");
  });

  if (shares) {
    const split = Math.round(960 * shares[0]);
    ctx.fillStyle = battle.clubs[1].color;
    ctx.fillRect(120, 529, 960, 15);
    ctx.fillStyle = battle.clubs[0].color;
    ctx.fillRect(120, 529, split, 15);
    text(copy.invitation, 600, 600, 36, 1080, "white", false);
  } else {
    ctx.font = `800 48px ${display}`;
    const width = Math.min(1000, ctx.measureText(copy.invitation.toUpperCase()).width + 128);
    stripe(600, 555, width, 76, lime);
    text(copy.invitation, 571, 572, 48, width - 114, ink);
    const end = 600 + width / 2 - 37;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(end - 36, 555);
    ctx.lineTo(end, 555);
    ctx.moveTo(end - 16, 539);
    ctx.lineTo(end, 555);
    ctx.lineTo(end - 16, 571);
    ctx.stroke();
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
