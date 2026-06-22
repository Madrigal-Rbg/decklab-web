// review.js — Match detail view: header, turn-by-turn log, AI review.
// ESM. Italian UI copy; English code/identifiers. No card art (text/data only).
// export async function renderMatch(container, ctx, matchId)
//   ctx = { supabase, navigate }
import { requestReview } from "./api.js";

// ---- small helpers -------------------------------------------------------

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      if (k === "class") node.className = attrs[k];
      else if (k === "text") node.textContent = attrs[k];
      else if (k === "html") node.innerHTML = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
  }
  if (children) for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return node;
}

function clear(container) { while (container.firstChild) container.removeChild(container.firstChild); }

const REASON_IT = {
  prizes: "tutti i premi presi",
  concede: "abbandono",
  no_bench: "nessun Pokemon in panchina",
  timeout: "tempo scaduto",
};

// Turn a parsed event into a single readable English log line (data, no art).
function eventToLine(e) {
  const p = e.player || "";
  switch (e.type) {
    case "coin_choose": return `${p} chose ${e.side} for the coin flip`;
    case "coin_win": return `${p} won the coin toss`;
    case "go_order": return `${p} decided to go ${e.order}`;
    case "coin_flip": return `${p} flipped a coin: ${e.result}`;
    case "coin_flip_multi": return `${p} flipped ${e.coins} coins, ${e.heads} heads`;
    case "mulligan": return `${p} took ${e.count} mulligan(s)`;
    case "draw_opening": return `${p} drew ${e.count} cards (opening hand)`;
    case "draw": return e.card ? `${p} drew ${e.card}` : `${p} drew ${e.count} card(s)${e.known ? "" : " (hidden)"}`;
    case "draw_to_bench": return `${p} drew ${e.card || e.count} and benched it`;
    case "play": return `${p} played ${e.card} to the ${e.to}`;
    case "play_trainer": return `${p} played ${e.card}`;
    case "attach": return `${p} attached ${e.card} to ${e.target}`;
    case "evolve": return `${p} evolved ${e.from} into ${e.to}`;
    case "retreat": return `${p} retreated ${e.pokemon}`;
    case "attack": return `${p}'s ${e.pokemon} used ${e.move} on ${e.target} for ${e.damage}`;
    case "ability": return `${p}'s ${e.pokemon} used ${e.move}`;
    case "now_active": return `${p}'s ${e.pokemon} is now Active`;
    case "switch": return `${p} switched ${e.from} for ${e.to}`;
    case "condition_applied": return `${p}'s ${e.pokemon} is now ${e.condition}`;
    case "condition_removed": return `${p}'s ${e.pokemon} is no longer ${e.condition}`;
    case "condition_damage": return `${e.target || (p + "'s " + e.pokemon)} took ${e.n} damage from ${e.condition}`;
    case "damage_taken": return `${p}'s ${e.pokemon} took ${e.damage} damage`;
    case "weakness_bonus": return `${p}'s ${e.pokemon} took ${e.damage} more (Weakness)`;
    case "heal": return `${p}'s ${e.pokemon} healed ${e.amount}`;
    case "ko": return `${p}'s ${e.pokemon} was Knocked Out`;
    case "damage_counters": return `${p} placed ${e.n} damage counter(s) on ${e.target}`;
    case "move_damage_counters": return `${p} moved ${e.n} counter(s) from ${e.from} to ${e.to}`;
    case "prize": return `${p} took ${e.count} Prize card(s)${e.revealed && e.revealed.length ? " (" + e.revealed.join(", ") + ")" : ""}`;
    case "to_hand": return e.card ? `${e.card} added to ${p}'s hand` : `a card was added to ${p}'s hand`;
    case "discard": return e.card ? `${p} discarded ${e.card}` : `${p} discarded ${e.count} card(s)`;
    case "moved_to_discard": return e.card ? `${p} discarded ${e.card}` : `${p} discarded ${e.count} card(s)`;
    case "discard_from": return e.card ? `${e.card} discarded from ${e.target}` : `${e.count} card(s) discarded from ${e.target}`;
    case "to_lost_zone": return `${e.card || e.pokemon || e.count + " card(s)"} to the Lost Zone`;
    case "shuffle_deck": return `${p} shuffled their deck`;
    case "shuffle_hand": return `${p} shuffled their hand`;
    case "shuffle_into_deck": return `${p} shuffled ${e.card || e.count + " card(s)"} into their deck`;
    case "to_bottom": return `${p} put ${e.card || e.count + " card(s)"} on the bottom of the deck`;
    case "to_top": return `${p} put ${e.card} on top of the deck`;
    case "checkup": return "Pokemon Checkup";
    case "end_turn": return `${p} ended their turn`;
    case "game_end": return `Game over: ${e.winner} wins (${REASON_IT[e.reason] || e.reason})`;
    case "chose": return `${p} chose ${e.choice}`;
    default: return e.text || e.type;
  }
}

// ---- sections ------------------------------------------------------------

function renderHeader(match) {
  const owner = match.perspective_owner || "Tu";
  const opp = match.opponent || "Avversario";
  const won = match.winner && match.perspective_owner && match.winner === match.perspective_owner;
  const lost = match.winner && match.perspective_owner && match.winner !== match.perspective_owner;
  const outcome = won ? "Vittoria" : lost ? "Sconfitta" : "Esito sconosciuto";
  const reason = match.end_reason ? (REASON_IT[match.end_reason] || match.end_reason) : null;
  const turns = (match.parsed && match.parsed.match && match.parsed.match.turnCount) || 0;

  const header = el("section", { class: "match-header" }, [
    el("h2", { text: `${owner} vs ${opp}` }),
    el("p", { class: "match-meta" }, [
      el("span", { class: "outcome " + (won ? "win" : lost ? "loss" : ""), text: outcome }),
      el("span", { text: ` · Vincitore: ${match.winner || "-"}` }),
      reason ? el("span", { text: ` (${reason})` }) : null,
      el("span", { text: ` · Turni: ${turns}` }),
    ]),
    el("p", { class: "visibility-note", text:
      "Visibilita': il log e' a prospettiva singola. Vedi le tue info (mano, pescate, " +
      "carte giocate); la mano e il mazzo dell'avversario restano nascosti. L'analisi " +
      "ragiona solo su cio' che e' visibile." }),
  ]);
  return header;
}

function renderTurns(parsed) {
  const turns = (parsed && parsed.turns) || [];
  const block = el("section", { class: "turns" }, [el("h3", { text: "Svolgimento della partita" })]);
  const pre = el("pre", { class: "log-block" });
  const lines = [];
  for (const tr of turns) {
    const label = tr.n > 0 ? `— Turno ${tr.n} · ${tr.player} —` : `— ${tr.player || "Setup"} —`;
    lines.push(label);
    for (const e of (tr.events || [])) lines.push("  " + eventToLine(e));
    lines.push("");
  }
  pre.textContent = lines.join("\n") || "Nessun evento riconosciuto nel log.";
  block.appendChild(pre);
  return block;
}

function confidenceBadge(confidence) {
  const verified = confidence === "verified";
  return el("span", {
    class: "badge " + (verified ? "badge-verified" : "badge-suggestion"),
    text: verified ? "Linea verificata" : "Suggerimento AI - usa giudizio",
  });
}

function renderReviewContent(review) {
  const wrap = el("section", { class: "ai-review" }, [el("h3", { text: "Analisi AI" })]);
  if (review.summary) wrap.appendChild(el("p", { class: "review-summary", text: review.summary }));

  const moments = Array.isArray(review.key_moments) ? review.key_moments : [];
  if (moments.length) {
    const list = el("div", { class: "key-moments" });
    for (const m of moments) {
      list.appendChild(el("article", { class: "moment" }, [
        el("div", { class: "moment-head" }, [
          el("span", { class: "moment-turn", text: `Turno ${m.turn}` }),
          el("span", { class: "moment-title", text: m.title || "" }),
          confidenceBadge(m.confidence),
        ]),
        m.observation ? el("p", { class: "moment-obs", text: m.observation }) : null,
        m.suggestion ? el("p", { class: "moment-sugg", text: "Suggerimento: " + m.suggestion }) : null,
      ]));
    }
    wrap.appendChild(list);
  }

  if (review.overall_advice) {
    wrap.appendChild(el("div", { class: "overall-advice" }, [
      el("h4", { text: "Consiglio generale" }),
      el("p", { text: review.overall_advice }),
    ]));
  }

  wrap.appendChild(el("p", { class: "ai-disclaimer", text:
    "Promemoria: i suggerimenti AI non sono oro colato. Solo le voci marcate " +
    "\"Linea verificata\" sono confermate da una verifica umana; valuta sempre col tuo giudizio." }));
  return wrap;
}

const ERROR_IT = {
  quota_exceeded: "Hai raggiunto il limite di analisi di oggi.",
  ai_disabled: "Le analisi AI sono temporaneamente disattivate.",
};

function renderReviewPending(onGenerate) {
  const wrap = el("section", { class: "ai-review" }, [
    el("h3", { text: "Analisi AI" }),
    el("p", { text: "Non hai ancora generato l'analisi AI per questa partita." }),
  ]);
  const status = el("p", { class: "review-status", "aria-live": "polite" });
  const btn = el("button", { class: "btn btn-primary", type: "button", text: "Genera analisi AI" });

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Analisi in corso...";
    status.className = "review-status loading";
    status.textContent = "Sto analizzando la partita, puo' richiedere qualche secondo...";
    try {
      await onGenerate();
    } catch (err) {
      const code = (err && err.message) || "unknown";
      btn.disabled = false;
      btn.textContent = "Genera analisi AI";
      status.className = "review-status error";
      status.textContent = ERROR_IT[code] || "Si e' verificato un errore durante l'analisi. Riprova piu' tardi.";
    }
  });

  wrap.appendChild(btn);
  wrap.appendChild(status);
  return wrap;
}

// ---- main entry ----------------------------------------------------------

export async function renderMatch(container, ctx, matchId) {
  const { supabase, navigate } = ctx;
  clear(container);
  container.appendChild(el("p", { class: "loading", text: "Caricamento partita..." }));

  let match, error;
  try {
    const res = await supabase
      .from("matches")
      .select("id, perspective_owner, opponent, winner, end_reason, parsed, review")
      .eq("id", matchId)
      .single();
    match = res.data; error = res.error;
  } catch (e) {
    error = e;
  }

  clear(container);

  const back = el("button", { class: "btn btn-link", type: "button", text: "← Torna alle partite" });
  back.addEventListener("click", () => navigate("#/matches"));
  container.appendChild(back);

  if (error || !match) {
    container.appendChild(el("p", { class: "error", text:
      "Partita non trovata o non accessibile. Potrebbe essere stata eliminata." }));
    return;
  }

  container.appendChild(renderHeader(match));
  container.appendChild(renderTurns(match.parsed || {}));

  if (match.review) {
    container.appendChild(renderReviewContent(match.review));
  } else {
    container.appendChild(renderReviewPending(async () => {
      // requestReview throws on !ok with the error code as Error.message.
      await requestReview(matchId);
      // Re-fetch + re-render so the freshly stored review shows with its badges.
      await renderMatch(container, ctx, matchId);
    }));
  }
}
