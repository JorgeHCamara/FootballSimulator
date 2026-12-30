import { join } from "node:path";
import sharp from "sharp";
import { BrandLogo } from "../components/BrandMark.tsx";

export const ink = "#090b10";
export const paper = "#fffaec";
export const lime = "#c0fa4d";
export const post = { width: 1200, height: 630 };
export const vertical = { width: 1080, height: 1920 };

// The edge of the pasted poster runs down the side of a post and across the bottom of a Story.
function tear(story: boolean) {
  const length = story ? vertical.width : post.height;
  let seed = 317;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - .5;
  };
  let path = story ? "M0 1920" : "M0 0";
  let drift = 0;
  for (let n = 0; n <= length; n += 2) {
    drift = .94 * drift + noise() * 7;
    const rip = Math.round(drift + noise() * 8);
    path += story ? ` L${n} ${Math.round(962 - n * .08) + rip}` : ` L${Math.round(683 - n * .19) + rip} ${n}`;
  }
  return path + (story ? " L1080 1920Z" : " L0 630Z");
}

function backing(story: boolean) {
  const { width, height } = story ? vertical : post;
  const edge = tear(story);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <pattern id="print" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1.6" fill="white"/><circle cx="9" cy="9" r="1.6" fill="white"/>
      </pattern>
    </defs>
    <path d="${edge}" fill="${ink}" stroke="${paper}" stroke-width="12" stroke-linejoin="round"/>
    <path d="${edge}" fill="${ink}"/>
    <path d="${edge}" fill="url(#print)" opacity=".055"/>
  </svg>`);
}

export async function posterBase(color: string, story = false) {
  const { width } = story ? vertical : post;
  // Map the white smoke to the club colour and keep the silhouettes in black ink.
  const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  const size = story ? 1080 : 660;
  const crowd = await sharp(join(process.cwd(), "src/assets/fan-stand.webp"))
    .resize(size, size).extract({ top: story ? 80 : 30, left: 0, width: size, height: story ? 1000 : 630 })
    .linear(channels, [0, 0, 0]).png().toBuffer();
  return [{ input: crowd, left: width - size, top: 0 }, { input: backing(story) }];
}

export function printPoster(size: { width: number; height: number }, layers: { input: Buffer; left?: number; top?: number }[]) {
  return sharp({ create: { ...size, channels: 3, background: ink } })
    .composite(layers).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
}

export function PosterBrand({ story = false }: { story?: boolean }) {
  return <div style={{ position: "absolute", display: "flex", left: story ? 225 : 54, top: story ? 173 : 48,
    width: story ? 630 : 510, height: story ? 100 : 66, alignItems: "center", justifyContent: story ? "center" : "flex-start",
    background: story ? ink : "transparent", gap: story ? 28 : 20 }}>
    <BrandLogo height={story ? 74 : 60} />
    <div style={{ width: 2, height: story ? 46 : 35, background: "#ffffff70", transform: "skewX(-10deg)" }} />
    <span style={{ fontFamily: "Barlow", fontWeight: 800, fontSize: story ? 46 : 36, color: lime, transform: "skewX(-9deg)" }}>FAN LEAGUES</span>
  </div>;
}
