import { FAN_LEAGUES } from "../../../config/fanLeagues.ts";
import type { Locale } from "../../../i18n/routing.ts";
import { fanCardState } from "../../../lib/fanLeagueStore.ts";
import type { Club } from "../../../lib/fanLeagues.ts";
import type { CardIntent } from "./invite.ts";
import { fanCard } from "./rally.ts";

/** Ordinary club links stay independent of storage. Only explicit share links need scores. */
export async function publicCard(locale: Locale, club: Club, intent?: CardIntent) {
  if (!intent) return;
  const state = await fanCardState("winner" in intent ? intent.winner : undefined);
  return fanCard(locale, state, FAN_LEAGUES, club, intent);
}
