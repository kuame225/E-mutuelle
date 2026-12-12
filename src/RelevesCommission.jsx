import React, { useEffect, useState } from "react";
import { HandCoins, Loader2, Check, Copy, Clock, CheckCircle2, AlertCircle, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import QRCode from "qrcode";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import { C, R, S } from "./theme";
import { oublierBaremeCommission } from "./commission";
import { useRepli, PlusDeLignes, PAR_TRANCHE } from "./repli";

/**
 * Comptabilité — Frais de service Babamoo (côté Bureau).
 *
 * Les frais payés par les membres en plus de leur cotisation Mobile Money
 * (commissions_babamoo.sql) ne font pas partie de la caisse : ils sont
 * mis de côté, puis reversés à Babamoo une fois par mois, sur relevé.
 *  - montant mis de côté pour le mois en cours ;
 *  - relevés des mois écoulés : à régler, versement déclaré, réglé ;
 *  - déclaration du versement Wave (avec sa référence) ;
 *  - choix : frais payés par le membre, ou pris en charge par l'organisation.
 *
 * Ne s'affiche que si la commission est active pour l'organisation ou
 * qu'il existe déjà des relevés. Utilise les classes cp-* de ComptabilitePage.
 */
export default function RelevesCommission() {
  const { params } = useParametrage();
  const org = params.organisation_id;
  const [info, setInfo] = useState(null);
  const [numero, setNumero] = useState("");
  const [lien, setLien] = useState("");          // lien de paiement Wave de Babamoo
  const [qr, setQr] = useState(null);
  const [enCours, setEnCours] = useState({ montant: 0, nb: 0 });
  const [releves, setReleves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saisie, setSaisie] = useState(null);      // { id, reference, montant }
  const [versements, setVersements] = useState({}); // releve_id → versements
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState(null);
  const [copie, setCopie] = useState(null);       // "numero" | "montant"
  const [limite, setLimite] = useState(PAR_TRANCHE);
  const [replie, basculer] = useRepli("frais_service_babamoo");

  async function charger() {
    if (!org) return;
    const moisCourant = debutMois(new Date());
    const [iRes, pRes, cRes, rRes, vRes] = await Promise.all([
      supabase.rpc("commission_info", { p_organisation_id: org }),
      supabase.from("commission_parametres").select("*").maybeSingle(),
      supabase.from("commissions").select("montant_commission")
        .eq("organisation_id", org).eq("statut", "due").is("releve_id", null).gte("mois", moisCourant),
      supabase.from("releves_commission").select("*")
        .eq("organisation_id", org).order("mois", { ascending: false }).limit(24),
      supabase.from("versements_releve").select("*")
        .eq("organisation_id", org).order("declare_le", { ascending: true }),
    ]);
    if (iRes.error) { setInfo(null); setLoading(false); return; }   // script pas encore exécuté
    setInfo(Array.isArray(iRes.data) ? iRes.data[0] : iRes.data);
    setNumero(pRes.data?.numero_reversement || "");
    setLien(/^https:\/\/pay\.wave\.com\//.test(pRes.data?.lien_reversement || "") ? pRes.data.lien_reversement : "");
    const lignes = cRes.data || [];
    setEnCours({ montant: lignes.reduce((s, l) => s + Number(l.montant_commission || 0), 0), nb: lignes.length });
    setReleves(rRes.data || []);
    const parReleve = {};
    (vRes.error ? [] : vRes.data || []).forEach((v) => { (parReleve[v.releve_id] ||= []).push(v); });
    setVersements(parReleve);
    setLoading(false);
  }

  useEffect(() => { charger(); }, [org]); // eslint-disable-line react-hooks/exhaustive-deps

  // QR code du lien Wave : à scanner avec le téléphone quand le Bureau
  // travaille sur ordinateur.
  useEffect(() => {
    if (!lien) { setQr(null); return; }
    QRCode.toDataURL(lien, { margin: 1, width: 360, errorCorrectionLevel: "M" })
      .then(setQr).catch(() => setQr(null));
  }, [lien]);

  async function declarer() {
    const somme = parseInt(saisie?.montant, 10);
    if (!saisie?.reference?.trim() || !(somme > 0)) return;
    setEnvoi(true);
    setMessage(null);
    const { error } = await supabase.rpc("declarer_versement_releve", {
      p_releve: saisie.id, p_reference: saisie.reference, p_montant: somme,
    });
    setEnvoi(false);
    if (error) { setMessage({ type: "err", texte: error.message }); return; }
    setSaisie(null);
    setMessage({ type: "ok", texte: "Versement déclaré. Babamoo confirmera sa réception." });
    charger();
  }

  async function changerPriseEnCharge(aCharge) {
    setMessage(null);
    const { error } = await supabase.rpc("definir_prise_en_charge_commission", {
      p_organisation_id: org, p_a_charge_org: aCharge,
    });
    if (error) { setMessage({ type: "err", texte: error.message }); return; }
    oublierBaremeCommission(org);
    charger();
  }

  async function copier(quoi, texte) {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(quoi);
      setTimeout(() => setCopie(null), 1800);
    } catch { /* presse-papiers indisponible */ }
  }

  if (loading || !info || (!info.active && releves.length === 0)) return null;

  const aRegler = releves.filter((r) => r.statut === "a_regler");
  const totalARegler = aRegler.reduce((s, r) => s + reste(r), 0);

  return (
    <section className="cp-card cp-card-flush rc">
      <style>{CSS}</style>

      <header className="rc-tete">
        <span className="rc-icone"><HandCoins size={18} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3>Frais de service Babamoo</h3>
          <p>Payés par les membres en plus de leur cotisation Mobile Money. Ils ne font pas partie de la caisse.</p>
        </div>
        <button className="cp-repli" onClick={basculer} aria-expanded={!replie}>
          {replie ? <>Afficher <ChevronDown size={15} /></> : <>Réduire <ChevronUp size={15} /></>}
        </button>
      </header>

      {!replie && (<>

      <div className="rc-chiffres">
        <div>
          <span>Mis de côté ce mois-ci</span>
          <strong>{fcfa(enCours.montant)} F</strong>
          <small>{enCours.nb} paiement{enCours.nb > 1 ? "s" : ""} Mobile Money</small>
        </div>
        <div>
          <span>À reverser</span>
          <strong className={totalARegler ? "is-du" : ""}>{fcfa(totalARegler)} F</strong>
          <small>{aRegler.length ? `${aRegler.length} relevé${aRegler.length > 1 ? "s" : ""}` : "Rien en attente"}</small>
        </div>
      </div>

      {aRegler.length > 0 && lien && (
        <div className="rc-payer">
          <div className="rc-payer-texte">
            <strong>Régler {fcfa(totalARegler)} F à Babamoo par Wave</strong>
            <div className="rc-payer-montant">
              <span>Montant à saisir dans Wave : <b>{fcfa(totalARegler)} F</b></span>
              <button className="cp-btn-ghost" onClick={() => copier("montant", String(Math.round(totalARegler)))}>
                {copie === "montant" ? <Check size={15} /> : <Copy size={15} />} {copie === "montant" ? "Copié" : "Copier"}
              </button>
            </div>
            <a className="cp-btn rc-wave" href={lien} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} /> Payer avec Wave
            </a>
            <small>
              <span className="rc-sur-ordi">Sur ordinateur : scannez le QR code avec l'application Wave de votre téléphone. </span>
              Une fois le paiement fait, revenez cliquer « J'ai versé » sur le relevé et indiquez la référence Wave.
            </small>
          </div>
          {qr && <img className="rc-qr" src={qr} alt="QR code Wave de Babamoo" />}
        </div>
      )}

      {numero && (
        <div className="rc-numero">
          <span>
            {aRegler.length > 0 ? "Versement par Wave au " : "Les frais se reversent chaque mois par Wave au "}
            <strong>{numero}</strong>
          </span>
          <button className="cp-btn-ghost" onClick={() => copier("numero", numero)}>
            {copie === "numero" ? <Check size={15} /> : <Copy size={15} />} {copie === "numero" ? "Copié" : "Copier"}
          </button>
        </div>
      )}

      {message && <div className={`rc-message ${message.type === "err" ? "is-err" : ""}`}>{message.texte}</div>}

      {releves.length > 0 && (
        <ul className="rc-liste">
          {releves.slice(0, limite).map((r) => (
            <li key={r.id}>
              <div className="rc-ligne">
                <div className="rc-ligne-texte">
                  <strong>Relevé de {moisLong(r.mois)}</strong>
                  <span>
                    {r.nb_paiements} paiement{r.nb_paiements > 1 ? "s" : ""} · {fcfa(r.montant_total)} F
                    {Number(r.montant_paye) > 0 && r.statut !== "regle" && (
                      <> · reçu {fcfa(r.montant_paye)} F · <b className="rc-reste">reste {fcfa(reste(r))} F</b></>
                    )}
                  </span>
                </div>
                <Statut r={r} />
                {r.statut === "a_regler" && saisie?.id !== r.id && (
                  <button className="cp-btn" onClick={() => setSaisie({ id: r.id, reference: "", montant: String(reste(r)) })}>
                    J'ai versé
                  </button>
                )}
              </div>
              {(versements[r.id] || []).length > 0 && (
                <ul className="rc-versements">
                  {versements[r.id].map((v) => (
                    <li key={v.id}>
                      <span>{dateCourte(v.declare_le)} · {fcfa(v.montant_declare)} F envoyés · réf. {v.reference}</span>
                      <EtatVersement v={v} />
                    </li>
                  ))}
                </ul>
              )}
              {saisie?.id === r.id && (
                <div className="rc-saisie">
                  <label className="rc-champ rc-champ-montant">
                    <span>Montant envoyé</span>
                    <input
                      className="cp-input"
                      type="number"
                      inputMode="numeric"
                      value={saisie.montant}
                      onChange={(e) => setSaisie({ ...saisie, montant: e.target.value })}
                    />
                  </label>
                  <label className="rc-champ">
                    <span>Référence de la transaction Wave</span>
                    <input
                      className="cp-input"
                      autoFocus
                      placeholder="Ex. : T_ABC123…"
                      value={saisie.reference}
                      onChange={(e) => setSaisie({ ...saisie, reference: e.target.value })}
                    />
                  </label>
                  {parseInt(saisie.montant, 10) > 0 && parseInt(saisie.montant, 10) !== reste(r) && (
                    <div className="rc-ecart">
                      {parseInt(saisie.montant, 10) < reste(r)
                        ? `Versement partiel : il restera ${fcfa(reste(r) - parseInt(saisie.montant, 10))} F à régler.`
                        : `C'est plus que les ${fcfa(reste(r))} F dus. Vérifiez le montant.`}
                    </div>
                  )}
                  <div className="rc-saisie-actions">
                    <button className="cp-btn" onClick={declarer}
                      disabled={envoi || !saisie.reference.trim() || !(parseInt(saisie.montant, 10) > 0)}>
                      {envoi ? <Loader2 size={15} className="rc-spin" /> : <Check size={15} />} Valider
                    </button>
                    <button className="cp-btn-ghost" onClick={() => setSaisie(null)}>Annuler</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <PlusDeLignes
        affichees={Math.min(limite, releves.length)}
        total={releves.length}
        onPlus={() => setLimite((l) => l + PAR_TRANCHE)}
        onTout={() => setLimite(releves.length)}
        onMoins={() => setLimite(PAR_TRANCHE)}
      />

      <label className="rc-option">
        <input
          type="checkbox"
          checked={!!info.a_charge_org}
          onChange={(e) => changerPriseEnCharge(e.target.checked)}
        />
        <span>
          <strong>L'organisation prend les frais à sa charge</strong>
          <small>
            Les membres paient alors leur cotisation seule ; les frais restent dus à Babamoo
            sur le relevé du mois. Réservé à l'administrateur.
          </small>
        </span>
      </label>
      </>)}
    </section>
  );
}

function Statut({ r }) {
  if (r.statut === "regle") {
    return <span className="rc-statut is-ok"><CheckCircle2 size={14} /> Réglé</span>;
  }
  if (r.statut === "declare") {
    return <span className="rc-statut is-attente" title={r.reference ? `Réf. ${r.reference}` : undefined}>
      <Clock size={14} /> Versement déclaré
    </span>;
  }
  return <span className="rc-statut is-du"><AlertCircle size={14} /> {Number(r.montant_paye) > 0 ? "Reste à régler" : "À régler"}</span>;
}

function EtatVersement({ v }) {
  if (v.statut === "recu") {
    const ecart = Number(v.montant_recu) !== Number(v.montant_declare);
    return <span className={`rc-v-etat ${ecart ? "is-ecart" : "is-ok"}`}>Reçu {fcfa(v.montant_recu)} F</span>;
  }
  if (v.statut === "non_recu") return <span className="rc-v-etat is-ecart">Non reçu par Babamoo</span>;
  return <span className="rc-v-etat">En attente de confirmation</span>;
}

function reste(r) {
  return Math.max(0, Number(r.montant_total || 0) - Number(r.montant_paye || 0));
}

function dateCourte(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : x.toLocaleDateString("fr-FR");
}

/* ---------------- Utilitaires ---------------- */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];

function debutMois(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function moisLong(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(iso || "");
  return m ? `${MOIS[parseInt(m[2], 10) - 1]} ${m[1]}` : "—";
}

function fcfa(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const CSS = `
.rc-tete{ display:flex; gap:12px; align-items:flex-start; padding:${S.lg}px; border-bottom:1px solid ${C.border}; }
.rc-tete h3{ margin:0; font-size:15.5px; font-weight:600; letter-spacing:-.01em; }
.rc-tete p{ margin:3px 0 0; font-size:12.5px; color:${C.textSubtle}; line-height:1.45; }
.rc-icone{
  width:38px; height:38px; border-radius:${R.md}px; flex-shrink:0;
  display:flex; align-items:center; justify-content:center;
  background:${C.accentSoft}; color:${C.accent};
}
.rc-chiffres{ display:grid; grid-template-columns:1fr 1fr; gap:1px; background:${C.border}; border-bottom:1px solid ${C.border}; }
.rc-chiffres > div{ background:${C.surface}; padding:12px ${S.lg}px; }
.rc-chiffres span{ display:block; font-size:12px; color:${C.textSubtle}; }
.rc-chiffres strong{ display:block; font-size:18px; margin-top:3px; letter-spacing:-.01em; }
.rc-chiffres strong.is-du{ color:${C.warning}; }
.rc-chiffres small{ display:block; font-size:11.5px; color:${C.textSubtle}; margin-top:2px; }
.rc-numero{
  display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;
  margin:${S.md}px ${S.lg}px 0; padding:10px 12px; border-radius:10px;
  background:${C.primarySoft}; font-size:13px; color:${C.textMuted};
}
.rc-numero strong{ color:${C.text}; }
.rc-payer{
  display:flex; gap:${S.lg}px; align-items:center; justify-content:space-between;
  margin:${S.md}px ${S.lg}px 0; padding:14px; border-radius:12px;
  border:1.5px solid ${C.warning}; background:${C.warningSoft};
}
.rc-payer-texte{ flex:1; min-width:0; display:flex; flex-direction:column; gap:8px; align-items:flex-start; }
.rc-payer-texte > strong{ font-size:14.5px; }
.rc-payer-montant{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:13px; color:${C.textMuted}; }
.rc-payer-montant b{ color:${C.text}; }
.rc-payer-montant .cp-btn-ghost{ padding:5px 10px; font-size:12.5px; background:${C.surface}; }
.rc-wave{ display:inline-flex; align-items:center; gap:7px; text-decoration:none; padding:10px 16px; font-size:14px; }
.rc-payer small{ font-size:12px; color:${C.textSubtle}; line-height:1.45; }
.rc-qr{ width:132px; height:132px; flex-shrink:0; border-radius:10px; background:#fff; padding:6px; box-sizing:border-box; }
@media (max-width:640px){
  .rc-qr, .rc-sur-ordi{ display:none; }   /* on ne scanne pas son propre écran */
  .rc-wave{ align-self:stretch; justify-content:center; }
}
.rc-numero .cp-btn-ghost{ padding:6px 10px; font-size:12.5px; }
.rc-message{
  margin:${S.md}px ${S.lg}px 0; padding:10px 12px; border-radius:10px; font-size:12.5px;
  background:${C.successSoft}; color:${C.success};
}
.rc-message.is-err{ background:${C.dangerSoft}; color:${C.danger}; }
.rc-liste{ list-style:none; margin:${S.md}px 0 0; padding:0; border-top:1px solid ${C.border}; }
.rc-liste li{ border-bottom:1px solid ${C.border}; padding:12px ${S.lg}px; }
.rc-ligne{ display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.rc-ligne-texte{ flex:1; min-width:160px; }
.rc-ligne-texte strong{ display:block; font-size:14px; font-weight:600; }
.rc-ligne-texte span{ display:block; font-size:12.5px; color:${C.textSubtle}; margin-top:2px; }
.rc-ligne .cp-btn{ padding:8px 14px; font-size:13px; }
.rc-statut{ display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600; border-radius:999px; padding:4px 10px; }
.rc-statut.is-ok{ background:${C.successSoft}; color:${C.success}; }
.rc-statut.is-attente{ background:${C.primarySoft}; color:${C.primary}; }
.rc-statut.is-du{ background:${C.warningSoft}; color:${C.warning}; }
.rc-saisie{ display:flex; gap:10px; flex-wrap:wrap; margin-top:10px; align-items:flex-end; }
.rc-champ{ display:flex; flex-direction:column; gap:4px; flex:1; min-width:200px; }
.rc-champ > span{ font-size:12px; font-weight:600; color:${C.textMuted}; }
.rc-champ-montant{ flex:0 1 150px; min-width:130px; }
.rc-champ .cp-input{ width:100%; box-sizing:border-box; }
.rc-ecart{ flex-basis:100%; font-size:12.5px; color:${C.warning}; background:${C.warningSoft}; padding:8px 10px; border-radius:8px; }
.rc-saisie-actions{ display:flex; gap:8px; }
.rc-reste{ color:${C.warning}; font-weight:600; }
.rc-versements{ list-style:none; margin:8px 0 0; padding:0 0 0 12px; border-left:2px solid ${C.border}; }
.rc-versements li{ display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:3px 0; font-size:12px; color:${C.textSubtle}; border:none !important; }
.rc-v-etat{ font-weight:600; color:${C.primary}; }
.rc-v-etat.is-ok{ color:${C.success}; }
.rc-v-etat.is-ecart{ color:${C.danger}; }
.rc-saisie .cp-btn, .rc-saisie .cp-btn-ghost{ padding:9px 14px; font-size:13px; }
.rc-saisie .cp-btn:disabled{ opacity:.55; cursor:not-allowed; }
.rc-option{ display:flex; gap:10px; align-items:flex-start; padding:${S.md}px ${S.lg}px ${S.lg}px; cursor:pointer; }
.rc-option input{ width:17px; height:17px; margin-top:2px; accent-color:${C.primary}; flex-shrink:0; }
.rc-option strong{ display:block; font-size:13.5px; font-weight:600; }
.rc-option small{ display:block; font-size:12px; color:${C.textSubtle}; margin-top:2px; line-height:1.45; }
.rc-spin{ animation:rc-tourne .9s linear infinite; }
@keyframes rc-tourne{ to{ transform:rotate(360deg); } }
`;