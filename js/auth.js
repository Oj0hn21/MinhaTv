// Login com o Google (Google Identity Services, fluxo de token no navegador).
// O token fica só na memória e dura cerca de 1 hora; depois o app pede outro.
import { CONFIG } from "./config.js";

const SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
let token = null;
let expiresAt = 0;
let gsiPromise = null;

export function hasClientId() {
  return /\.apps\.googleusercontent\.com$/.test(CONFIG.CLIENT_ID) && !CONFIG.CLIENT_ID.startsWith("COLE");
}

function loadGsi() {
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gsiPromise = null;
      reject(new Error("Não foi possível carregar o login do Google. Verifique a conexão."));
    };
    document.head.appendChild(s);
  });
  return gsiPromise;
}

export function preloadAuth() {
  loadGsi().catch(() => {});
}

// Chame direto de um clique, para o navegador não bloquear a janela de login.
export async function requestToken() {
  if (token && Date.now() < expiresAt - 60_000) return token;
  if (!window.google?.accounts?.oauth2) await loadGsi();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.CLIENT_ID,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        token = resp.access_token;
        expiresAt = Date.now() + Number(resp.expires_in || 3600) * 1000;
        resolve(token);
      },
      error_callback: (err) => {
        const type = err?.type || "";
        reject(new Error(type === "popup_closed" ? "A janela de login foi fechada." : "Não foi possível abrir o login do Google. Libere pop-ups para este site."));
      },
    });
    client.requestAccessToken({ prompt: token ? "" : "select_account" });
  });
}
