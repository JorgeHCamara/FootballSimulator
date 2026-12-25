import type { useTranslations } from "next-intl";
import { PROFILE, PROFILES } from "../../lib/career/constants.ts";
import { CAREER_CARD_HONOURS, layoutCareerCardHonours } from "../../lib/career/careerCardHonours.ts";
import { CAREER_CARD_SIZE, careerShareDisplayUrl } from "../../lib/career/careerShare.ts";
import { seasons, summary } from "../../lib/career/game.ts";
import { localCrest } from "../../lib/crestImage.ts";
import type { CareerCardProps } from "./CareerCard.tsx";
import { printShirt } from "./ShirtPrint.tsx";

const ink = "#091822", white = "#f6fbff", muted = "#b3c9d6", mint = "#aafa62", gold = "#ffd184";
const { width: W, height: H } = CAREER_CARD_SIZE;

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
  { view, tier, badges }: CareerCardProps,
  t: ReturnType<typeof useTranslations<"Career">>, country: string, art: HTMLElement,
) {
  const { state, data } = view;
  const { name, number, position } = state.setup;
  const player = name || t("namePlaceholder");
  const career = summary(state);
  const clubs = [...career.clubs].sort((a, b) => b.apps - a.apps).slice(0, 6);
  const crests = clubs.map(({ club }) => {
    const team = data.club.get(club);
    return load(process.env.NEXT_PUBLIC_SHOW_CRESTS === "false" ? undefined : localCrest(team?.crest, 80));
  });
  const [logo, flag] = art.querySelectorAll("svg");
  const [kit, mark, nationalFlag, images] = await Promise.all([
    load("/career-kit.webp"), vector(logo), vector(flag), Promise.all(crests), document.fonts.ready,
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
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
    if (width > max) ctx.font = `${weight} ${Math.max(16, Math.floor(size * max / width))}px ${font}`;
    ctx.fillText(valueText, x, y, max);
    return Math.min(ctx.measureText(valueText).width, max);
  };
  const box = (x: number, y: number, width: number, height: number, radius: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  };

  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, W, H);
  if (kit) {
    const print = document.createElement("canvas");
    print.width = 320;
    print.height = 360;
    printShirt(print, kit, player, number);
    ctx.save();
    ctx.translate(748, -168);
    ctx.scale(0.52, 0.52);
    ctx.drawImage(kit, 0, 0);
    ctx.drawImage(print, 350, 800);
    ctx.restore();
    const shade = ctx.createLinearGradient(700, 0, 980, 0);
    shade.addColorStop(0, ink);
    shade.addColorStop(1, "#09182200");
    ctx.fillStyle = shade;
    ctx.fillRect(680, 0, 520, H);
    const fade = ctx.createLinearGradient(0, 400, 0, 518);
    fade.addColorStop(0, "#09182200");
    fade.addColorStop(1, ink);
    ctx.fillStyle = fade;
    ctx.fillRect(680, 400, 520, 230);
  }

  if (mark) ctx.drawImage(mark, 40, 28, 44, 44);
  const brand = mark ? 96 : 40;
  const foot = write("Foot", brand, 60, 32);
  write("Simu", brand + foot, 60, 32, "#4cde8f");
  write(t("legacy.card.open").toUpperCase(), 760, 58, 20, muted, 280, "right");

  if (nationalFlag) ctx.drawImage(nationalFlag, 42, 92, 42, 28);
  write(`${country}  ·  ${t(`pos.${position}`)}`, nationalFlag ? 96 : 40, 114, 22, white, 640, "left", 650);
  write(player.toUpperCase(), 38, 176, 58, white, 700);
  write(state.retired ? t("legacy.card.legacy").toUpperCase() : t("legacy.card.snapshot").toUpperCase(), 40, 214, 18, muted);
  const scoreWidth = write(career.peakOvr, 36, 286, 78, mint, 220);
  write(t("ovr"), 48 + scoreWidth, 282, 28, muted, 120, "left", 700);
  write(tier, 40, 326, 28, white, 700);

  let offset = 40;
  for (const badge of badges.slice(0, 3)) {
    ctx.font = `700 18px ${font}`;
    const width = Math.min(700, Math.ceil(ctx.measureText(badge).width) + 28);
    if (offset + width > 740) break;
    box(offset, 344, width, 36, 18, "#433825");
    write(badge, offset + 14, 368, 18, gold, width - 28, "left", 700);
    offset += width + 10;
  }

  const stats = [
    [t("end.apps"), career.apps], [t("end.goals"), career.goals], [t("end.assists"), career.assists],
    ...(PROFILES[PROFILE[position]].cleanSheets ? [[t("sheets"), career.cleanSheets] as const] : []),
    [t("end.peakOvr"), career.peakOvr],
  ] as const;
  write(t("legacy.card.scope").toUpperCase(), 40, 412, 16, muted);
  write(t("term", { count: career.seasons }), 740, 412, 18, white, 280, "right");
  box(36, 424, 704, 86, 16, "#16313e");
  stats.forEach(([label, total], i) => {
    const col = 704 / stats.length;
    const x = 36 + col * i;
    if (i) box(x, 440, 2, 54, 1, "#34525e");
    write(total, x + col / 2, 466, 32, i === stats.length - 1 ? mint : white, col - 12, "center");
    write(label, x + col / 2, 494, 16, muted, col - 12, "center", 600);
  });

  ctx.fillStyle = ink;
  ctx.fillRect(0, 518, W, 112);
  write(`${t("end.clubs")}  ·  ${career.clubs.length}`, 40, 548, 20, white, 150);
  const more = career.clubs.length - clubs.length;
  clubs.forEach(({ club }, i) => {
    const x = 200 + i * 58;
    const badge = images[i];
    box(x, 522, 48, 48, 24, "#203945");
    if (badge) ctx.drawImage(badge, x + 5, 527, 38, 38);
    else write(data.club.get(club)?.tla ?? "?", x + 24, 552, 15, white, 40, "center");
  });
  if (more) write(`+${more}`, 200 + clubs.length * 58, 552, 18, muted, 40);
  const caps = seasons(state).reduce((n, s) => n + (s.international?.apps ?? 0), 0);
  write(`${t("nationalTeam")}  ·  ${caps}`, 760, 552, 18, white, 400, "right");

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
  ctx.font = `${CAREER_CARD_HONOURS.weight} ${CAREER_CARD_HONOURS.size}px ${font}`;
  const honours = layoutCareerCardHonours({
    titlesLabel: t("end.titles"),
    trophies,
    trophyTotal: career.titles.length,
    noTrophies: t("end.noTrophies"),
    awardsLabel: t("awards"),
    prizes,
    awardTotal: career.awards.length,
    measure: text => ctx.measureText(text).width,
  });
  const awardsLeft = honours.awardsX - honours.awardsWidth;
  if (awardsLeft < 760) {
    const scrim = ctx.createLinearGradient(awardsLeft - 40, 0, awardsLeft + 12, 0);
    scrim.addColorStop(0, "#09182200");
    scrim.addColorStop(1, ink);
    ctx.fillStyle = scrim;
    ctx.fillRect(awardsLeft - 40, 568, honours.awardsWidth + 56, 36);
  }
  write(honours.trophies, honours.trophyX, CAREER_CARD_HONOURS.y, CAREER_CARD_HONOURS.size, gold, honours.trophyMax + 1, "left", CAREER_CARD_HONOURS.weight);
  write(honours.awards, honours.awardsX, CAREER_CARD_HONOURS.y, CAREER_CARD_HONOURS.size, muted, honours.awardsWidth + 1, "right", CAREER_CARD_HONOURS.weight);

  write(careerShareDisplayUrl(view.locale), 40, 616, 16, muted, 520, "left", 650);
  write("FootSimu", 1160, 616, 16, mint, 160, "right", 700);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")), "image/png"));
}
