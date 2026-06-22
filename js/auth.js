// auth.js — login/signup screen for Decklab (ESM)
// Renders an email + password form with "Accedi" and "Registrati" actions.
// UI copy is in Italian; code/identifiers in English. No dependencies beyond ./supabase.js.

import { signInWithPassword, signUp } from "./supabase.js";

// Map known auth error situations to Italian inline messages.
function italianError(error) {
  const raw = (error && (error.message || String(error))) || "";
  const msg = raw.toLowerCase();
  if (msg.includes("invalid login credentials")) {
    return "Email o password non corretti.";
  }
  if (msg.includes("email not confirmed")) {
    return "Devi confermare la tua email prima di accedere. Controlla la casella di posta.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "Esiste già un account con questa email. Prova ad accedere.";
  }
  if (msg.includes("password should be at least")) {
    return "La password deve contenere almeno 6 caratteri.";
  }
  if (msg.includes("unable to validate email") || msg.includes("invalid email")) {
    return "Indirizzo email non valido.";
  }
  if (msg.includes("rate limit") || msg.includes("too many")) {
    return "Troppi tentativi. Riprova tra qualche minuto.";
  }
  if (msg.includes("failed to fetch") || msg.includes("network")) {
    return "Errore di connessione. Controlla la rete e riprova.";
  }
  return "Si è verificato un errore. Riprova.";
}

// Render the auth screen into `container` and call `onAuthed()` on success.
export function renderAuth(container, onAuthed) {
  container.innerHTML = `
    <section class="auth">
      <h1 class="auth__brand">Decklab</h1>
      <p class="auth__tagline">Accedi per importare e analizzare le tue partite.</p>
      <form class="auth__form" novalidate>
        <label class="auth__label" for="auth-email">Email</label>
        <input class="auth__input" id="auth-email" type="email"
               autocomplete="email" inputmode="email" required
               placeholder="tu@esempio.com" />

        <label class="auth__label" for="auth-password">Password</label>
        <input class="auth__input" id="auth-password" type="password"
               autocomplete="current-password" required
               placeholder="La tua password" />

        <p class="auth__error" id="auth-error" role="alert" aria-live="polite" hidden></p>
        <p class="auth__info" id="auth-info" role="status" aria-live="polite" hidden></p>

        <div class="auth__actions">
          <button class="auth__btn auth__btn--primary" id="auth-signin" type="submit">
            Accedi
          </button>
          <button class="auth__btn auth__btn--secondary" id="auth-signup" type="button">
            Registrati
          </button>
        </div>
      </form>
    </section>
  `;

  const form = container.querySelector(".auth__form");
  const emailInput = container.querySelector("#auth-email");
  const passwordInput = container.querySelector("#auth-password");
  const errorEl = container.querySelector("#auth-error");
  const infoEl = container.querySelector("#auth-info");
  const signinBtn = container.querySelector("#auth-signin");
  const signupBtn = container.querySelector("#auth-signup");

  function showError(text) {
    infoEl.hidden = true;
    errorEl.textContent = text;
    errorEl.hidden = false;
  }

  function showInfo(text) {
    errorEl.hidden = true;
    infoEl.textContent = text;
    infoEl.hidden = false;
  }

  function clearMessages() {
    errorEl.hidden = true;
    errorEl.textContent = "";
    infoEl.hidden = true;
    infoEl.textContent = "";
  }

  function setBusy(busy) {
    signinBtn.disabled = busy;
    signupBtn.disabled = busy;
    emailInput.disabled = busy;
    passwordInput.disabled = busy;
  }

  function readCredentials() {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || !password) {
      showError("Inserisci email e password.");
      return null;
    }
    return { email, password };
  }

  // Shared handler for both actions. `action` is the supabase helper to call;
  // `successInfo`, when set, is shown instead of triggering onAuthed (used for
  // sign-up flows where email confirmation may be required).
  async function handle(action, labelBusy, successInfo) {
    clearMessages();
    const creds = readCredentials();
    if (!creds) return;

    setBusy(true);
    const prevLabel = labelBusy.btn.textContent;
    labelBusy.btn.textContent = labelBusy.text;
    try {
      const { data, error } = await action(creds.email, creds.password);
      if (error) {
        showError(italianError(error));
        return;
      }
      // Sign-up may succeed without an active session (email confirmation on).
      const hasSession = data && data.session;
      if (successInfo && !hasSession) {
        showInfo(successInfo);
        return;
      }
      if (typeof onAuthed === "function") onAuthed();
    } catch (err) {
      showError(italianError(err));
    } finally {
      setBusy(false);
      labelBusy.btn.textContent = prevLabel;
    }
  }

  // "Accedi" — submitting the form signs in.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    handle(signInWithPassword, { btn: signinBtn, text: "Accesso…" }, null);
  });

  // "Registrati" — creates a new account.
  signupBtn.addEventListener("click", () => {
    handle(
      signUp,
      { btn: signupBtn, text: "Registrazione…" },
      "Account creato. Se richiesto, controlla la tua email per confermare l'indirizzo, poi accedi."
    );
  });

  // Focus the email field for immediate input.
  emailInput.focus();
}
