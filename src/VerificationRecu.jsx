import React, { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, ShieldX, Loader2, Search, ArrowRight } from "lucide-react";
import { supabase } from "./supabaseClient";
import { C } from "./theme";
import { LiserePagne } from "./pagne";

/**
 * Vérification publique d'un reçu de paiement.
 *
 * Ouverte par le QR code imprimé sur chaque reçu (?recu=CODE), ou par la
 * saisie du code à la main. Aucune connexion n'est demandée : la base ne
 * renvoie que le strict nécessaire (numéro, montant, date, objet,
 * organisation) et le nom du membre est masqué (NOM + initiales).
 *
 * Trois réponses possibles :
 *  - reçu authentique (paiement toujours enregistré) ;
 *  - reçu annulé (le paiement a été supprimé ou n'est plus confirmé) ;
 *  - reçu introuvable (code erroné ou document falsifié).
 */
export default function VerificationRecu({ jeton: jetonInitial = "" }) {
  const [saisie, setSaisie] = useState(formater(jetonInitial));
  const [etat, setEtat] = useState(jetonInitial ? "verification" : "saisie");
  const [recu, setRecu] = useState(null);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (jetonInitial) verifier(jetonInitial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verifier(code) {
    const brut = nettoyer(code);
    setErreur("");
    if (brut.length !== 20) {
      setEtat("saisie");
      setErreur("Le code comporte 20 caractères (4 groupes de 5).");
      return;
    }
    setEtat("verification");
    try {
      window.history.replaceState(null, "", "?recu=" + brut);
    } catch { /* sans incidence */ }

    const { data, error } = await supabase.rpc("verifier_recu", { p_jeton: brut });
    if (error) {
      setEtat("saisie");
      setErreur("Vérification impossible pour le moment. Vérifiez votre connexion et réessayez.");
      return;
    }
    const r = Array.isArray(data) ? data[0] : data;
    setRecu(r || null);
    setEtat(!r ? "introuvable" : r.statut === "annule" ? "annule" : "authentique");
  }

  function recommencer() {
    setRecu(null);
    setSaisie("");
    setErreur("");
    setEtat("saisie");
    try { window.history.replaceState(null, "", "?recu="); } catch { /* sans incidence */ }
  }

  return (
    <div className="vr-shell">
      <style>{CSS}</style>
      <div className="vr-carte">
        <LiserePagne hauteur={14} />
        <div className="vr-corps">
          <div className="vr-marque">Babamoo · Vérification de reçu</div>

          {etat === "verification" && (
            <div className="vr-centre">
              <Loader2 size={30} className="vr-spin" color={C.primary} />
              <p className="vr-sous">Vérification en cours…</p>
            </div>
          )}

          {etat === "saisie" && (
            <form
              onSubmit={(e) => { e.preventDefault(); verifier(saisie); }}
              className="vr-formulaire"
            >
              <div className="vr-icone vr-icone-neutre"><Search size={26} /></div>
              <h1 className="vr-titre">Vérifier un reçu</h1>
              <p className="vr-sous">
                Saisissez le code de vérification imprimé en bas du reçu, à côté du QR code.
              </p>
              <input
                className="vr-input"
                value={saisie}
                onChange={(e) => setSaisie(formater(e.target.value))}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
                maxLength={23}
              />
              {erreur && <div className="vr-erreur">{erreur}</div>}
              <button className="vr-bouton" type="submit">
                Vérifier <ArrowRight size={16} />
              </button>
            </form>
          )}

          {etat === "authentique" && recu && (
            <Resultat
              icone={<ShieldCheck size={28} />}
              classe="vr-ok"
              titre="Reçu authentique"
              texte={`Ce reçu a bien été émis par ${recu.organisation} et le paiement est toujours enregistré.`}
              recu={recu}
              onAutre={recommencer}
            />
          )}

          {etat === "annule" && recu && (
            <Resultat
              icone={<ShieldAlert size={28} />}
              classe="vr-annule"
              titre="Reçu annulé"
              texte={`Ce reçu a été émis par ${recu.organisation}, mais le paiement correspondant a été annulé`
                + (recu.annule_le ? ` le ${dateLongue(recu.annule_le)}` : "")
                + `. Il ne fait plus foi.`}
              recu={recu}
              onAutre={recommencer}
            />
          )}

          {etat === "introuvable" && (
            <div className="vr-centre">
              <div className="vr-icone vr-ko"><ShieldX size={28} /></div>
              <h1 className="vr-titre">Reçu introuvable</h1>
              <p className="vr-sous">
                Aucun reçu ne correspond à ce code. Vérifiez la saisie ; si le code est
                correct, ce document n'a pas été émis par Babamoo.
              </p>
              <button className="vr-bouton vr-bouton-clair" onClick={recommencer}>
                Saisir un autre code
              </button>
            </div>
          )}

          <a className="vr-lien" href="/">Ouvrir Babamoo</a>
        </div>
      </div>
    </div>
  );
}

function Resultat({ icone, classe, titre, texte, recu, onAutre }) {
  const lignes = [
    ["Reçu n°", recu.numero],
    ["Organisation", recu.organisation],
    ["Membre", recu.membre || "—"],
    ["Objet", libelle(recu)],
    ["Montant", formaterMontant(recu.montant) + " FCFA"],
    ["Payé le", dateLongue(recu.date_paiement)],
  ];
  return (
    <div>
      <div className="vr-centre">
        <div className={`vr-icone ${classe}`}>{icone}</div>
        <h1 className="vr-titre">{titre}</h1>
        <p className="vr-sous">{texte}</p>
      </div>
      <dl className="vr-details">
        {lignes.map(([l, v]) => (
          <div key={l} className="vr-ligne">
            <dt>{l}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <button className="vr-bouton vr-bouton-clair" onClick={onAutre}>
        Vérifier un autre reçu
      </button>
    </div>
  );
}

/* ---------------- Utilitaires ---------------- */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];

function nettoyer(t) {
  return String(t || "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 20);
}

function formater(t) {
  return nettoyer(t).replace(/(.{5})(?=.)/g, "$1-");
}

function libelle(r) {
  const m = /^(\d{4})-(\d{2})$/.exec(r.periode || "");
  if (m && r.libelle && r.libelle.startsWith("Cotisation ")) {
    const mois = MOIS[parseInt(m[2], 10) - 1];
    if (mois) return `Cotisation de ${mois} ${m[1]}`;
  }
  return r.libelle || "—";
}

function dateLongue(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : `${x.getDate()} ${MOIS[x.getMonth()]} ${x.getFullYear()}`;
}

function formaterMontant(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const CSS = `
.vr-shell {
  min-height: 100vh; min-height: 100dvh; background: ${C.bg};
  display: flex; align-items: center; justify-content: center;
  padding: 20px 16px; box-sizing: border-box;
  font-family: 'Inter', system-ui, sans-serif; color: ${C.text};
}
.vr-carte {
  width: 100%; max-width: 440px; background: ${C.surface};
  border: 1px solid ${C.border}; border-radius: 20px; overflow: hidden;
  box-shadow: 0 10px 30px rgba(13, 27, 76, .08);
}
.vr-corps { padding: 22px 22px 18px; }
.vr-marque {
  font-size: 11.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase;
  color: ${C.textSubtle}; text-align: center; margin-bottom: 18px;
}
.vr-centre { text-align: center; }
.vr-formulaire { text-align: center; }
.vr-icone {
  width: 56px; height: 56px; border-radius: 16px; margin: 0 auto 12px;
  display: flex; align-items: center; justify-content: center;
}
.vr-icone-neutre { background: ${C.primarySoft}; color: ${C.primary}; }
.vr-ok     { background: ${C.successSoft}; color: ${C.success}; }
.vr-annule { background: ${C.warningSoft}; color: ${C.warning}; }
.vr-ko     { background: ${C.dangerSoft};  color: ${C.danger}; }
.vr-titre { font-size: 20px; font-weight: 700; letter-spacing: -.02em; margin: 0 0 6px; }
.vr-sous { font-size: 13.5px; line-height: 1.55; color: ${C.textMuted}; margin: 0 0 16px; }
.vr-input {
  width: 100%; box-sizing: border-box; padding: 13px 14px; border-radius: 12px;
  border: 1.5px solid ${C.border}; font-size: 16px; text-align: center;
  font-family: 'Courier New', ui-monospace, monospace; font-weight: 700; letter-spacing: .04em;
  outline: none; background: ${C.surface}; color: ${C.text};
}
.vr-input:focus { border-color: ${C.primary}; }
.vr-erreur {
  margin-top: 10px; background: ${C.dangerSoft}; color: ${C.danger};
  border-radius: 10px; padding: 9px 12px; font-size: 12.5px;
}
.vr-bouton {
  margin-top: 14px; width: 100%; padding: 13px; border-radius: 12px; border: none;
  background: ${C.primary}; color: #fff; font-weight: 600; font-size: 14.5px;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  cursor: pointer; font-family: inherit;
}
.vr-bouton-clair { background: ${C.primarySoft}; color: ${C.primary}; }
.vr-details {
  margin: 4px 0 0; padding: 4px 14px; border: 1px solid ${C.border};
  border-radius: 14px; background: ${C.bg};
}
.vr-ligne {
  display: flex; justify-content: space-between; gap: 12px; padding: 9px 0;
  border-bottom: 1px solid ${C.border}; font-size: 13.5px;
}
.vr-ligne:last-child { border-bottom: none; }
.vr-ligne dt { color: ${C.textSubtle}; flex-shrink: 0; }
.vr-ligne dd { margin: 0; font-weight: 600; text-align: right; }
.vr-lien {
  display: block; text-align: center; margin-top: 16px; font-size: 13px;
  color: ${C.primary}; font-weight: 600; text-decoration: none;
}
.vr-spin { animation: vr-tourne 0.9s linear infinite; }
@keyframes vr-tourne { to { transform: rotate(360deg); } }
`;