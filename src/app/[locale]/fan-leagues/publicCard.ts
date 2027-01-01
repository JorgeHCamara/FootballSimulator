import { FAN_LEAGUES } from "../../../config/fanLeagues.ts";
import type { Locale } from "../../../i18n/routing.ts";
import { fanCardState } from "../../../lib/fanLeagueStore.ts";
import type { Club } from "../../../lib/fanLeagues.ts";
import type { CardIntent } from "./invite.ts";
import { fanCard } from "./rally.ts";

export async function publicCard(locale: Locale, club: Club, intent?: CardIntent) {
  const state = await fanCardState(intent && "winner" in intent ? intent.winner : undefined, false);
  return fanCard(locale, state, FAN_LEAGUES, club, intent);
}
