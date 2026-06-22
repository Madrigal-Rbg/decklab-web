// app.js — Decklab entry point + hash router (ESM).
//
// Self-initializing: importing this module boots the app. No exports.
//
// Routes (hash-based):
//   #/login      -> auth screen (renderAuth from ./auth.js)
//   #/import     -> paste/import a Battle Log (renderImport from ./import.js)
//   #/matches    -> list the signed-in user's saved matches
//   #/match/:id  -> single match + AI review (renderMatch from ./review.js)
//
// Shared state is one tiny object { session, route }. We refresh the session on
// load and on every Supabase auth-state change; with no session we force
// #/login. UI copy is Italian; code/identifiers English.

import { supabase, getSession, signOut } from "./supabase.js";
import { renderAuth } from "./auth.js";
import { renderImport } from "./import.js";
import { renderMatch } from "./review.js";

// --- shared state ----------------------------------------------------------

const state = {
  session: null,
  route: { name: "login", param: null },
};

const DEFAULT_ROUTE = "#/matches";

// --- routing helpers -------------------------------------------------------

// Parse location.hash into { name, param }. Unknown hashes fall back to login.
function parseHash(hash) {
  const clean = (hash || "").replace(/^#\/?/, ""); // drop leading "#/" or "#"
  const [head, tail] = clean.split("/");
  switch (head) {
    case "login":
      return { name: "login", param: null };
    case "import":
      return { name: "import", param: null };
    case "matches":
      return { name: "matches", param: null };
    case "match":
      return { name: "match", param: tail || null };
    default:
      return { name: "", param: null };
  }
}

// Navigate by setting the hash (triggers hashchange -> render).
function navigate(hash) {
  if (location.hash === hash) {
    render(); // same hash: re-render explicitly
  } else {
    location.hash = hash;
  }
}

// --- DOM helpers -----------------------------------------------------------

function appRoot() {
  return document.getElementById("app");
}

// Escape untrusted text before injecting into innerHTML.
function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Top navigation, shown only when signed in. Returns an HTML string.
function navHtml(activeName) {
  const item = (hash, name, label) =>
    `<a class="nav__link${activeName === name ? " nav__link--active" : ""}" href="${hash}">${label}</a>`;
  return `
    <nav class="nav" aria-label="Navigazione principale">
      ${item("#/import", "import", "Importa")}
      ${item("#/matches", "matches", "Le mie partite")}
      <button class="nav__link nav__signout" id="nav-signout" type="button">Esci</button>
    </nav>
  `;
}

// Wire the "Esci" button inside a freshly-rendered nav.
function wireNav() {
  const btn = document.getElementById("nav-signout");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await signOut();
    } catch (err) {
      console.error("Sign out failed:", err);
    }
    // onAuthStateChange will refresh state; force login regardless.
    navigate("#/login");
  });
}

// Render a logged-in view: nav + a dedicated content container the view fills.
function renderShell(activeName) {
  const root = appRoot();
  root.innerHTML = `${navHtml(activeName)}<section class="view" id="view"></section>`;
  wireNav();
  return document.getElementById("view");
}

// --- views -----------------------------------------------------------------

function viewLogin() {
  const root = appRoot();
  root.innerHTML = `<section class="view" id="view"></section>`;
  const view = document.getElementById("view");
  // On success, onAuthStateChange fires and re-renders; nudge to the app too.
  renderAuth(view, () => navigate(DEFAULT_ROUTE));
}

function viewImport() {
  const view = renderShell("import");
  // The import view saves a match, then routes to its review.
  const ctx = { supabase, navigate, session: state.session };
  renderImport(view, ctx);
}

async function viewMatches() {
  const view = renderShell("matches");
  view.innerHTML = `<p class="muted">Caricamento delle partite…</p>`;

  let rows;
  try {
    const { data, error } = await supabase
      .from("matches")
      .select("id, created_at, perspective_owner, opponent, winner")
      .order("created_at", { ascending: false });
    if (error) throw error;
    rows = data || [];
  } catch (err) {
    console.error("Failed to load matches:", err);
    view.innerHTML = `
      <div class="error-box" role="alert">
        <p>Impossibile caricare le partite. Riprova.</p>
        <button class="btn" id="matches-retry" type="button">Riprova</button>
      </div>`;
    const retry = document.getElementById("matches-retry");
    if (retry) retry.addEventListener("click", () => viewMatches());
    return;
  }

  if (rows.length === 0) {
    view.innerHTML = `
      <div class="empty">
        <h2>Nessuna partita</h2>
        <p>Importa il tuo primo Battle Log di TCG Live per ricevere una review.</p>
        <a class="btn btn--primary" href="#/import">Importa una partita</a>
      </div>`;
    return;
  }

  const cards = rows
    .map((m) => {
      const owner = esc(m.perspective_owner) || "Tu";
      const opp = esc(m.opponent) || "Avversario";
      const winnerName = m.winner ? esc(m.winner) : null;
      const outcome = winnerName
        ? `<span class="match-card__winner">Vincitore: ${winnerName}</span>`
        : `<span class="match-card__winner match-card__winner--unknown">Esito non determinato</span>`;
      const when = formatDate(m.created_at);
      return `
        <a class="match-card" href="#/match/${esc(m.id)}">
          <div class="match-card__players">${owner} <span class="match-card__vs">vs</span> ${opp}</div>
          <div class="match-card__meta">
            ${outcome}
            <time class="match-card__date" datetime="${esc(m.created_at)}">${when}</time>
          </div>
        </a>`;
    })
    .join("");

  view.innerHTML = `
    <div class="matches">
      <div class="matches__head">
        <h2>Le mie partite</h2>
        <a class="btn btn--primary" href="#/import">Importa</a>
      </div>
      <div class="matches__list">${cards}</div>
    </div>`;
}

function viewMatch(matchId) {
  const view = renderShell("matches");
  if (!matchId) {
    navigate("#/matches");
    return;
  }
  const ctx = { supabase, navigate, session: state.session };
  renderMatch(view, ctx, matchId);
}

// Format an ISO timestamp for display in Italian; falls back to the raw value.
function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return esc(iso);
  try {
    return d.toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (_) {
    return d.toISOString();
  }
}

// --- main render -----------------------------------------------------------

function render() {
  state.route = parseHash(location.hash);

  // No session -> only the login screen is reachable.
  if (!state.session) {
    if (state.route.name !== "login") {
      navigate("#/login");
      return;
    }
    viewLogin();
    return;
  }

  // Signed in: never sit on #/login.
  if (state.route.name === "login" || state.route.name === "") {
    navigate(DEFAULT_ROUTE);
    return;
  }

  switch (state.route.name) {
    case "import":
      viewImport();
      break;
    case "matches":
      viewMatches();
      break;
    case "match":
      viewMatch(state.route.param);
      break;
    default:
      navigate(DEFAULT_ROUTE);
  }
}

// --- boot ------------------------------------------------------------------

async function boot() {
  try {
    state.session = await getSession();
  } catch (err) {
    console.error("Failed to read session:", err);
    state.session = null;
  }

  // React to login/logout/token refresh anywhere in the app.
  supabase.auth.onAuthStateChange((_event, session) => {
    const wasSignedIn = !!state.session;
    state.session = session;
    if (!session) {
      navigate("#/login");
      return;
    }
    // Just signed in from the login screen -> go to the app.
    if (!wasSignedIn && state.route.name === "login") {
      navigate(DEFAULT_ROUTE);
      return;
    }
    render();
  });

  window.addEventListener("hashchange", render);

  // First paint. If no/blank hash, the router picks the right default.
  if (!location.hash) {
    location.hash = state.session ? DEFAULT_ROUTE : "#/login";
  } else {
    render();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
