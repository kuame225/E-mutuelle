import React, { useEffect, useState } from "react";
import { Landmark, TrendingUp, Users, HandHeart, RefreshCw } from "lucide-react";
import { supabase } from "./supabaseClient";
import { C, R, S, SHADOW, PALETTE } from "./theme";

/**
 * Situation de la caisse, vue par un membre.
 *
 * Les chiffres viennent de la fonction SQL situation_caisse(), qui ne
 * renvoie que des totaux et uniquement ceux que le Bureau a choisi de
 * rendre visibles (Tableau de bord → « Visible par les membres »).
 * Tant qu'aucun chiffre n'est activé, cette carte n'apparaît pas.
 */
export default function CarteCaisseOrganisation({ organisationId, nomOrganisation }) {
  const [donnees, setDonnees] = useState(null);
  const [enCours, setEnCours] = useState(false);

  async function charger() {
    if (!organisationId) return;
    setEnCours(true);
    const { data, error } = await supabase.rpc("situation_caisse", { p_org: organisationId });
    setEnCours(false);
    if (error) { console.warn("[Caisse] situation indisponible :", error.message); return; }
    setDonnees(data);
  }

  useEffect(() => { charger(); }, [organisationId]);

  if (!donnees?.active) return null;

  const d = donnees;
  const tuiles = [];

  if (d.encaisse_mois !== undefined) {
    tuiles.push({
      id: "mois", Icon: TrendingUp, couleur: C.primary,
      label: `Encaissé en ${nomMois(d.mois)}`,
      valeur: `${montant(d.encaisse_mois)} F`,
      detail: d.attendu_mois > 0 ? `sur ${montant(d.attendu_mois)} F attendus` : null,
      jauge: d.attendu_mois > 0 ? d.encaisse_mois / d.attendu_mois : null,
    });
    tuiles.push({
      id: "annee", Icon: TrendingUp, couleur: C.primary,
      label: `Encaissé en ${d.annee}`,
      valeur: `${montant(d.encaisse_annee)} F`,
      detail: "cotisations de l'année",
    });
  }
  if (d.membres_actifs !== undefined) {
    tuiles.push({
      id: "collecte", Icon: Users, couleur: C.success,
      label: "Membres à jour",
      valeur: `${d.membres_a_jour} / ${d.membres_actifs}`,
      detail: d.membres_actifs ? `${Math.round((d.membres_a_jour / d.membres_actifs) * 100)} % des membres` : null,
      jauge: d.membres_actifs ? d.membres_a_jour / d.membres_actifs : null,
    });
  }
  if (d.solde !== undefined) {
    tuiles.push({
      id: "solde", Icon: Landmark, couleur: PALETTE.blue800 || C.primary,
      label: "Solde de la caisse",
      valeur: `${montant(d.solde)} F`,
      detail: "entrées − sorties, comme au livre de comptes",
    });
  }
  if (d.aides_total !== undefined) {
    tuiles.push({
      id: "aides", Icon: HandHeart, couleur: "#7C3AED",
      label: "Aides versées",
      valeur: `${montant(d.aides_total)} F`,
      detail: `${d.aides_nombre} aide${d.aides_nombre > 1 ? "s" : ""} au total`,
    });
  }

  if (!tuiles.length) return null;

  return (
    <section className="cc-wrap">
      <style>{CSS}</style>
      <header className="cc-head">
        <div>
          <h2 className="cc-titre">La caisse {nomOrganisation ? `de ${nomOrganisation}` : "de l'organisation"}</h2>
          <p className="cc-sous">Chiffres globaux partagés par le Bureau</p>
        </div>
        <button className="cc-refresh" onClick={charger} disabled={enCours} aria-label="Actualiser">
          <RefreshCw size={15} className={enCours ? "cc-spin" : ""} />
        </button>
      </header>

      <div className="cc-grille">
        {tuiles.map((t) => (
          <article key={t.id} className="cc-tuile">
            <span className="cc-icone" style={{ background: t.couleur + "14", color: t.couleur }}>
              <t.Icon size={17} />
            </span>
            <span className="cc-label">{t.label}</span>
            <strong className="cc-valeur" style={{ color: t.couleur }}>{t.valeur}</strong>
            {t.jauge !== null && t.jauge !== undefined && (
              <span className="cc-jauge">
                <span style={{ width: `${Math.min(100, Math.round(t.jauge * 100))}%`, background: t.couleur }} />
              </span>
            )}
            {t.detail && <span className="cc-detail">{t.detail}</span>}
          </article>
        ))}
      </div>

      <footer className="cc-pied">
        Chiffres au {new Date(d.calcule_le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
        {" à "}
        {new Date(d.calcule_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
        {" · "}mis à jour à chaque paiement enregistré
      </footer>
    </section>
  );
}

function montant(v) {
  return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function nomMois(periode) {
  const m = ["janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const [, mois] = String(periode || "").split("-");
  return m[parseInt(mois, 10) - 1] || "ce mois";
}

const CSS = `
.cc-wrap{
  background:${C.surface}; border:1px solid ${C.border};
  border-radius:${R.xl}px; padding:${S.lg}px; box-shadow:${SHADOW.xs};
  font-family:'Inter',system-ui,sans-serif; color:${C.text};
}
.cc-head{ display:flex; align-items:flex-start; justify-content:space-between; gap:${S.md}px; margin-bottom:${S.md}px; }
.cc-titre{ font-size:16px; font-weight:700; margin:0; letter-spacing:-.01em; }
.cc-sous{ font-size:12.5px; color:${C.textSubtle}; margin:3px 0 0; }
.cc-refresh{
  background:none; border:1px solid ${C.border}; border-radius:${R.sm}px;
  color:${C.textSubtle}; cursor:pointer; padding:7px; display:flex; flex-shrink:0;
}
.cc-refresh:disabled{ opacity:.6; }
.cc-grille{ display:grid; gap:${S.sm}px; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); }
.cc-tuile{
  display:flex; flex-direction:column; gap:4px; min-width:0;
  background:${PALETTE.grey100 || C.bg}; border-radius:${R.lg}px; padding:${S.md}px;
}
.cc-icone{ width:32px; height:32px; border-radius:${R.md}px; display:flex; align-items:center; justify-content:center; margin-bottom:4px; }
.cc-label{ font-size:12px; color:${C.textSubtle}; font-weight:500; }
.cc-valeur{ font-size:19px; font-weight:800; letter-spacing:-.02em; white-space:nowrap; }
.cc-jauge{ height:6px; border-radius:3px; background:${PALETTE.grey200 || "#E5E7EB"}; overflow:hidden; margin-top:2px; }
.cc-jauge span{ display:block; height:100%; border-radius:3px; }
.cc-detail{ font-size:11.5px; color:${C.textSubtle}; }
.cc-pied{ font-size:11.5px; color:${C.textSubtle}; margin-top:${S.md}px; }
.cc-spin{ animation:ccSpin 1s linear infinite; }
@keyframes ccSpin{ to{ transform:rotate(360deg); } }
`;