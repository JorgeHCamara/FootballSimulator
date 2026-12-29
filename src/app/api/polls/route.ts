import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server.js";
import { battleWeek } from "../../../config/battles.ts";
import { isBallot, pollStates, VoteLimit, WeekChanged, type Ballot } from "../../../lib/pollStore.ts";

const cookie = "footsimu-polls";
const privateHeaders = { "Cache-Control": "private, no-store" };

function error(status: number, error: string) {
  return Response.json({ error }, { status, headers: privateHeaders });
}

function currentWeek(request: NextRequest) {
  return request.nextUrl.searchParams.get("battles") === "1" ? battleWeek() : undefined;
}

async function personal(request: NextRequest, week: number | undefined, ballot?: Ballot) {
  const id = request.cookies.get(cookie)?.value;
  const known = id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
  // Refuse a submission without the cookie issued by the poll page. Otherwise a
  // browser blocking cookies could accumulate votes with every click.
  if (!known && ballot) return error(403, "cookie_required");
  const voter = known ? id : randomUUID();
  const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") ?? undefined : undefined;
  try {
    const states = await pollStates({ voter, ballot, ip, week });
    const response = NextResponse.json(week === undefined ? states : { states, week }, { headers: privateHeaders });
    if (!known || ballot) {
      response.cookies.set(cookie, voter, {
        path: "/api/polls",
        httpOnly: true,
        sameSite: "lax",
        secure: !!process.env.VERCEL || request.nextUrl.protocol === "https:",
        // A session cookie until the visitor makes their first choice.
        ...(ballot && { maxAge: 365 * 86400 }),
      });
    }
    return response;
  } catch (cause) {
    if (cause instanceof VoteLimit) return error(429, "rate_limited");
    if (cause instanceof WeekChanged) return error(409, "week_changed");
    return error(503, "unavailable");
  }
}

export async function GET(request: NextRequest) {
  const week = currentWeek(request);
  if (request.nextUrl.searchParams.get("totals") !== "1") return personal(request, week);
  // The homepage never needs the browser id, personal selections or breakdowns.
  try {
    const states = await pollStates({ week });
    return Response.json(week === undefined ? states : { states, week }, {
      headers: week === undefined ? { "Cache-Control": "public, max-age=0, s-maxage=30" } : privateHeaders,
    });
  } catch {
    return error(503, "unavailable");
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? request.nextUrl.host;
  const protocol = process.env.VERCEL ? "https:" : request.nextUrl.protocol;
  if (origin !== `${protocol}//${host}`) return error(403, "invalid_origin");
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return error(415, "expected_json");
  if (Number(request.headers.get("content-length")) > 512) return error(413, "too_large");
  const body = await request.text().catch(() => "");
  if (body.length > 512) return error(413, "too_large");
  let ballot: unknown;
  try {
    ballot = JSON.parse(body);
  } catch {
    return error(400, "invalid_ballot");
  }
  const week = currentWeek(request);
  if (!isBallot(ballot, week !== undefined)) return error(400, "invalid_ballot");
  // A tab left open across the weekly boundary cannot vote in the next round by accident.
  if (ballot.week !== week) return error(409, "week_changed");
  return personal(request, week, ballot);
}
