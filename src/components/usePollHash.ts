"use client";

import { useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

// null only during static rendering. Wait for the fragment before requesting
// a voter cookie, so the two ballot types never race on a first visit.
export function usePollHash() {
  return useSyncExternalStore(subscribe, () => location.hash.slice(1), () => null);
}

export function selectPoll(id: string) {
  history.replaceState(history.state, "", "#" + id);
  window.dispatchEvent(new Event("hashchange"));
}
