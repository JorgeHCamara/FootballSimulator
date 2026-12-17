/** Keep the retry action available until the latest state has been written. */
export function SaveWarning({ mode, message, retry, onRetry }: {
  mode: "career" | "world";
  message: string;
  retry: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" data-testid={`${mode}-unsaved`} className="sticky top-16 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500 bg-amber-50 p-3 text-sm font-semibold text-amber-950 shadow-md">
      <span className="min-w-0 flex-1 basis-52">{message}</span>
      <button type="button" onClick={onRetry} className="rounded-lg bg-amber-950 px-3 py-2 text-xs font-bold text-white" data-testid={`${mode}-retry-save`}>
        {retry}
      </button>
    </div>
  );
}
