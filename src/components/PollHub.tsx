"use client";

import { useEffect, type ReactNode } from "react";
import { BATTLES, PLAYER_PREVIEW } from "../config/battles.ts";
import type { Poll } from "../config/polls.ts";
import { useRouter } from "../i18n/navigation.ts";
import { FanPolls } from "./FanPolls.tsx";
import { usePollHash } from "./usePollHash.ts";

export function PollHub({ polls, children }: { polls: Poll[]; children: ReactNode }) {
  // Older shared links put the matchup in a fragment, which the server never receives.
  const router = useRouter();
  const hash = usePollHash();
  const legacy = hash === "head-to-head" || BATTLES.some(b => b.id === hash)
    || (process.env.NODE_ENV === "development" && hash === PLAYER_PREVIEW.id);
  useEffect(() => {
    if (legacy) router.replace("/head-to-head" + location.search + (hash === "head-to-head" ? "" : "#" + hash));
  }, [hash, legacy, router]);

  if (legacy) return null;
  return <>
    <FanPolls polls={polls} standby={hash === null} />
    {children}
  </>;
}
