// supabase.js — Supabase client + auth helpers (ESM).
//
// Holds ONLY public values (URL + anon key). No service_role, no ANTHROPIC key.
// All AI calls go through our Edge Function, never from here.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Returns the current Session object (or null if signed out).
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  return data.session;
}

// Email/password sign in. Returns { user, session } from Supabase.
export async function signInWithPassword(email, pw) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: pw,
  });
  if (error) throw new Error(error.message);
  return data;
}

// Email/password sign up. Returns { user, session } from Supabase.
export async function signUp(email, pw) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password: pw,
  });
  if (error) throw new Error(error.message);
  return data;
}

// Sign the current user out.
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}
