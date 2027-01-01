import poster from "./clubPoster.module.css";

// Use the same dry-brush edges on the ballot and the downloaded image.
export const paintSwipe =
  "M-96 -40L-60 -49L-78 -51L36 -57L17 -51L99 -53L77 -47L101 -43L87 -33L91 -30L63 -22L88 -21L74 -12" +
  "L102 -12L84 -2L97 1L88 9L95 10L69 20L92 18L81 30L88 31L62 40L86 43L5 53L24 48L-93 58L-79 48" +
  "L-100 48L-81 39L-87 36L-64 29L-94 30L-85 17L-99 14L-74 4L-95 5L-86 -7L-96 -8L-77 -18L-88 -22L-69 -31L-96 -28Z" +
  "M-90 -56L-15 -62L-37 -57ZM30 -60L89 -65L63 -60ZM-70 63L16 55L-41 63ZM-17 64L73 52L55 58Z";

export function ClubStamp() {
  return <span className={poster.stamp}>
    <svg aria-hidden="true" viewBox="-106 -68 212 136"><path d={paintSwipe} /></svg>
    VS
  </span>;
}
