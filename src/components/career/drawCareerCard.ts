import type { useTranslations } from "next-intl";
import { PROFILE, PROFILES } from "../../lib/career/constants.ts";
import { seasons, summary } from "../../lib/career/game.ts";
import { localCrest } from "../../lib/crestImage.ts";
import type { CareerCardProps } from "./CareerCard.tsx";
import { printShirt } from "./ShirtPrint.tsx";

const ink = "#091822", white = "#f6fbff", muted = "#b3c9d6", mint = "#aafa62", gold = "#ffd184";

// Only the local kit, allowlisted local crests and our own inline SVGs are
// eligible for drawing. The export still works offline with the text alone.
async function load(src?: string) {
  if (!src) return;
  const img = new Image();
  img.src = src;
  try { await img.decode(); return img; } catch { return; }
}

function vector(svg?: SVGSVGElement) {
  if (!svg) return;
  const xml = new XMLSerializer().serializeToString(svg);
  return load("data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml));
}

export async function drawCareerCard(
  { view, score, tier, badges }: CareerCardProps,
  t: ReturnType<typeof useTranslations<"Career">>, country: string, art: HTMLElement,
) {
  const { state, data } = view;
  const { name, number, position } = state.setup;
  const player = name || t("namePlaceholder");
  const career = summary(state);
  const clubs = [...career.clubs].sort((a, b) => b.apps - a.apps).slice(0, 7);
  const crests = clubs.map(({ club }) => {
    const team = data.club.get(club);
    return load(process.env.NEXT_PUBLIC_SHOW_CRESTS === "false" ? undefined : localCrest(team?.crest, 80));
  });
  const [logo, flag] = art.querySelectorAll("svg");
  const [kit, mark, nationalFlag, images] = await Promise.all([
    load("/career-kit.webp"), vector(logo), vector(flag), Promise.all(crests), document.fonts.ready,
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const font = getComputedStyle(art).getPropertyValue("--font-inter-tight").trim() || "Arial, sans-serif";
  const write = (value: string | number, x: number, y: number, size: number, color = white,
      max = 960, align: CanvasTextAlign = "left", weight = 800) => {
    ctx.textAlign = align;
    ctx.fillStyle = color;
    const valueText = String(value);
    ctx.font = `${weight} ${size}px ${font}`;
    const width = ctx.measureText(valueText).width;
    if (width > max) ctx.font = `${weight} ${Math.max(22, Math.floor(size * max / width))}px ${font}`;
    ctx.fillText(valueText, x, y, max);
    return Math.min(ctx.measureText(valueText).width, max);
  };
  const box = (x: number, y: number, width: number, height: number, radius: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  };

  // Reuse the intro's personalized shirt, including the folds and number.
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, 1350);
  if (kit) {
    const print = document.createElement("canvas");
    print.width = 320;
    print.height = 360;
    printShirt(print, kit, player, number);
    ctx.save();
    ctx.translate(368, -323);
    ctx.scale(0.8, 0.8);
    ctx.drawImage(kit, 0, 0);
    ctx.drawImage(print, 350, 800);
    ctx.restore();
    const shade = ctx.createLinearGradient(365, 0, 665, 0);
    shade.addColorStop(0, ink);
    shade.addColorStop(1, "#09182200");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1080, 900);
    const fade = ctx.createLinearGradient(0, 505, 0, 700);
    fade.addColorStop(0, "#09182200");
    fade.addColorStop(1, ink);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 505, 1080, 845);
  }
  if (mark) ctx.drawImage(mark, 56, 44, 54, 54);
  const brand = mark ? 123 : 56;
  const foot = write("Foot", brand, 86, 42);
  write("Simu", brand + foot, 86, 42, "#4cde8f");
  write(t("legacy.card.open").toUpperCase(), 1024, 80, 26, muted, 600, "right");

  if (nationalFlag) ctx.drawImage(nationalFlag, 58, 163, 54, 36);
  write(`${country}  ·  ${t(`pos.${position}`)}`, nationalFlag ? 130 : 56, 193, 32, white, 443, "left", 650);
  write(player.toUpperCase(), 52, 290, 90, white, 569);
  write(t("legacy.card.legacy").toUpperCase(), 58, 373, 27, muted);
  const width = write(score, 47, 510, 167, mint);
  write("/100", 64 + width, 506, 48, muted);
  write(tier, 56, 575, 49, white, 581);

  // Keep the most distinctive honours legible on a phone.
  let offset = 56;
  for (const badge of badges.slice(0, 3)) {
    ctx.font = `700 27px ${font}`;
    const width = Math.min(968, Math.ceil(ctx.measureText(badge).width) + 44);
    if (offset + width > 1024) break;
    box(offset, 607, width, 54, 27, "#433825");
    write(badge, offset + 22, 643, 27, gold, width - 44, "left", 700);
    offset += width + 14;
  }

  const stats = [
    [t("end.apps"), career.apps], [t("end.goals"), career.goals], [t("end.assists"), career.assists],
    ...(PROFILES[PROFILE[position]].cleanSheets ? [[t("sheets"), career.cleanSheets] as const] : []),
    [t("end.peakOvr"), career.peakOvr],
  ] as const;
  write(t("legacy.card.scope").toUpperCase(), 56, 727, 27, muted);
  write(t("term", { count: career.seasons }), 1024, 727, 29, white, 420, "right");
  box(48, 751, 984, 144, 24, "#16313e");
  stats.forEach(([label, total], i) => {
    const col = 984 / stats.length;
    const x = 48 + col * i;
    if (i) box(x, 783, 2, 80, 1, "#34525e");
    write(total, x + col / 2, 827, 62, i === stats.length - 1 ? mint : white, col - 18, "center");
    write(label, x + col / 2, 868, 27, muted, col - 18, "center", 600);
  });

  write(`${t("end.clubs")}  ·  ${career.clubs.length}`, 56, 981, 33, white, 240);
  const more = career.clubs.length - clubs.length;
  clubs.forEach(({ club }, i) => {
    const x = 1024 - (clubs.length - i) * 90 - (more ? 72 : 0);
    const badge = images[i];
    box(x, 925, 80, 80, 40, "#203945");
    if (badge) ctx.drawImage(badge, x + 8, 933, 64, 64);
    else write(data.club.get(club)?.tla ?? "?", x + 40, 975, 26, white, 66, "center");
  });
  if (more) write(`+${more}`, 1024, 978, 32, muted, 70, "right");
  const caps = seasons(state).reduce((n, s) => n + (s.international?.apps ?? 0), 0);
  write(t("nationalTeam"), 56, 1073, 33, white, 470);
  write(`${t("end.apps")}  ·  ${caps}`, 1024, 1073, 33, white, 385, "right");

  const titles = new Map<string, number>();
  const national = new Set(career.titles.filter(title => title.nation).map(title => title.league));
  const priority = (id: string) => {
    if (id === "world") return 4;
    if (id === "Champions League" || id === "Libertadores") return 3;
    if (national.has(id)) return 2;
    return data.league.has(id) ? 1 : 0;
  };
  for (const { league } of career.titles) titles.set(league, (titles.get(league) ?? 0) + 1);
  const trophies = [...titles].sort(([a, n], [b, m]) => priority(b) - priority(a) || m - n)
    .map(([id, wins]) => ({ count: wins, label: national.has(id) ? t(`tournaments.${id}`) : data.league.get(id)?.name ?? id }));
  const prizes = (["ballon", "fifa", "scorer"] as const).flatMap(kind => {
    const count = career.awards.filter(({ award }) => award.kind === kind).length;
    return count ? [{ count, label: t(kind === "scorer" ? "topScorer" : kind) }] : [];
  });
  function honours(x: number, count: number, title: string, highlights: { count: number; label: string }[]) {
    box(x, 1116, 476, 188, 22, "#152936");
    const y = highlights.length ? 1189 : 1230;
    const size = write(count, x + 449, y, 64, gold, 127, "right");
    write(title, x + 28, y - 9, 34, white, 402 - size);
    const shown = highlights.slice(0, 2);
    const other = count - shown.reduce((total, h) => total + h.count, 0);
    shown.forEach((h, i) => write(`${h.count}×  ${h.label}`, x + 28, 1241 + i * 37, 28, muted, other && i === 1 ? 334 : 418, "left", 600));
    if (other) write(`+${other}`, x + 448, 1278, 28, gold, 72, "right", 700);
  }
  honours(48, career.titles.length, t("end.titles"), trophies);
  honours(556, career.awards.length, t("awards"), prizes);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")), "image/png"));
}
