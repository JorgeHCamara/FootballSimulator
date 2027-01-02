import sharp from "sharp";
import { crestDataUri } from "./cardCrests.ts";

// A narrow paper keyline keeps even a red badge legible on its own team's red.
export async function outlinedCrest(url: string | undefined, badgeSize: number) {
  const uri = await crestDataUri(url);
  if (!uri) return;
  try {
    const bytes = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
    const badge = await sharp(bytes)
      .resize(badgeSize - 16, badgeSize - 16, { fit: "contain", background: "#00000000" })
      .extend({ top: 8, bottom: 8, left: 8, right: 8, background: "#00000000" })
      .ensureAlpha().png().toBuffer();
    const alpha = await sharp(badge).extractChannel("alpha").png().toBuffer();
    const outline = await sharp(alpha).erode(5).blur(0.65).threshold(80).toColourspace("b-w").raw().toBuffer();
    const size = { width: badgeSize, height: badgeSize };
    const base = await sharp({ create: { ...size, channels: 3, background: "#fffaf0" } })
      .joinChannel(outline, { raw: { ...size, channels: 1 } }).png().toBuffer();
    const keyline = await sharp(base).composite([{ input: badge }]).png().toBuffer();
    return `data:image/png;base64,${keyline.toString("base64")}`;
  } catch {
    return undefined;
  }
}
