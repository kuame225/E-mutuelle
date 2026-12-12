import React, { useEffect, useMemo, useState } from "react";
import {
  Receipt, Search, Download, FileSpreadsheet, RefreshCw, ShieldCheck, AlertTriangle,
  ChevronDown, ChevronUp, Loader2, Printer,
} from "lucide-react";
import { useRepli, PlusDeLignes, PAR_TRANCHE } from "./repli";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import { C, R, S } from "./theme";
import { genererRecu } from "./RecuPaiement";

/**
 * Comptabilité — Registre des reçus (Bureau).
 *
 * Tous les reçus de l'organisation pour une année (table recus, voir
 * recus_tracabilite.sql) :
 *  - contrôle de la numérotation : chaque numéro de 1 au dernier doit
 *    exister. Un reçu n'étant jamais effacé (un paiement supprimé laisse
 *    un reçu « annulé »), un trou signalerait une anomalie ;
 *  - reçus annulés, nombre d'éditions et, sur demande, le détail de
 *    chaque impression (qui, quand) ;
 *  - réédition d'un reçu (marquée « Duplicata ») et export Excel.
 *
 * Utilise les classes cp-* de ComptabilitePage (même feuille de style).
 */

export default function RegistreRecus({ annee: anneeComptable }) {
  const { params } = useParametrage();
  const anneeCourante = new Date().getFullYear();
  const [annee, setAnnee] = useState(Number(anneeComptable) || anneeCourante);
  const [recus, setRecus] = useState([]);
  const [noms, setNoms] = useState({});          // user_id → nom
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState("");
  const [query, setQuery] = useState("");
  const [statut, setStatut] = useState("tous");
  const [limite, setLimite] = useState(PAR_TRANCHE);
  const [ouvert, setOuvert] = useState(null);
  const [editions, setEditions] = useState({});  // recu_id → [{par, le}]
  const [enCours, setEnCours] = useState(null);
  const [export_, setExport] = useState(false);
  const [replie, basculerRepli] = useRepli("registre_recus");

  // Suit l'exercice choisi dans la page Comptabilité
  useEffect(() => {
    if (Number(anneeComptable)) setAnnee(Number(anneeComptable));
  }, [anneeComptable]);

  async function charger() {
    if (!params.organisation_id) return;
    setLoading(true);
    setErreur("");
    const [rRes, mRes] = await Promise.all([
      supabase.from("recus").select("*")
        .eq("organisation_id", params.organisation_id)
        .eq("annee", annee)
        .order("sequence", { ascending: false }),
      supabase.from("membres").select("user_id, nom")
        .eq("organisation_id", params.organisation_id)
        .not("user_id", "is", null),
    ]);
    if (rRes.error) {
      setErreur(/recus/.test(rRes.error.message || "")
        ? "Le registre n'est pas encore activé : exécutez recus_tracabilite.sql dans Supabase."
        : "Impossible de charger le registre pour le moment.");
      setRecus([]);
    } else {
      setRecus(rRes.data || []);
    }
    const carte = {};
    (mRes.data || []).forEach((m) => { carte[m.user_id] = m.nom; });
    setNoms(carte);
    setOuvert(null);
    setEditions({});
    setLimite(PAR_TRANCHE);
    setLoading(false);
  }

  useEffect(() => { charger(); }, [annee, params.organisation_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Contrôles ----
  const valides = recus.filter((r) => r.statut !== "annule");
  const annules = recus.length - valides.length;
  const total = valides.reduce((s, r) => s + Number(r.montant || 0), 0);
  const manquants = useMemo(() => {
    if (!recus.length) return [];
    const vus = new Set(recus.map((r) => r.sequence));
    const max = Math.max(...vus);
    const trous = [];
    for (let i = 1; i <= max && trous.length < 20; i++) if (!vus.has(i)) trous.push(i);
    return trous;
  }, [recus]);

  const q = query.trim().toLowerCase();
  const filtres = recus.filter((r) =>
    (statut === "tous" || (statut === "annule" ? r.statut === "annule" : r.statut !== "annule"))
    && (!q || [r.numero, r.membre_nom, r.libelle, String(r.montant)].some((v) => String(v || "").toLowerCase().includes(q))));
  const visibles = filtres.slice(0, limite);

  async function basculer(r) {
    if (ouvert === r.id) { setOuvert(null); return; }
    setOuvert(r.id);
    if (!editions[r.id]) {
      const { data } = await supabase.from("recus_editions")
        .select("par, le").eq("recu_id", r.id).order("le", { ascending: false }).limit(30);
      setEditions((e) => ({ ...e, [r.id]: data || [] }));
    }
  }

  async function reediter(r) {
    setEnCours(r.id);
    setErreur("");
    try {
      const [cRes, pRes, mRes] = await Promise.all([
        supabase.from("cotisations").select("*").eq("id", r.cotisation_id).maybeSingle(),
        supabase.from("paiements").select("*").eq("id", r.paiement_id).maybeSingle(),
        supabase.from("membres").select("*").eq("id", r.membre_id).maybeSingle(),
      ]);
      if (!cRes.data || !pRes.data || !mRes.data) throw new Error("introuvable");
      await genererRecu({ membre: mRes.data, cotisation: cRes.data, paiement: pRes.data, params });
      // le compteur d'éditions vient de changer
      const { data } = await supabase.from("recus").select("*").eq("id", r.id).maybeSingle();
      if (data) setRecus((l) => l.map((x) => (x.id === r.id ? data : x)));
      setEditions((e) => { const n = { ...e }; delete n[r.id]; return n; });
      if (ouvert === r.id) setOuvert(null);
    } catch {
      setErreur("Impossible de rééditer ce reçu pour le moment.");
    }
    setEnCours(null);
  }

  async function exporterExcel() {
    setExport(true);
    try {
      const XLSX = await import("xlsx");
      const ids = recus.map((r) => r.id);
      let eds = [];
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.from("recus_editions")
          .select("recu_id, par, le").in("recu_id", ids.slice(i, i + 200));
        eds = eds.concat(data || []);
      }
      const parId = Object.fromEntries(recus.map((r) => [r.id, r]));
      const feuilleRecus = [...recus].sort((a, b) => a.sequence - b.sequence).map((r) => ({
        "N° de reçu": r.numero,
        "Date du paiement": dateHeure(r.date_paiement),
        "Membre": r.membre_nom || "",
        "Objet": libelle(r),
        "Montant (FCFA)": Number(r.montant || 0),
        "Statut": r.statut === "annule" ? "Annulé" : "Valide",
        "Annulé le": r.annule_le ? dateHeure(r.annule_le) : "",
        "Éditions": r.nb_editions || 0,
        "Dernière édition": r.derniere_edition ? dateHeure(r.derniere_edition) : "",
        "Code de vérification": codeLisible(r.jeton),
      }));
      const feuilleEditions = eds
        .sort((a, b) => new Date(a.le) - new Date(b.le))
        .map((e) => ({
          "N° de reçu": parId[e.recu_id]?.numero || "",
          "Imprimé le": dateHeure(e.le),
          "Par": qui(e.par, parId[e.recu_id], noms),
        }));
      const classeur = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(classeur, XLSX.utils.json_to_sheet(feuilleRecus), "Reçus " + annee);
      XLSX.utils.book_append_sheet(classeur, XLSX.utils.json_to_sheet(
        feuilleEditions.length ? feuilleEditions : [{ "N° de reçu": "", "Imprimé le": "", "Par": "" }]), "Éditions");
      XLSX.writeFile(classeur, `registre-recus-${motCle(params.nom_mutuelle || "organisation")}-${annee}.xlsx`);
    } catch {
      setErreur("L'export Excel a échoué. Réessayez.");
    }
    setExport(false);
  }

  const annees = [];
  for (let a = anneeCourante; a >= anneeCourante - 6; a--) annees.push(a);
  if (!annees.includes(annee)) annees.push(annee);

  return (
    <section className="cp-card cp-card-flush rr">
      <style>{CSS}</style>

      <header className="rr-tete">
        <div className="rr-titre">
          <span className="rr-titre-icone"><Receipt size={18} /></span>
          <div>
            <h3>Registre des reçus</h3>
            <p>Numéros officiels, annulations et impressions</p>
          </div>
        </div>
        <div className="rr-actions">
          <select className="cp-select" value={annee} onChange={(e) => setAnnee(Number(e.target.value))}>
            {annees.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="cp-btn-ghost" onClick={charger} title="Actualiser"><RefreshCw size={16} /></button>
          <button className="cp-btn" onClick={exporterExcel} disabled={export_ || !recus.length}>
            {export_ ? <Loader2 size={16} className="rr-spin" /> : <FileSpreadsheet size={16} />} Excel
          </button>
          <button className="cp-repli" onClick={basculerRepli} aria-expanded={!replie}>
            {replie ? <>Afficher <ChevronDown size={15} /></> : <>Réduire <ChevronUp size={15} /></>}
          </button>
        </div>
      </header>

      {replie ? null : loading ? (
        <div className="rr-vide"><Loader2 size={20} className="rr-spin" /> Chargement du registre…</div>
      ) : (
        <>
          <div className="rr-stats">
            <div><span>Reçus émis</span><strong>{recus.length}</strong></div>
            <div><span>Montant (valides)</span><strong>{montant(total)} F</strong></div>
            <div><span>Annulés</span><strong className={annules ? "is-annule" : ""}>{annules}</strong></div>
            <div><span>Numérotation</span>
              {!recus.length ? <strong>—</strong>
                : manquants.length === 0
                  ? <strong className="is-ok"><ShieldCheck size={15} /> Continue</strong>
                  : <strong className="is-annule"><AlertTriangle size={15} /> {manquants.length}{manquants.length === 20 ? "+" : ""} manquant{manquants.length > 1 ? "s" : ""}</strong>}
            </div>
          </div>

          {manquants.length > 0 && (
            <div className="rr-alerte">
              <AlertTriangle size={16} />
              <span>
                Numéros absents du registre : {manquants.map((n) => `${annee}-${String(n).padStart(5, "0")}`).join(", ")}.
                Un reçu n'est jamais effacé : signalez-le à l'administrateur technique.
              </span>
            </div>
          )}

          {erreur && <div className="rr-erreur">{erreur}</div>}

          {recus.length > 0 && (
            <div className="rr-filtres">
              <div className="cp-search">
                <Search size={16} className="cp-search-icon" />
                <input className="cp-input" placeholder="N°, membre, objet, montant…"
                  value={query} onChange={(e) => { setQuery(e.target.value); setLimite(PAR_TRANCHE); }} />
              </div>
              <select className="cp-select" value={statut} onChange={(e) => { setStatut(e.target.value); setLimite(PAR_TRANCHE); }}>
                <option value="tous">Tous</option>
                <option value="valide">Valides</option>
                <option value="annule">Annulés</option>
              </select>
            </div>
          )}

          {recus.length === 0 && !erreur ? (
            <div className="rr-vide">Aucun reçu émis en {annee}.</div>
          ) : filtres.length === 0 && !erreur ? (
            <div className="rr-vide">Aucun reçu ne correspond à la recherche.</div>
          ) : (
            <ul className="rr-liste">
              {visibles.map((r) => {
                const annule = r.statut === "annule";
                const estOuvert = ouvert === r.id;
                return (
                  <li key={r.id} className={`rr-ligne ${annule ? "is-annule" : ""}`}>
                    <div className="rr-ligne-haut">
                      <button className="rr-ligne-corps" onClick={() => basculer(r)}>
                        <span className="rr-num">{r.numero}</span>
                        <span className="rr-texte">
                          <span className="rr-membre">{r.membre_nom || "—"}</span>
                          <span className="rr-meta">
                            {dateCourte(r.date_paiement)} · {libelle(r)}
                            {annule && <> · <b>annulé le {dateCourte(r.annule_le)}</b></>}
                          </span>
                        </span>
                        <span className="rr-montant">{montant(r.montant)} F</span>
                        <span className="rr-editions" title="Nombre d'impressions">
                          <Printer size={13} /> {r.nb_editions || 0}
                        </span>
                        {estOuvert ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>

                    {estOuvert && (
                      <div className="rr-detail">
                        <div className="rr-detail-code">
                          Code de vérification : <code>{codeLisible(r.jeton)}</code>
                        </div>
                        <div className="rr-detail-titre">Impressions</div>
                        {!editions[r.id] ? (
                          <div className="rr-detail-ligne"><Loader2 size={14} className="rr-spin" /> Chargement…</div>
                        ) : editions[r.id].length === 0 ? (
                          <div className="rr-detail-ligne">Jamais imprimé.</div>
                        ) : (
                          editions[r.id].map((e, i, l) => (
                            <div key={i} className="rr-detail-ligne">
                              <span>{i === l.length - 1 && (r.nb_editions || 0) === l.length ? "Original" : "Duplicata"}</span>
                              <span>{dateHeure(e.le)}</span>
                              <span>{qui(e.par, r, noms)}</span>
                            </div>
                          ))
                        )}
                        {!annule && r.paiement_id && (
                          <button className="cp-btn rr-reediter" onClick={() => reediter(r)} disabled={enCours === r.id}>
                            {enCours === r.id ? <Loader2 size={15} className="rr-spin" /> : <Download size={15} />}
                            Rééditer (duplicata)
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <PlusDeLignes
            affichees={visibles.length}
            total={filtres.length}
            onPlus={() => setLimite((l) => l + PAR_TRANCHE)}
            onTout={() => setLimite(filtres.length)}
            onMoins={() => setLimite(PAR_TRANCHE)}
          />
        </>
      )}
    </section>
  );
}

/* ---------------- Utilitaires ---------------- */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];

function libelle(r) {
  const m = /^(\d{4})-(\d{2})$/.exec(r.periode || "");
  if (m && (r.libelle || "").startsWith("Cotisation ")) {
    const mois = MOIS[parseInt(m[2], 10) - 1];
    if (mois) return `Cotisation de ${mois} ${m[1]}`;
  }
  return r.libelle || "Paiement";
}

// Qui a imprimé : le membre lui-même, un responsable nommé, ou « Bureau »
function qui(par, recu, noms) {
  if (!par) return "—";
  const nom = noms[par];
  if (nom && recu && nom === recu.membre_nom) return "Le membre (" + nom + ")";
  return nom ? nom + " (Bureau)" : "Bureau";
}

function codeLisible(j) {
  return String(j || "").replace(/(.{5})(?=.)/g, "$1-");
}

function montant(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function dateCourte(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : x.toLocaleDateString("fr-FR");
}

function dateHeure(d) {
  const x = new Date(d);
  return isNaN(x) ? "" : x.toLocaleDateString("fr-FR") + " " +
    x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function motCle(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

const CSS = `
.rr-tete{
  display:flex; align-items:center; justify-content:space-between; gap:${S.md}px;
  flex-wrap:wrap; padding:${S.lg}px; border-bottom:1px solid ${C.border};
}
.rr-titre{ display:flex; align-items:center; gap:12px; }
.rr-titre h3{ margin:0; font-size:15.5px; font-weight:600; letter-spacing:-.01em; }
.rr-titre p{ margin:2px 0 0; font-size:12.5px; color:${C.textSubtle}; }
.rr-titre-icone{
  width:38px; height:38px; border-radius:${R.md}px; flex-shrink:0;
  display:flex; align-items:center; justify-content:center;
  background:${C.primarySoft}; color:${C.primary};
}
.rr-actions{ display:flex; gap:8px; align-items:center; }
.rr-actions .cp-select{ padding:10px 12px; }
.rr-actions .cp-btn{ padding:10px 14px; }
.rr-actions .cp-btn:disabled{ opacity:.55; cursor:not-allowed; }
.rr-stats{
  display:grid; grid-template-columns:repeat(4,1fr); gap:1px; background:${C.border};
  border-bottom:1px solid ${C.border};
}
@media (max-width:640px){ .rr-stats{ grid-template-columns:repeat(2,1fr); } }
.rr-stats > div{ background:${C.surface}; padding:12px ${S.lg}px; }
.rr-stats span{ display:block; font-size:12px; color:${C.textSubtle}; }
.rr-stats strong{ display:flex; align-items:center; gap:5px; font-size:17px; margin-top:3px; letter-spacing:-.01em; }
.rr-stats .is-ok{ color:${C.success}; font-size:14.5px; }
.rr-stats .is-annule{ color:${C.danger}; }
.rr-alerte, .rr-erreur{
  display:flex; gap:8px; align-items:flex-start; margin:${S.md}px ${S.lg}px 0;
  background:${C.dangerSoft}; color:${C.danger}; border-radius:10px;
  padding:10px 12px; font-size:12.5px; line-height:1.45;
}
.rr-alerte svg{ flex-shrink:0; margin-top:1px; }
.rr-filtres{ display:flex; gap:8px; flex-wrap:wrap; padding:${S.md}px ${S.lg}px; }
.rr-filtres .cp-search{ max-width:none; }
.rr-vide{
  display:flex; align-items:center; justify-content:center; gap:8px;
  padding:34px ${S.lg}px; color:${C.textSubtle}; font-size:13.5px;
}
.rr-liste{ list-style:none; margin:0; padding:0; border-top:1px solid ${C.border}; }
.rr-ligne{ border-bottom:1px solid ${C.border}; }
.rr-ligne:last-child{ border-bottom:none; }
.rr-ligne-corps{
  width:100%; display:flex; align-items:center; gap:12px; text-align:left;
  padding:12px ${S.lg}px; background:none; border:none; cursor:pointer;
  font-family:inherit; color:${C.text};
}
.rr-ligne-corps:hover{ background:${C.bg}; }
.rr-num{
  font-family:'Courier New', ui-monospace, monospace; font-weight:700; font-size:13px;
  color:${C.primary}; background:${C.primarySoft}; border-radius:8px; padding:4px 8px; flex-shrink:0;
}
.rr-texte{ flex:1; min-width:0; display:flex; flex-direction:column; }
.rr-membre{ font-weight:600; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.rr-meta{ font-size:12px; color:${C.textSubtle}; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.rr-montant{ font-weight:700; font-size:14px; white-space:nowrap; }
.rr-editions{
  display:flex; align-items:center; gap:3px; font-size:12px; color:${C.textSubtle};
  min-width:34px; justify-content:flex-end;
}
.rr-ligne.is-annule .rr-num{ color:${C.danger}; background:${C.dangerSoft}; text-decoration:line-through; }
.rr-ligne.is-annule .rr-montant{ color:${C.textSubtle}; text-decoration:line-through; }
.rr-ligne.is-annule .rr-meta b{ color:${C.danger}; font-weight:600; }
@media (max-width:560px){ .rr-editions{ display:none; } .rr-num{ font-size:11.5px; } }
.rr-detail{ padding:4px ${S.lg}px ${S.md}px 22px; background:${C.bg}; border-top:1px dashed ${C.border}; }
.rr-detail-code{ font-size:12.5px; color:${C.textMuted}; padding:10px 0 6px; }
.rr-detail-code code{ font-weight:700; color:${C.text}; }
.rr-detail-titre{ font-size:11.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase; color:${C.textSubtle}; margin:6px 0 4px; }
.rr-detail-ligne{
  display:grid; grid-template-columns:90px 140px 1fr; gap:8px; align-items:center;
  font-size:12.5px; padding:5px 0; color:${C.textMuted};
}
.rr-detail-ligne span:first-child{ font-weight:600; color:${C.text}; }
@media (max-width:560px){ .rr-detail-ligne{ grid-template-columns:76px 1fr; } .rr-detail-ligne span:last-child{ grid-column:1 / -1; } }
.rr-reediter{ margin-top:10px; padding:9px 14px; font-size:13px; }
.rr-reediter:disabled{ opacity:.6; }
.rr-plus{
  width:100%; padding:12px; border:none; border-top:1px solid ${C.border};
  background:${C.bg}; color:${C.primary}; font-weight:600; font-size:13px;
  cursor:pointer; font-family:inherit;
}
.rr-spin{ animation:rr-tourne .9s linear infinite; }
@keyframes rr-tourne{ to{ transform:rotate(360deg); } }
`;