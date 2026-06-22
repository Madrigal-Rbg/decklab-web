// api.js — calls to our Supabase Edge Function (ESM).
//
// Client holds ONLY public values (anon key + URL). The user's access_token
// authorizes the call; the Edge Function derives user_id from that JWT and
// calls Claude server-side. No secrets here.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { getSession } from "./supabase.js";

const REVIEW_URL = SUPABASE_URL + "/functions/v1/review";

// Request an AI review for a saved match.
// Returns the parsed JSON { review, usage } on success.
// Throws Error(errorCode) on a non-OK response (e.g. "quota_exceeded",
// "ai_disabled", "unauthorized"), where errorCode is the function's
// { error: "<code>" } field when present.
export async function requestReview(matchId) {
  const session = await getSession();
  if (!session) throw new Error("unauthorized");

  const res = await fetch(REVIEW_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + session.access_token,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ match_id: matchId }),
  });

  if (!res.ok) {
    let code = "request_failed";
    try {
      const body = await res.json();
      if (body && body.error) code = body.error;
    } catch (_) {
      // Non-JSON error body; fall back to a generic code.
    }
    throw new Error(code);
  }

  return res.json();
}
