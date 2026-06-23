// import.js — Import view (#/import). Paste a TCG Live Battle Log, parse it
// client-side, persist a `matches` row (RLS), then go to the match view which
// triggers the AI review. No AI call happens here. UI copy is Italian; code is
// English. Card ART is never shown — text/data only.

import { parseLog, extractCardNames } from './parser.js';

// Stable 32-bit rolling string hash -> 8-char hex. Synchronous and dependency
// free; good enough to dedupe an identical pasted log per user (upsert key).
function logHash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  }
  // >>> 0 forces unsigned so the hex never carries a sign.
  return (h >>> 0).toString(16).padStart(8, '0');
}

const RECOGNITION_FLOOR = 80;

export function renderImport(container, ctx) {
  const { supabase, session, navigate } = ctx;

  container.innerHTML = `
    <section class="view view-import">
      <h1>Analizza una partita</h1>
      <p class="muted">
        Incolla il log testuale esportato da Pok&eacute;mon TCG Live. Lo analizziamo
        nel tuo browser e salviamo la partita nel tuo account; l'analisi AI parte
        nella schermata della partita.
      </p>

      <form id="import-form" novalidate>
        <label class="field-label" for="log-input">
          Incolla qui il tuo Battle Log di TCG Live (in italiano o inglese)
        </label>
        <textarea
          id="log-input"
          name="log"
          rows="16"
          spellcheck="false"
          autocomplete="off"
          placeholder="Allestimento&#10;Turno di ...&#10;..."
        ></textarea>

        <div id="import-status" class="status" role="status" aria-live="polite"></div>

        <div class="actions">
          <button type="submit" id="analyze-btn">Analizza</button>
        </div>
      </form>
    </section>
  `;

  const form = container.querySelector('#import-form');
  const textarea = container.querySelector('#log-input');
  const button = container.querySelector('#analyze-btn');
  const status = container.querySelector('#import-status');

  function setStatus(message, kind) {
    // kind: 'error' | 'warn' | 'info' | '' (cleared)
    status.textContent = message || '';
    status.className = 'status' + (kind ? ' status-' + kind : '');
  }

  function setBusy(busy, label) {
    button.disabled = busy;
    textarea.disabled = busy;
    button.textContent = busy ? (label || 'Analisi in corso...') : 'Analizza';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('', '');

    const rawLog = textarea.value.trim();
    if (!rawLog) {
      setStatus('Incolla prima un Battle Log da analizzare.', 'error');
      textarea.focus();
      return;
    }

    let parsed;
    try {
      parsed = parseLog(rawLog);
    } catch (err) {
      console.error('[import] parseLog failed', err);
      setStatus(
        'Non sono riuscito a leggere questo log. Assicurati di aver incollato un Battle Log completo di TCG Live.',
        'error',
      );
      return;
    }

    const summary = parsed && parsed.summary ? parsed.summary : null;
    const matchInfo = parsed && parsed.match ? parsed.match : {};

    if (!summary || summary.statements === 0) {
      setStatus(
        'Questo testo non sembra un Battle Log di TCG Live: non ho riconosciuto nessuna azione.',
        'error',
      );
      return;
    }

    // Non-blocking warning when recognition is low — we still continue.
    const rate = typeof summary.recognitionRate === 'number' ? summary.recognitionRate : 0;
    let lowRecognitionNote = '';
    if (rate < RECOGNITION_FLOOR) {
      lowRecognitionNote =
        ' Attenzione: ho riconosciuto solo il ' + rate +
        '% delle righe, quindi l\'analisi potrebbe essere parziale.';
      setStatus(
        'Log riconosciuto parzialmente (' + rate + '%). Procedo comunque al salvataggio...',
        'warn',
      );
    } else {
      setStatus('Salvataggio della partita...', 'info');
    }

    setBusy(true);

    const hash = logHash(rawLog);
    // extractCardNames is part of the parser contract; we compute it so the row
    // already carries the cards seen (useful later for the review prompt). It is
    // stored inside `parsed` already, so we only call it to fail fast if absent.
    try {
      extractCardNames(parsed);
    } catch (err) {
      console.warn('[import] extractCardNames failed (non-fatal)', err);
    }

    const userId = session && session.user ? session.user.id : undefined;

    const row = {
      user_id: userId,
      raw_log: rawLog,
      parsed,
      perspective_owner: matchInfo.perspectiveOwner || null,
      opponent: matchInfo.opponent || null,
      winner: matchInfo.winner || null,
      end_reason: matchInfo.endReason || null,
      log_hash: hash,
    };

    try {
      const { data, error } = await supabase
        .from('matches')
        .upsert(row, { onConflict: 'user_id,log_hash' })
        .select('id')
        .single();

      if (error) throw error;
      if (!data || !data.id) throw new Error('no_id_returned');

      setStatus('Partita salvata. Apro l\'analisi...' + lowRecognitionNote, 'info');
      navigate('#/match/' + data.id);
    } catch (err) {
      console.error('[import] save match failed', err);
      setStatus(describeSaveError(err), 'error');
      setBusy(false);
    }
  });

  textarea.focus();
}

// Map a Supabase/Postgrest error to an Italian, user-facing message.
function describeSaveError(err) {
  const code = err && (err.code || err.status);
  const msg = (err && (err.message || '')) + '';

  if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'Non hai i permessi per salvare questa partita. Prova a uscire e rientrare.';
  }
  if (code === 401 || /jwt|token|unauthor/i.test(msg)) {
    return 'La sessione &egrave; scaduta. Effettua di nuovo l\'accesso e riprova.';
  }
  if (/fetch|network|failed to fetch/i.test(msg)) {
    return 'Problema di rete durante il salvataggio. Controlla la connessione e riprova.';
  }
  return 'Errore durante il salvataggio della partita. Riprova tra poco.';
}
