"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DAY, type FanState } from "../../../lib/fanLeagueState.ts";

export { DAY };
export type LiveState = FanState & { receivedAt: number };
const endpoint = "/api/fan-leagues";
type Problem = "cookies" | "limit" | "duplicate" | "stale" | "error";

/** Use server time for both the reset and the optimistic concurrency checks. */
export function useFanState() {
  const [state, setState] = useState<LiveState>();
  const [problem, setProblem] = useState<Problem>();
  const [sending, setSending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);

  const sync = useCallback(async (claim?: { clubId: number; season: number; day: number }) => {
    if (writing.current || (!claim && request.current)) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (claim) {
      writing.current = true;
      setSending(true);
    }
    const timer = window.setTimeout(() => controller.abort("timeout"), 15000);
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        signal: controller.signal,
        ...(claim && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(claim) }),
      });
      const result = await response.json();
      if (request.current !== controller) return;
      const networkLimited = response.status === 429 && result.error === "network_limit";
      if (!response.ok && response.status !== 409 && !networkLimited) {
        setProblem(result.error === "cookie_required" ? "cookies" : response.status === 429 ? "limit" : "error");
        return;
      }
      setState({ ...result, receivedAt: Date.now() });
      setProblem(result.error === "point_already_given" ? "duplicate" : result.error === "stale" ? "stale" : undefined);
      if (claim && response.ok) channel.current?.postMessage("refresh");
      return response.ok;
    } catch {
      if (request.current === controller) setProblem("error");
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        if (claim) {
          writing.current = false;
          setSending(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void sync(); };
    void sync();
    const poll = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("footsimu-fan-leagues");
      channel.current.onmessage = refresh;
    }
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      channel.current?.close();
      channel.current = null;
      request.current?.abort();
      request.current = null;
      writing.current = false;
    };
  }, [sync]);

  useEffect(() => {
    if (!state) return;
    const reset = window.setTimeout(() => { if (!document.hidden) void sync(); }, DAY - state.now % DAY + 150);
    return () => window.clearTimeout(reset);
  }, [state, sync]);

  return {
    state, problem, sending,
    retry: () => sync(),
    givePoint: (clubId: number) => state && sync({ clubId, season: state.season.number, day: Math.floor(state.now / DAY) }),
  };
}
