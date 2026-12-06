import React, { useEffect, useState } from "react";
import { ScrollText, Loader2, Search, ShieldAlert } from "lucide-react";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import { C, S, R } from "./theme";

const LIBELLES = {
  connexion: "Connexion",
  deconnexion: "Déconnexion",
  activation_compte: "Activation de compte",
  pin_echec: "Code PIN erroné",
  pin_blocage: "Blocage temporaire (PIN)",
  pin_deconnexion_forcee: "Déconnexion forcée (PIN)",
  paiement_enregistre: "Paiement enregistré",
  adhesion_validee: "Adhésion validée",
  aide_demandee: "Demande d'aide sociale",
  profil_modifie: "Profil modifié",
  bareme_prestation_ajoutee: "Prestation ajoutée au barème",
  bareme_prestation_modifiee: "Prestation du barème modifiée",
  bareme_prestation_desactivee: "Prestation du barème désactivée",
  document_ajoute: "Document ajouté",
  document_supprime: "Document supprimé",
  document_visibilite_modifiee: "Visibilité d'un document modifiée",
  module_active: "Fonction activée",
  module_desactive: "Fonction désactivée",
  parametrage_modifie: "Paramètres modifiés",
  operation_diverse_enregistree: "Opération diverse enregistrée",
  operation_diverse_supprimee: "Opération diverse supprimée",
  moyen_paiement_ajoute: "Moyen de paiement ajouté",
  moyen_paiement_modifie: "Moyen de paiement modifié",
  moyen_paiement_supprime: "Moyen de paiement supprimé",
  compte_google_rattache: "Compte Google rattaché à une fiche",
  exercice_cloture: "Exercice clôturé",
  exercice_rouvert: "Exercice rouvert",
  integration_wave_modifiee: "Configuration Wave Business modifiée",
  integration_wave_desactivee: "Wave Business désactivé",
  sauvegarde_exportee: "Sauvegarde des données téléchargée",
};

// Événements qui touchent à l'argent ou aux données : mis en évidence
const SENSIBLES = new Set([
  "moyen_paiement_ajoute", "moyen_paiement_modifie", "moyen_paiement_supprime",
  "integration_wave_modifiee", "integration_wave_desactivee",
  "exercice_rouvert", "sauvegarde_exportee", "operation_diverse_supprimee",
]);

const FILTRES = [
  { id: "tout", label: "Tout" },
  { id: "sensibles", label: "Sensibles" },
  { id: "connexions", label: "Connexions" },
];

const PAGE = 200;

export default function JournalPage() {
  const { params } = useParametrage();
  const [entrees, setEntrees] = useState([]);
  const [noms, setNoms] = useState({});      // user_id → nom de la fiche
  const [loading, setLoading] = useState(true);
  const [plus, setPlus] = useState(false);
  const [toutCharge, setToutCharge] = useState(false);
  const [filtre, setFiltre] = useState("tout");
  const [query, setQuery] = useState("");

  async function charger(depuis = 0) {
    const { data } = await supabase
      .from("journal_activite")
      .select("*, membres(nom)")
      .eq("organisation_id", params.organisation_id)
      .order("created_at", { ascending: false })
      .range(depuis, depuis + PAGE - 1);
    const lignes = data || [];
    setEntrees((e) => (depuis === 0 ? lignes : [...e, ...lignes]));
    setToutCharge(lignes.length < PAGE);
  }

  useEffect(() => {
    if (!params.organisation_id) return;
    (async () => {
      setLoading(true);
      // Le nom de l'auteur, même quand l'événement ne porte pas de fiche
      // (changements faits par le Bureau, déclencheurs du serveur)
      const [, membresRes] = await Promise.all([
        charger(0),
        supabase.from("membres").select("user_id, nom")
          .eq("organisation_id", params.organisation_id).not("user_id", "is", null),
      ]);
      const map = {};
      (membresRes.data || []).forEach((m) => { map[m.user_id] = m.nom; });
      setNoms(map);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.organisation_id]);

  async function chargerPlus() {
    setPlus(true);
    await charger(entrees.length);
    setPlus(false);
  }

  const visibles = entrees.filter((e) => {
    if (filtre === "sensibles" && !SENSIBLES.has(e.type_evenement)) return false;
    if (filtre === "connexions" && !["connexion", "deconnexion", "pin_echec", "pin_blocage", "pin_deconnexion_forcee"].includes(e.type_evenement)) return false;
    if (query.trim()) {
      const q = query.toLowerCase().trim();
      const texte = `${libelle(e.type_evenement)} ${auteur(e, noms)} ${detail(e) || ""}`.toLowerCase();
      if (!texte.includes(q)) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div className="jn-wrap">
        <style>{CSS}</style>
        <Loader2 className="jn-spin" size={24} />
      </div>
    );
  }

  return (
    <div className="jn-wrap">
      <style>{CSS}</style>
      <h1 className="jn-titre"><ScrollText size={20} /> Journal d'activité</h1>

      <div className="jn-outils">
        <div className="jn-recherche">
          <Search size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un événement, une personne, un numéro…" />
        </div>
        <div className="jn-filtres">
          {FILTRES.map((f) => (
            <button key={f.id} className={`jn-filtre ${filtre === f.id ? "is-on" : ""}`}
              onClick={() => setFiltre(f.id)}>{f.label}</button>
          ))}
        </div>
      </div>

      {visibles.length === 0 ? (
        <div className="jn-vide">Aucun événement.</div>
      ) : (
        <div className="jn-liste">
          {visibles.map((e) => {
            const d = detail(e);
            const sensible = SENSIBLES.has(e.type_evenement);
            return (
              <div key={e.id} className={`jn-ligne ${sensible ? "is-sensible" : ""}`}>
                <div className="jn-corps">
                  <span className="jn-type">
                    {sensible && <ShieldAlert size={14} />} {libelle(e.type_evenement)}
                  </span>
                  {d && <span className="jn-detail">{d}</span>}
                </div>
                <span className="jn-membre">{auteur(e, noms)}</span>
                <span className="jn-date">{new Date(e.created_at).toLocaleString("fr-FR")}</span>
              </div>
            );
          })}
        </div>
      )}

      {!toutCharge && (
        <button className="jn-plus" onClick={chargerPlus} disabled={plus}>
          {plus ? <><Loader2 size={15} className="jn-spin" /> Chargement…</> : "Afficher les événements plus anciens"}
        </button>
      )}
    </div>
  );
}

/* ---------------- Utilitaires ---------------- */

function libelle(type) {
  if (LIBELLES[type]) return LIBELLES[type];
  const t = String(type || "Événement").replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function auteur(e, noms) {
  return e.membres?.nom || noms[e.user_id] || "Bureau";
}

/* Ce qui s'est passé, en une ligne, pour les événements qui comptent */
function detail(e) {
  const d = e.details || {};
  switch (e.type_evenement) {
    case "moyen_paiement_modifie": {
      const av = d.avant || {}, ap = d.apres || {};
      const morceaux = [];
      if (av.numero !== ap.numero) morceaux.push(`numéro ${av.numero || "—"} → ${ap.numero || "—"}`);
      if (av.code_ussd !== ap.code_ussd) morceaux.push(`code ${av.code_ussd || "—"} → ${ap.code_ussd || "—"}`);
      if (av.lien !== ap.lien) morceaux.push("lien de paiement changé");
      if (av.actif !== ap.actif) morceaux.push(ap.actif ? "réactivé" : "désactivé");
      if (ap.qr_modifie) morceaux.push("QR code remplacé");
      return `${d.libelle || d.type || "Moyen"} : ${morceaux.join(" · ") || "modifié"}`;
    }
    case "moyen_paiement_ajoute":
    case "moyen_paiement_supprime":
      return [d.libelle || d.type, d.numero, d.code_ussd].filter(Boolean).join(" · ");
    case "exercice_cloture":
      return `Exercice ${d.annee} · solde de clôture ${montant(d.solde_cloture)} F`;
    case "exercice_rouvert":
      return `Exercice ${d.annee} · motif : ${d.motif || "—"}`;
    case "integration_wave_modifiee":
      return d.environnement === "production" ? "Environnement : production" : "Environnement : test";
    case "sauvegarde_exportee":
      return Object.entries(d).filter(([, v]) => typeof v === "number")
        .map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ");
    case "module_active":
    case "module_desactive":
      return d.libelle || d.module || null;
    case "operation_diverse_enregistree":
    case "operation_diverse_supprimee":
      return [d.libelle, d.montant != null ? `${montant(d.montant)} F` : null].filter(Boolean).join(" · ") || null;
    default:
      return null;
  }
}

function montant(v) {
  return Math.round(Number(v) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const CSS = `
.jn-wrap{ padding:${S.xl}px; display:flex; flex-direction:column; gap:${S.md}px;
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text}; }
@media (max-width:640px){ .jn-wrap{ padding:${S.lg}px; } }
.jn-titre{ display:flex; align-items:center; gap:8px; font-size:19px; margin:0 0 ${S.sm}px; }
.jn-outils{ display:flex; gap:${S.md}px; flex-wrap:wrap; align-items:center; }
.jn-recherche{
  display:flex; align-items:center; gap:8px; flex:1; min-width:220px; max-width:420px;
  background:${C.surface}; border:1.5px solid ${C.border}; border-radius:${R.md}px;
  padding:0 12px; color:${C.textSubtle};
}
.jn-recherche input{ flex:1; border:none; outline:none; background:none; padding:10px 0;
  font-family:inherit; font-size:14px; color:${C.text}; }
.jn-filtres{ display:flex; gap:3px; background:${C.bg}; padding:3px; border-radius:${R.md}px; }
.jn-filtre{ border:none; background:transparent; cursor:pointer; padding:8px 14px;
  border-radius:${R.sm}px; font-family:inherit; font-size:13px; font-weight:600; color:${C.textSubtle}; }
.jn-filtre.is-on{ background:${C.surface}; color:${C.primary}; }
.jn-liste{ display:flex; flex-direction:column; gap:8px; }
.jn-ligne{
  display:grid; grid-template-columns:1fr minmax(110px, 200px) auto; gap:12px; align-items:center;
  padding:10px 14px; background:${C.surface}; border:1px solid ${C.border}; border-radius:10px;
  font-size:13.5px;
}
@media (max-width:640px){ .jn-ligne{ grid-template-columns:1fr; gap:4px; } }
.jn-ligne.is-sensible{ border-left:3px solid ${C.warning}; }
.jn-corps{ display:flex; flex-direction:column; gap:2px; min-width:0; }
.jn-type{ font-weight:600; display:flex; align-items:center; gap:5px; }
.jn-type svg{ color:${C.warning}; flex-shrink:0; }
.jn-detail{ font-size:12.5px; color:${C.textMuted}; overflow-wrap:anywhere; }
.jn-membre{ color:${C.textMuted}; }
.jn-date{ color:${C.textMuted}; font-size:12.5px; white-space:nowrap; }
.jn-vide{ padding:${S.xl}px; text-align:center; color:${C.textSubtle}; background:${C.surface};
  border:1px solid ${C.border}; border-radius:10px; }
.jn-plus{
  align-self:center; display:flex; align-items:center; gap:8px;
  background:${C.surface}; border:1.5px solid ${C.border}; color:${C.textMuted};
  border-radius:${R.md}px; padding:10px 18px; cursor:pointer;
  font-family:inherit; font-size:13.5px; font-weight:600;
}
.jn-plus:hover:not(:disabled){ border-color:${C.primary}; color:${C.primary}; }
.jn-spin{ animation:jnSpin 1s linear infinite; }
@keyframes jnSpin{ to{ transform:rotate(360deg); } }
`;