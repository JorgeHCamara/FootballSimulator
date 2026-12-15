import { useEffect, useRef } from "react";

// Angular shirt numerals in a 90 × 180 grid. The counters use the even-odd fill rule.
const digits = [
  "M20 0H70L90 20V160L70 180H20L0 160V20ZM30 26L26 30V150L30 154H60L64 150V30L60 26Z",
  "M12 23L42 0H63V180H35V38L12 54Z",
  "M0 20L20 0H70L90 20V78L26 134V154H90V180H0V121L64 65V30L60 26H30L26 30V52H0Z",
  "M0 20L20 0H70L90 20V75L76 89L90 103V160L70 180H20L0 160V133H26V150L30 154H60L64 150V106L60 102H32V76H60L64 72V30L60 26H30L26 30V47H0Z",
  "M46 0H78V110H90V136H78V180H52V136H0V110ZM52 49L26 110H52Z",
  "M0 0H90V26H26V69H70L90 89V160L70 180H20L0 160V135H26V150L30 154H60L64 150V99L60 95H0Z",
  "M0 20L20 0H70L90 20V48H64V30L60 26H30L26 30V72H70L90 92V160L70 180H20L0 160ZM26 98V150L30 154H60L64 150V102L60 98Z",
  "M0 0H90V26L44 180H15L62 26H0Z",
  "M20 0H70L90 20V75L76 89L90 103V160L70 180H20L0 160V103L14 89L0 75V20ZM30 26L26 30V72L30 76H60L64 72V30L60 26ZM30 102L26 106V150L30 154H60L64 150V106L60 102Z",
  "M0 20L20 0H70L90 20V160L70 180H20L0 160V132H26V150L30 154H60L64 150V108H20L0 88ZM30 26L26 30V78L30 82H64V30L60 26Z",
];

// Only rasterize the print area of the 1024 × 1536 portrait, in its native coordinates.
const width = 320, height = 360;
function print(canvas: HTMLCanvasElement, shirt: HTMLImageElement, name: string, number: number) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(shirt, 350, 800, width, height, 0, 0, width, height);
  const fabric = ctx.getImageData(0, 0, width, height).data;
  ctx.clearRect(0, 0, width, height);
  const pigment = [244, 247, 228] as const;
  ctx.fillStyle = `rgb(${pigment.join(",")})`;
  ctx.font = "900 42px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(name.toUpperCase(), 160, 71, 255);
  const text = String(number);
  ctx.save();
  ctx.translate(160 - (text.length === 1 ? 45 : 98), 108);
  ctx.scale(1, 1.17);
  for (const digit of text) {
    ctx.fill(new Path2D(digits[Number(digit)]!), "evenodd");
    ctx.translate(106, 0);
  }
  ctx.restore();

  const ink = ctx.getImageData(0, 0, width, height).data;
  const result = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const light = fabric[i + 1]!;
      const curve = ((x - 160) / 130) ** 2;
      const shade = Math.min(1.03, 0.73 + light / 180);
      if (y < 100) {
        // Shade the name with the mesh, but keep its thin strokes on a smooth
        // shoulder curve. Blend adjacent rows for fractional pixel offsets.
        const v = y - 14 * curve;
        if (v < 0) continue;
        const row = Math.floor(v);
        const src = (row * width + x) * 4 + 3;
        const fraction = v - row;
        const alpha = ink[src]! * (1 - fraction) + ink[src + width * 4]! * fraction;
        if (!alpha) continue;
        for (let c = 0; c < 3; c++) result.data[i + c] = pigment[c]! * shade;
        result.data[i + 3] = alpha;
        continue;
      }
      // The wider numerals can follow individual fabric folds.
      const fold = (light - 28) / 38;
      const u = Math.round(x + fold + (y - 160) * 0.012);
      const v = Math.round(y - 2 * curve + fold);
      if (u < 0 || u >= width || v < 0 || v >= height) continue;
      const src = (v * width + u) * 4;
      if (!ink[src + 3]) continue;
      for (let c = 0; c < 3; c++) result.data[i + c] = ink[src + c]! * shade;
      result.data[i + 3] = ink[src + 3]!;
    }
  }
  ctx.putImageData(result, 0, 0);
}

export function ShirtPrint({ name, number }: { name: string; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = photo.current!;
    const draw = () => { if (canvas.current && image.naturalWidth) print(canvas.current, image, name, number); };
    if (image.complete) draw();
    else image.addEventListener("load", draw);
    return () => image.removeEventListener("load", draw);
  }, [name, number]);

  return (
    <div data-portrait="" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- The print samples the original same-origin pixels. */}
      <img ref={photo} src="/career-kit.webp" width="1024" height="1536" alt="" />
      <canvas ref={canvas} width={width} height={height} style={{ position: "absolute", left: "34.1796875%", top: "52.083333%", width: "31.25%" }} />
    </div>
  );
}
