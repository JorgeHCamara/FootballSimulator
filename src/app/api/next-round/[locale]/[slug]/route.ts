import { loadNextUpView } from "../../../../../lib/nextUpView.ts";
import { nextRoundResponse } from "../../../../../lib/nextRoundRoute.ts";

/**
 * The home page's "Next up" for a competition picked in its picker: read-only,
 * from the data cache only (see src/lib/nextRoundRoute.ts).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  return nextRoundResponse(locale, slug, loadNextUpView);
}
