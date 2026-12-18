import React, { useEffect, useState } from "react";
import {
  Loader2, AlertCircle, CheckCircle2, X, Check, Clock, Image as ImageIcon, AlertTriangle,
  Smartphone, BellRing,
} from "lucide-react";
import { notifierMembre } from "./notifier";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import { useVocabulaire } from "./useVocabulaire";
import { C, R, S, SHADOW, PALETTE } from "./theme";
import PaiementModal from "./PaiementModal";
import { modeAvecCommission } from "./commission";

function montant(v) {
  return (v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function formatPeriode(periode) {
  const mois = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const [annee, m] = String(periode).split("-");
  const index = parseInt(m, 10) - 1;
  return mois[index] ? `${mois[index]} ${annee}` : periode;
}

const TYPES_LABEL = {
  wave: "Wave", orange_money: "Orange Money", mtn_money: "MTN Money",
  moov_money: "Moov Money", autre: "Autre",
};

const BUCKET_PREUVES = "preuves-paiement";
const DELAI_ALERTE_H = 48;

function heuresDepuis(date) {
  return (Date.now() - new Date(date).getTime()) / 36e5;
}

function depuisQuand(date) {
  const h = heuresDepuis(date);
  if (h < 24) return `${Math.max(1, Math.floor(h))} h`;
  const j = Math.floor(h / 24);
  return `${j} jour${j > 1 ? "s" : ""}`;
}

// Lien Wave ouvert par le membre : il est affiché ici tant qu'il n'est
// ni déclaré ni abandonné, et au plus 48 h (le serveur l'expire ensuite).
const DELAI_LIEN_OUVERT_H = 48;

function ilYa(date) {
  const min = Math.floor((Date.now() - new Date(date).getTime()) / 6e4);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  return `il y a ${h} h`;
}

const FILTRES = [
  { id: "en_attente", label: "En attente" },
  { id: "confirmee",  label: "Confirmées" },
  { id: "rejetee",    label: "Rejetées" },
];

export default function DeclarationsPaiementPage() {
  const { params } = useParametrage();
  const { mot } = useVocabulaire();

  const [declarations, setDeclarations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filtre, setFiltre] = useState("en_attente");
  const [confirmationCible, setConfirmationCible] = useState(null); // { declaration, cotisation, membre }
  const [confirmationGroupee, setConfirmationGroupee] = useState(null); // { declaration, cotisations }
  const [rejetCible, setRejetCible] = useState(null);
  // Déclaration Mobile Money dont l'échéance a déjà été enregistrée ailleurs
  const [dejaRegle, setDejaRegle] = useState(null); // { declaration, texte }
  const [especesReelles, setEspecesReelles] = useState(false);
  const [motifEspeces, setMotifEspeces] = useState("");
  const [motifRejet, setMotifRejet] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState(null);
  const [liensOuverts, setLiensOuverts] = useState([]);

  // Liens Wave ouverts mais pas encore déclarés : simple information pour
  // le Bureau. Erreur silencieuse si la table n'existe pas encore.
  async function chargerLiensOuverts() {
    const depuis = new Date(Date.now() - DELAI_LIEN_OUVERT_H * 36e5).toISOString();
    const { data, error } = await supabase
      .from("paiements_en_cours")
      .select("id, montant_envoye, created_at, rappel_envoye_le, membres(nom)")
      .eq("organisation_id", params.organisation_id)
      .eq("statut", "ouvert")
      .gte("created_at", depuis)
      .order("created_at", { ascending: false });
    if (error) { console.warn("[Paiements déclarés] liens ouverts :", error.message); setLiensOuverts([]); return; }
    setLiensOuverts(data || []);
  }

  async function charger() {
    setLoading(true);
    const { data, error } = await supabase
      .from("declarations_paiement")
      .select("*, membres(nom), moyens_paiement(type, libelle)")
      .eq("organisation_id", params.organisation_id)
      .eq("statut", filtre)
      .order("created_at", { ascending: false });

    if (error) setMessage({ type: "err", texte: error.message });
    setDeclarations(data || []);
    setLoading(false);
    if (filtre === "en_attente") chargerLiensOuverts();
  }

  useEffect(() => {
    if (!params.organisation_id) return;
    charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.organisation_id, filtre]);

  function notifier(texte) {
    setMessage({ type: "ok", texte });
    setTimeout(() => setMessage(null), 3500);
  }

  // Toute décision (confirmation ou rejet) passe par ici : c'est donc le
  // seul endroit où prévenir le membre. La notification est non bloquante —
  // une alerte manquée ne remet jamais en cause une décision enregistrée.
  async function marquerTraitee(id, statut, extra = {}) {
    const { data: userData } = await supabase.auth.getUser();
    const res = await supabase
      .from("declarations_paiement")
      .update({ statut, traite_par: userData.user?.id, traite_le: new Date().toISOString(), ...extra })
      .eq("id", id)
      .select("membre_id, montant, organisation_id")
      .maybeSingle();

    if (!res.error && res.data?.membre_id) {
      prevenirMembre(res.data, statut, extra.motif_rejet);
      if (statut === "confirmee") signalerCorrectionMode(id, res.data);
    }
    return res;
  }

  // Mode corrigé par le Bureau (avec motif) : le membre en est informé,
  // pour qu'il puisse réagir si ce n'est pas ce qu'il a fait.
  async function signalerCorrectionMode(declarationId, decl) {
    try {
      const { data } = await supabase
        .from("changements_mode")
        .select("mode_declare, mode_enregistre, motif")
        .eq("declaration_id", declarationId)
        .eq("origine", "justifie")
        .order("le", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return;
      const de = TYPES_LABEL[data.mode_declare] || data.mode_declare;
      const vers = data.mode_enregistre === "cash" ? "en espèces" : `par ${TYPES_LABEL[data.mode_enregistre] || data.mode_enregistre}`;
      notifierMembre(decl.membre_id, {
        type: "systeme",
        titre: "Mode de paiement corrigé",
        message: `Votre paiement de ${montant(decl.montant)} FCFA déclaré par ${de} a été enregistré ${vers}. `
          + `Motif : ${data.motif}. Si ce n'est pas exact, contactez ${mot("bureau_le")}.`,
        url: "/",
        organisationId: decl.organisation_id || params.organisation_id,
      }).catch((e) => console.warn("[Paiements déclarés] correction de mode :", e));
    } catch { /* table absente : script pas encore exécuté */ }
  }

  // Échéance déjà enregistrée ailleurs (ex. saisie en espèces dans
  // Cotisations). Pour une déclaration Mobile Money, le serveur garde les
  // frais Babamoo sauf correction motivée : on le dit avant de confirmer.
  async function confirmerDejaRegle(d, texte) {
    if (modeAvecCommission(d.moyens_paiement?.type)) {
      setEspecesReelles(false);
      setMotifEspeces("");
      setDejaRegle({ declaration: d, texte });
      return { attente: true };
    }
    const { error } = await marquerTraitee(d.id, "confirmee");
    if (error) { setMessage({ type: "err", texte: error.message }); return {}; }
    notifier(texte);
    charger();
    return {};
  }

  async function validerDejaRegle() {
    const { declaration: d, texte } = dejaRegle;
    setEnCours(true);
    if (especesReelles) {
      const { error } = await supabase.rpc("justifier_changement_mode", {
        p_declaration: d.id, p_mode: "cash", p_motif: motifEspeces.trim(),
      });
      if (error) { setEnCours(false); setMessage({ type: "err", texte: error.message }); return; }
    }
    const { error } = await marquerTraitee(d.id, "confirmee");
    setEnCours(false);
    setDejaRegle(null);
    if (error) { setMessage({ type: "err", texte: error.message }); return; }
    notifier(texte);
    charger();
  }

  function prevenirMembre(decl, statut, motif) {
    const somme = `${montant(decl.montant)} FCFA`;
    const contenu = statut === "confirmee"
      ? { titre: "Paiement confirmé ✓", message: `Votre paiement de ${somme} a été confirmé. Votre reçu est disponible.` }
      : {
          titre: "Paiement non confirmé",
          message: `Votre déclaration de ${somme} n'a pas pu être confirmée.${motif ? ` Motif : ${motif}` : ""} Contactez ${mot("bureau_le")} si besoin.`,
        };

    notifierMembre(decl.membre_id, {
      type: "systeme",
      ...contenu,
      url: "/",
      organisationId: decl.organisation_id || params.organisation_id,
    }).catch((e) => console.warn("[Paiements déclarés] notification membre :", e));
  }

  // Bucket privé : on génère un lien temporaire (5 minutes) à chaque
  // ouverture, jamais une adresse permanente.
  async function voirPreuve(d) {
    const { data, error } = await supabase.storage
      .from(BUCKET_PREUVES)
      .createSignedUrl(d.preuve_chemin, 300);
    if (error || !data?.signedUrl) {
      setMessage({ type: "err", texte: "Impossible d'ouvrir la capture : " + (error?.message || "lien indisponible") });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  }

  async function ouvrirConfirmation(d) {
    // Paiement anticipé : toujours le récapitulatif groupé, même sans
    // impayé (le membre peut être à jour et ne payer que des mois à venir).
    // Les échéances futures sont créées à la confirmation, par le serveur.
    if (d.jusqua_periode) {
      setEnCours(true);
      const ids = d.cotisation_ids || [];
      const { data: cots, error } = ids.length
        ? await supabase.from("cotisations").select("id, periode, montant_du, montant_paye").in("id", ids)
        : { data: [], error: null };
      setEnCours(false);
      if (error) { setMessage({ type: "err", texte: error.message }); return; }
      setConfirmationGroupee({ declaration: d, cotisations: cots || [] });
      return;
    }

     if (d.cotisation_ids?.length) {
      // Déclaration groupée — jamais via PaiementModal (bâti pour une
      // seule cotisation). On récupère juste de quoi montrer un
      // récapitulatif avant de confirmer, la répartition elle-même
      // étant faite par enregistrer_paiement_groupe().
      setEnCours(true);
      const { data: cots, error } = await supabase
        .from("cotisations")
        .select("id, periode, montant_du, montant_paye")
        .in("id", d.cotisation_ids);

      if (error) {
        setEnCours(false);
        setMessage({ type: "err", texte: error.message });
        return;
      }

      const resteTotal = (cots || []).reduce(
        (s, c) => s + Math.max(0, (c.montant_du || 0) - (c.montant_paye || 0)), 0
      );

      // Même situation que pour une déclaration simple : si tout le groupe
      // est déjà soldé (réglé ailleurs entretemps), enregistrer_paiement_groupe
      // n'aurait plus rien à répartir — on confirme directement plutôt que
      // d'ouvrir un récapitulatif qui n'aurait plus de sens et pourrait
      // rappeler l'RPC sur des cotisations déjà pleines.
      if (resteTotal <= 0) {
        await confirmerDejaRegle(d, "Ces échéances étaient déjà réglées — déclaration confirmée.");
        setEnCours(false);
        return;
      }

      setEnCours(false);
      setConfirmationGroupee({ declaration: d, cotisations: cots || [] });
      return;
    }

    if (!d.cotisation_id) {
      // Pas d'échéance précisée par le membre : on ne peut pas rattacher
      // automatiquement à une cotisation. On marque confirmée pour la
      // sortir de la file, à charge pour le Bureau d'enregistrer le
      // paiement là où il correspond réellement (droit d'adhésion, aide…).
      setEnCours(true);
      const { error } = await marquerTraitee(d.id, "confirmee");
      setEnCours(false);
      if (error) { setMessage({ type: "err", texte: error.message }); return; }
      notifier("Déclaration confirmée — enregistrez le paiement dans l'écran correspondant.");
      charger();
      return;
    }

    setEnCours(true);
    const { data: cotisation, error } = await supabase
      .from("cotisations")
      .select("*")
      .eq("id", d.cotisation_id)
      .maybeSingle();

    if (error || !cotisation) {
      setEnCours(false);
      setMessage({ type: "err", texte: "Échéance introuvable — elle a peut-être été supprimée." });
      return;
    }

    // La cotisation a pu être réglée entretemps par un autre canal (saisie
    // directe dans Cotisations, par exemple) avant que cette déclaration ne
    // soit traitée. PaiementModal n'aurait alors plus rien à enregistrer, et
    // ne pourrait jamais faire progresser montant_paye pour déclencher la
    // confirmation automatique — la déclaration resterait bloquée "en
    // attente" indéfiniment. On la confirme donc directement, sans modal.
    if (Number(cotisation.montant_paye) >= Number(cotisation.montant_du)) {
      await confirmerDejaRegle(d, "Cette échéance était déjà réglée — déclaration confirmée.");
      setEnCours(false);
      return;
    }

    setEnCours(false);
    setConfirmationCible({ declaration: d, cotisation, membre: { nom: d.membres?.nom } });
  }

  // Se déclenche à la fermeture de PaiementModal, qu'il y ait eu paiement
  // ou simple annulation. On vérifie l'état réel de la cotisation plutôt
  // que de supposer qu'une fermeture signifie un succès : PaiementModal
  // n'a jamais été lu ici, impossible de se fier à un contrat de callback
  // qu'on n'a pas vérifié.
  async function apresFermetureModal() {
    const { declaration, cotisation } = confirmationCible;
    setConfirmationCible(null);

    const { data: maj } = await supabase
      .from("cotisations")
      .select("montant_paye")
      .eq("id", cotisation.id)
      .maybeSingle();

    const paiementEnregistre = maj && Number(maj.montant_paye) > Number(cotisation.montant_paye);

    if (paiementEnregistre) {
      await marquerTraitee(declaration.id, "confirmee");
      notifier("Paiement enregistré et déclaration confirmée.");
      charger();
    }
    // Sinon : rien n'a été enregistré (fenêtre fermée sans valider) — la
    // déclaration reste en attente, on ne recharge même pas la liste.
  }

  // Même principe qu'apresFermetureModal, mais sans PaiementModal : la
  // répartition est faite côté serveur par enregistrer_paiement_groupe(),
  // qui rappelle enregistrer_paiement() une fois par cotisation.
  async function confirmerGroupee() {
    const { declaration } = confirmationGroupee;
    setEnCours(true);

    const mode = declaration.moyens_paiement?.type || "autre";
    const { data: resultat, error } = declaration.jusqua_periode
      ? await supabase.rpc("enregistrer_paiement_anticipe", {
          p_membre_id: declaration.membre_id,
          p_cotisation_ids: declaration.cotisation_ids || [],
          p_jusqua: declaration.jusqua_periode,
          p_montant_total: declaration.montant,
          p_mode: mode,
          p_reference: declaration.reference,
        })
      : await supabase.rpc("enregistrer_paiement_groupe", {
          p_cotisation_ids: declaration.cotisation_ids,
          p_montant_total: declaration.montant,
          p_mode: mode,
          p_reference: declaration.reference,
        });

    if (error) {
      setEnCours(false);
      setMessage({ type: "err", texte: error.message });
      return;
    }

    const { error: majErr } = await marquerTraitee(declaration.id, "confirmee");
    setEnCours(false);
    setConfirmationGroupee(null);

    if (majErr) { setMessage({ type: "err", texte: majErr.message }); return; }

    // Le montant déclaré dépassait ce qui pouvait être affecté : on le dit
    // au Bureau au lieu de laisser une somme encaissée sans affectation.
    const surplus = Number(resultat?.reste_non_reparti || 0);
    if (surplus > 0) {
      setMessage({
        type: "err",
        texte: `Paiement enregistré, mais ${montant(surplus)} FCFA n'ont pu être affectés à aucune échéance. `
          + "Remboursez le membre ou enregistrez cette somme dans « Opérations diverses ».",
      });
    } else {
      const crees = Number(resultat?.echeances_creees || 0);
      notifier(crees > 0
        ? `Paiement enregistré, dont ${crees} mois d'avance. Déclaration confirmée.`
        : "Paiement enregistré et déclaration confirmée.");
    }
    charger();
  }

  async function rejeter() {
    setEnCours(true);
    const { error } = await marquerTraitee(rejetCible.id, "rejetee", {
      motif_rejet: motifRejet.trim() || null,
    });
    setEnCours(false);
    if (error) { setMessage({ type: "err", texte: error.message }); return; }
    setRejetCible(null);
    setMotifRejet("");
    notifier("Déclaration rejetée.");
    charger();
  }

  return (
    <div className="dp-wrap">
      <style>{CSS}</style>

      {message && (
        <div className={`dp-msg ${message.type === "ok" ? "is-ok" : "is-err"}`}>
          {message.type === "ok" ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
          <span>{message.texte}</span>
          <button onClick={() => setMessage(null)} aria-label="Fermer"><X size={15} /></button>
        </div>
      )}

      {filtre === "en_attente" && !loading && (() => {
        const anciennes = declarations.filter((d) => heuresDepuis(d.created_at) > DELAI_ALERTE_H).length;
        return anciennes > 0 ? (
          <div className="dp-alerte">
            <AlertTriangle size={16} />
            <span>
              {anciennes} déclaration{anciennes > 1 ? "s" : ""} en attente depuis plus de {DELAI_ALERTE_H} h.
              Les {mot("membres").toLowerCase()} concernés attendent votre confirmation.
            </span>
          </div>
        ) : null;
      })()}

      <nav className="dp-tabs">
        {FILTRES.map((f) => (
          <button
            key={f.id}
            className={`dp-tab ${filtre === f.id ? "is-on" : ""}`}
            onClick={() => setFiltre(f.id)}
          >
            {f.label}
          </button>
        ))}
      </nav>

      {filtre === "en_attente" && liensOuverts.length > 0 && (
        <section className="dp-liens">
          <div className="dp-liens-tete">
            <Smartphone size={16} />
            <span>Liens Wave ouverts, pas encore déclarés ({liensOuverts.length})</span>
          </div>
          <p className="dp-liens-aide">
            Ces {mot("membres").toLowerCase()} ont ouvert le lien de paiement Wave sans confirmer ensuite.
            Si l'argent apparaît sur votre relevé Wave, demandez-leur de confirmer dans « Mes cotisations ».
            Un rappel leur est envoyé automatiquement après 30 minutes.
          </p>
          <ul className="dp-liens-liste">
            {liensOuverts.map((p) => (
              <li key={p.id} className="dp-lien">
                <div className="dp-lien-corps">
                  <div className="dp-lien-nom">{p.membres?.nom || "—"}</div>
                  <div className="dp-lien-meta">
                    Ouvert à {new Date(p.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    {" "}({ilYa(p.created_at)})
                    {p.rappel_envoye_le && (
                      <span className="dp-lien-rappel"><BellRing size={11} /> rappel envoyé</span>
                    )}
                  </div>
                </div>
                <strong className="dp-lien-montant">{montant(p.montant_envoye)} FCFA</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading ? (
        <div className="dp-skel" />
      ) : declarations.length === 0 ? (
        <div className="dp-vide">
          <Clock size={36} color={PALETTE.grey300} />
          <div className="dp-vide-titre">
            Aucune déclaration {FILTRES.find((f) => f.id === filtre)?.label.toLowerCase()}
          </div>
        </div>
      ) : (
        <ul className="dp-liste">
          {declarations.map((d) => (
            <li key={d.id} className="dp-ligne">
              <div className="dp-ligne-corps">
                <div className="dp-ligne-titre">
                  {d.membres?.nom || "—"}
                  {filtre === "en_attente" && heuresDepuis(d.created_at) > DELAI_ALERTE_H && (
                    <span className="dp-badge-retard">
                      <Clock size={11} /> depuis {depuisQuand(d.created_at)}
                    </span>
                  )}
                </div>
                <div className="dp-ligne-date">
                  {new Date(d.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}
                  {" à "}
                  {new Date(d.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </div>
                <div className="dp-ligne-meta">
                  {d.cotisation_ids?.length > 1 && `${d.cotisation_ids.length} échéances · `}
                  {d.jusqua_periode && `Avance jusqu'à ${formatPeriode(d.jusqua_periode)} · `}
                  {TYPES_LABEL[d.moyens_paiement?.type] || d.moyens_paiement?.libelle || "Moyen non précisé"}
                  {d.reference && ` · Réf. ${d.reference}`}
                </div>
                {d.note && <div className="dp-ligne-note">{d.note}</div>}
                {d.preuve_chemin ? (
                  <button className="dp-btn-preuve" onClick={() => voirPreuve(d)}>
                    <ImageIcon size={13} /> Voir la capture
                  </button>
                ) : filtre === "en_attente" && !d.reference ? (
                  <div className="dp-ligne-sans-preuve">Ni référence ni capture : vérifiez sur le relevé avant de confirmer.</div>
                ) : null}
                {d.statut === "rejetee" && d.motif_rejet && (
                  <div className="dp-ligne-motif">Motif : {d.motif_rejet}</div>
                )}
              </div>
              <strong>{montant(d.montant)} FCFA</strong>

              {filtre === "en_attente" && (
                <div className="dp-actions">
                  <button className="dp-btn-confirmer" onClick={() => ouvrirConfirmation(d)} disabled={enCours}>
                    <Check size={14} /> Confirmer
                  </button>
                  <button
                    className="dp-btn-rejeter"
                    onClick={() => { setRejetCible(d); setMotifRejet(""); }}
                    disabled={enCours}
                  >
                    <X size={14} /> Rejeter
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {confirmationCible && (
        <PaiementModal
          cotisation={confirmationCible.cotisation}
          membre={confirmationCible.membre}
          onClose={apresFermetureModal}
          onSuccess={() => {}}
          modeInitial={confirmationCible.declaration.moyens_paiement?.type}
          declarationId={confirmationCible.declaration.id}
        />
      )}

      {confirmationGroupee && (
        <div className="dp-overlay" onClick={() => setConfirmationGroupee(null)}>
          <div className="dp-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="dp-modal-titre">
              {confirmationGroupee.declaration.jusqua_periode ? "Confirmer ce paiement anticipé ?" : "Confirmer ce paiement groupé ?"}
            </h3>
            <ul style={{ margin: "0 0 16px", padding: 0, listStyle: "none" }}>
              {confirmationGroupee.cotisations.map((c) => (
                <li
                  key={c.id}
                  style={{
                    display: "flex", justifyContent: "space-between",
                    padding: "7px 0", fontSize: 13.5, color: C.textMuted,
                    borderBottom: `1px solid ${C.border}`,
                  }}
                >
                  <span>{formatPeriode(c.periode)}</span>
                  <span>{montant(c.montant_du - c.montant_paye)} F restant</span>
                </li>
              ))}
            </ul>
            {confirmationGroupee.declaration.jusqua_periode && (
              <p style={{
                fontSize: 13.5, margin: "0 0 14px", padding: "10px 12px", borderRadius: 10,
                background: PALETTE.blue50, color: C.primary, lineHeight: 1.5,
              }}>
                Plus les mois à venir jusqu'à <strong>{formatPeriode(confirmationGroupee.declaration.jusqua_periode)}</strong>.
                Les échéances manquantes seront créées et réglées à la confirmation.
              </p>
            )}
            <p style={{ fontSize: 14, margin: "0 0 16px" }}>
              Montant déclaré : <strong>{montant(confirmationGroupee.declaration.montant)} FCFA</strong>
            </p>
            <div className="dp-modal-actions">
              <button className="dp-mbtn dp-mbtn-ghost" onClick={() => setConfirmationGroupee(null)} disabled={enCours}>
                Annuler
              </button>
              <button
                className="dp-mbtn"
                style={{ flex: 2, background: C.success, color: "#fff" }}
                onClick={confirmerGroupee}
                disabled={enCours}
              >
                {enCours ? <><Loader2 size={16} className="dp-spin" /> Enregistrement…</> : "Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {dejaRegle && (
        <div className="dp-overlay" onClick={() => !enCours && setDejaRegle(null)}>
          <div className="dp-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="dp-modal-titre">Échéance déjà enregistrée</h3>
            <p style={{ fontSize: 13.5, lineHeight: 1.55, color: C.textMuted, margin: "0 0 12px" }}>
              {dejaRegle.declaration.membres?.nom || "Le membre"} a déclaré un paiement de{" "}
              <strong>{montant(dejaRegle.declaration.montant)} FCFA</strong> par{" "}
              <strong>{TYPES_LABEL[dejaRegle.declaration.moyens_paiement?.type] || "Mobile Money"}</strong>,
              mais l'échéance a déjà été enregistrée. Si elle l'a été dans un autre mode, les frais de service
              Babamoo restent comptés comme pour un paiement {TYPES_LABEL[dejaRegle.declaration.moyens_paiement?.type] || "Mobile Money"}.
            </p>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, cursor: "pointer", marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={especesReelles}
                onChange={(e) => setEspecesReelles(e.target.checked)}
                style={{ marginTop: 3, accentColor: C.primary }}
              />
              <span>Le membre a réellement payé en espèces (il s'est trompé en déclarant)</span>
            </label>
            {especesReelles && (
              <div className="dp-champ">
                <label className="dp-label" htmlFor="dp-motif-especes">
                  Motif <span className="dp-opt">— obligatoire, le membre en sera informé</span>
                </label>
                <textarea
                  id="dp-motif-especes" rows={2} className="dp-fld"
                  value={motifEspeces} onChange={(e) => setMotifEspeces(e.target.value)}
                  placeholder="Ex. : argent remis en main propre au trésorier le 10/12"
                />
              </div>
            )}
            <div className="dp-modal-actions">
              <button className="dp-mbtn dp-mbtn-ghost" onClick={() => setDejaRegle(null)} disabled={enCours}>
                Annuler
              </button>
              <button
                className="dp-mbtn"
                style={{ flex: 2, background: C.success, color: "#fff" }}
                onClick={validerDejaRegle}
                disabled={enCours || (especesReelles && motifEspeces.trim().length < 10)}
              >
                {enCours ? <><Loader2 size={16} className="dp-spin" /> Enregistrement…</> : "Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {rejetCible && (
        <div className="dp-overlay" onClick={() => setRejetCible(null)}>
          <div className="dp-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="dp-modal-titre">Rejeter cette déclaration ?</h3>
            <div className="dp-champ">
              <label className="dp-label" htmlFor="dp-motif">
                Motif <span className="dp-opt">— facultatif, visible par le {mot("membre_singulier").toLowerCase()}</span>
              </label>
              <textarea
                id="dp-motif" rows={2} className="dp-fld"
                value={motifRejet} onChange={(e) => setMotifRejet(e.target.value)}
              />
            </div>
            <div className="dp-modal-actions">
              <button className="dp-mbtn dp-mbtn-ghost" onClick={() => setRejetCible(null)} disabled={enCours}>
                Annuler
              </button>
              <button className="dp-mbtn dp-mbtn-danger" onClick={rejeter} disabled={enCours}>
                {enCours ? <><Loader2 size={16} className="dp-spin" /> Envoi…</> : "Rejeter"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Styles ---------------- */

const CSS = `
.dp-wrap{
  padding:${S.xl}px; display:flex; flex-direction:column; gap:${S.lg}px;
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text};
}
@media (max-width:640px){ .dp-wrap{ padding:${S.lg}px; } }

.dp-msg{
  display:flex; align-items:center; gap:10px;
  border-radius:${R.md}px; padding:13px 16px; font-size:14px;
}
.dp-msg.is-ok{ background:#DCFCE7; color:${C.success}; border:1px solid ${C.success}33; }
.dp-msg.is-err{ background:#FEE2E2; color:${C.danger}; border:1px solid ${C.danger}33; }
.dp-msg button{ margin-left:auto; background:none; border:none; cursor:pointer; color:inherit; opacity:.7; display:flex; padding:0; }

.dp-tabs{ display:flex; gap:6px; background:${PALETTE.grey100}; border-radius:${R.pill}px; padding:4px; width:fit-content; }
.dp-tab{
  background:none; border:none; border-radius:${R.pill}px; padding:9px 16px; cursor:pointer;
  font-family:inherit; font-size:13.5px; font-weight:600; color:${C.textMuted};
  transition:background .16s ease, color .16s ease;
}
.dp-tab.is-on{ background:${C.surface}; color:${C.primary}; box-shadow:${SHADOW.xs}; }

.dp-liste{
  list-style:none; margin:0; padding:0;
  background:${C.surface}; border:1px solid ${C.border};
  border-radius:${R.xl}px; overflow:hidden; box-shadow:${SHADOW.xs};
}
.dp-ligne{
  display:flex; align-items:center; gap:${S.md}px;
  padding:${S.md}px ${S.lg}px; border-bottom:1px solid ${C.border}; flex-wrap:wrap;
}
.dp-ligne:last-child{ border-bottom:none; }
.dp-ligne-corps{ flex:1; min-width:180px; }
.dp-ligne-titre{ font-size:14.5px; font-weight:600; }
.dp-ligne-date{ font-size:13px; font-weight:600; color:${C.primary}; margin-top:3px; }
.dp-ligne-meta{ font-size:12.5px; color:${C.textSubtle}; margin-top:2px; }
.dp-ligne-note{ font-size:13px; color:${C.textMuted}; margin-top:4px; }
.dp-ligne-motif{ font-size:12.5px; color:${C.danger}; margin-top:4px; }

.dp-alerte{
  display:flex; align-items:flex-start; gap:9px;
  background:#FFF7ED; border:1px solid #FED7AA; color:#9A3412;
  border-radius:${R.md}px; padding:11px 15px; font-size:13px; line-height:1.5;
}
.dp-badge-retard{
  display:inline-flex; align-items:center; gap:4px; margin-left:8px; vertical-align:middle;
  background:#FFEDD5; color:#C2410C; border-radius:${R.pill}px;
  padding:2px 8px; font-size:11.5px; font-weight:700;
}
.dp-btn-preuve{
  display:inline-flex; align-items:center; gap:5px; margin-top:6px;
  background:${PALETTE.blue50}; color:${C.primary}; border:none;
  border-radius:${R.pill}px; padding:5px 11px; cursor:pointer;
  font-family:inherit; font-size:12px; font-weight:600;
}
.dp-btn-preuve:hover{ background:${PALETTE.blue100}; }
.dp-ligne-sans-preuve{ font-size:12px; color:#B45309; margin-top:5px; }

.dp-actions{ display:flex; gap:6px; flex-shrink:0; }
.dp-btn-confirmer{
  display:flex; align-items:center; gap:5px;
  background:#DCFCE7; color:${C.success}; border:none;
  border-radius:${R.pill}px; padding:7px 13px; cursor:pointer;
  font-family:inherit; font-size:12.5px; font-weight:600;
}
.dp-btn-confirmer:hover:not(:disabled){ background:#BBF7D0; }
.dp-btn-rejeter{
  display:flex; align-items:center; gap:5px;
  background:${PALETTE.grey200}; color:${C.textMuted}; border:none;
  border-radius:${R.pill}px; padding:7px 13px; cursor:pointer;
  font-family:inherit; font-size:12.5px; font-weight:600;
}
.dp-btn-rejeter:hover:not(:disabled){ background:#FEE2E2; color:${C.danger}; }
.dp-actions button:disabled{ opacity:.6; cursor:not-allowed; }

/* ---- Liens Wave ouverts ---- */
.dp-liens{
  background:#F0FDF4; border:1px solid #BBF7D0; border-radius:${R.xl}px;
  padding:${S.md}px ${S.lg}px;
}
.dp-liens-tete{ display:flex; align-items:center; gap:8px; font-size:14px; font-weight:700; color:#15803D; }
.dp-liens-aide{ font-size:12.5px; line-height:1.5; color:${C.textMuted}; margin:6px 0 10px; }
.dp-liens-liste{ list-style:none; margin:0; padding:0; }
.dp-lien{
  display:flex; align-items:center; gap:${S.md}px; flex-wrap:wrap;
  padding:9px 0; border-top:1px solid #DCFCE7;
}
.dp-lien-corps{ flex:1; min-width:160px; }
.dp-lien-nom{ font-size:14px; font-weight:600; }
.dp-lien-meta{ font-size:12.5px; color:${C.textSubtle}; margin-top:2px; }
.dp-lien-rappel{
  display:inline-flex; align-items:center; gap:4px; margin-left:8px;
  background:#DCFCE7; color:#15803D; border-radius:${R.pill}px;
  padding:1px 8px; font-size:11.5px; font-weight:600;
}
.dp-lien-montant{ font-size:14px; }

/* ---- Modale (rejet) ---- */
.dp-overlay{
  position:fixed; inset:0; z-index:180;
  background:rgba(10,20,40,.5); backdrop-filter:blur(3px);
  display:flex; align-items:center; justify-content:center;
  padding:${S.lg}px; overflow-y:auto;
}
.dp-modal{ width:100%; max-width:440px; background:${C.surface}; border-radius:${R.xxl}px; padding:${S.xl}px; box-shadow:${SHADOW.lg}; margin:auto; }
.dp-modal-titre{ font-size:19px; font-weight:700; letter-spacing:-.02em; margin:0 0 ${S.md}px; }
.dp-champ{ display:flex; flex-direction:column; gap:6px; margin-bottom:${S.md}px; }
.dp-label{ font-size:13px; font-weight:600; color:${C.textMuted}; }
.dp-opt{ font-weight:400; color:${C.textSubtle}; }
.dp-fld{
  width:100%; box-sizing:border-box; padding:11px 13px;
  border:1.5px solid ${C.border}; border-radius:${R.md}px;
  background:${C.surface}; font-family:inherit; font-size:14.5px; color:${C.text}; outline:none;
}
.dp-fld:focus{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }

.dp-modal-actions{ display:flex; gap:${S.md}px; margin-top:${S.lg}px; }
.dp-mbtn{
  display:flex; align-items:center; justify-content:center; gap:8px;
  border-radius:${R.md}px; padding:13px 20px; cursor:pointer; border:none;
  font-family:inherit; font-size:14.5px; font-weight:600;
  transition:background .18s ease, border-color .18s ease;
}
.dp-mbtn:disabled{ opacity:.6; cursor:not-allowed; }
.dp-mbtn-danger{ flex:2; background:${C.danger}; color:#fff; }
.dp-mbtn-danger:hover:not(:disabled){ background:#B91C1C; }
.dp-mbtn-ghost{ flex:1; background:${C.surface}; color:${C.textMuted}; border:1.5px solid ${C.border}; }
.dp-mbtn-ghost:hover:not(:disabled){ border-color:${PALETTE.grey300}; }

/* ---- Divers ---- */
.dp-vide{
  display:flex; flex-direction:column; align-items:center; text-align:center;
  background:${C.surface}; border:1px solid ${C.border};
  border-radius:${R.xl}px; padding:${S.xxxl}px ${S.lg}px; gap:${S.sm}px;
}
.dp-vide-titre{ font-size:15px; font-weight:600; margin-top:${S.sm}px; }
.dp-skel{
  height:120px; border-radius:${R.xl}px;
  background:linear-gradient(90deg,#EDF1F6 25%,#F7F9FC 50%,#EDF1F6 75%);
  background-size:200% 100%; animation:dpShim 1.4s infinite;
}
.dp-spin{ animation:dpSpin 1s linear infinite; }
@keyframes dpSpin{ to{ transform:rotate(360deg); } }
@keyframes dpShim{ from{ background-position:200% 0; } to{ background-position:-200% 0; } }
*:focus-visible{ outline:2px solid ${C.primary}; outline-offset:2px; }
`;