/** Swept F. Keep the standalone icon.svg and the favicon in sync with this path. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M1 4h38l-5.8 7H9L1 4Zm9.2 10H31l-5.6 7h-9.2l-5 14H2.5l7.7-21Z" fill="#c0fa4d" />
    </svg>
  );
}
