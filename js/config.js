// config.js — Decklab public client configuration (ESM).
//
// These two values are PUBLIC (safe to ship to the browser):
//   - SUPABASE_URL  : your Supabase project URL.
//   - SUPABASE_ANON_KEY : the anon/publishable key (RLS-protected).
//
// HOW TO FILL THESE IN (the user does this once):
//   Supabase Dashboard -> Project Settings -> API
//     * "Project URL"           -> paste into SUPABASE_URL below
//     * "Project API keys: anon, public" -> paste into SUPABASE_ANON_KEY below
//
// NEVER put a service_role key or the ANTHROPIC_API_KEY here. Those are
// server-only Edge Function secrets and must never reach client code.

export const SUPABASE_URL = "https://qtglhoechnyxvvvbzhmu.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0Z2xob2VjaG55eHZ2dmJ6aG11Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIwMTk3NDMsImV4cCI6MjA5NzU5NTc0M30.dP_sZHhosjE1XlrgnQ113PibJYL4GolLJDMYXQfE8tU";
