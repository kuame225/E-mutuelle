import { createClient } from "@supabase/supabase-js";

// Base de production : utilisée par défaut, et toujours par le site en ligne.
const URL_PRODUCTION = "https://vatzhkiggebkhyltcyst.supabase.co";
const CLE_PRODUCTION = "sb_publishable_SPFMC92ZAKFR1wmIUPpLNw_fXRNDK-D";

// Base de test : seulement en développement (npm run dev), quand le fichier
// .env.development.local la désigne. Un « npm run build » ne lit jamais ce
// fichier : le site publié reste branché sur la production.
const URL_ENV = import.meta.env.VITE_SUPABASE_URL;
const CLE_ENV = import.meta.env.VITE_SUPABASE_ANON_KEY;

const SUPABASE_URL = URL_ENV || URL_PRODUCTION;
const SUPABASE_ANON_KEY = CLE_ENV || CLE_PRODUCTION;

export const BASE_DE_TEST = SUPABASE_URL !== URL_PRODUCTION;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // Explicites plutôt qu'implicites : la session survit à la fermeture de
    // l'application, et se renouvelle d'elle-même sans redemander les
    // identifiants tant que le membre ne s'est pas déconnecté lui-même.
    persistSession: true,
    autoRefreshToken: true,
    // Session à part pour la base de test : jamais de mélange avec un
    // compte de production ouvert dans le même navigateur.
    storageKey: BASE_DE_TEST ? "babamoo-test-auth" : "mephda-auth",
  },
});

// Bandeau permanent quand l'application tourne sur la base de test, pour
// ne jamais confondre un essai avec la vraie plateforme.
if (BASE_DE_TEST && typeof document !== "undefined") {
  const poser = () => {
    if (document.getElementById("bandeau-base-test")) return;
    const b = document.createElement("div");
    b.id = "bandeau-base-test";
    b.textContent = "BASE DE TEST — aucune donnée réelle";
    b.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;"
      + "background:#B42318;color:#fff;font:600 12px/1 system-ui,sans-serif;"
      + "text-align:center;padding:6px;letter-spacing:.04em;pointer-events:none;";
    document.body.appendChild(b);
  };
  if (document.body) poser(); else window.addEventListener("DOMContentLoaded", poser);
}