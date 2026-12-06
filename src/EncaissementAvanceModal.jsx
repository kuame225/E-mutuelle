import React, { useMemo, useState } from "react";
import { X, Loader2, CheckCircle2, CalendarPlus, Search } from "lucide-react";
import { supabase } from "./supabaseClient";
import { C, R, S, SHADOW, PALETTE } from "./theme";

const MODES = [
  { id: "cash",         label: "Espèces" },
  { id: "orange_money", label: "Orange Money" },
  { id: "mtn_money",    label: "MTN Money" },
  { id: "moov_money",   label: "Moov Money" },
  { id: "wave",         label: "Wave" },
  { id: "virement",     label: "Virement" },
];

const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

/**
 * Encaisser d'avance : le Bureau enregistre en une fois ce qu'un membre
 * paie au guichet — ses impayés éventuels, puis les mois à venir jusqu'à
 * décembre de l'année en cours. Même règle et même fonction serveur que
 * le paiement anticipé déclaré par un membre (enregistrer_paiement_anticipe) :
 * les mois payés d'avance restent réglés, même si la cotisation augmente.
 */
export default function EncaissementAvanceModal({ membres, cotisations, montantMensuel, organisationId, onClose, onDone }) {
  const maintenant = new Date();
  const anneeCourante = maintenant.getFullYear();
  const moisCourant = maintenant.getMonth(); // 0-11

  const [membreId, setMembreId] = useState("");
  const [recherche, setRecherche] = useState("");
  const [jusqua, setJusqua] = useState(cle(anneeCourante, 11));
  const [mode, setMode] = useState("cash");
  const [reference, setReference] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [resultat, setResultat] = useState(null);

  const listeMembres = useMemo(() => Object.values(membres)
    .filter((m) => m.actif !== false && !m.sortie_le)
    .filter((m) => m.nom.toLowerCase().includes(recherche.toLowerCase().trim()))
    .sort((a, b) => a.nom.localeCompare(b.nom)), [membres, recherche]);

  const moisPossibles = [];
  for (let m = moisCourant; m <= 11; m++) moisPossibles.push(cle(anneeCourante, m));

  // Ce que le membre va régler, mois par mois
  const calcul = useMemo(() => {
    if (!membreId) return null;
    const siennes = cotisations.filter((c) => c.membre_id === membreId && c.type !== "exceptionnelle");
    const existantes = new Set(siennes.map((c) => c.periode));

    const impayes = siennes
      .filter((c) => c.statut !== "paye" && c.statut !== "exempte")
      .filter((c) => (c.montant_du || 0) - (c.montant_paye || 0) > 0)
      .filter((c) => c.periode <= jusqua)
      .sort((a, b) => a.periode.localeCompare(b.periode));

    const nouveaux = moisPossibles.filter((p) => p <= jusqua && !existantes.has(p));

    const lignes = [
      ...impayes.map((c) => ({ periode: c.periode, montant: c.montant_du - c.montant_paye, nouveau: false })),
      ...nouveaux.map((p) => ({ periode: p, montant: montantMensuel, nouveau: true })),
    ].sort((a, b) => a.periode.localeCompare(b.periode));

    return {
      ids: impayes.map((c) => c.id),
      lignes,
      total: lignes.reduce((s, l) => s + l.montant, 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membreId, jusqua, cotisations, montantMensuel]);

  async function confirmer() {
    if (!calcul || calcul.total <= 0) return;
    setEnvoi(true);
    setErreur("");
    const { data, error } = await supabase.rpc("enregistrer_paiement_anticipe", {
      p_membre_id: membreId,
      p_cotisation_ids: calcul.ids,
      p_jusqua: jusqua,
      p_montant_total: calcul.total,
      p_mode: mode,
      p_reference: reference.trim() || null,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    if (data?.reste_non_reparti > 0) {
      setErreur(`${montant(data.reste_non_reparti)} FCFA n'ont pu être affectés à aucune échéance. Vérifiez la fiche du membre.`);
      return;
    }
    setResultat({ nom: membres[membreId]?.nom, total: calcul.total, jusqua, mois: calcul.lignes.length });
  }

  return (
    <div className="ea-fond" onClick={() => !envoi && onClose()}>
      <style>{CSS}</style>
      <div className="ea-modal" onClick={(e) => e.stopPropagation()}>
        <button className="ea-fermer" onClick={onClose} disabled={envoi} aria-label="Fermer"><X size={18} /></button>

        {resultat ? (
          <div className="ea-succes">
            <CheckCircle2 size={34} color={C.success} />
            <h3>Paiement enregistré</h3>
            <p>
              {resultat.nom} : {montant(resultat.total)} FCFA pour {resultat.mois} mois,
              jusqu'à {libelle(resultat.jusqua)} inclus. Son statut est à jour.
            </p>
            <button className="ea-btn" onClick={() => { onDone(); onClose(); }}>Fermer</button>
          </div>
        ) : (
          <>
            <h3 className="ea-titre"><CalendarPlus size={19} /> Encaisser d'avance</h3>
            <p className="ea-sous">
              Pour un membre qui règle au guichet plusieurs mois à la fois, jusqu'à
              décembre {anneeCourante}. Ses impayés passent en premier.
            </p>

            <label className="ea-label">Membre</label>
            <div className="ea-recherche">
              <Search size={15} />
              <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un nom…" />
            </div>
            <select className="ea-champ" size={Math.min(6, Math.max(3, listeMembres.length))}
              value={membreId} onChange={(e) => setMembreId(e.target.value)}>
              {listeMembres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>

            <div className="ea-duo">
              <div>
                <label className="ea-label">Jusqu'à (inclus)</label>
                <select className="ea-champ" value={jusqua} onChange={(e) => setJusqua(e.target.value)}>
                  {moisPossibles.map((p) => <option key={p} value={p}>{libelle(p)}</option>)}
                </select>
              </div>
              <div>
                <label className="ea-label">Mode</label>
                <select className="ea-champ" value={mode} onChange={(e) => setMode(e.target.value)}>
                  {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>
            </div>

            {mode !== "cash" && (
              <>
                <label className="ea-label">Référence de la transaction <span className="ea-opt">— facultative</span></label>
                <input className="ea-champ" value={reference} onChange={(e) => setReference(e.target.value)} />
              </>
            )}

            {calcul && (
              calcul.lignes.length === 0 ? (
                <div className="ea-vide">Ce membre a déjà réglé tous les mois jusqu'à {libelle(jusqua)}.</div>
              ) : (
                <div className="ea-detail">
                  {calcul.lignes.map((l) => (
                    <div key={l.periode} className="ea-ligne">
                      <span>{libelle(l.periode)}{!l.nouveau && l.periode < cle(anneeCourante, moisCourant) ? " (impayé)" : ""}</span>
                      <strong>{montant(l.montant)} F</strong>
                    </div>
                  ))}
                  <div className="ea-total">
                    <span>Total à encaisser</span>
                    <strong>{montant(calcul.total)} FCFA</strong>
                  </div>
                </div>
              )
            )}

            {erreur && <div className="ea-erreur">{erreur}</div>}

            <div className="ea-actions">
              <button className="ea-btn-ghost" onClick={onClose} disabled={envoi}>Annuler</button>
              <button className="ea-btn" onClick={confirmer}
                disabled={envoi || !calcul || calcul.total <= 0}>
                {envoi
                  ? <><Loader2 size={16} className="ea-spin" /> Enregistrement…</>
                  : calcul && calcul.total > 0 ? `Encaisser ${montant(calcul.total)} FCFA` : "Encaisser"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function cle(annee, mois0) {
  return `${annee}-${String(mois0 + 1).padStart(2, "0")}`;
}

function libelle(p) {
  const [a, m] = String(p).split("-");
  return MOIS[parseInt(m, 10) - 1] ? `${MOIS[parseInt(m, 10) - 1]} ${a}` : p;
}

function montant(v) {
  return Math.round(v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const CSS = `
.ea-fond{
  position:fixed; inset:0; z-index:190; background:rgba(10,20,40,.5);
  display:flex; align-items:center; justify-content:center; padding:${S.lg}px;
}
.ea-modal{
  position:relative; width:100%; max-width:460px; max-height:92vh; overflow-y:auto;
  background:${C.surface}; border-radius:${R.xxl}px; padding:${S.xl}px; box-shadow:${SHADOW.lg};
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text};
}
.ea-fermer{ position:absolute; top:14px; right:14px; background:none; border:none; cursor:pointer; color:${C.textSubtle}; display:flex; }
.ea-titre{ display:flex; align-items:center; gap:8px; font-size:19px; font-weight:700; margin:0 0 6px; color:${C.text}; }
.ea-titre svg{ color:${C.primary}; }
.ea-sous{ font-size:13.5px; color:${C.textSubtle}; margin:0 0 ${S.md}px; line-height:1.55; }
.ea-label{ display:block; font-size:13px; font-weight:600; color:${C.textMuted}; margin:${S.md}px 0 6px; }
.ea-opt{ font-weight:400; color:${C.textSubtle}; }
.ea-champ{
  width:100%; box-sizing:border-box; padding:10px 12px;
  border:1.5px solid ${C.border}; border-radius:${R.md}px;
  background:${C.surface}; font-family:inherit; font-size:14.5px; color:${C.text}; outline:none;
}
.ea-champ:focus{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }
.ea-recherche{
  display:flex; align-items:center; gap:8px; margin-bottom:6px;
  border:1.5px solid ${C.border}; border-radius:${R.md}px; padding:0 12px; color:${C.textSubtle};
}
.ea-recherche input{ flex:1; border:none; outline:none; padding:10px 0; font-family:inherit; font-size:14px; background:none; color:${C.text}; }
.ea-duo{ display:grid; grid-template-columns:1fr 1fr; gap:${S.md}px; }
.ea-detail{ margin-top:${S.lg}px; background:${C.bg}; border-radius:${R.lg}px; padding:${S.md}px ${S.lg}px; }
.ea-ligne{ display:flex; justify-content:space-between; font-size:13.5px; padding:5px 0; border-bottom:1px solid ${C.border}; }
.ea-ligne strong{ font-family:'JetBrains Mono',monospace; font-size:13px; }
.ea-total{ display:flex; justify-content:space-between; padding-top:${S.sm}px; font-size:14.5px; font-weight:700; color:${C.primary}; }
.ea-vide{ margin-top:${S.lg}px; background:#DCFCE7; color:${C.success}; border-radius:${R.md}px; padding:11px 14px; font-size:13.5px; }
.ea-erreur{ margin-top:${S.md}px; background:#FEE2E2; color:${C.danger}; border-radius:${R.md}px; padding:11px 14px; font-size:13.5px; line-height:1.5; }
.ea-actions{ display:flex; gap:${S.md}px; margin-top:${S.lg}px; }
.ea-btn, .ea-btn-ghost{
  display:flex; align-items:center; justify-content:center; gap:8px;
  border-radius:${R.md}px; padding:12px 16px; cursor:pointer;
  font-family:inherit; font-size:14px; font-weight:600;
}
.ea-btn{ flex:2; background:${C.primary}; color:#fff; border:none; }
.ea-btn:hover:not(:disabled){ background:${C.primaryDark}; }
.ea-btn:disabled{ opacity:.55; cursor:not-allowed; }
.ea-btn-ghost{ flex:1; background:${C.surface}; color:${C.textMuted}; border:1.5px solid ${C.border}; }
.ea-succes{ display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px; padding:${S.md}px 0; }
.ea-succes h3{ margin:6px 0 0; font-size:18px; }
.ea-succes p{ margin:0 0 ${S.md}px; font-size:14px; color:${C.textMuted}; line-height:1.55; }
.ea-succes .ea-btn{ flex:none; width:100%; }
.ea-spin{ animation:eaSpin 1s linear infinite; }
@keyframes eaSpin{ to{ transform:rotate(360deg); } }
`;