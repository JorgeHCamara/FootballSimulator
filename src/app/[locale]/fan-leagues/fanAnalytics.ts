import { track } from "@vercel/analytics";
import type { Locale } from "../../../i18n/routing.ts";
import type { CardIntent } from "./invite.ts";

type Rally = Extract<CardIntent, { rally: string }>["rally"];
export type ShareChannel = "native" | "image" | "copy" | "whatsapp" | "x" | "download";

type Context = { locale: Locale; clubId: number };
type FanEvent =
  | { name: "Fan Leagues Share"; data: Context & { channel: ShareChannel; rally: Rally | "winner"; format: "post" | "story" | "link" } }
  | { name: "Fan Leagues Rally Arrival"; data: Context & { rally: Rally } };

export function trackFanEvent({ name, data }: FanEvent) {
  try {
    track(name, data);
  } catch {
    // Analytics must never interrupt sharing or opening an invitation.
  }
}
