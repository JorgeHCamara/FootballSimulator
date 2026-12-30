"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { battleName, battleShares, battleSides, type Battle } from "../config/battles.ts";
import type { PollState } from "../config/polls.ts";
import { localCrest } from "../lib/crestImage.ts";
import { BrandLogo } from "./BrandMark.tsx";
import { Icon } from "./Icon.tsx";

type Props = { battle: Battle; state?: PollState; preview: boolean; onClose: () => void };
type CardCopy = { title: string; name: string; question: string; emphasis?: string; invitation: string; locale: string };
const ink = "#040b18";

async function image(src?: string) {
  if (!src) return;
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, background: HTMLImageElement, battle: Battle, results: boolean) {
  ctx.imageSmoothingQuality = "high";
  if (battle.kind === "players") {
    // Keep the engraved years or shirt numbers legible above the names.
    const height = 1200 * background.height / background.width;
    if (battle.captainYears) {
      ctx.fillStyle = "#050403";
      ctx.fillRect(0, 0, 1200, 630);
      ctx.drawImage(background, 0, results ? -70 : -30, 1200, height);
      const shade = ctx.createLinearGradient(0, results ? 336 : 376, 0, results ? 438 : 478);
      shade.addColorStop(0, "#05040300");
      shade.addColorStop(1, "#050403");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 1200, 630);
      return;
    }
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 1200, 630);
    ctx.drawImage(background, 0, results ? -28 : 0, 1200, height);
    // The shirt sleeves can extend into the headline on longer translations.
    const center = ctx.createLinearGradient(320, 0, 880, 0);
    center.addColorStop(0, "#02160f00");
    center.addColorStop(.18, "#02160fd9");
    center.addColorStop(.82, "#02160fd9");
    center.addColorStop(1, "#02160f00");
    ctx.fillStyle = center;
    ctx.fillRect(0, 0, 1200, 630);
    const shade = ctx.createLinearGradient(0, results ? 285 : 320, 0, results ? 500 : 530);
    shade.addColorStop(0, ink + "00");
    shade.addColorStop(.7, ink + "cf");
    shade.addColorStop(1, ink);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1200, 630);
    return;
  }

  // Give each end of the ground its own colours.
  if (battle.id === "el-clasico") {
    ctx.drawImage(background, 0, 0, 1200, 630);
  } else {
    battle.clubs.forEach((club, i) => {
      ctx.save();
      if (!i) {
        ctx.translate(1200, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(background, background.width * .64, 0, background.width * .36, background.height, 600, 0, 600, 630);
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = club.color;
      ctx.fillRect(600, 0, 600, 630);
      ctx.restore();
    });
  }

  const shade = ctx.createLinearGradient(0, 0, 0, 630);
  shade.addColorStop(0, ink + "44");
  shade.addColorStop(.4, "#00000011");
  shade.addColorStop(.9, ink + "ee");
  shade.addColorStop(1, ink);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1200, 630);

  // Two torn edges frame the question. Keep the texture stable across exports.
  let seed = 1987;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const paper = new Path2D();
  for (const side of [-1, 1]) {
    let drift = 0;
    for (let n = 0; n <= 315; n++) {
      const y = side === -1 ? n * 2 : 630 - n * 2;
      drift = drift * .92 + (noise() - .5) * 5;
      const tear = drift + (noise() - .5) * 7;
      paper.lineTo(600 + side * 265 - (y - 315) * .08 + tear, y);
    }
  }
  paper.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#f6f3e5";
  ctx.stroke(paper);
  ctx.fillStyle = "#080c14";
  ctx.fill(paper);
  ctx.save();
  ctx.clip(paper);
  ctx.fillStyle = "#ffffff0a";
  for (let y = 0; y < 540; y += 8) {
    for (let x = 300; x < 905; x += 8) {
      const dot = Math.max(0, (Math.abs(x - 600) - 130) / 45);
      ctx.fillRect(x + y % 16 / 2, y, dot, dot);
    }
  }
  ctx.restore();

  // Fade the paper into the score caption.
  if (results) {
    const fade = ctx.createLinearGradient(0, 425, 0, 540);
    fade.addColorStop(0, ink + "00");
    fade.addColorStop(1, ink);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 425, 1200, 205);
  }
}

async function renderCard(canvas: HTMLCanvasElement, logo: SVGSVGElement, battle: Battle, state: PollState | undefined, copy: CardCopy) {
  const svg = new XMLSerializer().serializeToString(logo);
  const players = battle.kind === "players";
  const sides = battleSides(battle);
  const [background, brand, crests] = await Promise.all([
    image(players ? battle.artwork : battle.id === "el-clasico" ? "/battles/clasico.webp" : "/poll-es.webp"),
    image("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)),
    players ? [] : Promise.all(battle.clubs.map(club =>
      image(process.env.NEXT_PUBLIC_SHOW_CRESTS === "false" ? undefined : localCrest(String(club.id), 160)).catch(() => undefined))),
    document.fonts.ready,
  ]);
  const ctx = canvas.getContext("2d");
  if (!ctx || !background || !brand) throw new Error("Card unavailable");

  const style = getComputedStyle(canvas);
  const display = style.getPropertyValue("--font-sport");
  const body = style.getPropertyValue("--font-inter-tight");
  const accent = players ? sides[0].color : "#c0fa4d";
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

  const shares = state?.vote !== undefined && state.counts && state.total ? battleShares(battle, state) : undefined;
  const percent = new Intl.NumberFormat(copy.locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  drawBackdrop(ctx, background, battle, !!shares);

  if (players) ctx.drawImage(brand, 492, 21, 216, 53);
  else ctx.drawImage(brand, 482, 37, 236, 58);
  const nameY = players ? 131 : 176;
  text(copy.name.toUpperCase(), 600, nameY, 29, 386, accent, false);
  ctx.fillStyle = accent;
  ctx.font = `700 29px ${body}`;
  const rule = 212 - Math.min(193, ctx.measureText(copy.name.toUpperCase()).width / 2) - 15;
  ctx.fillRect(388, nameY - 12, rule, 3);
  ctx.fillRect(812 - rule, nameY - 12, rule, 3);

  ctx.save();
  const focus = copy.emphasis ? copy.question.indexOf(copy.emphasis) : -1;
  if (copy.emphasis && focus >= 0) {
    // Keep the comparison together, including multiword translations.
    ctx.translate(600, 250);
    ctx.rotate(-.045);
    text(copy.question.slice(0, focus).trim(), -2, -49, 64, 398);
    text(copy.emphasis, -9, 43, 104, 396, accent);
    text(copy.question.slice(focus + copy.emphasis.length).trim(), -9, 117, 69, 412);
  } else {
    // Balance the translated question at a word boundary.
    const words = copy.question.split(" ");
    ctx.font = `800 100px ${display}`;
    const measure = (value: string) => ctx.measureText(value.toUpperCase()).width;
    const [first, last] = words.slice(1).map((_, i) =>
      [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")] as const
    ).sort(([a, b], [c, d]) => Math.abs(measure(a) - measure(b)) - Math.abs(measure(c) - measure(d)))[0]!;
    ctx.translate(600, 310);
    ctx.rotate(-.055);
    text(first, 0, -11, 116, 454);
    text(last, -12, 83, 119, 454, accent);
  }
  ctx.restore();

  sides.forEach((side, i) => {
    if (players) {
      const x = i ? 964 : 226;
      if (battle.captainYears) {
        const [first, ...surname] = side.name.split(" ");
        const baseline = shares ? 433 : 502;
        ctx.save();
        ctx.letterSpacing = "5px";
        text(first!.toUpperCase(), x, baseline - (shares ? 63 : 80), 22, 350, accent, false);
        ctx.restore();
        text(surname.join(" "), x - 4, baseline, shares ? 56 : 73, 386);
      } else text(side.name, x, shares ? 432 : 474, shares ? 56 : 76, 374);
      if (shares) text(percent.format(shares[i]!), x, 510, 91, 330, side.color);
      return;
    }
    const x = i ? 1018 : 182;
    const crest = crests[i];
    const size = shares ? 246 : 266;
    const mid = shares ? 230 : 266;
    ctx.save();
    ctx.translate(x, mid);
    ctx.rotate(i ? .09 : -.09);
    ctx.shadowColor = "#000c";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    if (crest) {
      // Cut a white sticker edge around the crest, including transparent badges.
      const sticker = document.createElement("canvas");
      sticker.width = sticker.height = size + 20;
      const layer = sticker.getContext("2d")!;
      for (let j = 0; j < 24; j++) {
        const angle = j * Math.PI / 12;
        layer.drawImage(crest, 10 + 6 * Math.cos(angle), 10 + 6 * Math.sin(angle), size, size);
      }
      layer.globalCompositeOperation = "source-in";
      layer.fillStyle = "white";
      layer.fillRect(0, 0, sticker.width, sticker.height);
      layer.globalCompositeOperation = "source-over";
      layer.drawImage(crest, 10, 10, size, size);
      ctx.drawImage(sticker, -sticker.width / 2, -sticker.height / 2);
    } else text(side.name.slice(0, 3), 0, 45, 130, 245);
    ctx.restore();
    const labelY = shares ? 396 : 454;
    ctx.save();
    ctx.translate(x, labelY);
    ctx.rotate(i ? .045 : -.045);
    ctx.fillStyle = "#fffdf5";
    ctx.fillRect(-154, -33, 308, 66);
    text(side.name, -3, 19, 54, 286, ink);
    ctx.restore();
    if (shares) text(percent.format(shares[i]!), x - 4, 510, 90, 285, side.id === state?.vote ? accent : "white");
  });
  if (players) {
    ctx.fillStyle = accent;
    ctx.fill(new Path2D("M624 392H642L587 510H569ZM604 410H610L570 496H564Z"));
    ctx.save();
    ctx.shadowColor = "#000c";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    text("VS", 596, 476, 90, 110);
    ctx.restore();
  } else {
    ctx.save();
    ctx.letterSpacing = "3px";
    text(copy.title.toUpperCase(), 600, 475, 22, 388, "#d2d6de", false);
    ctx.restore();
  }
  if (shares) {
    const split = Math.round(1080 * shares[0]);
    ctx.fillStyle = sides[1].color;
    ctx.fillRect(60, 535, 1080, 12);
    ctx.fillStyle = sides[0].color;
    ctx.fillRect(60, 535, split, 12);
    text(copy.invitation, 600, 602, 34, 1080, "white", false);
  } else {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 536, 1200, 94);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(600 + side * 532, 583);
      ctx.scale(-side, 1);
      ctx.fillStyle = ink;
      for (let j = 0; j < 3; j++) {
        ctx.fill(new Path2D("M0 -24H19L40 0L19 24H0L21 0Z"));
        ctx.translate(33, 0);
      }
      ctx.restore();
    }
    text(copy.invitation, 595, 605, 64, 800, ink);
  }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")), "image/png");
  });
}

export function BattleShare({ battle, state: currentState, preview, onClose }: Props) {
  const locale = useLocale();
  const t = useTranslations("Battles");
  const polls = useTranslations("Polls");
  const country = useTranslations("Countries");
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The downloaded card must match the preview even if votes refresh while it is open.
  const [state] = useState(currentState);
  const [download, setDownload] = useState("");
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  const [native, setNative] = useState(false);
  const picked = battleSides(battle).find(c => c.id === state?.vote);
  const name = battle.kind === "players" ? country(battle.nation) : t(`names.${battle.id}`);
  const matchup = battle.kind === "players" ? `${battleName(battle)} · ${name}` : name;
  const question = t(`questions.${battle.id}`);
  const emphasis = battle.kind === "players" ? t(`emphasis.${battle.id}`) : undefined;
  const invitation = picked ? t("picked", { club: picked.name }) : t("challenge");
  const title = t("tab");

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
    renderCard(canvas.current!, logo, battle, state, { name, title, question, emphasis, invitation, locale })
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
  }, [battle, state, name, title, question, emphasis, invitation, locale]);

  async function share() {
    const url = `${location.origin}/${locale}/head-to-head#${battle.id}`;
    try {
      if (native) return await navigator.share({ title: matchup, text: `${question} ${invitation}`, url });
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
      <canvas ref={canvas} hidden={failed} width={1200} height={630} aria-label={`${matchup}. ${question} ${invitation}`} />
      {failed ? <p role="alert">{preview ? t("previewError") : t("cardError")}</p> : (
        <a className="lime" href={download || undefined} aria-disabled={!download} download={`FootSimu-${battle.id}.png`}>
          <Icon name="download" size={17} />{t("download")}
        </a>
      )}
      {!preview && <button type="button" className="change" onClick={share} aria-live="polite">
        <Icon name={copied ? "check" : native ? "share-2" : "link"} size={16} />
        {copied ? polls("copied") : t(native ? "shareLink" : "copyLink")}
      </button>}
      {manual && <input aria-label={t("copyLink")} readOnly value={manual} autoFocus onFocus={e => e.target.select()} />}
    </dialog>
  );
}
