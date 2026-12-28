import { type NextRequest, NextResponse } from "next/server.js";
import { DAY } from "../../../lib/fanLeagueState.ts";
import { CookieRequired, FanLimit, fanState, isClaim, type Claim } from "../../../lib/fanLeagueStore.ts";

const cookie = "footsimu-fan";
const headers = { "Cache-Control": "private, no-store" };

function error(status: number, error: string) {
  return Response.json({ error }, { status, headers });
}

async function respond(request: NextRequest, claim?: Claim) {
  const browser = request.cookies.get(cookie)?.value;
  const ip = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") ?? undefined : undefined;
  try {
    const { state, identity } = await fanState(browser, claim, ip);
    if (state.error === "network_limit") {
      const seconds = Math.ceil((DAY - state.now % DAY) / 1000);
      return NextResponse.json(state, { status: 429, headers: { ...headers, "Retry-After": String(seconds) } });
    }
    const response = NextResponse.json(state, { status: state.error ? 409 : 200, headers });
    if (identity !== browser || (claim && !state.error)) {
      response.cookies.set(cookie, identity, {
        path: "/api/fan-leagues",
        httpOnly: true,
        sameSite: "lax",
        secure: !!process.env.VERCEL || request.nextUrl.protocol === "https:",
        maxAge: 365 * 86400,
      });
    }
    return response;
  } catch (cause) {
    if (cause instanceof CookieRequired) return error(403, "cookie_required");
    if (cause instanceof FanLimit) return error(429, "rate_limited");
    return error(503, "unavailable");
  }
}

export async function GET(request: NextRequest) {
  return respond(request);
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
  let claim: unknown;
  try {
    claim = JSON.parse(body);
  } catch {
    return error(400, "invalid_point");
  }
  if (!isClaim(claim)) return error(400, "invalid_point");
  return respond(request, claim);
}
