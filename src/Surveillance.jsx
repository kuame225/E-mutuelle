import React from "react";
import { supabase } from "./supabaseClient";

/*
 * Surveillance des erreurs — remonte les plantages vus par les
 * utilisateurs vers Supabase (fonction signaler_erreur), où l'exploitant
 * les retrouve dans ses alertes. Aucun service extérieur, aucune donnée
 * personnelle : le message d'erreur, la pile, la page, le navigateur.
 */

const VERSION = import.meta.env.VITE_VERSION || "";
const DEJA_ENVOYEES = new Set();   // une même erreur une seule fois par session
let compteurSession = 0;           // et jamais plus de 20 par session

// Bruits connus, sans intérêt : extensions du navigateur, coupures réseau,
// arrêts volontaires de requêtes.
const IGNORER = [
  /ResizeObserver loop/i,
  /Failed to fetch/i,
  /NetworkError/i,
  /Load failed/i,
  /AbortError/i,
  /The user aborted a request/i,
  /chrome-extension:\/\//i,
  /moz-extension:\/\//i,
];

export function signalerErreur(erreur, contexte = "") {
  try {
    const message = String(erreur?.message || erreur || "Erreur inconnue");
    const pile = String(erreur?.stack || "");
    if (IGNORER.some((r) => r.test(message) || r.test(pile))) return;

    const cle = message + "|" + pile.split("\n")[1];
    if (DEJA_ENVOYEES.has(cle) || compteurSession >= 20) return;
    DEJA_ENVOYEES.add(cle);
    compteurSession++;

    let organisation = null;
    try { organisation = localStorage.getItem("org_active_id"); } catch { /* rien */ }

    supabase.rpc("signaler_erreur", {
      p_message: (contexte ? `[${contexte}] ` : "") + message,
      p_pile: pile,
      // Le chemin seulement : jamais les paramètres d'adresse (jetons, codes…)
      p_page: window.location.pathname,
      p_version: VERSION,
      p_navigateur: navigator.userAgent,
      p_organisation: /^[0-9a-f-]{36}$/i.test(organisation || "") ? organisation : null,
    }).then(() => {}, () => {});
  } catch {
    // la surveillance ne doit jamais provoquer d'erreur elle-même
  }
}

let installee = false;

/** À appeler une fois, au démarrage (main.jsx). */
export function installerSurveillance() {
  if (installee || import.meta.env.DEV) return;   // rien en développement local
  installee = true;

  window.addEventListener("error", (e) => {
    signalerErreur(e.error || e.message, "window");
  });
  window.addEventListener("unhandledrejection", (e) => {
    signalerErreur(e.reason, "promesse");
  });
}

/**
 * Filet de l'interface : si un écran plante, on affiche un message clair
 * avec un bouton de rechargement, au lieu d'une page blanche — et l'erreur
 * est signalée.
 */
export class FiletErreurs extends React.Component {
  constructor(props) {
    super(props);
    this.state = { plante: false };
  }

  static getDerivedStateFromError() {
    return { plante: true };
  }

  componentDidCatch(erreur, info) {
    const pile = (erreur?.stack || "") + "\n--- composants ---" + (info?.componentStack || "");
    signalerErreur({ message: erreur?.message || String(erreur), stack: pile }, "écran");
  }

  render() {
    if (!this.state.plante) return this.props.children;
    return (
      <div style={{
        minHeight: "100vh", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", textAlign: "center",
        padding: "32px 24px", fontFamily: "'Inter', system-ui, sans-serif",
        background: "#F3F6FB", color: "#1A1A17",
      }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>⚠️</div>
        <h1 style={{ fontSize: 19, fontWeight: 700, margin: "0 0 8px" }}>
          Un problème est survenu
        </h1>
        <p style={{ fontSize: 14.5, color: "#5B6472", maxWidth: "36ch", lineHeight: 1.6, margin: 0 }}>
          L'équipe technique a été prévenue automatiquement. Rechargez la page
          pour continuer : vos données enregistrées ne sont pas perdues.
        </p>
        <button
          onClick={() => window.location.reload()}
          style={{
            marginTop: 20, background: "#0D47A1", color: "#fff", border: "none",
            borderRadius: 10, padding: "12px 22px", fontFamily: "inherit",
            fontSize: 14.5, fontWeight: 600, cursor: "pointer",
          }}
        >
          Recharger la page
        </button>
      </div>
    );
  }
}