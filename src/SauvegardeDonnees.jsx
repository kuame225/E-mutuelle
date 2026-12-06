import React, { useState } from "react";
import { Database, Download, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { supabase } from "./supabaseClient";
import { C, R, S, PALETTE } from "./theme";

/**
 * Sauvegarde complète d'une organisation, en un fichier Excel.
 *
 * Un onglet par sujet, des en-têtes en français, des dates lisibles. Tout
 * est lu avec les droits de la personne connectée : elle n'exporte que ce
 * qu'elle voit déjà dans l'application, jamais les données d'une autre
 * organisation. Chaque export est inscrit au journal, car le fichier
 * contient des données personnelles des membres.
 */
export default function SauvegardeDonnees({ organisationId, sigle }) {
  const [etat, setEtat] = useState("repos"); // repos | en_cours | fait | erreur
  const [etape, setEtape] = useState("");
  const [erreur, setErreur] = useState("");
  const [resume, setResume] = useState(null);

  async function exporter() {
    setEtat("en_cours");
    setErreur("");
    setResume(null);

    try {
      // Chargée seulement au clic : la bibliothèque est lourde
      const XLSX = await import("xlsx");
      const classeur = XLSX.utils.book_new();
      const compte = {};

      const ajouter = (nom, lignes) => {
        compte[nom] = lignes.length;
        const feuille = lignes.length
          ? XLSX.utils.json_to_sheet(lignes)
          : XLSX.utils.aoa_to_sheet([["Aucune donnée"]]);
        // Largeur de colonne d'après le contenu (plafonnée)
        if (lignes.length) {
          feuille["!cols"] = Object.keys(lignes[0]).map((cle) => ({
            wch: Math.min(45, Math.max(cle.length, ...lignes.slice(0, 200).map((l) => String(l[cle] ?? "").length)) + 2),
          }));
        }
        XLSX.utils.book_append_sheet(classeur, feuille, nom);
      };

      // --- Membres -------------------------------------------------------
      setEtape("Membres…");
      const membres = await toutLire((de, a) => supabase.from("membres").select("*")
        .eq("organisation_id", organisationId).order("nom").range(de, a));
      const nomDe = Object.fromEntries(membres.map((m) => [m.id, m.nom]));
      ajouter("Membres", membres.map((m) => ({
        "Nom": m.nom,
        "Téléphone": m.telephone || "",
        "E-mail": m.email || "",
        "Poste": m.poste || "",
        "Service": m.service || "",
        "Date d'adhésion": date(m.date_adhesion),
        "Statut cotisation": m.statut_cotisation || "",
        "Actif": m.actif ? "Oui" : "Non",
        "Droit d'adhésion (F)": m.droit_adhesion_montant ?? "",
        "Droit payé le": date(m.droit_adhesion_paye_le),
        "Sortie": m.sortie_motif || "",
        "Sortie le": date(m.sortie_le),
        "Espace activé": m.user_id ? "Oui" : "Non",
        "Identifiant": m.id,
      })));

      // --- Cotisations ---------------------------------------------------
      setEtape("Cotisations…");
      const cotisations = await toutLire((de, a) => supabase.from("cotisations").select("*")
        .eq("organisation_id", organisationId).order("periode").range(de, a));
      ajouter("Cotisations", cotisations.map((c) => ({
        "Membre": nomDe[c.membre_id] || "",
        "Période": c.type === "exceptionnelle" ? (c.motif || c.periode) : c.periode,
        "Type": c.type === "exceptionnelle" ? "Exceptionnelle" : "Mensuelle",
        "Montant dû (F)": c.montant_du ?? 0,
        "Montant payé (F)": c.montant_paye ?? 0,
        "Statut": c.statut || "",
        "Date limite": date(c.date_limite),
        "Identifiant": c.id,
      })));

      // --- Paiements ------------------------------------------------------
      setEtape("Paiements…");
      const paiements = await toutLire((de, a) => supabase.from("paiements")
        .select("*, cotisations!inner(membre_id, periode, type, motif, organisation_id)")
        .eq("cotisations.organisation_id", organisationId)
        .order("created_at").range(de, a));
      ajouter("Paiements", paiements.map((p) => ({
        "Date": dateHeure(p.created_at),
        "Membre": nomDe[p.cotisations?.membre_id] || "",
        "Pour": p.cotisations?.type === "exceptionnelle" ? (p.cotisations?.motif || "") : (p.cotisations?.periode || ""),
        "Montant (F)": p.montant ?? 0,
        "Mode": p.mode_paiement || "",
        "Référence": p.reference_transaction || "",
        "Statut": p.statut_transaction || "",
      })));

      // --- Aides sociales -----------------------------------------------
      setEtape("Aides…");
      const aides = await toutLire((de, a) => supabase.from("aides_sociales").select("*")
        .eq("organisation_id", organisationId).order("created_at").range(de, a));
      ajouter("Aides", aides.map((x) => ({
        "Demandée le": date(x.created_at),
        "Membre": nomDe[x.membre_id] || "",
        "Type": x.type_aide || "",
        "Montant demandé (F)": x.montant_demande ?? "",
        "Montant validé (F)": x.montant_valide ?? "",
        "Statut": x.statut || "",
        "Décidée le": date(x.decide_le),
        "Description": x.description || "",
      })));

      // --- Opérations diverses -----------------------------------------
      setEtape("Opérations diverses…");
      const operations = await toutLire((de, a) => supabase.from("operations_diverses").select("*")
        .eq("organisation_id", organisationId).order("date_operation").range(de, a));
      ajouter("Opérations diverses", operations.map((o) => ({
        "Date": date(o.date_operation),
        "Sens": o.sens === "recette" ? "Recette" : "Dépense",
        "Libellé": o.libelle || "",
        "Catégorie": o.categorie || "",
        "Montant (F)": o.montant ?? 0,
        "Mode": o.mode_paiement || "",
      })));

      // --- Paiements déclarés par les membres ----------------------------
      setEtape("Paiements déclarés…");
      const declarations = await toutLire((de, a) => supabase.from("declarations_paiement").select("*")
        .eq("organisation_id", organisationId).order("created_at").range(de, a), true);
      ajouter("Paiements déclarés", declarations.map((d) => ({
        "Déclaré le": dateHeure(d.created_at),
        "Membre": nomDe[d.membre_id] || "",
        "Montant (F)": d.montant ?? "",
        "Moyen": d.moyen || d.mode_paiement || "",
        "Référence": d.reference || "",
        "Statut": d.statut || "",
        "Motif du refus": d.motif_rejet || "",
      })));

      // --- Exercices clôturés ---------------------------------------------
      setEtape("Exercices…");
      const exercices = await toutLire((de, a) => supabase.from("exercices").select("*")
        .eq("organisation_id", organisationId).order("annee").range(de, a), true);
      ajouter("Exercices clôturés", exercices.map((e) => ({
        "Année": e.annee,
        "Solde d'ouverture (F)": Number(e.solde_ouverture),
        "Entrées (F)": Number(e.total_entrees),
        "Sorties (F)": Number(e.total_sorties),
        "Solde de clôture (F)": Number(e.solde_cloture),
        "Clôturé le": date(e.cloture_le),
        "Observations": e.observations || "",
      })));

      // --- Page de garde --------------------------------------------------
      const garde = XLSX.utils.aoa_to_sheet([
        [`Sauvegarde — ${sigle || "Organisation"}`],
        [`Établie le ${new Date().toLocaleString("fr-FR")}`],
        [],
        ["Onglet", "Lignes"],
        ...Object.entries(compte).map(([k, v]) => [k, v]),
        [],
        ["Ce fichier contient des données personnelles des membres. Conservez-le en lieu sûr."],
      ]);
      garde["!cols"] = [{ wch: 34 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(classeur, garde, "Sommaire");
      // Le sommaire en premier
      classeur.SheetNames.unshift(classeur.SheetNames.pop());

      setEtape("Création du fichier…");
      const nomFichier = `sauvegarde-${motCle(sigle || "organisation")}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(classeur, nomFichier, { compression: true });

      // Traçabilité : un export de données personnelles se note au journal
      const { data: u } = await supabase.auth.getUser();
      if (u?.user) {
        await supabase.from("journal_activite").insert({
          user_id: u.user.id,
          organisation_id: organisationId,
          type_evenement: "sauvegarde_exportee",
          details: compte,
        });
      }

      setResume(compte);
      setEtat("fait");
    } catch (e) {
      setErreur(e?.message || String(e));
      setEtat("erreur");
    }
  }

  return (
    <div className="sv-zone">
      <style>{CSS}</style>
      <div className="sv-texte">
        Un fichier Excel avec un onglet par sujet : membres, cotisations, paiements,
        aides, opérations diverses, paiements déclarés et exercices clôturés. Les
        données de votre organisation vous appartiennent : gardez-en une copie, par
        exemple après chaque assemblée générale.
      </div>

      <button className="sv-btn" onClick={exporter} disabled={etat === "en_cours"}>
        {etat === "en_cours"
          ? <><Loader2 size={16} className="sv-spin" /> {etape || "Préparation…"}</>
          : <><Download size={16} /> Télécharger une sauvegarde</>}
      </button>

      {etat === "fait" && resume && (
        <div className="sv-ok">
          <CheckCircle2 size={16} />
          <span>
            Sauvegarde téléchargée : {resume["Membres"]} membre(s),{" "}
            {resume["Cotisations"]} cotisation(s), {resume["Paiements"]} paiement(s).
          </span>
        </div>
      )}

      {etat === "erreur" && (
        <div className="sv-err"><AlertCircle size={16} /> <span>La sauvegarde a échoué : {erreur}</span></div>
      )}

      <div className="sv-note">
        <Database size={13} />
        Le fichier contient des données personnelles. Chaque téléchargement est inscrit au journal.
      </div>
    </div>
  );
}

/* Lit une table par tranches de 1 000 lignes (limite de Supabase).
   facultative : une table absente (script pas encore exécuté) donne un
   onglet vide au lieu de faire échouer toute la sauvegarde. */
async function toutLire(requete, facultative = false) {
  const lignes = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await requete(de, de + 999);
    if (error) {
      if (facultative) return lignes;
      throw new Error(error.message);
    }
    lignes.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return lignes;
}

function date(v) {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? String(v) : d.toLocaleDateString("fr-FR");
}

function dateHeure(v) {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? String(v) : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function motCle(t) {
  return String(t).normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

const CSS = `
.sv-zone{ display:flex; flex-direction:column; align-items:flex-start; gap:${S.md}px; }
.sv-texte{ font-size:13.5px; color:${C.textMuted}; line-height:1.6; max-width:62ch; }
.sv-btn{
  display:flex; align-items:center; gap:8px;
  background:${C.primary}; color:#fff; border:none;
  border-radius:${R.md}px; padding:12px 18px; cursor:pointer;
  font-family:inherit; font-size:14px; font-weight:600;
}
.sv-btn:hover:not(:disabled){ background:${C.primaryDark}; }
.sv-btn:disabled{ opacity:.75; cursor:progress; }
.sv-spin{ animation:svSpin 1s linear infinite; }
@keyframes svSpin{ to{ transform:rotate(360deg); } }
.sv-ok, .sv-err{
  display:flex; align-items:flex-start; gap:9px; border-radius:${R.md}px;
  padding:11px 14px; font-size:13.5px; line-height:1.5;
}
.sv-ok{ background:#DCFCE7; color:${C.success}; }
.sv-err{ background:#FEE2E2; color:${C.danger}; }
.sv-note{
  display:flex; align-items:center; gap:6px;
  font-size:12px; color:${C.textSubtle};
}
.sv-note svg{ color:${PALETTE.grey300}; flex-shrink:0; }
`;