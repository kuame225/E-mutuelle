import React, { useEffect, useState } from "react";
import { X, Smartphone, Banknote, Check, Loader2, Download, Receipt, Lock } from "lucide-react";
import { supabase } from "./supabaseClient";
import { genererRecu } from "./RecuPaiement";
import { C, R, S, SHADOW, PALETTE } from "./theme";
import { useParametrage } from "./useParametrage";
import { LiserePagne } from "./pagne";
import { chargerBaremeCommission, calculerCommission, modeAvecCommission } from "./commission";

const MODES = [
  { id: "cash", label: "Espèces", icon: Banknote, desc: "Remis au trésorier" },
  { id: "orange_money", label: "Orange Money", icon: Smartphone, desc: "Mobile Money" },
  { id: "mtn_money", label: "MTN Money", icon: Smartphone, desc: "Mobile Money" },
  { id: "moov_money", label: "Moov Money", icon: Smartphone, desc: "Mobile Money" },
  { id: "wave", label: "Wave", icon: Smartphone, desc: "Mobile Money" },
];

/**
 * Enregistrement d'un paiement par le Bureau.
 *
 * Après confirmation, l'écran de succès (bande de pagne, coche animée)
 * rappelle le paiement et son numéro de reçu officiel ; le reçu PDF porte
 * le vrai paiement (numéro, QR code de vérification).
 */
export default function PaiementModal({ cotisation, membre, onClose, onSuccess, modeInitial, declarationId }) {
  const { params } = useParametrage();
  const resteAPayer = cotisation.montant_du - cotisation.montant_paye;
  const [mode, setMode] = useState(
    MODES.some((m) => m.id === modeInitial) ? modeInitial : "cash"
  );

  // Paiement déclaré par le membre en Mobile Money : le mode est verrouillé.
  // Le Bureau peut le corriger (le membre s'est trompé), mais avec un motif,
  // inscrit au journal (controle_modes_paiement.sql) et signalé au membre.
  // Sans motif, le serveur compte de toute façon les frais Babamoo.
  const modeVerrouille = !!declarationId && modeAvecCommission(modeInitial)
    && MODES.some((m) => m.id === modeInitial);
  const [correction, setCorrection] = useState(false);
  const [motif, setMotif] = useState("");
  const modeChange = modeVerrouille && mode !== modeInitial;
  const motifValide = !modeChange || motif.trim().length >= 10;

  // Commission Babamoo sur les paiements Mobile Money (jamais en espèces) :
  // elle s'enregistre toute seule, il s'agit ici d'informer le trésorier.
  const [bareme, setBareme] = useState(null);
  useEffect(() => {
    chargerBaremeCommission(cotisation.organisation_id).then(setBareme);
  }, [cotisation.organisation_id]);
  const [montant, setMontant] = useState(resteAPayer);
  const [fractionne, setFractionne] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [paiementInfo, setPaiementInfo] = useState(null);
  const [numeroRecu, setNumeroRecu] = useState(null);
  const [recuEnCours, setRecuEnCours] = useState(false);

  const objet = cotisation.type === "exceptionnelle"
    ? (cotisation.motif || "Cotisation exceptionnelle")
    : formatPeriode(cotisation.periode);
  const montantValide = montant > 0 && montant <= resteAPayer;
  const commission = bareme?.active && modeAvecCommission(mode) ? calculerCommission(montant, bareme) : 0;
  const progression = cotisation.montant_du
    ? Math.min((cotisation.montant_paye / cotisation.montant_du) * 100, 100) : 0;
  const modeChoisi = MODES.find((m) => m.id === mode);

  async function handlePayer() {
    if (!montantValide || !motifValide || loading) return;
    setLoading(true);
    setError("");

    // La justification est enregistrée avant le paiement : c'est elle que
    // le serveur consulte à la confirmation de la déclaration.
    if (modeChange) {
      const { error: errJust } = await supabase.rpc("justifier_changement_mode", {
        p_declaration: declarationId, p_mode: mode, p_motif: motif.trim(),
      });
      if (errJust) {
        setLoading(false);
        setError(errJust.message);
        return;
      }
    }

    const { data: retour, error } = await supabase.rpc("enregistrer_paiement", {
      p_cotisation_id: cotisation.id,
      p_montant: montant,
      p_mode: mode,
      p_reference: null,
    });

    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }

    // Le reçu doit porter le VRAI paiement (numéro officiel, QR code de
    // vérification) : on relit la ligne qui vient d'être enregistrée.
    const paiementReel = await relirePaiement(retour);

    setLoading(false);
    setPaiementInfo(paiementReel || {
      // Secours (lecture impossible) : le reçu retrouvera le paiement
      // par la cotisation et le montant.
      id: null,
      montant,
      mode_paiement: mode,
      reference_transaction: null,
      created_at: new Date().toISOString(),
    });
    setDone(true);

    // Numéro officiel attribué par le registre (simple lecture : ne
    // compte pas comme une impression).
    if (paiementReel) {
      const { data } = await supabase.from("recus").select("numero")
        .eq("paiement_id", paiementReel.id).maybeSingle();
      if (data) setNumeroRecu(data.numero);
    }
  }

  async function relirePaiement(retour) {
    try {
      // enregistrer_paiement renvoie parfois l'identifiant créé
      const idRetour = typeof retour === "string"
        ? retour
        : (retour && (retour.id || retour.paiement_id)) || null;

      let requete = supabase.from("paiements").select("*");
      requete = idRetour
        ? requete.eq("id", idRetour)
        : requete.eq("cotisation_id", cotisation.id).eq("montant", montant)
            .order("created_at", { ascending: false }).limit(1);

      const { data, error } = await requete.maybeSingle();
      return error ? null : data;
    } catch {
      return null;
    }
  }

  async function handleRecu() {
    if (!paiementInfo || recuEnCours) return;
    setRecuEnCours(true);
    setError("");
    try {
      await genererRecu({
        membre,
        cotisation: {
          ...cotisation,
          montant_paye: cotisation.montant_paye + montant,
        },
        paiement: paiementInfo,
        params,
      });
    } catch {
      setError("Impossible de générer le reçu pour le moment.");
    }
    setRecuEnCours(false);
  }

  function fermer() {
    if (loading) return;
    if (done && onSuccess) onSuccess();
    onClose();
  }

  return (
    <div className="pm-fond" onClick={fermer}>
      <style>{CSS}</style>
      <div className="pm-fenetre" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <LiserePagne hauteur={done ? 22 : 10} />

        {done ? (
          /* ---------------- Confirmation ---------------- */
          <div className="pm-corps pm-succes">
            <div className="pm-coche">
              <span className="pm-coche-onde" />
              <span className="pm-coche-rond"><Check size={30} strokeWidth={3} /></span>
            </div>
            <div className="pm-succes-titre">Paiement enregistré</div>
            <div className="pm-succes-montant">{fcfa(montant)} <em>FCFA</em></div>
            <div className="pm-succes-sous">Le statut du membre a été mis à jour automatiquement.</div>

            <dl className="pm-recap">
              <div><dt>Membre</dt><dd>{membre.nom}</dd></div>
              <div><dt>Objet</dt><dd>{objet}</dd></div>
              <div><dt>Mode</dt><dd>{modeChoisi ? modeChoisi.label : mode}</dd></div>
              <div>
                <dt>Reçu</dt>
                <dd className="pm-recap-recu">
                  {numeroRecu ? <><Receipt size={14} /> N° {numeroRecu}</> : "—"}
                </dd>
              </div>
            </dl>

            {error && <div className="pm-erreur">{error}</div>}

            <button className="pm-bouton" onClick={handleRecu} disabled={recuEnCours}>
              {recuEnCours
                ? <><Loader2 size={17} className="pm-spin" /> Préparation du reçu…</>
                : <><Download size={17} /> Télécharger le reçu PDF</>}
            </button>
            <button className="pm-bouton pm-bouton-clair" onClick={fermer}>Fermer</button>
          </div>
        ) : (
          /* ---------------- Formulaire ---------------- */
          <div className="pm-corps">
            <div className="pm-tete">
              <div style={{ minWidth: 0 }}>
                <div className="pm-titre">Enregistrer un paiement</div>
                <div className="pm-sous">{membre.nom} · {objet}</div>
              </div>
              <button className="pm-fermer" onClick={fermer} aria-label="Fermer"><X size={19} /></button>
            </div>

            {/* Résumé de la cotisation */}
            <div className="pm-resume">
              <div className="pm-resume-chiffres">
                <div><span>Montant dû</span><strong>{fcfa(cotisation.montant_du)}</strong></div>
                <div><span>Déjà payé</span><strong>{fcfa(cotisation.montant_paye)}</strong></div>
                <div className="is-reste"><span>Reste à payer</span><strong>{fcfa(resteAPayer)}</strong></div>
              </div>
              <div className="pm-barre"><div style={{ width: `${progression}%` }} /></div>
            </div>

            {/* Paiement fractionné */}
            {params.max_fractions > 1 && (
              <label className={`pm-option ${fractionne ? "is-actif" : ""}`}>
                <input
                  type="checkbox"
                  checked={fractionne}
                  onChange={(e) => {
                    setFractionne(e.target.checked);
                    setMontant(e.target.checked
                      ? Math.floor(resteAPayer / params.max_fractions)
                      : resteAPayer);
                  }}
                />
                <span className="pm-interrupteur" aria-hidden="true"><span /></span>
                <span>
                  <strong>Paiement fractionné</strong>
                  <small>
                    {params.max_fractions} versements de {fcfa(Math.floor(resteAPayer / params.max_fractions))} FCFA
                  </small>
                </span>
              </label>
            )}

            {fractionne && (
              <div className="pm-champ">
                <label htmlFor="pm-montant">Montant de ce versement</label>
                <div className="pm-saisie">
                  <input
                    id="pm-montant"
                    type="number"
                    inputMode="numeric"
                    value={montant}
                    onChange={(e) => setMontant(parseInt(e.target.value, 10) || 0)}
                    min={100}
                    max={resteAPayer}
                  />
                  <span>FCFA</span>
                </div>
                {!montantValide && (
                  <div className="pm-aide">Entre 1 et {fcfa(resteAPayer)} FCFA.</div>
                )}
              </div>
            )}

            {/* Mode de paiement */}
            <div className="pm-etiquette">Mode de paiement</div>
            {modeVerrouille && !correction ? (
              <div className="pm-verrou">
                <div className="pm-mode is-actif is-large pm-mode-fixe">
                  <span className="pm-mode-icone"><Smartphone size={17} /></span>
                  <span className="pm-mode-texte">
                    <strong>{MODES.find((m) => m.id === modeInitial).label}</strong>
                    <small>Mode déclaré par le membre</small>
                  </span>
                  <Lock size={15} className="pm-mode-coche" />
                </div>
                <button type="button" className="pm-lien" onClick={() => setCorrection(true)}>
                  Le membre a payé autrement ?
                </button>
              </div>
            ) : (
            <div className="pm-modes">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`pm-mode ${mode === m.id ? "is-actif" : ""} ${m.id === "cash" ? "is-large" : ""}`}
                  onClick={() => setMode(m.id)}
                  aria-pressed={mode === m.id}
                >
                  <span className="pm-mode-icone"><m.icon size={17} /></span>
                  <span className="pm-mode-texte">
                    <strong>{m.label}</strong>
                    <small>{m.desc}</small>
                  </span>
                  {mode === m.id && <Check size={15} className="pm-mode-coche" />}
                </button>
              ))}
            </div>
            )}

            {modeChange && (
              <div className="pm-champ pm-correction">
                <label htmlFor="pm-motif">
                  Motif de la correction ({MODES.find((m) => m.id === modeInitial).label} → {modeChoisi?.label})
                </label>
                <textarea
                  id="pm-motif"
                  rows={2}
                  value={motif}
                  onChange={(e) => setMotif(e.target.value)}
                  placeholder="Ex. : le membre a finalement remis l'argent en main propre au trésorier"
                />
                <small>
                  Le membre sera prévenu de la correction, et elle reste visible dans le journal.
                </small>
              </div>
            )}

            {commission > 0 && montantValide && (
              <div className="pm-commission">
                {bareme.a_charge_org ? (
                  <>Frais de service Babamoo : <strong>{fcfa(commission)} F</strong>, pris en charge par l'organisation
                  et ajoutés au relevé du mois.</>
                ) : (
                  <>Le membre a dû envoyer <strong>{fcfa(montant + commission)} F</strong>, dont{" "}
                  <strong>{fcfa(commission)} F</strong> de frais de service Babamoo, mis de côté
                  pour le relevé du mois (hors caisse).</>
                )}
              </div>
            )}

            {error && <div className="pm-erreur">{error}</div>}

            <button className="pm-bouton" disabled={loading || !montantValide || !motifValide} onClick={handlePayer}>
              {loading
                ? <><Loader2 size={17} className="pm-spin" /> Enregistrement…</>
                : <>Confirmer — {fcfa(montant)} FCFA</>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Utilitaires ---------------- */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];

function formatPeriode(p) {
  const m = /^(\d{4})-(\d{2})$/.exec(p || "");
  if (!m) return p || "";
  const mois = MOIS[parseInt(m[2], 10) - 1];
  return mois ? `${mois.charAt(0).toUpperCase() + mois.slice(1)} ${m[1]}` : p;
}

function fcfa(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/* ---------------- Styles ---------------- */

const CSS = `
.pm-fond{
  position:fixed; inset:0; z-index:100; padding:${S.lg}px;
  display:flex; align-items:center; justify-content:center;
  background:rgba(13,27,76,.42); backdrop-filter:blur(3px); -webkit-backdrop-filter:blur(3px);
  animation:pm-fondu .18s ease-out;
}
.pm-fenetre{
  width:100%; max-width:460px; max-height:calc(100dvh - 32px); overflow:auto;
  background:${C.surface}; border-radius:${R.xxl}px; box-shadow:${SHADOW.lg};
  font-family:'Inter', system-ui, sans-serif; color:${C.text};
  animation:pm-monte .26s cubic-bezier(.2,.8,.2,1);
}
.pm-fenetre > div:first-child{ border-radius:${R.xxl}px ${R.xxl}px 0 0; }
.pm-corps{ padding:${S.xl}px; }
@media (max-width:480px){
  .pm-fond{ padding:0; align-items:flex-end; }
  .pm-fenetre{ max-width:none; border-radius:${R.xxl}px ${R.xxl}px 0 0; max-height:94dvh; }
  .pm-corps{ padding:${S.lg}px ${S.lg}px calc(${S.lg}px + env(safe-area-inset-bottom)); }
}

/* En-tête */
.pm-tete{ display:flex; align-items:flex-start; justify-content:space-between; gap:${S.md}px; margin-bottom:${S.lg}px; }
.pm-titre{ font-size:18px; font-weight:700; letter-spacing:-.02em; }
.pm-sous{ font-size:13px; color:${C.textSubtle}; margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pm-fermer{
  width:36px; height:36px; flex-shrink:0; border-radius:50%; border:none; cursor:pointer;
  background:${C.bg}; color:${C.textMuted}; display:flex; align-items:center; justify-content:center;
}
.pm-fermer:hover{ background:${C.border}; }

/* Résumé */
.pm-resume{
  background:${C.bg}; border-radius:${R.lg}px; padding:${S.md}px ${S.lg}px ${S.lg}px; margin-bottom:${S.lg}px;
}
.pm-resume-chiffres{ display:grid; grid-template-columns:repeat(3,1fr); gap:${S.sm}px; }
.pm-resume-chiffres span{ display:block; font-size:11.5px; color:${C.textSubtle}; }
.pm-resume-chiffres strong{ display:block; font-size:15px; font-weight:700; margin-top:2px; letter-spacing:-.01em; }
.pm-resume-chiffres .is-reste strong{ color:${C.primary}; }
.pm-barre{ height:6px; border-radius:99px; background:${C.border}; overflow:hidden; margin-top:${S.md}px; }
.pm-barre div{ height:100%; border-radius:99px; background:linear-gradient(90deg, ${C.primary}, ${C.primaryLight}); }

/* Option fractionnée */
.pm-option{
  display:flex; align-items:center; gap:${S.md}px; cursor:pointer;
  border:1.5px solid ${C.border}; border-radius:${R.lg}px; padding:${S.md}px ${S.lg}px;
  margin-bottom:${S.md}px; transition:border-color .16s ease, background .16s ease;
}
.pm-option.is-actif{ border-color:${C.primary}; background:${PALETTE.blue50}; }
.pm-option input{ position:absolute; opacity:0; pointer-events:none; }
.pm-option strong{ display:block; font-size:14px; }
.pm-option small{ display:block; font-size:12.5px; color:${C.textSubtle}; margin-top:1px; }
.pm-interrupteur{
  width:38px; height:22px; flex-shrink:0; border-radius:99px; background:${C.border};
  position:relative; transition:background .18s ease;
}
.pm-interrupteur span{
  position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%;
  background:#fff; box-shadow:${SHADOW.sm}; transition:transform .18s ease;
}
.pm-option.is-actif .pm-interrupteur{ background:${C.primary}; }
.pm-option.is-actif .pm-interrupteur span{ transform:translateX(16px); }
.pm-option:focus-within{ box-shadow:${SHADOW.focus}; }

/* Montant */
.pm-champ{ margin-bottom:${S.md}px; }
.pm-champ label, .pm-etiquette{
  display:block; font-size:12.5px; font-weight:600; color:${C.textMuted}; margin-bottom:6px;
}
.pm-saisie{
  display:flex; align-items:center; border:1.5px solid ${C.border}; border-radius:${R.md}px;
  padding:0 ${S.lg}px; transition:border-color .15s ease, box-shadow .15s ease;
}
.pm-saisie:focus-within{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }
.pm-saisie input{
  flex:1; min-width:0; border:none; outline:none; padding:12px 0; background:transparent;
  font-family:inherit; font-size:17px; font-weight:700; color:${C.text};
}
.pm-saisie span{ font-size:13px; font-weight:600; color:${C.textSubtle}; }
.pm-aide{ font-size:12px; color:${C.danger}; margin-top:5px; }

/* Modes */
.pm-modes{ display:grid; grid-template-columns:1fr 1fr; gap:${S.sm}px; margin-bottom:${S.lg}px; }
.pm-mode{
  position:relative; display:flex; align-items:center; gap:10px; text-align:left;
  border:1.5px solid ${C.border}; background:${C.surface}; border-radius:${R.md}px;
  padding:10px 12px; cursor:pointer; font-family:inherit; color:${C.text};
  transition:border-color .16s ease, background .16s ease;
}
.pm-mode.is-large{ grid-column:1 / -1; }
.pm-mode:hover{ border-color:${PALETTE.grey300}; }
.pm-mode.is-actif{ border-color:${C.primary}; background:${PALETTE.blue50}; }
.pm-mode-icone{
  width:32px; height:32px; flex-shrink:0; border-radius:${R.sm}px;
  display:flex; align-items:center; justify-content:center;
  background:${C.bg}; color:${C.textMuted};
}
.pm-mode.is-actif .pm-mode-icone{ background:${C.primary}; color:#fff; }
.pm-mode-texte{ min-width:0; }
.pm-mode-texte strong{ display:block; font-size:13.5px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pm-mode-texte small{ display:block; font-size:11.5px; color:${C.textSubtle}; }
.pm-mode-coche{ margin-left:auto; color:${C.primary}; flex-shrink:0; }

/* Mode verrouillé (paiement déclaré par le membre) */
.pm-verrou{ margin-bottom:${S.lg}px; }
.pm-mode-fixe{ width:100%; box-sizing:border-box; cursor:default; }
.pm-lien{
  display:inline-block; margin-top:8px; border:none; background:none; padding:2px 0;
  color:${C.primary}; font-family:inherit; font-size:12.5px; font-weight:600; cursor:pointer;
  text-decoration:underline; text-underline-offset:2px;
}
.pm-correction textarea{
  width:100%; box-sizing:border-box; border:1.5px solid ${C.warning}; border-radius:${R.md}px;
  padding:10px 12px; font-family:inherit; font-size:13.5px; color:${C.text}; resize:vertical; outline:none;
}
.pm-correction textarea:focus{ box-shadow:${SHADOW.focus}; }
.pm-correction small{ display:block; font-size:11.5px; color:${C.textSubtle}; margin-top:4px; }

/* Commission */
.pm-commission{
  background:${PALETTE.blue50}; border:1px solid ${C.primarySoft}; color:${C.textMuted};
  border-radius:${R.md}px; padding:10px 12px; font-size:12.5px; line-height:1.5; margin-bottom:${S.md}px;
}
.pm-commission strong{ color:${C.text}; }

/* Messages et boutons */
.pm-erreur{
  background:${C.dangerSoft}; color:${C.danger}; border-radius:${R.md}px;
  padding:10px 12px; font-size:13px; margin-bottom:${S.md}px; text-align:left;
}
.pm-bouton{
  width:100%; display:flex; align-items:center; justify-content:center; gap:8px;
  border:none; border-radius:${R.md}px; padding:14px; cursor:pointer;
  background:${C.primary}; color:#fff; font-family:inherit; font-size:15px; font-weight:600;
  box-shadow:${SHADOW.sm}; transition:background .16s ease, opacity .16s ease;
}
.pm-bouton:hover:not(:disabled){ background:${C.primaryDark}; }
.pm-bouton:disabled{ opacity:.5; cursor:not-allowed; }
.pm-bouton-clair{ background:${C.primarySoft}; color:${C.primary}; box-shadow:none; margin-top:${S.sm}px; }
.pm-bouton-clair:hover:not(:disabled){ background:${PALETTE.blue100}; filter:brightness(.97); }

/* Confirmation */
.pm-succes{ text-align:center; padding-top:${S.xxl}px; }
.pm-coche{ position:relative; width:76px; height:76px; margin:0 auto ${S.lg}px; }
.pm-coche-rond{
  position:absolute; inset:0; border-radius:50%;
  display:flex; align-items:center; justify-content:center;
  background:${C.success}; color:#fff; box-shadow:0 8px 22px rgba(46,125,50,.35);
  animation:pm-pop .5s cubic-bezier(.2,1.4,.4,1) both;
}
.pm-coche-onde{
  position:absolute; inset:0; border-radius:50%; background:${C.success};
  animation:pm-onde 1.1s ease-out .15s both;
}
.pm-succes-titre{ font-size:19px; font-weight:700; letter-spacing:-.02em; }
.pm-succes-montant{
  font-size:30px; font-weight:800; letter-spacing:-.03em; color:${C.primary}; margin-top:4px;
}
.pm-succes-montant em{ font-style:normal; font-size:14px; font-weight:700; color:${C.textSubtle}; }
.pm-succes-sous{ font-size:13px; color:${C.textSubtle}; margin-top:4px; }
.pm-recap{
  margin:${S.lg}px 0; padding:4px ${S.lg}px; border-radius:${R.lg}px; background:${C.bg}; text-align:left;
}
.pm-recap > div{
  display:flex; justify-content:space-between; gap:${S.md}px; padding:9px 0;
  border-bottom:1px solid ${C.border}; font-size:13.5px;
}
.pm-recap > div:last-child{ border-bottom:none; }
.pm-recap dt{ color:${C.textSubtle}; flex-shrink:0; }
.pm-recap dd{ margin:0; font-weight:600; text-align:right; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pm-recap-recu{ display:flex; align-items:center; gap:5px; color:${C.primary}; }

.pm-spin{ animation:pm-tourne .9s linear infinite; }
@keyframes pm-tourne{ to{ transform:rotate(360deg); } }
@keyframes pm-fondu{ from{ opacity:0; } }
@keyframes pm-monte{ from{ opacity:0; transform:translateY(18px) scale(.98); } }
@keyframes pm-pop{ from{ transform:scale(.3); opacity:0; } }
@keyframes pm-onde{ from{ transform:scale(.9); opacity:.35; } to{ transform:scale(1.9); opacity:0; } }
@media (prefers-reduced-motion: reduce){
  .pm-fond, .pm-fenetre, .pm-coche-rond, .pm-coche-onde{ animation:none; }
  .pm-coche-onde{ display:none; }
}
`;