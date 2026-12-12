import React, { useEffect, useState } from "react";
import {
  TrendingUp, TrendingDown, Wallet, Download, RefreshCw,
  ArrowUpRight, ArrowDownRight, Banknote, Smartphone, Search, Receipt, Ticket,
  HandCoins, Lock, Unlock, CalendarCheck, FileText, AlertTriangle, History, X, Loader2,
  ChevronDown, ChevronUp,
} from "lucide-react";
import { jsPDF } from "jspdf";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import RegistreRecus from "./RegistreRecus";
import RelevesCommission from "./RelevesCommission";
import { useRepli, PlusDeLignes, PAR_TRANCHE } from "./repli";
import { C, R, S, SHADOW, PALETTE } from "./theme";

const FILTRES = [
  { id: "tout",    label: "Tout" },
  { id: "entrees", label: "Entrées" },
  { id: "sorties", label: "Sorties" },
];

const ANNEE_COURANTE = String(new Date().getFullYear());
const anneeDe = (o) => String(o.date).slice(0, 4);
const net = (ops) => ops.reduce((s, o) => s + (o.sens === "entree" ? o.montant : -o.montant), 0);

export default function ComptabilitePage() {
  const { params } = useParametrage();
  const [operations, setOperations] = useState([]);
  const [exercices, setExercices] = useState([]);
  // Table « exercices » absente (script SQL pas encore exécuté) : le livre
  // fonctionne comme avant, seules la clôture et le report sont masqués.
  const [exercicesDispo, setExercicesDispo] = useState(true);
  // Clôturer / rouvrir : Président et Trésorier général (voir peut_cloturer)
  const [droitCloture, setDroitCloture] = useState(false);
  const [annee, setAnnee] = useState(ANNEE_COURANTE);
  const [periode, setPeriode] = useState("toutes");
  const [filtre, setFiltre] = useState("tout");
  const [limiteOps, setLimiteOps] = useState(PAR_TRANCHE);
  const [journalReplie, basculerJournal] = useRepli("journal_comptable");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  // Clôture / réouverture
  const [modal, setModal] = useState(null); // null | "cloture" | "rouvrir"
  const [apercu, setApercu] = useState(null);
  const [observations, setObservations] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreurModal, setErreurModal] = useState("");

  async function charger() {
    setLoading(true);

    const [paieRes, aideRes, droitRes, baremeRes, tickRes, tirageRes, operRes, exoRes, droitClotureRes] = await Promise.all([
      // paiements n'a pas de organisation_id propre : on filtre via la
      // cotisation liée, avec !inner pour que le filtre s'applique bien
      // (sinon .eq() sur une relation imbriquée sans !inner est ignoré).
      supabase.from("paiements")
        .select("*, cotisations!inner(periode, type, motif, membres(nom), organisation_id)")
        .eq("statut_transaction", "confirme")
        .eq("cotisations.organisation_id", params.organisation_id)
        .order("created_at", { ascending: false }),
      supabase.from("aides_sociales")
        .select("*, membres(nom)")
        .eq("statut", "payee")
        .eq("organisation_id", params.organisation_id)
        .order("decide_le", { ascending: false }),
      supabase.from("membres")
        .select("id, nom, droit_adhesion_montant, droit_adhesion_paye_le, droit_adhesion_mode")
        .eq("organisation_id", params.organisation_id)
        .not("droit_adhesion_paye_le", "is", null),
      supabase.from("bareme_prestations")
        .select("type_aide, libelle")
        .eq("organisation_id", params.organisation_id),
      supabase.from("tombola_tickets")
        .select("*, membres(nom)")
        .eq("type_ticket", "payant")
        .eq("organisation_id", params.organisation_id)
        .gt("montant_paye", 0)
        .order("created_at", { ascending: false }),
      supabase.from("tombola_tirages")
        .select("*")
        .eq("statut", "tire")
        .eq("nature_lot", "especes")
        .eq("organisation_id", params.organisation_id)
        .gt("valeur_lot", 0)
        .order("date_tirage", { ascending: false }),
      supabase.from("operations_diverses")
        .select("*")
        .eq("organisation_id", params.organisation_id)
        .order("date_operation", { ascending: false }),
      supabase.from("exercices")
        .select("*")
        .eq("organisation_id", params.organisation_id)
        .order("annee", { ascending: true }),
      supabase.rpc("peut_cloturer", { p_org: params.organisation_id }),
    ]);

    // Libellés officiels des prestations (article 19 et suivants)
    const libellesAide = {};
    (baremeRes.data || []).forEach((b) => { libellesAide[b.type_aide] = b.libelle; });

    // Entrées : cotisations encaissées
    // Une cotisation exceptionnelle a pour « période » un code technique
    // (EXC-…) : on affiche son motif à la place.
    const cotisations = (paieRes.data || []).map((p) => ({
      id: "p" + p.id,
      sens: "entree",
      nature: "cotisation",
      libelle: `${p.cotisations?.type === "exceptionnelle" ? "Cotisation exceptionnelle" : "Cotisation"} — ${p.cotisations?.membres?.nom || "—"}`,
      detail: p.cotisations?.type === "exceptionnelle"
        ? (p.cotisations.motif || "—")
        : (p.cotisations?.periode ? formatPeriode(p.cotisations.periode) : "—"),
      montant: p.montant,
      mode: p.mode_paiement,
      date: p.created_at,
    }));

    // Entrées : droits d'adhésion (articles 14 et 15)
    const droits = (droitRes.data || []).map((m) => ({
      id: "d" + m.id,
      sens: "entree",
      nature: "droit_adhesion",
      libelle: `Droit d'adhésion — ${m.nom}`,
      detail: "Article 15",
      montant: m.droit_adhesion_montant || 0,
      mode: m.droit_adhesion_mode || "cash",
      date: m.droit_adhesion_paye_le,
    }));

    // Entrées : tickets de tombola vendus (article 14 — autres apports)
    const tickets = (tickRes.data || []).map((t) => ({
      id: "t" + t.id,
      sens: "entree",
      nature: "tombola",
      libelle: `Ticket tombola — ${t.membres?.nom || "—"}`,
      detail: t.numero || t.trimestre,
      montant: t.montant_paye || 0,
      mode: t.mode_paiement || "cash",
      date: t.created_at,
    }));

    // Sorties : lots de tombola remis en espèces.
    // Un lot en nature n'entraîne aucun décaissement : il n'a pas sa place
    // au livre de comptes, seulement une valeur estimée dans la page Tombola.
    const lots = (tirageRes.data || []).map((t) => ({
      id: "l" + t.id,
      sens: "sortie",
      nature: "lot",
      libelle: `Lot de tombola — ${t.lot_attribue || "—"}`,
      detail: t.trimestre,
      montant: t.valeur_lot || 0,
      mode: "interne",
      date: t.date_tirage || t.created_at,
    }));

    // Opérations diverses : dons et subventions d'un côté, frais de
    // représentation et de fonctionnement de l'autre (articles 14, 30 et 31)
    const toutesOperations = operRes.data || [];

    const recettesDiverses = toutesOperations
      .filter((o) => o.sens === "recette")
      .map((o) => ({
        id: "o" + o.id,
        sens: "entree",
        nature: "diverse",
        libelle: o.libelle,
        detail: libelleCategorie(o.categorie),
        montant: o.montant,
        mode: o.mode_paiement || "cash",
        date: o.date_operation,
      }));

    const depensesDiverses = toutesOperations
      .filter((o) => o.sens === "depense")
      .map((o) => ({
        id: "o" + o.id,
        sens: "sortie",
        nature: "diverse",
        libelle: o.libelle,
        detail: libelleCategorie(o.categorie),
        montant: o.montant,
        mode: o.mode_paiement || "cash",
        date: o.date_operation,
      }));

    // Sorties : aides versées
    const aides = (aideRes.data || []).map((a) => ({
      id: "a" + a.id,
      sens: "sortie",
      nature: "aide",
      libelle: `Aide sociale — ${a.membres?.nom || "—"}`,
      detail: libellesAide[a.type_aide] || a.type_aide,
      montant: a.montant_valide || 0,
      mode: "interne",
      date: a.decide_le || a.created_at,
    }));

    const toutes = [...cotisations, ...droits, ...tickets, ...recettesDiverses,
                    ...aides, ...lots, ...depensesDiverses]
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    setOperations(toutes);
    setExercicesDispo(!exoRes.error);
    // finitions.sql pas encore exécuté : la base tranchera au moment d'agir
    setDroitCloture(droitClotureRes.error ? true : Boolean(droitClotureRes.data));
    setExercices((exoRes.data || []).map((e) => ({
      ...e,
      annee: Number(e.annee),
      solde_ouverture: Number(e.solde_ouverture),
      total_entrees: Number(e.total_entrees),
      total_sorties: Number(e.total_sorties),
      solde_cloture: Number(e.solde_cloture),
    })));
    setLoading(false);
  }

  useEffect(() => { charger(); }, []);

  /* ---------- Exercice sélectionné ---------- */

  const enTout = annee === "tout";
  const exoParAnnee = Object.fromEntries(exercices.map((e) => [String(e.annee), e]));
  const dernierCloture = exercices.length ? Math.max(...exercices.map((e) => e.annee)) : null;
  const premierCloture = exercices.length ? Math.min(...exercices.map((e) => e.annee)) : null;

  const annees = [...new Set([
    ANNEE_COURANTE,
    ...operations.map(anneeDe),
    ...exercices.map((e) => String(e.annee)),
  ])].filter((a) => /^\d{4}$/.test(a)).sort().reverse();

  // Solde d'ouverture : solde figé du dernier exercice clôturé avant cette
  // année, plus ce qui s'est passé entre les deux ; sans clôture
  // antérieure, tout l'historique. Même règle que bilan_exercice en base.
  function ouvertureCalculee(an) {
    const n = Number(an);
    const base = exercices.filter((e) => e.annee < n).sort((a, b) => b.annee - a.annee)[0];
    if (base) {
      return base.solde_cloture + net(operations.filter((o) => {
        const y = Number(anneeDe(o));
        return y > base.annee && y < n;
      }));
    }
    return net(operations.filter((o) => Number(anneeDe(o)) < n));
  }

  const opsAnnee = enTout ? operations : operations.filter((o) => anneeDe(o) === annee);
  const entreesAnnee = opsAnnee.filter((o) => o.sens === "entree");
  const totalE = entreesAnnee.reduce((s, o) => s + o.montant, 0);
  const totalS = opsAnnee.filter((o) => o.sens === "sortie").reduce((s, o) => s + o.montant, 0);

  const exo = enTout ? null : exoParAnnee[annee] || null;
  // Exercice clôturé : on affiche les chiffres FIGÉS à la clôture.
  const ouverture = enTout ? 0 : (exo ? exo.solde_ouverture : ouvertureCalculee(annee));
  const entreesAff = exo ? exo.total_entrees : totalE;
  const sortiesAff = exo ? exo.total_sorties : totalS;
  const soldeAff = exo ? exo.solde_cloture : ouverture + totalE - totalS;
  const ecart = exo ? (totalE - totalS) - (exo.total_entrees - exo.total_sorties) : 0;

  const anneeNum = Number(annee);
  const estPassee = !enTout && anneeNum < Number(ANNEE_COURANTE);
  const avantPremiereCloture = !enTout && !exo && premierCloture !== null && anneeNum < premierCloture;
  const peutCloturer = exercicesDispo && estPassee && !exo && !avantPremiereCloture
    && (dernierCloture === null || anneeNum === dernierCloture + 1);
  const clotureBloquee = exercicesDispo && estPassee && !exo && !avantPremiereCloture && !peutCloturer;
  const peutRouvrir = exercicesDispo && droitCloture && exo && exo.annee === dernierCloture;

  const parNature = {
    cotisations: entreesAnnee.filter((o) => o.nature === "cotisation").reduce((s, o) => s + o.montant, 0),
    droits: entreesAnnee.filter((o) => o.nature === "droit_adhesion").reduce((s, o) => s + o.montant, 0),
    tombola: entreesAnnee.filter((o) => o.nature === "tombola").reduce((s, o) => s + o.montant, 0),
    diverses: entreesAnnee.filter((o) => o.nature === "diverse").reduce((s, o) => s + o.montant, 0),
  };

  const parMode = {};
  entreesAnnee.forEach((o) => { parMode[o.mode] = (parMode[o.mode] || 0) + o.montant; });

  const periodes = [...new Set(opsAnnee.map((o) => String(o.date).slice(0, 7)))].sort().reverse();

  const visibles = opsAnnee.filter((o) => {
    if (periode !== "toutes" && String(o.date).slice(0, 7) !== periode) return false;
    if (filtre === "entrees" && o.sens !== "entree") return false;
    if (filtre === "sorties" && o.sens !== "sortie") return false;
    if (query && !o.libelle.toLowerCase().includes(query.toLowerCase().trim())) return false;
    return true;
  });

  // Nouveau filtre : on repart des 10 opérations les plus récentes
  const cleSelection = `${annee}|${periode}|${filtre}|${query}`;
  useEffect(() => { setLimiteOps(PAR_TRANCHE); }, [cleSelection]);
  const opsAffichees = visibles.slice(0, limiteOps);

  // Totaux de la sélection courante
  const selE = visibles.filter((o) => o.sens === "entree").reduce((s, o) => s + o.montant, 0);
  const selS = visibles.filter((o) => o.sens === "sortie").reduce((s, o) => s + o.montant, 0);

  function changerAnnee(a) {
    setAnnee(a);
    setPeriode("toutes");
  }

  /* ---------- Clôture ---------- */

  async function ouvrirCloture() {
    setModal("cloture");
    setApercu(null);
    setObservations("");
    setErreurModal("");
    // Les chiffres de la clôture viennent du serveur, pas de cet écran :
    // ce sont eux qui seront figés.
    const { data, error } = await supabase.rpc("bilan_exercice", {
      p_org: params.organisation_id, p_annee: anneeNum,
    });
    if (error) setErreurModal(error.message);
    else setApercu(data);
  }

  async function confirmerCloture() {
    setEnvoi(true);
    setErreurModal("");
    const { data, error } = await supabase.rpc("cloturer_exercice", {
      p_org: params.organisation_id,
      p_annee: anneeNum,
      p_observations: observations.trim() || null,
    });
    setEnvoi(false);
    if (error) { setErreurModal(error.message); return; }
    setModal(null);
    genererBilanPDF(params, bilanDepuisRpc(data));
    await charger();
  }

  function ouvrirReouverture() {
    setModal("rouvrir");
    setMotif("");
    setErreurModal("");
  }

  async function confirmerReouverture() {
    if (motif.trim().length < 5) { setErreurModal("Indiquez le motif de la réouverture."); return; }
    setEnvoi(true);
    setErreurModal("");
    const { error } = await supabase.rpc("rouvrir_exercice", {
      p_org: params.organisation_id, p_annee: anneeNum, p_motif: motif.trim(),
    });
    setEnvoi(false);
    if (error) { setErreurModal(error.message); return; }
    setModal(null);
    await charger();
  }

  /* ---------- Export du livre ---------- */

  function exporterPDF() {
    const sigle = sansAccents(params.nom_mutuelle);
    const denomination = sansAccents(params.adresse || "");
    const localite = sansAccents(params.localite || "");

    const doc = new jsPDF();

    doc.setFillColor(13, 71, 161);
    doc.rect(0, 0, 210, 36, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(17);
    doc.setFont("helvetica", "bold");
    doc.text(sigle, 20, 14);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    if (denomination) doc.text(denomination, 20, 21);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("LIVRE DE COMPTES" + (enTout ? "" : " - EXERCICE " + annee), 20, 31);

    doc.setTextColor(26, 26, 23);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text("Genere le " + new Date().toLocaleDateString("fr-FR"), 20, 45);
    if (periode !== "toutes") {
      doc.text("Periode : " + sansAccents(formatPeriode(periode)), 110, 45);
    } else if (exo) {
      doc.text("Exercice cloture le " + new Date(exo.cloture_le).toLocaleDateString("fr-FR"), 110, 45);
    }

    // Balance
    doc.setFillColor(245, 247, 250);
    doc.rect(15, 51, 180, 24, "F");
    doc.setFont("helvetica", "bold");

    const colonnes = enTout
      ? [["ENTREES", entreesAff, [46, 125, 50]], ["SORTIES", sortiesAff, [211, 47, 47]],
         ["SOLDE", soldeAff, [13, 71, 161]]]
      : [["REPORT " + (anneeNum - 1), ouverture, [90, 90, 90]], ["ENTREES", entreesAff, [46, 125, 50]],
         ["SORTIES", sortiesAff, [211, 47, 47]], [exo ? "SOLDE DE CLOTURE" : "SOLDE", soldeAff, [13, 71, 161]]];
    const pas = 180 / colonnes.length;
    colonnes.forEach(([lib, val, couleur], i) => {
      const x = 21 + i * pas;
      doc.setTextColor(...couleur);
      doc.setFontSize(8);
      doc.text(lib, x, 59);
      doc.setFontSize(12);
      doc.text(montant(val) + " F", x, 68);
    });

    // En-tête du tableau
    doc.setFillColor(13, 71, 161);
    doc.rect(15, 82, 180, 8, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("DATE", 18, 87.5);
    doc.text("LIBELLE", 42, 87.5);
    doc.text("MODE", 122, 87.5);
    doc.text("TYPE", 150, 87.5);
    doc.text("MONTANT", 172, 87.5);

    let y = 96;
    doc.setFont("helvetica", "normal");

    visibles.forEach((o, i) => {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }
      if (i % 2 === 0) {
        doc.setFillColor(245, 247, 250);
        doc.rect(15, y - 4.5, 180, 7, "F");
      }
      doc.setTextColor(26, 26, 23);
      doc.setFontSize(7.5);
      doc.text(new Date(o.date).toLocaleDateString("fr-FR"), 18, y);
      doc.text(sansAccents(o.libelle).slice(0, 42), 42, y);
      doc.text(sansAccents(libelleMode(o.mode)).slice(0, 14), 122, y);

      if (o.sens === "entree") {
        doc.setTextColor(46, 125, 50);
        doc.text("Entree", 150, y);
        doc.text("+ " + montant(o.montant), 172, y);
      } else {
        doc.setTextColor(211, 47, 47);
        doc.text("Sortie", 150, y);
        doc.text("- " + montant(o.montant), 172, y);
      }
      y += 7;
    });

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFillColor(13, 71, 161);
      doc.rect(0, 282, 210, 15, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "normal");
      doc.text("Document genere par " + sigle + (localite ? " - " + localite : ""), 20, 290);
      doc.text(p + " / " + pages, 185, 290);
    }

    doc.save(
      "livre-comptes-" + motCle(sigle) + "-" + (enTout ? "" : annee + "-") +
      new Date().toISOString().slice(0, 10) + ".pdf"
    );
  }

  if (loading) {
    return (
      <div className="cp-wrap">
        <style>{CSS}</style>
        <div className="cp-skel cp-skel-lg" /><div className="cp-skel" />
      </div>
    );
  }

  return (
    <div className="cp-wrap">
      <style>{CSS}</style>

      {/* ---- Choix de l'exercice ---- */}
      <div className="cp-exo-barre">
        <label className="cp-exo-label" htmlFor="cp-annee">Exercice</label>
        <select
          id="cp-annee" value={annee}
          onChange={(e) => changerAnnee(e.target.value)}
          className="cp-select cp-select-exo"
        >
          {annees.map((a) => (
            <option key={a} value={a}>
              {a}{a === ANNEE_COURANTE ? " (en cours)" : exoParAnnee[a] ? " (clôturé)" : ""}
            </option>
          ))}
          <option value="tout">Tout l'historique</option>
        </select>
      </div>

      {/* ---- État de l'exercice ---- */}
      {exercicesDispo && !enTout && (
        <>
          {exo && (
            <div className="cp-exo cp-exo-clos">
              <Lock size={18} />
              <div className="cp-exo-texte">
                <strong>Exercice {annee} clôturé</strong>
                <span>
                  Le {new Date(exo.cloture_le).toLocaleDateString("fr-FR")} — chiffres figés.
                  Solde de {montant(exo.solde_cloture)} F reporté sur {anneeNum + 1}.
                </span>
              </div>
              <div className="cp-exo-actions">
                <button className="cp-btn" onClick={() => genererBilanPDF(params, bilanDepuisExercice(exo))}>
                  <FileText size={16} /> Bilan PDF
                </button>
                {peutRouvrir && (
                  <button className="cp-btn-ghost cp-btn-texte" onClick={ouvrirReouverture}>
                    <Unlock size={15} /> Rouvrir
                  </button>
                )}
              </div>
            </div>
          )}

          {exo && ecart !== 0 && (
            <div className="cp-exo cp-exo-alerte">
              <AlertTriangle size={18} />
              <div className="cp-exo-texte">
                <strong>Écart de {montant(Math.abs(ecart))} F depuis la clôture</strong>
                <span>
                  Des opérations de {annee} ont changé après la clôture. Les
                  chiffres affichés restent ceux arrêtés à la clôture ; le journal
                  ci-dessous montre la situation actuelle.
                </span>
              </div>
            </div>
          )}

          {peutCloturer && (
            <div className="cp-exo cp-exo-a-clore">
              <CalendarCheck size={18} />
              <div className="cp-exo-texte">
                <strong>L'exercice {annee} n'est pas encore clôturé</strong>
                <span>
                  La clôture fige les chiffres de {annee}, produit le bilan à
                  présenter en assemblée et reporte le solde sur {anneeNum + 1}.
                </span>
              </div>
              <div className="cp-exo-actions">
                {droitCloture ? (
                  <button className="cp-btn" onClick={ouvrirCloture}>
                    <Lock size={16} /> Clôturer {annee}
                  </button>
                ) : (
                  <span className="cp-exo-reserve">Réservé au Président et au Trésorier général</span>
                )}
              </div>
            </div>
          )}

          {clotureBloquee && (
            <div className="cp-exo cp-exo-info">
              <CalendarCheck size={18} />
              <div className="cp-exo-texte">
                <strong>Clôturez d'abord l'exercice {dernierCloture + 1}</strong>
                <span>Les exercices se clôturent dans l'ordre, une année après l'autre.</span>
              </div>
            </div>
          )}

          {avantPremiereCloture && (
            <div className="cp-exo cp-exo-info">
              <Lock size={18} />
              <div className="cp-exo-texte">
                <strong>Antérieur à la première clôture ({premierCloture})</strong>
                <span>
                  Ces opérations sont comprises dans le solde d'ouverture de
                  {" "}{premierCloture} et ne peuvent plus être modifiées.
                </span>
              </div>
            </div>
          )}

          {annee === ANNEE_COURANTE && (
            <div className="cp-exo cp-exo-info">
              <CalendarCheck size={18} />
              <div className="cp-exo-texte">
                <strong>Exercice {annee} en cours</strong>
                <span>Il pourra être clôturé à partir du 1er janvier {anneeNum + 1}.</span>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---- Balance ---- */}
      <section className="cp-balance">
        {!enTout && (
          <article className="cp-bal cp-bal-report">
            <span className="cp-bal-icon"><History size={19} /></span>
            <div>
              <div className="cp-bal-lab">Report de {anneeNum - 1}</div>
              <div className="cp-bal-val">{montant(ouverture)} <em>FCFA</em></div>
            </div>
          </article>
        )}

        <article className="cp-bal cp-bal-in">
          <span className="cp-bal-icon"><ArrowUpRight size={19} /></span>
          <div>
            <div className="cp-bal-lab">{enTout ? "Total des entrées" : `Entrées ${annee}`}</div>
            <div className="cp-bal-val">{montant(entreesAff)} <em>FCFA</em></div>
          </div>
        </article>

        <article className="cp-bal cp-bal-out">
          <span className="cp-bal-icon"><ArrowDownRight size={19} /></span>
          <div>
            <div className="cp-bal-lab">{enTout ? "Total des sorties" : `Sorties ${annee}`}</div>
            <div className="cp-bal-val">{montant(sortiesAff)} <em>FCFA</em></div>
          </div>
        </article>

        <article className="cp-bal cp-bal-solde">
          <div className="cp-bal-glow" />
          <span className="cp-bal-icon"><Wallet size={19} /></span>
          <div>
            <div className="cp-bal-lab">
              {enTout || annee === ANNEE_COURANTE
                ? "Solde de la caisse"
                : exo || avantPremiereCloture ? `Solde au 31/12/${annee}` : `Solde provisoire au 31/12/${annee}`}
            </div>
            <div className="cp-bal-val">{montant(soldeAff)} <em>FCFA</em></div>
          </div>
        </article>
      </section>

      {/* ---- Origine des ressources (article 14) ---- */}
      {totalE > 0 && (
        <section className="cp-card">
          <h3 className="cp-card-titre">
            Origine des ressources{enTout ? "" : ` — ${annee}`}
          </h3>
          <ul className="cp-natures">
            <li className="cp-nature">
              <span className="cp-nature-icon"><Banknote size={16} /></span>
              <div className="cp-nature-body">
                <span className="cp-nature-nom">Cotisations</span>
                <span className="cp-nature-val">{montant(parNature.cotisations)} F</span>
              </div>
            </li>
            <li className="cp-nature">
              <span className="cp-nature-icon"><Receipt size={16} /></span>
              <div className="cp-nature-body">
                <span className="cp-nature-nom">Droits d'adhésion</span>
                <span className="cp-nature-val">{montant(parNature.droits)} F</span>
              </div>
            </li>
            {parNature.tombola > 0 && (
              <li className="cp-nature">
                <span className="cp-nature-icon"><Ticket size={16} /></span>
                <div className="cp-nature-body">
                  <span className="cp-nature-nom">Tickets de tombola</span>
                  <span className="cp-nature-val">{montant(parNature.tombola)} F</span>
                </div>
              </li>
            )}
            {parNature.diverses > 0 && (
              <li className="cp-nature">
                <span className="cp-nature-icon"><HandCoins size={16} /></span>
                <div className="cp-nature-body">
                  <span className="cp-nature-nom">Dons et subventions</span>
                  <span className="cp-nature-val">{montant(parNature.diverses)} F</span>
                </div>
              </li>
            )}
          </ul>
          <p className="cp-note">
            Les dons, legs et subventions de l'article 14 se saisissent dans
            « Opérations diverses », au même titre que les frais de
            représentation et de fonctionnement.
          </p>
        </section>
      )}

      {/* ---- Répartition par mode ---- */}
      {Object.keys(parMode).length > 0 && (
        <section className="cp-card">
          <h3 className="cp-card-titre">Encaissements par mode de règlement</h3>
          <ul className="cp-modes">
            {Object.entries(parMode)
              .sort(([, a], [, b]) => b - a)
              .map(([mode, total]) => {
                const part = totalE ? (total / totalE) * 100 : 0;
                return (
                  <li key={mode} className="cp-mode">
                    <span className="cp-mode-icon">
                      {mode === "cash" || mode === "especes"
                        ? <Banknote size={16} />
                        : <Smartphone size={16} />}
                    </span>
                    <div className="cp-mode-body">
                      <div className="cp-mode-head">
                        <span className="cp-mode-nom">{libelleMode(mode)}</span>
                        <span className="cp-mode-val">{montant(total)} F</span>
                      </div>
                      <div className="cp-mode-barre">
                        <div style={{ width: `${part}%` }} />
                      </div>
                    </div>
                    <span className="cp-mode-part">{Math.round(part)}%</span>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      {/* ---- Outils ---- */}
      <div className="cp-tools">
        <div className="cp-search">
          <Search size={16} className="cp-search-icon" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une opération…"
            className="cp-input"
          />
        </div>

        <select
          value={periode}
          onChange={(e) => setPeriode(e.target.value)}
          className="cp-select"
        >
          <option value="toutes">{enTout ? "Toutes les périodes" : `Toute l'année ${annee}`}</option>
          {periodes.map((p) => (
            <option key={p} value={p}>{formatPeriode(p)}</option>
          ))}
        </select>

        <div className="cp-filtres">
          {FILTRES.map((f) => (
            <button
              key={f.id}
              className={`cp-filtre ${filtre === f.id ? "is-on" : ""}`}
              onClick={() => setFiltre(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="cp-actions">
          <button className="cp-btn-ghost" onClick={charger} title="Actualiser">
            <RefreshCw size={16} />
          </button>
          <button className="cp-btn" onClick={exporterPDF}>
            <Download size={16} /> Exporter
          </button>
        </div>
      </div>

      {/* ---- Journal ---- */}
      <section className="cp-card cp-card-flush">
        <header className="cp-journal-head">
          <span>{visibles.length} opération{visibles.length > 1 ? "s" : ""}</span>
          <span className="cp-journal-droite">
            <span className="cp-journal-totaux">
              <em className="is-in">+ {montant(selE)}</em>
              <em className="is-out">− {montant(selS)}</em>
            </span>
            <button className="cp-repli" onClick={basculerJournal} aria-expanded={!journalReplie}>
              {journalReplie ? <>Afficher <ChevronDown size={15} /></> : <>Réduire <ChevronUp size={15} /></>}
            </button>
          </span>
        </header>

        {journalReplie ? null : visibles.length === 0 ? (
          <div className="cp-vide">
            <Wallet size={34} color={PALETTE.grey300} />
            <div className="cp-vide-titre">Aucune opération</div>
            <div className="cp-vide-sub">
              Les encaissements et les aides versées apparaîtront ici.
            </div>
          </div>
        ) : (
          <>
          <ul className="cp-ops">
            {opsAffichees.map((o) => (
              <li key={o.id} className="cp-op">
                <span className={`cp-op-icon ${o.sens === "entree" ? "is-in" : "is-out"}`}>
                  {o.sens === "entree" ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                </span>

                <div className="cp-op-text">
                  <div className="cp-op-lib">{o.libelle}</div>
                  <div className="cp-op-meta">
                    {new Date(o.date).toLocaleDateString("fr-FR")} · {o.detail} · {libelleMode(o.mode)}
                  </div>
                </div>

                <span className={`cp-op-montant ${o.sens === "entree" ? "is-in" : "is-out"}`}>
                  {o.sens === "entree" ? "+" : "−"} {montant(o.montant)} F
                </span>
              </li>
            ))}
          </ul>
          <PlusDeLignes
            affichees={opsAffichees.length}
            total={visibles.length}
            onPlus={() => setLimiteOps((l) => l + PAR_TRANCHE)}
            onTout={() => setLimiteOps(visibles.length)}
            onMoins={() => setLimiteOps(PAR_TRANCHE)}
          />
          </>
        )}
      </section>

      {/* ---- Frais de service Babamoo (hors caisse) ---- */}
      <RelevesCommission />

      {/* ---- Registre des reçus ---- */}
      <RegistreRecus annee={enTout ? null : anneeNum} />

      {/* ---- Fenêtre : clôture ---- */}
      {modal === "cloture" && (
        <div className="cp-modal-fond" onClick={() => !envoi && setModal(null)}>
          <div className="cp-modal" onClick={(e) => e.stopPropagation()}>
            <button className="cp-modal-fermer" onClick={() => setModal(null)} disabled={envoi}>
              <X size={18} />
            </button>
            <h3 className="cp-modal-titre">Clôturer l'exercice {annee} ?</h3>

            {!apercu && !erreurModal && (
              <div className="cp-modal-attente"><Loader2 size={18} className="cp-spin" /> Calcul du bilan…</div>
            )}

            {apercu && (
              <>
                <table className="cp-bilan">
                  <tbody>
                    <tr className="cp-bilan-fort">
                      <td>Solde d'ouverture (report de {anneeNum - 1})</td>
                      <td>{montant(apercu.solde_ouverture)} F</td>
                    </tr>
                    <tr className="cp-bilan-sec"><td colSpan={2}>Entrées {annee}</td></tr>
                    {LIGNES_ENTREES.map(([cle, lib]) => (
                      <tr key={cle}><td>{lib}</td><td>{montant(apercu.entrees?.[cle])} F</td></tr>
                    ))}
                    <tr className="cp-bilan-total is-in">
                      <td>Total des entrées</td><td>+ {montant(apercu.total_entrees)} F</td>
                    </tr>
                    <tr className="cp-bilan-sec"><td colSpan={2}>Sorties {annee}</td></tr>
                    {LIGNES_SORTIES.map(([cle, lib]) => (
                      <tr key={cle}><td>{lib}</td><td>{montant(apercu.sorties?.[cle])} F</td></tr>
                    ))}
                    <tr className="cp-bilan-total is-out">
                      <td>Total des sorties</td><td>− {montant(apercu.total_sorties)} F</td>
                    </tr>
                    <tr className="cp-bilan-solde">
                      <td>Solde de clôture, reporté sur {anneeNum + 1}</td>
                      <td>{montant(apercu.solde_cloture)} F</td>
                    </tr>
                  </tbody>
                </table>

                <label className="cp-modal-label" htmlFor="cp-obs">Observations (facultatif)</label>
                <textarea
                  id="cp-obs" className="cp-modal-zone" rows={2} value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Ex : arrêté en assemblée générale du 15 janvier"
                />

                <p className="cp-modal-note">
                  Après la clôture, les opérations de {annee} ne pourront plus être
                  saisies, modifiées ni supprimées. Les arriérés de {annee} payés plus
                  tard resteront dus et seront comptés dans la caisse de l'année
                  où ils sont encaissés. Le bilan PDF se télécharge aussitôt.
                </p>
              </>
            )}

            {erreurModal && <div className="cp-modal-erreur">{erreurModal}</div>}

            <div className="cp-modal-pied">
              <button className="cp-btn-ghost cp-btn-texte" onClick={() => setModal(null)} disabled={envoi}>
                Annuler
              </button>
              <button className="cp-btn" onClick={confirmerCloture} disabled={envoi || !apercu}>
                {envoi ? <><Loader2 size={16} className="cp-spin" /> Clôture…</> : <><Lock size={16} /> Clôturer {annee}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Fenêtre : réouverture ---- */}
      {modal === "rouvrir" && (
        <div className="cp-modal-fond" onClick={() => !envoi && setModal(null)}>
          <div className="cp-modal" onClick={(e) => e.stopPropagation()}>
            <button className="cp-modal-fermer" onClick={() => setModal(null)} disabled={envoi}>
              <X size={18} />
            </button>
            <h3 className="cp-modal-titre">Rouvrir l'exercice {annee} ?</h3>
            <p className="cp-modal-note" style={{ marginTop: 0 }}>
              Les chiffres de {annee} redeviennent modifiables, le temps de
              corriger une erreur. Pensez à le clôturer de nouveau ensuite.
              La réouverture et son motif sont inscrits au journal.
            </p>
            <label className="cp-modal-label" htmlFor="cp-motif">Motif</label>
            <textarea
              id="cp-motif" className="cp-modal-zone" rows={3} value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Ex : dépense de décembre saisie avec un mauvais montant"
            />
            {erreurModal && <div className="cp-modal-erreur">{erreurModal}</div>}
            <div className="cp-modal-pied">
              <button className="cp-btn-ghost cp-btn-texte" onClick={() => setModal(null)} disabled={envoi}>
                Annuler
              </button>
              <button className="cp-btn cp-btn-danger" onClick={confirmerReouverture} disabled={envoi}>
                {envoi ? <><Loader2 size={16} className="cp-spin" /> Réouverture…</> : <><Unlock size={16} /> Rouvrir {annee}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Bilan de l'exercice (PDF) ---------------- */

const LIGNES_ENTREES = [
  ["cotisations", "Cotisations"],
  ["droits", "Droits d'adhésion"],
  ["tombola", "Tickets de tombola"],
  ["diverses", "Dons, subventions et recettes diverses"],
];

const LIGNES_SORTIES = [
  ["aides", "Aides sociales versées"],
  ["lots", "Lots de tombola en espèces"],
  ["depenses", "Dépenses de fonctionnement et de représentation"],
];

function bilanDepuisExercice(e) {
  return {
    annee: e.annee,
    solde_ouverture: e.solde_ouverture,
    entrees: e.detail?.entrees || {},
    sorties: e.detail?.sorties || {},
    total_entrees: e.total_entrees,
    total_sorties: e.total_sorties,
    solde_cloture: e.solde_cloture,
    cloture_le: e.cloture_le,
    observations: e.observations,
  };
}

function bilanDepuisRpc(b) {
  const c = b?.cloture || {};
  return {
    annee: b.annee,
    solde_ouverture: Number(c.solde_ouverture ?? b.solde_ouverture),
    entrees: c.detail?.entrees || b.entrees || {},
    sorties: c.detail?.sorties || b.sorties || {},
    total_entrees: Number(c.total_entrees ?? b.total_entrees),
    total_sorties: Number(c.total_sorties ?? b.total_sorties),
    solde_cloture: Number(c.solde_cloture ?? b.solde_cloture),
    cloture_le: c.cloture_le || new Date().toISOString(),
    observations: c.observations || null,
  };
}

function genererBilanPDF(params, b) {
  const sigle = sansAccents(params.nom_mutuelle);
  const denomination = sansAccents(params.adresse || "");
  const localite = sansAccents(params.localite || "");
  const an = Number(b.annee);

  const doc = new jsPDF();

  doc.setFillColor(13, 71, 161);
  doc.rect(0, 0, 210, 36, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont("helvetica", "bold");
  doc.text(sigle, 20, 14);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  if (denomination) doc.text(denomination, 20, 21);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text("BILAN DE L'EXERCICE " + an, 20, 31);

  doc.setTextColor(26, 26, 23);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.text("Du 01/01/" + an + " au 31/12/" + an, 20, 46);
  doc.text("Cloture le " + new Date(b.cloture_le).toLocaleDateString("fr-FR"), 130, 46);

  let y = 58;
  const ligne = (lib, val, { gras = false, fond = null, couleur = [26, 26, 23] } = {}) => {
    if (fond) { doc.setFillColor(...fond); doc.rect(15, y - 5.5, 180, 8.5, "F"); }
    doc.setFont("helvetica", gras ? "bold" : "normal");
    doc.setTextColor(...couleur);
    doc.text(sansAccents(lib), 20, y);
    doc.text(val, 190, y, { align: "right" });
    y += 8.5;
  };
  const titre = (t, couleur) => {
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...couleur);
    doc.text(sansAccents(t), 20, y);
    doc.setDrawColor(...couleur);
    doc.line(20, y + 2, 190, y + 2);
    doc.setFontSize(9.5);
    y += 9;
  };

  ligne("Solde d'ouverture (report de l'exercice " + (an - 1) + ")",
        montant(b.solde_ouverture) + " F", { gras: true, fond: [245, 247, 250] });

  titre("RESSOURCES (ENTREES)", [46, 125, 50]);
  LIGNES_ENTREES.forEach(([cle, lib]) => ligne(lib, montant(Number(b.entrees?.[cle] || 0)) + " F"));
  ligne("Total des entrees", "+ " + montant(b.total_entrees) + " F",
        { gras: true, fond: [232, 245, 233], couleur: [46, 125, 50] });

  titre("EMPLOIS (SORTIES)", [211, 47, 47]);
  LIGNES_SORTIES.forEach(([cle, lib]) => ligne(lib, montant(Number(b.sorties?.[cle] || 0)) + " F"));
  ligne("Total des sorties", "- " + montant(b.total_sorties) + " F",
        { gras: true, fond: [253, 236, 234], couleur: [211, 47, 47] });

  y += 6;
  doc.setFillColor(13, 71, 161);
  doc.rect(15, y - 6.5, 180, 12, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text("SOLDE DE CLOTURE au 31/12/" + an, 20, y + 1);
  doc.text(montant(b.solde_cloture) + " F", 190, y + 1, { align: "right" });
  y += 12;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text(
    montant(b.solde_ouverture) + " + " + montant(b.total_entrees) + " - " +
    montant(b.total_sorties) + " = " + montant(b.solde_cloture) +
    " F, reporte comme solde d'ouverture de l'exercice " + (an + 1) + ".",
    20, y
  );
  y += 10;

  if (b.observations) {
    doc.setTextColor(26, 26, 23);
    doc.setFont("helvetica", "bold");
    doc.text("Observations", 20, y);
    doc.setFont("helvetica", "normal");
    const lignes = doc.splitTextToSize(sansAccents(b.observations), 170);
    doc.text(lignes, 20, y + 6);
    y += 8 + lignes.length * 5;
  }

  // Signatures
  y = Math.max(y + 14, 230);
  doc.setTextColor(26, 26, 23);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Le Tresorier", 35, y);
  doc.text("Le President", 140, y);
  doc.setDrawColor(180, 180, 180);
  doc.line(25, y + 22, 85, y + 22);
  doc.line(130, y + 22, 190, y + 22);

  doc.setFillColor(13, 71, 161);
  doc.rect(0, 282, 210, 15, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.text("Document genere par " + sigle + (localite ? " - " + localite : "") +
           " - chiffres figes a la cloture", 20, 290);

  doc.save("bilan-" + an + "-" + motCle(sigle) + ".pdf");
}

/* ---------------- Utilitaires ---------------- */

function montant(v) {
  return (v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function libelleCategorie(c) {
  const map = {
    don: "Don", legs: "Legs", subvention: "Subvention",
    cotisation_exceptionnelle: "Cotisation exceptionnelle",
    autre_recette: "Autre recette",
    representation: "Représentation", fete_ceremonie: "Fête et cérémonie",
    fonctionnement: "Fonctionnement", achat_lot: "Achat de lot",
    autre_depense: "Autre dépense",
  };
  return map[c] || c;
}

function libelleMode(m) {
  const map = {
    cash: "Espèces",
    especes: "Espèces",
    orange_money: "Orange Money",
    mtn_money: "MTN Money",
    moov_money: "Moov Money",
    mobile_money: "Mobile money",
    wave: "Wave",
    virement: "Virement",
    prelevement: "Prélèvement sur intéressements",
    interne: "Virement interne",
  };
  return map[m] || m;
}

// jsPDF en police standard ne rend pas les accents : on les retire à l'export
function sansAccents(texte) {
  return String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function motCle(texte) {
  return sansAccents(texte)
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function formatPeriode(p) {
  const mois = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const [annee, m] = String(p).split("-");
  const index = parseInt(m, 10) - 1;
  return mois[index] ? `${mois[index]} ${annee}` : p;
}

/* ---------------- Styles ---------------- */

const CSS = `
.cp-wrap{
  padding:${S.xl}px; display:flex; flex-direction:column; gap:${S.lg}px;
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text};
}
@media (max-width:640px){ .cp-wrap{ padding:${S.lg}px; } }

/* ---- Balance ---- */
.cp-balance{
  display:grid; gap:${S.md}px;
  grid-template-columns:repeat(auto-fit, minmax(230px, 1fr));
}
.cp-bal{
  position:relative; overflow:hidden;
  display:flex; align-items:center; gap:${S.md}px;
  border-radius:${R.xl}px; padding:${S.lg}px;
  border:1px solid ${C.border}; background:${C.surface};
  box-shadow:${SHADOW.xs};
}
.cp-bal-icon{
  width:44px; height:44px; border-radius:${R.md}px; flex-shrink:0;
  display:flex; align-items:center; justify-content:center;
}
.cp-bal-lab{ font-size:12.5px; opacity:.78; }
.cp-bal-val{ font-size:21px; font-weight:700; letter-spacing:-.02em; margin-top:3px; }
.cp-bal-val em{ font-style:normal; font-size:12px; font-weight:600; opacity:.6; margin-left:4px; }
.cp-bal-in .cp-bal-icon{ background:#DCFCE7; color:${C.success}; }
.cp-bal-in .cp-bal-val{ color:${C.success}; }
.cp-bal-out .cp-bal-icon{ background:#FEE2E2; color:${C.danger}; }
.cp-bal-out .cp-bal-val{ color:${C.danger}; }
.cp-bal-solde{
  background:linear-gradient(135deg, ${PALETTE.blue800}, ${PALETTE.blue600});
  border-color:transparent; color:#fff; box-shadow:${SHADOW.md};
}
.cp-bal-solde .cp-bal-icon{ background:rgba(255,255,255,.18); color:#fff; }
.cp-bal-glow{
  position:absolute; width:150px; height:150px; border-radius:50%;
  background:rgba(255,255,255,.08); right:-50px; top:-60px;
}

/* ---- Cartes ---- */
.cp-card{
  background:${C.surface}; border:1px solid ${C.border};
  border-radius:${R.xl}px; padding:${S.lg}px; box-shadow:${SHADOW.xs};
}
.cp-card-flush{ padding:0; overflow:hidden; }
.cp-card-titre{ font-size:15.5px; font-weight:600; margin:0 0 ${S.lg}px; letter-spacing:-.01em; }
.cp-note{
  font-size:12.5px; color:${C.textSubtle};
  line-height:1.55; margin:${S.md}px 0 0;
}

/* ---- Origine des ressources ---- */
.cp-natures{
  list-style:none; margin:0; padding:0; display:grid; gap:${S.md}px;
  grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));
}
.cp-nature{
  display:flex; align-items:center; gap:${S.md}px;
  background:${C.bg}; border-radius:${R.md}px; padding:${S.md}px ${S.lg}px;
}
.cp-nature-icon{
  width:36px; height:36px; border-radius:${R.sm}px; flex-shrink:0;
  background:${C.surface}; color:${C.primary};
  display:flex; align-items:center; justify-content:center;
  box-shadow:${SHADOW.xs};
}
.cp-nature-body{ display:flex; flex-direction:column; min-width:0; }
.cp-nature-nom{ font-size:13px; color:${C.textSubtle}; }
.cp-nature-val{ font-size:16px; font-weight:700; color:${C.text}; margin-top:2px; }

/* ---- Modes de règlement ---- */
.cp-modes{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:${S.md}px; }
.cp-mode{ display:flex; align-items:center; gap:${S.md}px; }
.cp-mode-icon{
  width:36px; height:36px; border-radius:${R.sm}px; flex-shrink:0;
  background:${PALETTE.blue50}; color:${C.primary};
  display:flex; align-items:center; justify-content:center;
}
.cp-mode-body{ flex:1; min-width:0; }
.cp-mode-head{ display:flex; justify-content:space-between; gap:${S.md}px; }
.cp-mode-nom{ font-size:13.5px; font-weight:600; }
.cp-mode-val{ font-size:13.5px; font-weight:700; color:${C.success}; }
.cp-mode-barre{
  height:6px; border-radius:${R.pill}px; background:${PALETTE.grey200};
  margin-top:6px; overflow:hidden;
}
.cp-mode-barre div{
  height:100%; border-radius:${R.pill}px;
  background:linear-gradient(90deg, ${C.primary}, ${C.primaryLight});
  transition:width .5s ease;
}
.cp-mode-part{
  flex-shrink:0; font-size:12.5px; font-weight:700;
  color:${C.textSubtle}; min-width:38px; text-align:right;
}

/* ---- Outils ---- */
.cp-tools{ display:flex; gap:${S.md}px; flex-wrap:wrap; align-items:center; }
.cp-search{ position:relative; flex:1; min-width:200px; max-width:320px; }
.cp-search-icon{ position:absolute; left:14px; top:50%; transform:translateY(-50%); color:${C.textSubtle}; }
.cp-input{
  width:100%; box-sizing:border-box; padding:12px 16px 12px 42px;
  border:1.5px solid ${C.border}; border-radius:${R.md}px;
  background:${C.surface}; font-family:inherit; font-size:14.5px;
  color:${C.text}; outline:none; transition:border-color .15s ease, box-shadow .15s ease;
}
.cp-input:focus{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }
.cp-select{
  padding:12px 14px; border:1.5px solid ${C.border}; border-radius:${R.md}px;
  background:${C.surface}; font-family:inherit; font-size:14px;
  color:${C.textMuted}; cursor:pointer; outline:none;
}
.cp-select:focus{ border-color:${C.primary}; }
.cp-filtres{ display:flex; gap:3px; background:${C.bg}; padding:3px; border-radius:${R.md}px; }
.cp-filtre{
  border:none; background:transparent; cursor:pointer;
  padding:9px 15px; border-radius:${R.sm}px;
  font-family:inherit; font-size:13px; font-weight:600; color:${C.textSubtle};
  transition:all .16s ease;
}
.cp-filtre.is-on{ background:${C.surface}; color:${C.primary}; box-shadow:${SHADOW.xs}; }
.cp-actions{ margin-left:auto; display:flex; gap:${S.sm}px; }
.cp-btn{
  display:flex; align-items:center; gap:8px;
  background:${C.primary}; color:#fff; border:none;
  border-radius:${R.md}px; padding:12px 18px; cursor:pointer;
  font-family:inherit; font-size:14px; font-weight:600; box-shadow:${SHADOW.sm};
  transition:background .18s ease;
}
.cp-btn:hover{ background:${C.primaryDark}; }
.cp-btn-ghost{
  background:${C.surface}; border:1.5px solid ${C.border}; color:${C.textMuted};
  border-radius:${R.md}px; padding:12px; cursor:pointer; display:flex;
  transition:color .16s ease, border-color .16s ease;
}
.cp-btn-ghost:hover{ color:${C.primary}; border-color:${C.primary}; }

/* ---- Sections repliables et « afficher plus » (aussi utilisés par
        RelevesCommission et RegistreRecus) ---- */
.cp-repli{
  display:inline-flex; align-items:center; gap:4px; border:1px solid ${C.border};
  background:${C.surface}; color:${C.textMuted}; border-radius:999px;
  padding:5px 10px 5px 12px; font-family:inherit; font-size:12px; font-weight:600; cursor:pointer;
  white-space:nowrap;
}
.cp-repli:hover{ color:${C.primary}; border-color:${C.primary}; }
.cp-plus{
  display:flex; align-items:center; justify-content:space-between; gap:${S.sm}px; flex-wrap:wrap;
  padding:10px ${S.lg}px; border-top:1px solid ${C.border}; background:${C.bg};
  font-size:12.5px; color:${C.textSubtle};
}
.cp-plus-actions{ display:flex; gap:6px; }
.cp-plus button{
  border:none; background:none; color:${C.primary}; font-family:inherit;
  font-size:12.5px; font-weight:600; cursor:pointer; padding:4px 6px; border-radius:6px;
}
.cp-plus button:hover{ background:${C.primarySoft}; }

/* ---- Journal ---- */
.cp-journal-head{
  display:flex; align-items:center; justify-content:space-between;
  padding:${S.md}px ${S.lg}px; background:${C.bg};
  border-bottom:1px solid ${C.border};
  font-size:13px; color:${C.textSubtle}; font-weight:600;
}
.cp-journal-droite{ display:flex; align-items:center; gap:${S.md}px; }
.cp-journal-totaux{ display:flex; gap:${S.lg}px; }
.cp-journal-totaux em{ font-style:normal; font-weight:700; }
.cp-journal-totaux .is-in{ color:${C.success}; }
.cp-journal-totaux .is-out{ color:${C.danger}; }

.cp-ops{ list-style:none; margin:0; padding:0; }
.cp-op{
  display:flex; align-items:center; gap:${S.md}px;
  padding:${S.md}px ${S.lg}px; border-bottom:1px solid ${C.border};
}
.cp-op:last-child{ border-bottom:none; }
.cp-op-icon{
  width:36px; height:36px; border-radius:50%; flex-shrink:0;
  display:flex; align-items:center; justify-content:center;
}
.cp-op-icon.is-in{ background:#DCFCE7; color:${C.success}; }
.cp-op-icon.is-out{ background:#FEE2E2; color:${C.danger}; }
.cp-op-text{ flex:1; min-width:0; }
.cp-op-lib{
  font-size:14.5px; font-weight:600;
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.cp-op-meta{ font-size:12.5px; color:${C.textSubtle}; margin-top:2px; }
.cp-op-montant{
  flex-shrink:0; font-size:14.5px; font-weight:700;
  font-family:'JetBrains Mono',monospace; white-space:nowrap;
}
.cp-op-montant.is-in{ color:${C.success}; }
.cp-op-montant.is-out{ color:${C.danger}; }

/* ---- Divers ---- */
.cp-vide{
  display:flex; flex-direction:column; align-items:center; text-align:center;
  padding:${S.xxxl}px ${S.lg}px; gap:${S.sm}px;
}
.cp-vide-titre{ font-size:15.5px; font-weight:600; margin-top:${S.sm}px; }
.cp-vide-sub{ font-size:13.5px; color:${C.textSubtle}; max-width:38ch; line-height:1.55; }
.cp-skel{
  height:130px; border-radius:${R.xl}px;
  background:linear-gradient(90deg,#EDF1F6 25%,#F7F9FC 50%,#EDF1F6 75%);
  background-size:200% 100%; animation:cpShim 1.4s infinite;
}
.cp-skel-lg{ height:110px; }
@keyframes cpShim{ from{ background-position:200% 0; } to{ background-position:-200% 0; } }
/* ---- Exercice ---- */
.cp-exo-barre{ display:flex; align-items:center; gap:${S.md}px; flex-wrap:wrap; }
.cp-exo-label{ font-size:13px; font-weight:700; color:${C.textMuted}; text-transform:uppercase; letter-spacing:.06em; }
.cp-select-exo{ font-weight:700; color:${C.text}; min-width:180px; }
.cp-exo{
  display:flex; align-items:center; gap:${S.md}px; flex-wrap:wrap;
  border-radius:${R.lg}px; padding:${S.md}px ${S.lg}px; border:1px solid ${C.border};
}
.cp-exo > svg{ flex-shrink:0; }
.cp-exo-texte{ display:flex; flex-direction:column; gap:2px; flex:1; min-width:220px; }
.cp-exo-texte strong{ font-size:14.5px; color:${C.text}; }
.cp-exo-texte span{ font-size:13px; color:${C.textMuted}; line-height:1.5; }
.cp-exo-actions{ display:flex; gap:${S.sm}px; flex-wrap:wrap; }
.cp-exo-reserve{ font-size:12.5px; font-weight:600; color:${C.textMuted}; }
.cp-exo-clos{ background:${PALETTE.blue50}; border-color:${PALETTE.blue100}; color:${C.primary}; }
.cp-exo-a-clore{ background:${C.warningSoft}; border-color:${C.warning}44; color:${C.warning}; }
.cp-exo-alerte{ background:${C.dangerSoft}; border-color:${C.danger}33; color:${C.danger}; }
.cp-exo-info{ background:${C.surface}; color:${C.textSubtle}; }
.cp-bal-report .cp-bal-icon{ background:${PALETTE.grey200}; color:${C.textMuted}; }
.cp-bal-report .cp-bal-val{ color:${C.textMuted}; }
.cp-btn-texte{ padding:11px 15px; gap:7px; align-items:center; font-family:inherit; font-size:14px; font-weight:600; }
.cp-btn:disabled, .cp-btn-ghost:disabled{ opacity:.6; cursor:not-allowed; }
.cp-btn-danger{ background:${C.danger}; }
.cp-btn-danger:hover{ background:${C.danger}; filter:brightness(.92); }
.cp-spin{ animation:cpSpin 1s linear infinite; }
@keyframes cpSpin{ to{ transform:rotate(360deg); } }

/* ---- Fenêtres ---- */
.cp-modal-fond{
  position:fixed; inset:0; z-index:1000; background:rgba(15,23,42,.5);
  display:flex; align-items:center; justify-content:center; padding:${S.lg}px;
}
.cp-modal{
  position:relative; width:100%; max-width:520px; max-height:90vh; overflow:auto;
  background:${C.surface}; border-radius:${R.xl}px; padding:${S.xl}px; box-shadow:${SHADOW.md};
}
.cp-modal-fermer{
  position:absolute; top:14px; right:14px; background:none; border:none;
  color:${C.textSubtle}; cursor:pointer; display:flex; padding:4px;
}
.cp-modal-titre{ font-size:18px; font-weight:700; margin:0 0 ${S.lg}px; padding-right:30px; }
.cp-modal-attente{ display:flex; align-items:center; gap:8px; color:${C.textSubtle}; font-size:14px; padding:${S.lg}px 0; }
.cp-bilan{ width:100%; border-collapse:collapse; font-size:13.5px; margin-bottom:${S.lg}px; }
.cp-bilan td{ padding:7px 4px; border-bottom:1px solid ${C.border}; }
.cp-bilan td:last-child{ text-align:right; white-space:nowrap; font-family:'JetBrains Mono',monospace; font-size:13px; }
.cp-bilan-sec td{
  padding-top:${S.md}px; border-bottom:none; font-size:11.5px; font-weight:700;
  text-transform:uppercase; letter-spacing:.06em; color:${C.textSubtle};
}
.cp-bilan-fort td{ font-weight:700; background:${C.bg}; }
.cp-bilan-total td{ font-weight:700; }
.cp-bilan-total.is-in td{ color:${C.success}; }
.cp-bilan-total.is-out td{ color:${C.danger}; }
.cp-bilan-solde td{ font-weight:700; background:${C.primary}; color:#fff; border-bottom:none; padding:10px 8px; }
.cp-modal-label{ display:block; font-size:13px; font-weight:600; color:${C.textMuted}; margin-bottom:6px; }
.cp-modal-zone{
  width:100%; box-sizing:border-box; padding:10px 12px; resize:vertical;
  border:1.5px solid ${C.border}; border-radius:${R.md}px; font-family:inherit; font-size:14px;
  color:${C.text}; background:${C.surface}; outline:none;
}
.cp-modal-zone:focus{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }
.cp-modal-note{ font-size:12.5px; color:${C.textSubtle}; line-height:1.55; margin:${S.md}px 0 0; }
.cp-modal-erreur{
  margin-top:${S.md}px; background:${C.dangerSoft}; color:${C.danger};
  border-radius:${R.md}px; padding:10px 12px; font-size:13.5px; line-height:1.5;
}
.cp-modal-pied{ display:flex; justify-content:flex-end; gap:${S.sm}px; margin-top:${S.lg}px; flex-wrap:wrap; }

*:focus-visible{ outline:2px solid ${C.primary}; outline-offset:2px; }
`;