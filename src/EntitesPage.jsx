import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Network, Plus, ChevronRight, ChevronDown, Pencil, Users, X, Loader2,
  Search, Star, UserMinus, Lock, Unlock, AlertCircle, Check, ShieldCheck,
  Megaphone, Wallet, ArrowDownLeft, ArrowUpRight, Ban, ArrowLeft, HandCoins,
  FileDown, Smartphone, Copy, ExternalLink, Clock, Receipt,
} from "lucide-react";
import { genererRecuContribution } from "./RecuPaiement";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";
import { usePermissions } from "./usePermissions";
import { useVocabulaire } from "./useVocabulaire";
import { C, R, S, SHADOW } from "./theme";

/* ============================================================
   Entités et groupes (module_entites)

   L'organisation se découpe en arbre : départements, groupes,
   secteurs, cellules… Chaque entité a ses membres (un membre peut
   appartenir à plusieurs entités, avec un seul groupe de
   rattachement) et son équipe (responsable, trésorier, secrétaire).

   Deux usages du même écran :
   - administration (Bureau, permission « entites ») : tout l'arbre ;
   - espace membre (modeMembre) : seulement les branches que la
     personne dirige.

   Les droits sont vérifiés par la base (fonctions entite_*), l'écran
   n'affiche que les actions que la personne a le droit de faire.
   ============================================================ */

export const NATURES = [
  { id: "departement", label: "Département" },
  { id: "groupe", label: "Groupe" },
  { id: "secteur", label: "Secteur" },
  { id: "cellule", label: "Cellule" },
  { id: "autre", label: "Autre" },
];
const NATURE = Object.fromEntries(NATURES.map((n) => [n.id, n.label]));

export const ROLES = {
  responsable: "Responsable",
  tresorier: "Trésorier",
  secretaire: "Secrétaire",
};

/* ---------------------------------------------------------------- */

export default function EntitesPage({ modeMembre = false, ouvrir = null }) {
  const { params } = useParametrage();
  const { peut } = usePermissions();
  const { mot } = useVocabulaire();
  const org = params.organisation_id;
  const bureau = !modeMembre && peut("entites");

  const [noeuds, setNoeuds] = useState(null);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [ouverts, setOuverts] = useState(() => new Set());
  const [voirFermees, setVoirFermees] = useState(false);
  const [formulaire, setFormulaire] = useState(null);   // { entite?, parent? }
  const [panneau, setPanneau] = useState(null);         // id de l'entité
  const [soldes, setSoldes] = useState({});             // entite_id → solde (Bureau et trésoriers)
  const [chiffres, setChiffres] = useState({});         // entite_id → synthèse (collecté, appels en cours…)
  const [totaux, setTotaux] = useState(null);           // ligne de l'église (Bureau)
  const [couleurs, setCouleurs] = useState({});         // entite_id → couleur affichée
  const [couleursChoisies, setCouleursChoisies] = useState({}); // entite_id → couleur enregistrée

  const charger = useCallback(async () => {
    if (!org) return;
    const { data, error } = await supabase.rpc("entites_arbre", { p_org: org });
    if (error) { setErreur(error.message); setNoeuds([]); return; }
    setErreur("");
    setNoeuds(data || []);
    const { data: s } = await supabase.rpc("entites_soldes", { p_org: org });
    setSoldes(Object.fromEntries((s || []).map((x) => [x.entite_id, x])));
    const { data: y } = await supabase.rpc("entites_synthese", { p_org: org });
    setChiffres(Object.fromEntries((y || []).filter((x) => x.entite_id).map((x) => [x.entite_id, x])));
    setTotaux((y || []).find((x) => !x.entite_id) || null);
    const c = await chargerCouleurs(org);
    setCouleurs(c.couleurs); setCouleursChoisies(c.brutes);
  }, [org]);

  useEffect(() => { charger(); }, [charger]);

  // Ouverture demandée de l'extérieur (« À confirmer » dans Mes groupes)
  useEffect(() => { if (ouvrir?.id) setPanneau(ouvrir.id); }, [ouvrir]);

  const parId = useMemo(() => Object.fromEntries((noeuds || []).map((n) => [n.id, n])), [noeuds]);
  const enfants = useMemo(() => {
    const m = {};
    (noeuds || []).forEach((n) => {
      if (!voirFermees && !n.actif) return;
      (m[n.parent_id || "racine"] ||= []).push(n);
    });
    return m;
  }, [noeuds, voirFermees]);

  // Racines affichées : l'arbre entier pour le Bureau, sinon le haut de
  // chaque branche dirigée par la personne.
  const racines = useMemo(() => {
    if (!noeuds) return [];
    if (!modeMembre) return enfants.racine || [];
    return noeuds.filter((n) =>
      n.je_gere && (voirFermees || n.actif) && !(n.parent_id && parId[n.parent_id]?.je_gere));
  }, [noeuds, enfants, modeMembre, parId, voirFermees]);

  // Au premier chargement, le premier niveau est déplié.
  const premierChargement = useRef(true);
  useEffect(() => {
    if (!noeuds || !premierChargement.current) return;
    premierChargement.current = false;
    setOuverts(new Set(racines.map((r) => r.id)));
  }, [noeuds, racines]);

  function basculer(id) {
    setOuverts((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function annoncer(texte) {
    setMessage(texte);
    setTimeout(() => setMessage(""), 3500);
  }

  async function activer(n, actif) {
    if (!actif && !window.confirm(`Fermer « ${n.nom} » ? Ses membres et son historique sont conservés.`)) return;
    const { error } = await supabase.rpc("entite_activer", { p_id: n.id, p_actif: actif });
    if (error) { setErreur(error.message); return; }
    annoncer(actif ? `« ${n.nom} » est rouverte.` : `« ${n.nom} » est fermée.`);
    charger();
  }

  const nbFermees = (noeuds || []).filter((n) => !n.actif).length;

  return (
    <div className={`en-page ${modeMembre ? "" : "is-admin"}`}>
      <style>{CSS}</style>

      <div className="en-barre">
        <p className="en-intro">
          {modeMembre
            ? "Les groupes dont vous avez la charge, avec leurs membres et leur équipe."
            : `Organisez ${mot("organisation_la")} en départements, groupes et cellules. Chaque entité a son équipe, et ses ${mot("membres").toLowerCase()} peuvent appartenir à plusieurs entités.`}
        </p>
        <div className="en-barre-actions">
          {nbFermees > 0 && (
            <label className="en-case">
              <input type="checkbox" checked={voirFermees} onChange={(e) => setVoirFermees(e.target.checked)} />
              Afficher les entités fermées ({nbFermees})
            </label>
          )}
          {bureau && (
            <button className="en-btn" onClick={() => setFormulaire({ parent: null })}>
              <Plus size={16} /> Nouvelle entité
            </button>
          )}
        </div>
      </div>

      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      {message && <div className="en-succes"><Check size={16} /> {message}</div>}

      {bureau && totaux && <Synthese t={totaux} />}

      {bureau && <AppelsEglise org={org} onChange={charger} />}

      {noeuds === null ? (
        <div className="en-vide"><Loader2 size={20} className="en-spin" /></div>
      ) : racines.length === 0 ? (
        <div className="en-vide">
          <Network size={28} />
          <strong>{modeMembre ? "Aucun groupe à gérer" : "Aucune entité pour l'instant"}</strong>
          <span>
            {modeMembre
              ? "Vous n'êtes responsable, trésorier ou secrétaire d'aucun groupe."
              : "Commencez par les grands départements (Jeunesse, Femmes, Chorale…), puis ajoutez leurs groupes."}
          </span>
        </div>
      ) : (
        <ul className="en-arbre en-racines">
          {racines.map((n, i) => (
            <Noeud
              key={n.id} n={n} niveau={0} enfants={enfants} ouverts={ouverts} soldes={soldes}
              chiffres={chiffres} couleur={couleurs[n.id] || couleurParNom(n.nom)}
              freres={racines}
              onBasculer={basculer}
              onAjouter={(parent) => setFormulaire({ parent })}
              onModifier={(entite) => setFormulaire({ entite, parent: entite.parent_id ? parId[entite.parent_id] : null })}
              onMembres={(entite) => setPanneau(entite.id)}
              onActiver={activer}
            />
          ))}
        </ul>
      )}

      {formulaire && (
        <FormulaireEntite
          org={org}
          entite={formulaire.entite}
          parent={formulaire.parent}
          bureau={bureau}
          noeuds={noeuds || []}
          couleurActuelle={formulaire.entite ? couleursChoisies[formulaire.entite.id] || null : null}
          onFermer={() => setFormulaire(null)}
          onEnregistre={(nom, nouveau) => {
            setFormulaire(null);
            if (formulaire.parent) setOuverts((o) => new Set(o).add(formulaire.parent.id));
            annoncer(nouveau ? `« ${nom} » est créée.` : `« ${nom} » est modifiée.`);
            charger();
          }}
        />
      )}

      {panneau && parId[panneau] && (
        <PanneauMembres
          entite={{ ...parId[panneau], organisation_id: org,
                    a_enfants: (noeuds || []).some((x) => x.parent_id === panneau && x.actif) }}
          onFermer={() => setPanneau(null)}
          onChange={charger}
        />
      )}
    </div>
  );
}

/* ---------------- Synthèse et arbre ---------------- */

// Une couleur par grand département, reprise par tous ses groupes
const COULEURS = ["#1E3A8A", "#6D28D9", "#0E7490", "#B45309", "#2E7D32", "#BE185D", "#4338CA", "#0F766E"];

// Couleur de chaque entité : celle choisie pour son département (entité
// de premier niveau), sinon une couleur déduite du nom du département.
function couleurParNom(nom) {
  let h = 0;
  for (const c of String(nom || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COULEURS[h % COULEURS.length];
}
function resoudreCouleurs(lignes) {
  const parId = Object.fromEntries((lignes || []).map((l) => [l.id, l]));
  const res = {};
  (lignes || []).forEach((l) => {
    let r = l; let garde = 0;
    while (r.parent_id && parId[r.parent_id] && garde++ < 50) r = parId[r.parent_id];
    res[l.id] = r.couleur || couleurParNom(r.nom);
  });
  return res;
}
async function chargerCouleurs(org) {
  const { data } = await supabase.from("entites").select("id, parent_id, nom, couleur").eq("organisation_id", org);
  return { couleurs: resoudreCouleurs(data), brutes: Object.fromEntries((data || []).map((l) => [l.id, l.couleur])) };
}

function pct(a, b) { return b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0; }

function Synthese({ t }) {
  const annee = new Date().getFullYear();
  const taux = pct(t.contributeurs_en_cours, t.concernes_en_cours);
  const avance = t.attendu_en_cours ? pct(t.collecte_en_cours, t.attendu_en_cours) : null;
  const appels = t.appels || [];
  return (
    <section className="en-vue">
    <h4 className="en-vue-titre">Vue d'ensemble · toutes les entités</h4>
    <div className="en-synthese">
      <div className="en-kpi is-fort">
        <span><Wallet size={14} /> Collecté en {annee}</span>
        <b>{fcfa(t.collecte_annee)} <small>F</small></b>
        <em>contributions confirmées</em>
      </div>
      <div className="en-kpi">
        <span><Megaphone size={14} /> Appels en cours</span>
        <b>{fcfa(t.collecte_en_cours)} <small>F</small></b>
        {t.appels_ouverts > 0 ? (
          <>
            <div className="en-kpi-jauge"><div style={{ width: `${avance ?? taux}%` }} /></div>
            <em>{t.appels_ouverts} appel{t.appels_ouverts > 1 ? "s" : ""} (église et groupes){t.attendu_en_cours ? ` · ${avance} %` : ""}</em>
          </>
        ) : <em>aucun appel ouvert</em>}
      </div>
      <div className="en-kpi">
        <span><Users size={14} /> Participation</span>
        <b>{t.concernes_en_cours ? `${taux} %` : "—"}</b>
        <em>{t.concernes_en_cours ? `${t.contributeurs_en_cours} sur ${t.concernes_en_cours} fidèles concernés ont contribué` : "aux appels en cours"}</em>
      </div>
      <div className="en-kpi">
        <span><HandCoins size={14} /> Dans les caisses</span>
        <b className={t.solde < 0 ? "en-negatif" : ""}>{fcfa(t.solde)} <small>F</small></b>
        <em>soldes cumulés des groupes</em>
      </div>
    </div>
    {appels.length > 0 && (
      <div className="en-appels-cours">
        <div className="en-appels-cours-tete">Appels en cours</div>
        {appels.map((a, i) => {
          const avance = a.attendu ? pct(a.collecte, a.attendu) : pct(a.contributeurs, a.concernes);
          return (
            <div key={i} className="en-appel-cours">
              <div className="en-appel-cours-nom">
                <strong>{a.titre}</strong>
                <span className={a.lance_par === "L'église" ? "en-lanceur is-eglise" : "en-lanceur"}>
                  {a.lance_par === "L'église" ? "Appel de l'église · tous les fidèles" : `Appel de ${a.lance_par} · ses fidèles seulement`}
                </span>
              </div>
              <div className="en-appel-cours-chiffres">
                <div className="en-mini is-large"><div style={{ width: `${avance}%` }} /></div>
                <span><b>{fcfa(a.collecte)} F</b>{a.attendu ? ` / ${fcfa(a.attendu)} F` : ""} · {a.contributeurs}/{a.concernes} fidèles</span>
              </div>
            </div>
          );
        })}
      </div>
    )}
    </section>
  );
}

function Noeud({ n, niveau, enfants, ouverts, soldes, chiffres, couleur, freres, onBasculer, onAjouter, onModifier, onMembres, onActiver }) {
  const caisse = soldes[n.id];
  const ch = chiffres[n.id];
  const sous = enfants[n.id] || [];
  const ouvert = ouverts.has(n.id);
  const responsables = (n.equipe || []).filter((p) => p.role === "responsable");
  const racine = niveau === 0;
  const nbFideles = sous.length > 0 ? n.nb_branche : n.nb_membres;

  // Rang parmi les entités du même niveau, sur le collecté de l'année
  const rang = useMemo(() => {
    if (!ch || !ch.collecte_annee || (freres || []).length < 2) return null;
    const montants = freres.map((f) => chiffres[f.id]?.collecte_annee || 0);
    return 1 + montants.filter((m) => m > ch.collecte_annee).length;
  }, [ch, freres, chiffres]);

  const taux = ch ? pct(ch.contributeurs_en_cours, ch.concernes_en_cours) : 0;

  const ligne = (
    <div className={`en-noeud ${racine ? "is-racine" : ""} ${n.actif ? "" : "is-ferme"}`}
         style={{ marginLeft: racine ? 0 : (niveau - 1) * 18 }}>
      <button
        className="en-chevron"
        onClick={() => onBasculer(n.id)}
        disabled={sous.length === 0}
        aria-label={ouvert ? "Replier" : "Déplier"}
      >
        {sous.length === 0 ? <span className="en-point" /> : ouvert ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>

      <div className="en-noeud-corps" onClick={() => onMembres(n)} role="button" tabIndex={0}>
        <div className="en-noeud-titre">
          {racine && <span className="en-pastille">{(n.sigle || n.nom).slice(0, 2).toUpperCase()}</span>}
          <strong>{n.nom}</strong>
          {n.sigle && !racine && <span className="en-sigle">{n.sigle}</span>}
          <span className="en-nature">{NATURE[n.nature] || n.nature}</span>
          {rang === 1 && <span className="en-tete-classement">1er</span>}
          {!n.actif && <span className="en-ferme"><Lock size={11} /> Fermée</span>}
        </div>
        <div className="en-noeud-detail">
          <span><Users size={13} /> {nbFideles} fidèle{nbFideles > 1 ? "s" : ""}</span>
          {sous.length > 0 && <span>{sous.length} groupe{sous.length > 1 ? "s" : ""}</span>}
          {responsables.length > 0
            ? <span><ShieldCheck size={13} /> {responsables.map((p) => p.nom).join(", ")}</span>
            : <span className="en-manque">Sans responsable</span>}
          {n.declarations_attente > 0 && (
            <span className="en-badge-attente"><Clock size={12} /> {n.declarations_attente} à confirmer</span>
          )}
        </div>
      </div>

      {ch && (
        <div className="en-chiffres" onClick={() => onMembres(n)}>
          <div className="en-chiffre-principal">
            <b>{fcfa(ch.collecte_annee)} F</b>
            <span>collectés en {new Date().getFullYear()}{rang && rang > 1 ? ` · ${rang}e` : ""}</span>
          </div>
          {ch.concernes_en_cours > 0 && (
            <div className="en-chiffre-appel" title="Appels en cours : part des fidèles qui ont contribué">
              <div className="en-mini"><div style={{ width: `${taux}%` }} /></div>
              <span>{taux} % ont payé{ch.origines && ch.origines !== n.nom ? ` · appel de ${ch.origines}` : ""}</span>
            </div>
          )}
          {caisse && (caisse.entrees > 0 || caisse.sorties > 0) && (
            <span className={`en-caisse ${caisse.solde < 0 ? "en-negatif" : ""}`}><Wallet size={12} /> {fcfa(caisse.solde)} F en caisse</span>
          )}
        </div>
      )}

      {n.je_gere && (
        <div className="en-noeud-actions">
          {n.actif && (
            <button className="en-icone" title="Ajouter un groupe" onClick={() => onAjouter(n)}>
              <Plus size={16} />
            </button>
          )}
          <button className="en-icone" title="Modifier" onClick={() => onModifier(n)}>
            <Pencil size={15} />
          </button>
          <button
            className="en-icone"
            title={n.actif ? "Fermer" : "Rouvrir"}
            onClick={() => onActiver(n, !n.actif)}
          >
            {n.actif ? <Lock size={15} /> : <Unlock size={15} />}
          </button>
        </div>
      )}
    </div>
  );

  const descendants = ouvert && sous.length > 0 && (
    <ul className="en-arbre en-sous">
      {sous.map((x) => (
        <Noeud
          key={x.id} n={x} niveau={niveau + 1} enfants={enfants} ouverts={ouverts} soldes={soldes}
          chiffres={chiffres} couleur={couleur} freres={sous}
          onBasculer={onBasculer} onAjouter={onAjouter} onModifier={onModifier}
          onMembres={onMembres} onActiver={onActiver}
        />
      ))}
    </ul>
  );

  // Un grand département forme une carte qui contient ses groupes
  if (racine) {
    return (
      <li className="en-carte" style={{ "--teinte": couleur }}>
        {ligne}
        {descendants}
      </li>
    );
  }
  return <li>{ligne}{descendants}</li>;
}

/* ---------------- Création / modification ---------------- */

function FormulaireEntite({ org, entite, parent, bureau, noeuds, couleurActuelle, onFermer, onEnregistre }) {
  const [couleur, setCouleur] = useState(couleurActuelle);
  const nouveau = !entite;
  const [nom, setNom] = useState(entite?.nom || "");
  const [sigle, setSigle] = useState(entite?.sigle || "");
  const [nature, setNature] = useState(entite?.nature || (parent ? "groupe" : "departement"));
  const [description, setDescription] = useState(entite?.description || "");
  const [parentId, setParentId] = useState(entite ? entite.parent_id || "" : parent?.id || "");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  // Seul le Bureau déplace une entité ; jamais sous elle-même ni sous l'un
  // de ses propres groupes.
  const interdits = useMemo(() => {
    if (!entite) return new Set();
    const set = new Set([entite.id]);
    let ajoute = true;
    while (ajoute) {
      ajoute = false;
      noeuds.forEach((n) => {
        if (n.parent_id && set.has(n.parent_id) && !set.has(n.id)) { set.add(n.id); ajoute = true; }
      });
    }
    return set;
  }, [entite, noeuds]);

  async function enregistrer(e) {
    e.preventDefault();
    if (!nom.trim()) { setErreur("Indiquez un nom."); return; }
    setEnvoi(true);
    setErreur("");
    const { data: idEnregistre, error } = await supabase.rpc("entite_enregistrer", {
      p_id: entite?.id || null,
      p_org: org,
      p_parent: parentId || null,
      p_nom: nom.trim(),
      p_sigle: sigle.trim() || null,
      p_nature: nature,
      p_description: description.trim() || null,
    });
    setEnvoi(false);
    if (error) {
      setErreur(/entites_nom_unique/.test(error.message)
        ? "Une entité porte déjà ce nom à cet endroit."
        : error.message);
      return;
    }
    // Couleur : seulement pour une entité de premier niveau
    if (!parentId && (couleur || null) !== (couleurActuelle || null)) {
      const { error: e2 } = await supabase.rpc("entite_couleur", { p_id: idEnregistre || entite?.id, p_couleur: couleur || null });
      if (e2) { setErreur(e2.message); return; }
    }
    onEnregistre(nom.trim(), nouveau);
  }

  return (
    <Modale titre={nouveau ? (parent ? `Nouveau groupe dans « ${parent.nom} »` : "Nouvelle entité") : `Modifier « ${entite.nom} »`} onFermer={onFermer}>
      <form onSubmit={enregistrer} className="en-form">
        <label className="en-champ">
          <span>Nom</span>
          <input className="en-input" autoFocus value={nom} onChange={(e) => setNom(e.target.value)}
            placeholder={parent ? "Ex. : Gédéon" : "Ex. : Jeunesse"} maxLength={80} />
        </label>
        <div className="en-deux">
          <label className="en-champ">
            <span>Nature</span>
            <select className="en-input" value={nature} onChange={(e) => setNature(e.target.value)}>
              {NATURES.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
            </select>
          </label>
          <label className="en-champ">
            <span>Sigle <em>(facultatif, pour les reçus)</em></span>
            <input className="en-input" value={sigle} onChange={(e) => setSigle(e.target.value.toUpperCase())}
              placeholder="Ex. : JEU" maxLength={12} />
          </label>
        </div>
        {bureau && !nouveau && (
          <label className="en-champ">
            <span>Placée sous</span>
            <select className="en-input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
              <option value="">— Premier niveau —</option>
              {noeuds.filter((n) => n.actif && !interdits.has(n.id)).map((n) => (
                <option key={n.id} value={n.id}>{n.nom}</option>
              ))}
            </select>
          </label>
        )}
        {!parentId && (
          <div className="en-champ">
            <span>Couleur <em>(reprise par tous ses groupes)</em></span>
            <div className="en-nuancier">
              {COULEURS.map((c) => (
                <button key={c} type="button" className={`en-nuance ${(couleur || "").toUpperCase() === c.toUpperCase() ? "is-on" : ""}`}
                  style={{ background: c }} onClick={() => setCouleur(c)} aria-label={`Couleur ${c}`}>
                  {(couleur || "").toUpperCase() === c.toUpperCase() && <Check size={15} />}
                </button>
              ))}
              <button type="button" className={`en-nuance is-auto ${!couleur ? "is-on" : ""}`} onClick={() => setCouleur(null)}>
                Auto
              </button>
            </div>
            <div className="en-apercu-couleur" style={{ "--teinte": couleur || couleurParNom(nom) }}>
              <span className="en-pastille">{(sigle || nom || "?").slice(0, 2).toUpperCase()}</span>
              <strong>{nom || "Nom du département"}</strong>
            </div>
          </div>
        )}
        <label className="en-champ">
          <span>Description <em>(facultatif)</em></span>
          <textarea className="en-input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
        <div className="en-form-actions">
          <button type="button" className="en-btn en-btn-clair" onClick={onFermer}>Annuler</button>
          <button className="en-btn" disabled={envoi}>
            {envoi ? <Loader2 size={16} className="en-spin" /> : <Check size={16} />} Enregistrer
          </button>
        </div>
      </form>
    </Modale>
  );
}

/* ---------------- Membres et équipe d'une entité ---------------- */

function PanneauMembres({ entite, onFermer, onChange }) {
  const [membres, setMembres] = useState(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(null);
  const [ajout, setAjout] = useState(false);
  const [onglet, setOnglet] = useState(entite.declarations_attente > 0 ? "appels" : "membres");

  const peutGerer = entite.je_gere && entite.actif;

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("entite_membres", { p_entite: entite.id });
    if (error) { setErreur(error.message); setMembres([]); return; }
    setMembres(data || []);
  }, [entite.id]);

  useEffect(() => { charger(); }, [charger]);

  async function action(cle, appel) {
    setOccupe(cle);
    setErreur("");
    const { error } = await appel();
    setOccupe(null);
    if (error) { setErreur(error.message); return; }
    charger();
    onChange();
  }

  const nommer = (m, role) => action(`${m.membre_id}-${role}`,
    () => supabase.rpc("entite_attribuer_role", { p_entite: entite.id, p_membre: m.membre_id, p_role: role }));
  const retirerRole = (id) => action(id, () => supabase.rpc("entite_retirer_role", { p_role_id: id }));
  const rattacher = (m) => action(`${m.membre_id}-r`,
    () => supabase.rpc("membre_definir_rattachement", { p_membre: m.membre_id, p_entite: entite.id }));
  const retirer = (m) => {
    if (!window.confirm(`Retirer ${m.nom} de « ${entite.nom} » ? Son historique est conservé.`)) return;
    action(`${m.membre_id}-x`, () => supabase.rpc("entite_retirer_membre", { p_entite: entite.id, p_membre: m.membre_id }));
  };

  // Rôles que la personne connectée peut attribuer ici
  const rolesPossibles = [
    ...(entite.je_gere_au_dessus ? ["responsable"] : []),
    ...(entite.je_gere ? ["tresorier", "secretaire"] : []),
  ];

  return (
    <Modale titre={entite.nom} sousTitre={`${NATURE[entite.nature] || ""} · ${entite.nb_membres} membre${entite.nb_membres > 1 ? "s" : ""}`} large onFermer={onFermer}>
      {entite.je_tiens_caisse && (
        <div className="en-onglets" role="tablist">
          <button className={onglet === "membres" ? "is-on" : ""} onClick={() => setOnglet("membres")}><Users size={15} /> Membres</button>
          <button className={onglet === "appels" ? "is-on" : ""} onClick={() => setOnglet("appels")}><Megaphone size={15} /> Appels</button>
          <button className={onglet === "caisse" ? "is-on" : ""} onClick={() => setOnglet("caisse")}><Wallet size={15} /> Caisse</button>
        </div>
      )}

      {onglet === "appels" && (
        <OngletAppels
          niveau={{ id: entite.id, org: entite.organisation_id, nom: entite.nom, actif: entite.actif, sousGroupes: entite.nb_branche > entite.nb_membres || entite.a_enfants }}
          onChange={onChange} />
      )}
      {onglet === "caisse" && <OngletCaisse entite={entite} onChange={onChange} />}

      {onglet === "membres" && (<>
      <section className="en-equipe">
        <h4>Équipe</h4>
        {(entite.equipe || []).length === 0 ? (
          <p className="en-discret">Personne n'est encore nommé. Choisissez un membre ci-dessous et utilisez « Nommer ».</p>
        ) : (
          <div className="en-puces">
            {entite.equipe.map((p) => {
              const retirable = p.role === "responsable" ? entite.je_gere_au_dessus : entite.je_gere;
              return (
                <span key={p.id} className={`en-puce is-${p.role}`}>
                  <b>{ROLES[p.role]}</b> {p.nom}
                  {retirable && (
                    <button onClick={() => retirerRole(p.id)} disabled={occupe === p.id} title="Retirer ce rôle">
                      <X size={12} />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="en-section-tete">
          <h4>Membres</h4>
          {peutGerer && (
            <button className="en-btn en-btn-petit" onClick={() => setAjout(true)}>
              <Plus size={15} /> Ajouter des membres
            </button>
          )}
        </div>

        {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}

        {membres === null ? (
          <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
        ) : membres.length === 0 ? (
          <p className="en-discret">Aucun membre dans cette entité pour l'instant.</p>
        ) : (
          <ul className="en-membres">
            {membres.map((m) => (
              <li key={m.membre_id}>
                <div className="en-membre-id">
                  <strong>{m.nom}</strong>
                  <span>
                    {m.telephone}
                    {m.rattachement
                      ? <em className="en-ratt is-ici"><Star size={11} /> Rattaché ici</em>
                      : m.rattache_a
                        ? <em className="en-ratt">Rattaché à {m.rattache_a}</em>
                        : <em className="en-ratt is-aucun">Sans rattachement</em>}
                  </span>
                  {(m.roles || []).length > 0 && (
                    <span className="en-roles">{m.roles.map((r) => ROLES[r]).join(" · ")}</span>
                  )}
                </div>
                {peutGerer && (
                  <div className="en-membre-actions">
                    {rolesPossibles.filter((r) => !(m.roles || []).includes(r)).length > 0 && (
                      <select
                        className="en-select-petit"
                        value=""
                        disabled={!!occupe}
                        onChange={(e) => e.target.value && nommer(m, e.target.value)}
                      >
                        <option value="">Nommer…</option>
                        {rolesPossibles.filter((r) => !(m.roles || []).includes(r)).map((r) => (
                          <option key={r} value={r}>{ROLES[r]}</option>
                        ))}
                      </select>
                    )}
                    {!m.rattachement && (
                      <button className="en-icone" title="En faire son groupe de rattachement"
                        disabled={occupe === `${m.membre_id}-r`} onClick={() => rattacher(m)}>
                        <Star size={15} />
                      </button>
                    )}
                    <button className="en-icone is-danger" title="Retirer de l'entité"
                      disabled={occupe === `${m.membre_id}-x`} onClick={() => retirer(m)}>
                      <UserMinus size={15} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="en-note">
          <Star size={12} /> Le groupe de rattachement reçoit le crédit des contributions individuelles du membre aux appels.
          Un membre en a un seul ; son premier groupe le devient d'office.
        </p>
      </section>
      </>)}

      {ajout && (
        <AjoutMembres
          entite={entite}
          onFermer={() => setAjout(false)}
          onAjoute={() => { setAjout(false); charger(); onChange(); }}
        />
      )}
    </Modale>
  );
}

function AjoutMembres({ entite, onFermer, onAjoute }) {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState(null);
  const [choix, setChoix] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("entite_candidats", { p_entite: entite.id, p_recherche: q });
      if (error) { setErreur(error.message); setResultats([]); return; }
      setResultats(data || []);
    }, 250);
    return () => clearTimeout(t);
  }, [q, entite.id]);

  function cocher(id) {
    setChoix((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function ajouter() {
    if (choix.size === 0) return;
    setEnvoi(true);
    const { error } = await supabase.rpc("entite_ajouter_membres", { p_entite: entite.id, p_membres: [...choix] });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    onAjoute();
  }

  return (
    <Modale titre={`Ajouter dans « ${entite.nom} »`} onFermer={onFermer}>
      <div className="en-recherche">
        <Search size={16} />
        <input autoFocus placeholder="Nom ou téléphone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      {resultats === null ? (
        <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
      ) : resultats.length === 0 ? (
        <p className="en-discret">Aucun membre trouvé.</p>
      ) : (
        <ul className="en-candidats">
          {resultats.map((m) => (
            <li key={m.membre_id}>
              <label className={m.deja ? "is-deja" : ""}>
                <input type="checkbox" disabled={m.deja} checked={m.deja || choix.has(m.membre_id)}
                  onChange={() => cocher(m.membre_id)} />
                <span><strong>{m.nom}</strong> <em>{m.telephone}</em></span>
                {m.deja && <small>déjà membre</small>}
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="en-form-actions">
        <button className="en-btn en-btn-clair" onClick={onFermer}>Annuler</button>
        <button className="en-btn" onClick={ajouter} disabled={envoi || choix.size === 0}>
          {envoi ? <Loader2 size={16} className="en-spin" /> : <Plus size={16} />}
          Ajouter {choix.size > 0 ? `(${choix.size})` : ""}
        </button>
      </div>
    </Modale>
  );
}


/* ---------------- Appels (cotisations exceptionnelles) ---------------- */

const MODES = [
  { id: "cash", label: "Espèces" },
  { id: "wave", label: "Wave" },
  { id: "orange_money", label: "Orange Money" },
  { id: "mtn_money", label: "MTN Money" },
  { id: "moov_money", label: "Moov Money" },
  { id: "autre", label: "Autre" },
];
const MODE = Object.fromEntries(MODES.map((m) => [m.id, m.label]));

function fcfa(n) {
  return Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/ | /g, " ");
}
function dateFr(d) {
  if (!d) return "";
  const x = new Date(String(d).length === 10 ? `${d}T12:00:00` : d);
  return isNaN(x) ? "" : x.toLocaleDateString("fr-FR");
}
const aujourdhui = () => new Date().toISOString().slice(0, 10);

// « niveau » : l'endroit d'où l'on regarde les appels — une entité
// ({ id, nom, … }) ou l'église elle-même (id vide).
function OngletAppels({ niveau, onChange }) {
  const [appels, setAppels] = useState(null);
  const [erreur, setErreur] = useState("");
  const [nouveau, setNouveau] = useState(false);
  const [ouvert, setOuvert] = useState(null);   // appel affiché en détail

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("entite_appels", { p_entite: niveau.id, p_org: niveau.org });
    if (error) { setErreur(error.message); setAppels([]); return; }
    setAppels(data || []);
  }, [niveau.id, niveau.org]);
  useEffect(() => { charger(); }, [charger]);

  const toutCharger = () => { charger(); onChange(); };

  if (ouvert) {
    const a = (appels || []).find((x) => x.id === ouvert);
    if (a) return <DetailAppel appel={a} niveau={niveau} onRetour={() => setOuvert(null)} onChange={toutCharger} />;
  }

  const lances = (appels || []).filter((a) => a.lance_ici);
  const venus = (appels || []).filter((a) => !a.lance_ici);

  return (
    <section>
      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      {niveau.id && <DeclarationsEnAttente entite={{ id: niveau.id }} onChange={toutCharger} />}
      <RemonteesAConfirmer niveau={niveau} onChange={toutCharger} />

      {venus.length > 0 && (
        <>
          <div className="en-section-tete"><h4>Appels à collecter pour le niveau supérieur</h4></div>
          <ListeAppels appels={venus} onOuvrir={setOuvert} />
        </>
      )}

      <div className="en-section-tete" style={{ marginTop: venus.length ? 14 : 0 }}>
        <h4>Appels {niveau.id ? `de « ${niveau.nom} »` : "de l'église"}</h4>
        {niveau.actif !== false && !nouveau && (
          <button className="en-btn en-btn-petit" onClick={() => setNouveau(true)}><Plus size={15} /> Nouvel appel</button>
        )}
      </div>
      {nouveau && (
        <FormulaireAppel niveau={niveau} onAnnuler={() => setNouveau(false)}
          onLance={(id) => { setNouveau(false); toutCharger(); setOuvert(id); }} />
      )}
      {appels === null ? (
        <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
      ) : lances.length === 0 ? (
        !nouveau && <p className="en-discret">
          {niveau.id
            ? "Aucun appel pour l'instant. Un appel demande une somme aux membres : uniformes, sortie, contribution à un événement…"
            : "Aucun appel de l'église pour l'instant. Un appel collecté par les groupes est encaissé par le trésorier de chaque groupe, puis remonté jusqu'à l'église."}
        </p>
      ) : (
        <ListeAppels appels={lances} onOuvrir={setOuvert} />
      )}
    </section>
  );
}

function ListeAppels({ appels, onOuvrir }) {
  return (
    <ul className="en-appels">
      {appels.map((a) => {
        const taux = a.nb_concernes ? Math.round((a.nb_contributeurs / a.nb_concernes) * 100) : 0;
        const progression = a.attendu ? Math.min(100, Math.round((a.collecte / a.attendu) * 100)) : taux;
        return (
          <li key={a.id} onClick={() => onOuvrir(a.id)} className={a.statut === "clos" ? "is-clos" : ""}>
            <div className="en-appel-tete">
              <strong>{a.titre}</strong>
              <span className={`en-statut is-${a.statut}`}>{a.statut === "ouvert" ? "En cours" : "Clôturé"}</span>
            </div>
            <div className="en-appel-detail">
              {!a.lance_ici && <span className="en-origine">Appel de {a.lance_par}</span>}
              {a.lance_ici && a.mode_collecte === "groupes" && <span className="en-origine">Collecté par les groupes</span>}
              <span>{a.montant_type === "fixe" ? `${fcfa(a.montant)} F par fidèle` : "Montant libre"}</span>
              {a.date_limite && <span>jusqu'au {dateFr(a.date_limite)}</span>}
              <span>{a.nb_contributeurs}/{a.nb_concernes} ont contribué</span>
            </div>
            <div className="en-jauge"><div style={{ width: `${progression}%` }} /></div>
            <div className="en-appel-chiffres">
              <b>{fcfa(a.collecte)} F</b>{a.attendu ? <> collectés sur {fcfa(a.attendu)} F</> : <> collectés</>}
              {a.a_remonter > 0 && <span className="en-a-remonter"> · {fcfa(a.a_remonter)} F à remonter</span>}
              {a.remontees_attente > 0 && <span className="en-a-remonter"> · {a.remontees_attente} remontée{a.remontees_attente > 1 ? "s" : ""} à confirmer</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function FormulaireAppel({ niveau, onAnnuler, onLance }) {
  const [titre, setTitre] = useState("");
  const [type, setType] = useState("fixe");
  const [montant, setMontant] = useState("");
  const [limite, setLimite] = useState("");
  const [description, setDescription] = useState("");
  const [collecte, setCollecte] = useState(niveau.sousGroupes ? "groupes" : "direct");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  async function lancer(e) {
    e.preventDefault();
    if (!titre.trim()) { setErreur("Indiquez l'objet de l'appel."); return; }
    if (type === "fixe" && !(parseInt(montant, 10) > 0)) { setErreur("Indiquez le montant demandé à chaque fidèle."); return; }
    setEnvoi(true); setErreur("");
    const { data, error } = await supabase.rpc("appel_lancer", {
      p_entite: niveau.id, p_titre: titre.trim(), p_montant_type: type,
      p_montant: type === "fixe" ? parseInt(montant, 10) : null,
      p_date_limite: limite || null, p_description: description.trim() || null,
      p_org: niveau.org, p_mode_collecte: collecte,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    onLance(data);
  }

  return (
    <form className="en-form en-cadre" onSubmit={lancer}>
      <label className="en-champ"><span>Objet</span>
        <input className="en-input" autoFocus value={titre} onChange={(e) => setTitre(e.target.value)}
          placeholder={niveau.id ? "Ex. : Uniformes de la convention" : "Ex. : Construction du temple"} maxLength={120} /></label>
      <div className="en-deux">
        <label className="en-champ"><span>Montant</span>
          <select className="en-input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="fixe">Le même pour chaque fidèle</option>
            <option value="libre">Libre (chacun donne ce qu'il veut)</option>
          </select></label>
        {type === "fixe" && (
          <label className="en-champ"><span>Par fidèle (F)</span>
            <input className="en-input" type="number" inputMode="numeric" min="1" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="5000" /></label>
        )}
      </div>
      {niveau.sousGroupes && (
        <div className="en-choix-collecte">
          <label className={collecte === "groupes" ? "is-on" : ""}>
            <input type="radio" checked={collecte === "groupes"} onChange={() => setCollecte("groupes")} />
            <span><strong>Collecté par les groupes</strong>Chaque fidèle paie au trésorier de son groupe, qui remonte tout au niveau du dessus.</span>
          </label>
          <label className={collecte === "direct" ? "is-on" : ""}>
            <input type="radio" checked={collecte === "direct"} onChange={() => setCollecte("direct")} />
            <span><strong>Collecté directement</strong>Les fidèles paient directement {niveau.id ? `au trésorier de « ${niveau.nom} »` : "au trésorier de l'église"}.</span>
          </label>
        </div>
      )}
      <div className="en-deux">
        <label className="en-champ"><span>Date limite <em>(facultatif)</em></span>
          <input className="en-input" type="date" value={limite} onChange={(e) => setLimite(e.target.value)} /></label>
        <label className="en-champ"><span>Précision <em>(facultatif)</em></span>
          <input className="en-input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      </div>
      <p className="en-discret">
        {niveau.id
          ? `Tous les membres de « ${niveau.nom} »${niveau.sousGroupes ? " et de ses groupes" : ""} sont concernés.`
          : "Tous les fidèles de l'église sont concernés. Ceux qui n'ont pas de groupe paient directement au trésorier de l'église."}
      </p>
      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      <div className="en-form-actions">
        <button type="button" className="en-btn en-btn-clair" onClick={onAnnuler}>Annuler</button>
        <button className="en-btn" disabled={envoi}>{envoi ? <Loader2 size={16} className="en-spin" /> : <Megaphone size={16} />} Lancer l'appel</button>
      </div>
    </form>
  );
}

function DetailAppel({ appel, niveau, onRetour, onChange }) {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState("");
  const [encaisse, setEncaisse] = useState(null);     // membre_id en cours d'encaissement
  const [filtre, setFiltre] = useState("tous");
  const [vue, setVue] = useState(appel.lance_ici && appel.mode_collecte === "groupes" ? "groupes" : "fideles");
  const [remonter, setRemonter] = useState(false);
  const ouvert = appel.statut === "ouvert";

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("appel_situation", { p_appel: appel.id, p_entite: niveau.id });
    if (error) { setErreur(error.message); setLignes([]); return; }
    setLignes(data || []);
  }, [appel.id, niveau.id]);
  useEffect(() => { charger(); }, [charger]);

  async function cloturer() {
    if (ouvert && !window.confirm("Clôturer cet appel ? Plus aucun versement ne pourra y être enregistré (vous pourrez le rouvrir).")) return;
    const { error } = await supabase.rpc("appel_cloturer", { p_appel: appel.id, p_clos: ouvert });
    if (error) { setErreur(error.message); return; }
    onChange();
  }

  async function annuler(v) {
    const motif = window.prompt("Motif de l'annulation de ce versement :");
    if (!motif) return;
    const { error } = await supabase.rpc("contribution_annuler", { p_contribution: v.id, p_motif: motif });
    if (error) { setErreur(error.message); return; }
    charger(); onChange();
  }

  const visibles = (lignes || []).filter((l) =>
    filtre === "tous" || (filtre === "payes" ? l.paye > 0 && !(l.reste > 0) : (l.reste ?? 1) > 0 && !(appel.montant_type === "libre" && l.paye > 0)));

  return (
    <section>
      <button className="en-retour" onClick={onRetour}><ArrowLeft size={15} /> Tous les appels</button>
      <div className="en-section-tete">
        <div>
          <h4 style={{ textTransform: "none", letterSpacing: 0, fontSize: 15, color: C.text }}>{appel.titre}</h4>
          <span className="en-discret">
            {!appel.lance_ici && `Appel de ${appel.lance_par} · `}
            {appel.montant_type === "fixe" ? `${fcfa(appel.montant)} F par fidèle` : "Montant libre"}
            {appel.date_limite ? ` · jusqu'au ${dateFr(appel.date_limite)}` : ""}
            {` · ${fcfa(appel.collecte)} F collectés`}
          </span>
        </div>
        {appel.lance_ici && (
          <button className="en-btn en-btn-petit en-btn-clair" onClick={cloturer}>
            {ouvert ? <><Lock size={14} /> Clôturer</> : <><Unlock size={14} /> Rouvrir</>}
          </button>
        )}
      </div>

      {!appel.lance_ici && (
        <div className="en-remonter">
          <div>
            <span>À remonter au niveau du dessus</span>
            <b>{fcfa(appel.a_remonter)} F</b>
          </div>
          {appel.a_remonter > 0 && !remonter && (
            <button className="en-btn en-btn-petit" onClick={() => setRemonter(true)}><ArrowUpRight size={14} /> Remonter les fonds</button>
          )}
        </div>
      )}
      {remonter && (
        <FormulaireRemontee appel={appel} niveau={niveau} onAnnuler={() => setRemonter(false)}
          onFait={() => { setRemonter(false); onChange(); }} />
      )}

      {appel.lance_ici && appel.mode_collecte === "groupes" && (
        <div className="en-filtres">
          <button className={vue === "groupes" ? "is-on" : ""} onClick={() => setVue("groupes")}>Par groupe</button>
          <button className={vue === "fideles" ? "is-on" : ""} onClick={() => setVue("fideles")}>Par fidèle</button>
        </div>
      )}

      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}

      {vue === "groupes" ? <Consolidation appel={appel} /> : (
        <>
          <div className="en-filtres">
            {[["tous", "Tous"], ["restants", "Restent à payer"], ["payes", "Soldés"]].map(([id, l]) => (
              <button key={id} className={filtre === id ? "is-on" : ""} onClick={() => setFiltre(id)}>{l}</button>
            ))}
          </div>
          {lignes === null ? (
            <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
          ) : (
            <ul className="en-membres">
              {visibles.map((l) => (
                <li key={l.membre_id} className="en-ligne-appel">
                  <div className="en-ligne-haut">
                    <div className="en-membre-id">
                      <strong>{l.nom}</strong>
                      <span>{l.groupe}{l.telephone ? ` · ${l.telephone}` : ""}</span>
                    </div>
                    <div className="en-montants">
                      <b className={l.reste === 0 && l.paye > 0 ? "is-ok" : ""}>{fcfa(l.paye)} F</b>
                      {l.reste > 0 && <span>reste {fcfa(l.reste)} F</span>}
                      {l.reste === 0 && l.paye > 0 && <span className="is-ok">soldé</span>}
                    </div>
                    {l.encaissable && encaisse !== l.membre_id && (l.reste === null || l.reste > 0) && (
                      <button className="en-btn en-btn-petit" onClick={() => setEncaisse(l.membre_id)}>
                        <HandCoins size={14} /> Encaisser
                      </button>
                    )}
                  </div>
                  {(l.versements || []).length > 0 && (
                    <ul className="en-versements">
                      {l.versements.map((v) => (
                        <li key={v.id} className={v.statut === "annule" ? "is-annule" : ""}>
                          <span>{dateFr(v.date)} · {fcfa(v.montant)} F · {MODE[v.mode] || v.mode}{v.reference ? ` · réf. ${v.reference}` : ""}</span>
                          {v.statut === "annule"
                            ? <em>annulé{v.motif ? ` (${v.motif})` : ""}</em>
                            : <span className="en-v-actions">
                                {v.numero && <BoutonRecu id={v.id} numero={v.numero} />}
                                {v.ici && <button className="en-icone" title="Annuler ce versement" onClick={() => annuler(v)}><Ban size={13} /></button>}
                              </span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {encaisse === l.membre_id && (
                    <FormulaireVersement appel={appel} ligne={l}
                      onAnnuler={() => setEncaisse(null)}
                      onFait={() => { setEncaisse(null); charger(); onChange(); }} />
                  )}
                </li>
              ))}
              {visibles.length === 0 && <li className="en-discret" style={{ justifyContent: "center" }}>Personne dans cette liste.</li>}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

// Tableau par groupe d'un appel collecté par les groupes
function Consolidation({ appel }) {
  const [lignes, setLignes] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    supabase.rpc("appel_consolide", { p_appel: appel.id }).then(({ data, error }) => {
      if (error) { setErreur(error.message); setLignes([]); return; }
      setLignes(data || []);
    });
  }, [appel.id]);

  // Ordre de l'arbre : chaque entité suivie de ses groupes
  const ordonnees = useMemo(() => {
    if (!lignes) return [];
    const ids = new Set(lignes.map((l) => l.entite_id));
    const enfants = {};
    lignes.forEach((l) => { const p = ids.has(l.parent_id) ? l.parent_id : "racine"; (enfants[p] ||= []).push(l); });
    const sortie = [];
    const parcourir = (p, prof) => (enfants[p] || [])
      .sort((a, b) => b.collecte - a.collecte)
      .forEach((l) => { sortie.push({ ...l, prof }); parcourir(l.entite_id, prof + 1); });
    parcourir("racine", 0);
    return sortie;
  }, [lignes]);

  if (erreur) return <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>;
  if (lignes === null) return <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>;
  if (ordonnees.length === 0) return <p className="en-discret">Aucune entité dans cet appel.</p>;

  return (
    <div className="en-conso">
      <div className="en-conso-ligne en-conso-tete">
        <span>Entité</span><span>Participation</span><span>Collecté</span><span>Remonté</span><span>Reste à remonter</span>
      </div>
      {ordonnees.map((l) => (
        <div key={l.entite_id} className={`en-conso-ligne ${l.prof === 0 ? "is-haut" : ""}`}>
          <span style={{ paddingLeft: l.prof * 16 }}>
            <strong>{l.nom}</strong>
            {l.nb_freres > 1 && <em className="en-rang">{l.rang === 1 ? "1er" : `${l.rang}e`} / {l.nb_freres}</em>}
          </span>
          <span>
            <span className="en-mini-jauge"><span style={{ width: `${l.taux}%` }} /></span>
            {l.taux} % <em>({l.contributeurs}/{l.concernes})</em>
          </span>
          <span><b>{fcfa(l.collecte)} F</b></span>
          <span>{fcfa(l.remonte)} F{l.en_attente > 0 && <em className="en-a-remonter"> + {fcfa(l.en_attente)} en cours</em>}</span>
          <span className={l.a_remonter > 0 ? "en-a-remonter" : "is-ok"}>{l.a_remonter > 0 ? `${fcfa(l.a_remonter)} F` : "—"}</span>
        </div>
      ))}
      <p className="en-note">« Collecté » compte les contributions des fidèles rattachés à l'entité et à ses groupes. Le rang compare les groupes d'un même niveau.</p>
    </div>
  );
}

function FormulaireRemontee({ appel, niveau, onAnnuler, onFait }) {
  const [montant, setMontant] = useState(String(appel.a_remonter || ""));
  const [mode, setMode] = useState("cash");
  const [reference, setReference] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  async function valider(e) {
    e.preventDefault();
    const m = parseInt(montant, 10);
    if (!(m > 0)) { setErreur("Indiquez le montant remis."); return; }
    setEnvoi(true); setErreur("");
    const { error } = await supabase.rpc("remontee_declarer", {
      p_appel: appel.id, p_entite: niveau.id, p_montant: m, p_mode: mode, p_reference: reference.trim() || null,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    onFait();
  }

  return (
    <form className="en-versement-form" onSubmit={valider}>
      <label className="en-champ"><span>Montant remis (F)</span>
        <input className="en-input" type="number" inputMode="numeric" autoFocus value={montant} onChange={(e) => setMontant(e.target.value)} /></label>
      <label className="en-champ"><span>Mode</span>
        <select className="en-input" value={mode} onChange={(e) => setMode(e.target.value)}>
          {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>
      {mode !== "cash" && (
        <label className="en-champ"><span>Référence</span>
          <input className="en-input" value={reference} onChange={(e) => setReference(e.target.value)} /></label>
      )}
      <p className="en-discret" style={{ flexBasis: "100%", margin: 0 }}>Le trésorier du niveau du dessus confirme le montant réellement reçu ; l'argent quitte alors votre caisse.</p>
      {erreur && <div className="en-alerte" style={{ flexBasis: "100%" }}><AlertCircle size={16} /> {erreur}</div>}
      <div className="en-form-actions" style={{ flexBasis: "100%" }}>
        <button type="button" className="en-btn en-btn-clair en-btn-petit" onClick={onAnnuler}>Annuler</button>
        <button className="en-btn en-btn-petit" disabled={envoi}>{envoi ? <Loader2 size={14} className="en-spin" /> : <Check size={14} />} Déclarer la remontée</button>
      </div>
    </form>
  );
}

// Remontées reçues des groupes, à confirmer par ce niveau
function RemonteesAConfirmer({ niveau, onChange }) {
  const [liste, setListe] = useState([]);
  const [montants, setMontants] = useState({});
  const [occupe, setOccupe] = useState(null);
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("remontees_a_confirmer", { p_entite: niveau.id, p_org: niveau.org });
    if (error) return;
    setListe(data || []);
    setMontants((m) => Object.fromEntries((data || []).map((r) => [r.id, m[r.id] ?? String(r.montant)])));
  }, [niveau.id, niveau.org]);
  useEffect(() => { charger(); }, [charger]);

  async function traiter(r, rien) {
    const recu = rien ? 0 : parseInt(montants[r.id], 10);
    if (!rien && !(recu > 0)) { setErreur("Indiquez le montant réellement reçu."); return; }
    if (rien && !window.confirm(`Rien reçu de ${r.source} pour « ${r.appel} » ?`)) return;
    setOccupe(r.id); setErreur("");
    const { error } = await supabase.rpc("remontee_traiter", { p_remontee: r.id, p_montant_recu: recu });
    setOccupe(null);
    if (error) { setErreur(error.message); return; }
    charger(); onChange();
  }

  if (liste.length === 0) return null;
  return (
    <div className="en-declarations is-remontees">
      <div className="en-declarations-tete"><ArrowDownLeft size={15} /> Remontées des groupes à confirmer ({liste.length})</div>
      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      {liste.map((r) => (
        <div key={r.id} className="en-declaration">
          <div className="en-declaration-texte">
            <strong>{r.source}</strong>
            <span>{r.appel} · {MODE[r.mode] || r.mode}{r.reference ? ` · réf. ${r.reference}` : ""} · {dateFr(r.declare_le)}</span>
            <span>Déclaré remis : <b>{fcfa(r.montant)} F</b></span>
          </div>
          <label className="en-champ en-recu-montant">
            <span>Réellement reçu</span>
            <input className="en-input" type="number" inputMode="numeric" value={montants[r.id] ?? ""}
              onChange={(e) => setMontants({ ...montants, [r.id]: e.target.value })} />
          </label>
          <div className="en-declaration-actions">
            <button className="en-btn en-btn-petit" disabled={occupe === r.id} onClick={() => traiter(r, false)}>
              {occupe === r.id ? <Loader2 size={14} className="en-spin" /> : <Check size={14} />} Confirmer
            </button>
            <button className="en-btn en-btn-petit en-btn-clair" disabled={occupe === r.id} onClick={() => traiter(r, true)}>
              <X size={14} /> Rien reçu
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// Appels de l'église, pour le Bureau (trésorerie de l'organisation)
function AppelsEglise({ org, onChange }) {
  const [autorise, setAutorise] = useState(null);
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(0);
  useEffect(() => {
    if (!org) return;
    supabase.rpc("entite_appels", { p_entite: null, p_org: org })
      .then(({ data, error }) => {
        setAutorise(!error);
        setEnCours((data || []).filter((a) => a.lance_ici && a.statut === "ouvert").length);
      });
  }, [org, ouvert]);
  if (!autorise) return null;
  return (
    <div className="en-eglise">
      <button className="en-eglise-tete" onClick={() => setOuvert((o) => !o)}>
        <Megaphone size={17} />
        <span>
          <strong>Appels de l'église {enCours > 0 && <i className="en-compte">{enCours} en cours</i>}</strong>
          <em>Lancés par le Bureau pour tous les fidèles (construction, événements…). Les appels d'un groupe se gèrent dans le groupe.</em>
        </span>
        {ouvert ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
      </button>
      {ouvert && (
        <div className="en-eglise-corps">
          <OngletAppels niveau={{ id: null, org, nom: "L'église", actif: true, sousGroupes: true }} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function FormulaireVersement({ appel, ligne, onAnnuler, onFait }) {
  const [montant, setMontant] = useState(ligne.reste > 0 ? String(ligne.reste) : "");
  const [mode, setMode] = useState("cash");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(aujourdhui());
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  async function valider(e) {
    e.preventDefault();
    const m = parseInt(montant, 10);
    if (!(m > 0)) { setErreur("Indiquez le montant reçu."); return; }
    setEnvoi(true); setErreur("");
    const { error } = await supabase.rpc("contribution_enregistrer", {
      p_appel: appel.id, p_membre: ligne.membre_id, p_montant: m,
      p_mode: mode, p_reference: reference.trim() || null, p_date: date || null,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    onFait();
  }

  return (
    <form className="en-versement-form" onSubmit={valider}>
      <label className="en-champ"><span>Montant (F)</span>
        <input className="en-input" type="number" inputMode="numeric" autoFocus value={montant} onChange={(e) => setMontant(e.target.value)} /></label>
      <label className="en-champ"><span>Mode</span>
        <select className="en-input" value={mode} onChange={(e) => setMode(e.target.value)}>
          {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>
      {mode !== "cash" && (
        <label className="en-champ"><span>Référence</span>
          <input className="en-input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Réf. de la transaction" /></label>
      )}
      <label className="en-champ"><span>Date</span>
        <input className="en-input" type="date" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} /></label>
      {erreur && <div className="en-alerte" style={{ flexBasis: "100%" }}><AlertCircle size={16} /> {erreur}</div>}
      <div className="en-form-actions" style={{ flexBasis: "100%" }}>
        <button type="button" className="en-btn en-btn-clair en-btn-petit" onClick={onAnnuler}>Annuler</button>
        <button className="en-btn en-btn-petit" disabled={envoi}>{envoi ? <Loader2 size={14} className="en-spin" /> : <Check size={14} />} Enregistrer</button>
      </div>
    </form>
  );
}

/* ---------------- Caisse d'une entité ---------------- */

function OngletCaisse({ entite, onChange }) {
  const [ops, setOps] = useState(null);
  const [erreur, setErreur] = useState("");
  const [saisie, setSaisie] = useState(null);   // "entree" | "sortie"
  const [montant, setMontant] = useState("");
  const [libelle, setLibelle] = useState("");
  const [date, setDate] = useState(aujourdhui());
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("caisse_entite", { p_entite: entite.id });
    if (error) { setErreur(error.message); setOps([]); return; }
    setOps(data || []);
  }, [entite.id]);
  useEffect(() => { charger(); }, [charger]);

  const valides = (ops || []).filter((o) => !o.annulee);
  const entrees = valides.filter((o) => o.sens === "entree").reduce((t, o) => t + o.montant, 0);
  const sorties = valides.filter((o) => o.sens === "sortie").reduce((t, o) => t + o.montant, 0);
  const solde = entrees - sorties;

  async function enregistrer(e) {
    e.preventDefault();
    const m = parseInt(montant, 10);
    if (!(m > 0) || !libelle.trim()) { setErreur("Indiquez le montant et le libellé."); return; }
    if (saisie === "sortie" && m > solde && !window.confirm(`Cette dépense dépasse le solde de la caisse (${fcfa(solde)} F). L'enregistrer quand même ?`)) return;
    setEnvoi(true); setErreur("");
    const { error } = await supabase.rpc("caisse_entite_operation", {
      p_entite: entite.id, p_sens: saisie, p_montant: m, p_libelle: libelle.trim(), p_date: date || null,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    setSaisie(null); setMontant(""); setLibelle("");
    charger(); onChange();
  }

  async function annuler(o) {
    if (!window.confirm(`Annuler « ${o.libelle} » (${fcfa(o.montant)} F) ?`)) return;
    const { error } = await supabase.rpc("caisse_entite_annuler", { p_operation: o.id });
    if (error) { setErreur(error.message); return; }
    charger(); onChange();
  }

  return (
    <section>
      <NumerosPaiement entite={entite} />
      <div className="en-caisse-tete">
        <div><span>Entrées</span><b>{fcfa(entrees)} F</b></div>
        <div><span>Sorties</span><b>{fcfa(sorties)} F</b></div>
        <div className={solde < 0 ? "is-negatif" : "is-solde"}><span>Solde</span><b>{fcfa(solde)} F</b></div>
      </div>

      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}

      {saisie ? (
        <form className="en-form en-cadre" onSubmit={enregistrer}>
          <strong style={{ fontSize: 14 }}>{saisie === "sortie" ? "Nouvelle dépense" : "Nouvelle entrée"}</strong>
          <label className="en-champ"><span>Libellé</span>
            <input className="en-input" autoFocus value={libelle} onChange={(e) => setLibelle(e.target.value)}
              placeholder={saisie === "sortie" ? "Ex. : Achat du tissu" : "Ex. : Don d'un ancien"} /></label>
          <div className="en-deux">
            <label className="en-champ"><span>Montant (F)</span>
              <input className="en-input" type="number" inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value)} /></label>
            <label className="en-champ"><span>Date</span>
              <input className="en-input" type="date" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <div className="en-form-actions">
            <button type="button" className="en-btn en-btn-clair" onClick={() => setSaisie(null)}>Annuler</button>
            <button className="en-btn" disabled={envoi}>{envoi ? <Loader2 size={16} className="en-spin" /> : <Check size={16} />} Enregistrer</button>
          </div>
        </form>
      ) : entite.actif && (
        <div className="en-form-actions" style={{ justifyContent: "flex-start" }}>
          <button className="en-btn en-btn-petit en-btn-clair" onClick={() => setSaisie("sortie")}><ArrowUpRight size={15} /> Dépense</button>
          <button className="en-btn en-btn-petit en-btn-clair" onClick={() => setSaisie("entree")}><ArrowDownLeft size={15} /> Autre entrée</button>
        </div>
      )}

      {ops === null ? (
        <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
      ) : ops.length === 0 ? (
        <p className="en-discret">Aucune opération. Les contributions encaissées sur les appels apparaissent ici d'elles-mêmes.</p>
      ) : (
        <ul className="en-ops">
          {ops.map((o) => (
            <li key={o.id} className={o.annulee ? "is-annule" : ""}>
              <span className={`en-op-ico is-${o.sens}`}>{o.sens === "entree" ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span>
              <div className="en-op-texte">
                <strong>{o.libelle}</strong>
                <span>{dateFr(o.date_operation)}{o.contribution_id ? " · contribution" : ""}{o.annulee ? " · annulée" : ""}</span>
              </div>
              <b className={`en-op-montant is-${o.sens}`}>{o.sens === "entree" ? "+" : "−"} {fcfa(o.montant)} F</b>
              {!o.annulee && !o.contribution_id && (
                <button className="en-icone" title="Annuler" onClick={() => annuler(o)}><Ban size={13} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="en-note"><Lock size={12} /> Le détail de cette caisse n'est visible que du responsable et du trésorier de la branche. Le Bureau ne voit que le solde.</p>
    </section>
  );
}


/* ---------------- Reçu de contribution ---------------- */

function BoutonRecu({ id, numero, avecTexte = false }) {
  const [enCours, setEnCours] = useState(false);
  async function telecharger(e) {
    e.stopPropagation();
    setEnCours(true);
    try { await genererRecuContribution(id); }
    catch (err) { window.alert(err.message || "Reçu indisponible."); }
    setEnCours(false);
  }
  return (
    <button className={avecTexte ? "en-btn en-btn-petit en-btn-clair" : "en-icone"} title={`Reçu ${numero}`} onClick={telecharger} disabled={enCours}>
      {enCours ? <Loader2 size={13} className="en-spin" /> : <FileDown size={avecTexte ? 14 : 13} />}
      {avecTexte && " Reçu"}
    </button>
  );
}

/* ---------------- Déclarations à confirmer (trésorier) ---------------- */

function DeclarationsEnAttente({ entite, onChange }) {
  const [liste, setListe] = useState([]);
  const [montants, setMontants] = useState({});
  const [occupe, setOccupe] = useState(null);
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("entite_declarations", { p_entite: entite.id });
    if (error) { setErreur(error.message); return; }
    setListe(data || []);
    setMontants((m) => Object.fromEntries((data || []).map((d) => [d.id, m[d.id] ?? String(d.montant)])));
  }, [entite.id]);
  useEffect(() => { charger(); }, [charger]);

  async function traiter(d, confirmer) {
    let motif = null;
    if (!confirmer) {
      motif = window.prompt(`Pourquoi rejeter la déclaration de ${d.membre} ? Le fidèle verra ce motif.`);
      if (!motif) return;
    }
    const montant = parseInt(montants[d.id], 10);
    if (confirmer && !(montant > 0)) { setErreur("Indiquez le montant réellement reçu."); return; }
    setOccupe(d.id); setErreur("");
    const { error } = await supabase.rpc("declaration_contribution_traiter", {
      p_declaration: d.id, p_confirmer: confirmer, p_montant: confirmer ? montant : null, p_motif: motif,
    });
    setOccupe(null);
    if (error) { setErreur(error.message); return; }
    charger(); onChange();
  }

  if (liste.length === 0 && !erreur) return null;

  return (
    <div className="en-declarations">
      <div className="en-declarations-tete"><Clock size={15} /> Paiements déclarés à confirmer ({liste.length})</div>
      {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
      {liste.map((d) => (
        <div key={d.id} className="en-declaration">
          <div className="en-declaration-texte">
            <strong>{d.membre}</strong>
            <span>{d.appel} · {MODE[d.mode] || d.mode} sur {d.numero || "—"}{d.reference ? ` · réf. ${d.reference}` : ""} · {dateFr(d.cree_le)}</span>
            <span>Déclaré : <b>{fcfa(d.montant)} F</b>{d.reste != null ? ` · reste dû avant ce paiement : ${fcfa(d.reste)} F` : ""}</span>
          </div>
          <label className="en-champ en-recu-montant">
            <span>Reçu sur le téléphone</span>
            <input className="en-input" type="number" inputMode="numeric" value={montants[d.id] ?? ""}
              onChange={(e) => setMontants({ ...montants, [d.id]: e.target.value })} />
          </label>
          <div className="en-declaration-actions">
            <button className="en-btn en-btn-petit" disabled={occupe === d.id} onClick={() => traiter(d, true)}>
              {occupe === d.id ? <Loader2 size={14} className="en-spin" /> : <Check size={14} />} Confirmer
            </button>
            <button className="en-btn en-btn-petit en-btn-clair" disabled={occupe === d.id} onClick={() => traiter(d, false)}>
              <X size={14} /> Rejeter
            </button>
          </div>
        </div>
      ))}
      <p className="en-note">Vérifiez dans votre application Mobile Money que l'argent est bien arrivé avant de confirmer. Le montant reçu peut être corrigé.</p>
    </div>
  );
}

/* ---------------- Numéros Mobile Money de l'entité ---------------- */

const TYPES_MOMO = [
  { id: "wave", label: "Wave" },
  { id: "orange_money", label: "Orange Money" },
  { id: "mtn_money", label: "MTN Money" },
  { id: "moov_money", label: "Moov Money" },
];

function NumerosPaiement({ entite }) {
  const [liste, setListe] = useState(null);
  const [form, setForm] = useState(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    const { data } = await supabase.from("moyens_paiement_entite").select("*")
      .eq("entite_id", entite.id).order("cree_le");
    setListe(data || []);
  }, [entite.id]);
  useEffect(() => { charger(); }, [charger]);

  async function enregistrer(e) {
    e.preventDefault();
    setEnvoi(true); setErreur("");
    const { error } = await supabase.rpc("moyen_entite_enregistrer", {
      p_id: form.id || null, p_entite: entite.id, p_type: form.type, p_numero: (form.numero || "").replace(/\s/g, ""),
      p_titulaire: form.titulaire || null, p_lien: form.lien || null, p_actif: form.actif !== false,
    });
    setEnvoi(false);
    if (error) {
      setErreur(/numero_check/.test(error.message) ? "Le numéro doit compter au moins 8 chiffres."
        : /lien_check/.test(error.message) ? "Le lien Wave doit commencer par https://pay.wave.com/"
        : error.message);
      return;
    }
    setForm(null); charger();
  }

  async function basculer(m) {
    await supabase.rpc("moyen_entite_enregistrer", {
      p_id: m.id, p_entite: entite.id, p_type: m.type, p_numero: m.numero,
      p_titulaire: m.titulaire, p_lien: m.lien, p_actif: !m.actif,
    });
    charger();
  }

  return (
    <div className="en-numeros">
      <div className="en-section-tete">
        <h4><Smartphone size={13} style={{ verticalAlign: -2 }} /> Numéros de paiement du groupe</h4>
        {!form && <button className="en-btn en-btn-petit en-btn-clair" onClick={() => setForm({ type: "wave", numero: "", titulaire: "", lien: "" })}><Plus size={14} /> Ajouter</button>}
      </div>
      {liste && liste.length === 0 && !form && (
        <p className="en-discret">Aucun numéro. Ajoutez celui du trésorier : les fidèles pourront payer dessus et le déclarer depuis leur espace.</p>
      )}
      {(liste || []).map((m) => (
        <div key={m.id} className={`en-numero ${m.actif ? "" : "is-inactif"}`}>
          <span className={`en-momo is-${m.type}`}>{TYPES_MOMO.find((t) => t.id === m.type)?.label}</span>
          <strong>{m.numero}</strong>
          {m.titulaire && <span className="en-discret">{m.titulaire}</span>}
          <span style={{ flex: 1 }} />
          <button className="en-icone" title="Modifier" onClick={() => setForm({ ...m })}><Pencil size={14} /></button>
          <button className="en-icone" title={m.actif ? "Désactiver" : "Réactiver"} onClick={() => basculer(m)}>{m.actif ? <Lock size={14} /> : <Unlock size={14} />}</button>
        </div>
      ))}
      {form && (
        <form className="en-form en-cadre" onSubmit={enregistrer}>
          <div className="en-deux">
            <label className="en-champ"><span>Opérateur</span>
              <select className="en-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {TYPES_MOMO.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select></label>
            <label className="en-champ"><span>Numéro</span>
              <input className="en-input" inputMode="tel" autoFocus value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} placeholder="07 07 00 00 00" /></label>
          </div>
          <div className="en-deux">
            <label className="en-champ"><span>Au nom de <em>(facultatif)</em></span>
              <input className="en-input" value={form.titulaire || ""} onChange={(e) => setForm({ ...form, titulaire: e.target.value })} /></label>
            {form.type === "wave" && (
              <label className="en-champ"><span>Lien Wave <em>(facultatif)</em></span>
                <input className="en-input" value={form.lien || ""} onChange={(e) => setForm({ ...form, lien: e.target.value })} placeholder="https://pay.wave.com/…" /></label>
            )}
          </div>
          {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
          <div className="en-form-actions">
            <button type="button" className="en-btn en-btn-clair" onClick={() => { setForm(null); setErreur(""); }}>Annuler</button>
            <button className="en-btn" disabled={envoi}>{envoi ? <Loader2 size={16} className="en-spin" /> : <Check size={16} />} Enregistrer</button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ---------------- Espace fidèle : déclarer un paiement ---------------- */

function DeclarerPaiement({ appel, onFermer, onFait }) {
  const [moyens, setMoyens] = useState(null);
  const [moyen, setMoyen] = useState("");
  const [montant, setMontant] = useState(appel.reste > 0 ? String(appel.reste) : "");
  const [reference, setReference] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    if (!appel.caisse_id) { setMoyens([]); return; }
    supabase.from("moyens_paiement_entite").select("*").eq("entite_id", appel.caisse_id).eq("actif", true)
      .then(({ data }) => { setMoyens(data || []); if (data && data[0]) setMoyen(data[0].id); });
  }, [appel.caisse_id]);

  const choisi = (moyens || []).find((m) => m.id === moyen);

  async function declarer(e) {
    e.preventDefault();
    const m = parseInt(montant, 10);
    if (!(m > 0)) { setErreur("Indiquez le montant envoyé."); return; }
    setEnvoi(true); setErreur("");
    const { error } = await supabase.rpc("contribution_declarer", {
      p_appel: appel.appel_id, p_montant: m, p_moyen: moyen, p_reference: reference.trim() || null,
    });
    setEnvoi(false);
    if (error) { setErreur(error.message); return; }
    onFait();
  }

  async function copier() {
    try { await navigator.clipboard.writeText(choisi.numero); setCopie(true); setTimeout(() => setCopie(false), 1500); } catch { /* rien */ }
  }

  return (
    <Modale titre="J'ai payé" sousTitre={`${appel.titre} · ${appel.groupe && appel.mode_collecte === "groupes" ? `au trésorier de ${appel.groupe}` : appel.entite}`} onFermer={onFermer}>
      {moyens === null ? (
        <div className="en-vide en-vide-petit"><Loader2 size={18} className="en-spin" /></div>
      ) : moyens.length === 0 ? (
        <p className="en-discret">
          {appel.caisse_id
            ? "Votre groupe n'a pas encore de numéro Mobile Money. Remettez votre contribution à son trésorier en main propre : il l'enregistrera."
            : "Pour cet appel, remettez votre contribution au trésorier de l'église : il l'enregistrera."}
        </p>
      ) : (
        <form className="en-form" onSubmit={declarer}>
          <ol className="en-etapes">
            <li>
              Envoyez votre contribution sur le numéro de {appel.mode_collecte === "groupes" && appel.groupe ? appel.groupe : appel.entite} :
              {moyens.length > 1 && (
                <select className="en-input" style={{ marginTop: 6 }} value={moyen} onChange={(e) => setMoyen(e.target.value)}>
                  {moyens.map((m) => <option key={m.id} value={m.id}>{TYPES_MOMO.find((t) => t.id === m.type)?.label} — {m.numero}</option>)}
                </select>
              )}
              {choisi && (
                <div className="en-numero-payer">
                  <span className={`en-momo is-${choisi.type}`}>{TYPES_MOMO.find((t) => t.id === choisi.type)?.label}</span>
                  <strong>{choisi.numero}</strong>
                  {choisi.titulaire && <span className="en-discret">{choisi.titulaire}</span>}
                  <button type="button" className="en-icone" title="Copier le numéro" onClick={copier}>{copie ? <Check size={14} /> : <Copy size={14} />}</button>
                  {choisi.lien && <a className="en-btn en-btn-petit" href={choisi.lien} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Ouvrir Wave</a>}
                </div>
              )}
            </li>
            <li>Puis indiquez ce que vous avez envoyé :</li>
          </ol>
          <div className="en-deux">
            <label className="en-champ"><span>Montant envoyé (F)</span>
              <input className="en-input" type="number" inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value)} /></label>
            <label className="en-champ"><span>Référence <em>(facultatif)</em></span>
              <input className="en-input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Réf. du SMS de confirmation" /></label>
          </div>
          {erreur && <div className="en-alerte"><AlertCircle size={16} /> {erreur}</div>}
          <p className="en-discret">Le trésorier vérifie la réception puis confirme : votre reçu sera alors disponible ici.</p>
          <div className="en-form-actions">
            <button type="button" className="en-btn en-btn-clair" onClick={onFermer}>Annuler</button>
            <button className="en-btn" disabled={envoi}>{envoi ? <Loader2 size={16} className="en-spin" /> : <Check size={16} />} Déclarer mon paiement</button>
          </div>
        </form>
      )}
    </Modale>
  );
}

/* ---------------- Espace membre : « Mes groupes » ---------------- */

export function MesGroupes() {
  const { params } = useParametrage();
  const org = params.organisation_id;
  const [liste, setListe] = useState(null);
  const [stats, setStats] = useState({});
  const [appels, setAppels] = useState([]);
  const [contributions, setContributions] = useState([]);
  const [declarer, setDeclarer] = useState(null);
  const [aFaire, setAFaire] = useState([]);           // groupes gérés avec des confirmations en attente
  const [ouvrir, setOuvrir] = useState(null);         // groupe à ouvrir dans « Groupes que je gère »
  const [tousVersements, setTousVersements] = useState(false);
  const [couleurs, setCouleurs] = useState({});
  const zoneGeree = useRef(null);

  const charger = useCallback(() => {
    if (!org) return;
    supabase.rpc("mes_entites", { p_org: org }).then(({ data }) => setListe(data || []));
    supabase.rpc("mes_groupes_stats", { p_org: org })
      .then(({ data }) => setStats(Object.fromEntries((data || []).map((x) => [x.entite_id, x]))));
    supabase.rpc("mes_appels", { p_org: org }).then(({ data }) => setAppels(data || []));
    supabase.rpc("mes_contributions", { p_org: org }).then(({ data }) => setContributions(data || []));
    chargerCouleurs(org).then((c) => setCouleurs(c.couleurs));
  }, [org]);
  useEffect(() => { charger(); }, [charger]);

  const dirige = (liste || []).some((e) => (e.roles || []).length > 0);
  useEffect(() => {
    if (!org || !dirige) return;
    supabase.rpc("entites_arbre", { p_org: org })
      .then(({ data }) => setAFaire((data || []).filter((n) => n.je_tiens_caisse && n.declarations_attente > 0)));
  }, [org, dirige]);

  const annee = new Date().getFullYear();
  const enCours = appels.filter((a) => a.statut === "ouvert");
  const aPayer = enCours.filter((a) => !a.declaration_attente && (a.montant_type === "fixe" ? a.reste > 0 : a.paye === 0));
  const resteTotal = enCours.reduce((t, a) => t + (a.montant_type === "fixe" ? a.reste || 0 : 0), 0);
  const versesAnnee = contributions
    .filter((c) => c.nature === "contribution" && c.statut === "confirme" && new Date(c.le).getFullYear() === annee)
    .reduce((t, c) => t + c.montant, 0);
  const versementsVisibles = tousVersements ? contributions : contributions.slice(0, 4);

  function allerGerer(id) {
    setOuvrir({ id, t: Date.now() });
    zoneGeree.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (liste === null) {
    return <div className="en-page"><style>{CSS}</style><div className="en-vide"><Loader2 size={20} className="en-spin" /></div></div>;
  }

  return (
    <div className="en-page en-membre">
      <style>{CSS}</style>

      {/* ---- En tête : mon engagement de l'année ---- */}
      <div className="en-heros">
        <div>
          <span className="en-heros-etiquette">Mes contributions en {annee}</span>
          <b>{fcfa(versesAnnee)} <small>F</small></b>
          <span className="en-heros-sous">
            {liste.length === 0 ? "Vous n'êtes encore dans aucun groupe"
              : `${liste.length} groupe${liste.length > 1 ? "s" : ""} · ${liste.map((e) => e.nom).join(", ")}`}
          </span>
        </div>
        <div className="en-heros-etat">
          {enCours.length === 0 ? (
            <span className="en-heros-pastille is-calme"><Check size={14} /> Aucun appel en cours</span>
          ) : aPayer.length === 0 ? (
            <span className="en-heros-pastille is-ok"><Check size={14} /> À jour de tous les appels</span>
          ) : (
            <span className="en-heros-pastille is-a-payer">
              <Megaphone size={14} /> {aPayer.length} appel{aPayer.length > 1 ? "s" : ""} à payer
              {resteTotal > 0 ? ` · ${fcfa(resteTotal)} F` : ""}
            </span>
          )}
        </div>
      </div>

      {/* ---- Responsables : ce qui attend une action ---- */}
      {aFaire.length > 0 && (
        <div className="en-a-faire">
          {aFaire.map((n) => (
            <button key={n.id} onClick={() => allerGerer(n.id)}>
              <Clock size={16} />
              <span><strong>{n.nom}</strong> : {n.declarations_attente} paiement{n.declarations_attente > 1 ? "s" : ""} ou remontée{n.declarations_attente > 1 ? "s" : ""} à confirmer</span>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      )}

      {/* ---- Appels en cours ---- */}
      {enCours.length > 0 && (
        <section>
          <h3 className="en-titre-membre">Appels en cours</h3>
          <div className="en-cartes-appels">
            {enCours.map((a) => <CarteAppel key={a.appel_id} a={a} onPayer={() => setDeclarer(a)} />)}
          </div>
          <p className="en-note">Payez par Mobile Money puis touchez « J'ai payé », ou remettez votre contribution au trésorier en main propre.</p>
        </section>
      )}

      {/* ---- Mes groupes ---- */}
      <section>
        <h3 className="en-titre-membre">Mes groupes</h3>
        {liste.length === 0 ? (
          <div className="en-vide">
            <Network size={26} />
            <strong>Vous n'appartenez encore à aucun groupe</strong>
            <span>Le Bureau ou le responsable d'un groupe peut vous y ajouter.</span>
          </div>
        ) : (
          <div className="en-cartes-groupes">
            {liste.map((e) => {
              const st = stats[e.entite_id];
              const couleur = couleurs[e.entite_id] || couleurParNom(String(e.chemin || e.nom).split(/\s*[›/]\s*/)[0]);
              const taux = st ? pct(st.contributeurs_en_cours, st.concernes_en_cours) : 0;
              return (
                <div key={e.entite_id} className="en-carte-groupe" style={{ "--teinte": couleur }}>
                  <div className="en-carte-groupe-tete">
                    <span className="en-pastille">{e.nom.slice(0, 2).toUpperCase()}</span>
                    <div>
                      <strong>{e.nom}</strong>
                      <span>{e.chemin}</span>
                    </div>
                    {st?.rang && st.nb_freres > 1 && (
                      <span className={`en-rang-groupe ${st.rang === 1 ? "is-premier" : ""}`}>
                        {st.rang === 1 ? "1er" : `${st.rang}e`} <small>sur {st.nb_freres}</small>
                      </span>
                    )}
                  </div>
                  <div className="en-mes-badges">
                    {e.rattachement && <em className="en-ratt is-ici"><Star size={11} /> Rattachement</em>}
                    {(e.roles || []).map((r) => <em key={r} className="en-role-badge">{ROLES[r]}</em>)}
                  </div>
                  {st && (
                    <div className="en-carte-groupe-chiffres">
                      <div><b>{fcfa(st.collecte_annee)} F</b><span>collectés en {annee}</span></div>
                      <div><b>{st.nb_fideles}</b><span>fidèle{st.nb_fideles > 1 ? "s" : ""}</span></div>
                      {st.ma_part_annee > 0 && <div><b>{fcfa(st.ma_part_annee)} F</b><span>ma part</span></div>}
                    </div>
                  )}
                  {st && st.concernes_en_cours > 0 && (
                    <div className="en-carte-groupe-jauge">
                      <div className="en-mini is-plein"><div style={{ width: `${taux}%` }} /></div>
                      <span>{taux} % de participation aux appels en cours</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ---- Mes versements ---- */}
      {contributions.length > 0 && (
        <section>
          <h3 className="en-titre-membre">Mes versements</h3>
          <ul className="en-versements-membre">
            {versementsVisibles.map((c) => {
              const barre = c.statut === "annule" || c.statut === "rejetee";
              return (
                <li key={c.id} className={barre ? "is-barre" : ""}>
                  <span className={`en-v-icone ${barre ? "is-ko" : c.statut === "en_attente" ? "is-attente" : "is-ok"}`}>
                    {barre ? <X size={14} /> : c.statut === "en_attente" ? <Clock size={14} /> : <Check size={14} />}
                  </span>
                  <div className="en-v-texte">
                    <strong>{c.appel}</strong>
                    <span>{dateFr(c.le)} · {c.entite} · {MODE[c.mode] || c.mode}{c.numero ? ` · ${c.numero}` : ""}</span>
                    {c.statut === "rejetee" && <span className="en-negatif">Déclaration refusée : {c.motif}</span>}
                    {c.statut === "annule" && <span className="en-negatif">Versement annulé{c.motif ? ` : ${c.motif}` : ""}</span>}
                    {c.statut === "en_attente" && <span className="en-attente-texte">En attente de confirmation du trésorier</span>}
                  </div>
                  <b className="en-v-montant">{fcfa(c.montant)} F</b>
                  {c.nature === "contribution" && c.statut === "confirme" && <BoutonRecu id={c.id} numero={c.numero} />}
                </li>
              );
            })}
          </ul>
          {contributions.length > 4 && (
            <button className="en-lien" onClick={() => setTousVersements((v) => !v)}>
              {tousVersements ? "Afficher moins" : `Voir les ${contributions.length} versements`}
            </button>
          )}
        </section>
      )}

      {declarer && (
        <DeclarerPaiement appel={declarer} onFermer={() => setDeclarer(null)}
          onFait={() => { setDeclarer(null); charger(); }} />
      )}

      {/* ---- Responsables, trésoriers, secrétaires ---- */}
      {dirige && (
        <section ref={zoneGeree}>
          <h3 className="en-titre-membre">Groupes que je gère</h3>
          <EntitesPage modeMembre ouvrir={ouvrir} />
        </section>
      )}
    </div>
  );
}

function joursRestants(date) {
  if (!date) return null;
  const fin = new Date(date + "T23:59:59");
  return Math.ceil((fin - new Date()) / 86400000);
}

function CarteAppel({ a, onPayer }) {
  const eglise = a.entite === "L'église";
  const jours = joursRestants(a.date_limite);
  const fixe = a.montant_type === "fixe";
  const avance = fixe ? pct(a.paye, a.montant) : null;
  const aJour = fixe ? a.reste === 0 : false;
  const etat = a.declaration_attente ? "attente" : aJour ? "ok" : "a_payer";

  return (
    <div className={`en-carte-appel is-${etat}`}>
      <div className="en-carte-appel-haut">
        <span className={`en-origine-badge ${eglise ? "is-eglise" : ""}`}>
          {eglise ? "Appel de l'église" : `Appel de ${a.entite}`}
        </span>
        {jours !== null && (
          <span className={`en-delai ${jours <= 3 ? "is-proche" : ""}`}>
            <Clock size={12} />
            {jours < 0 ? "Date limite passée" : jours === 0 ? "Dernier jour" : jours === 1 ? "Plus qu'un jour" : `Plus que ${jours} jours`}
          </span>
        )}
      </div>
      <strong className="en-carte-appel-titre">{a.titre}</strong>
      <div className="en-carte-appel-montant">
        {fixe
          ? aJour
            ? <><b className="is-ok">À jour</b><span>{fcfa(a.paye)} F versés</span></>
            : <><b>{fcfa(a.reste)} F</b><span>à payer{a.paye > 0 ? ` · ${fcfa(a.paye)} F déjà versés sur ${fcfa(a.montant)} F` : ` sur ${fcfa(a.montant)} F`}</span></>
          : <><b>{a.paye > 0 ? `${fcfa(a.paye)} F` : "Montant libre"}</b><span>{a.paye > 0 ? "versés · vous pouvez donner encore" : "donnez ce que vous voulez"}</span></>}
      </div>
      {fixe && <div className="en-mini is-plein is-moi"><div style={{ width: `${avance}%` }} /></div>}

      {a.groupe_total != null && (
        <div className="en-carte-appel-groupe">
          <Users size={13} />
          <span>
            <strong>{a.groupe}</strong> : {fcfa(a.groupe_total)} F · {a.groupe_taux} % ont contribué
            {a.nb_groupes > 1 ? ` · ${a.groupe_rang === 1 ? "1er" : `${a.groupe_rang}e`} sur ${a.nb_groupes}` : ""}
          </span>
        </div>
      )}

      {etat === "attente" ? (
        <div className="en-carte-appel-attente"><Clock size={14} /> {fcfa(a.declaration_attente)} F déclarés · en attente de confirmation</div>
      ) : (fixe ? !aJour : true) && (
        <button className="en-btn en-btn-payer" onClick={onPayer}><Smartphone size={16} /> J'ai payé</button>
      )}
    </div>
  );
}


/* ---------------- Fenêtre ---------------- */

function Modale({ titre, sousTitre, large, onFermer, children }) {
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);

  return (
    <div className="en-fond" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className={`en-modale ${large ? "is-large" : ""}`} role="dialog" aria-modal="true">
        <div className="en-modale-tete">
          <div>
            <h3>{titre}</h3>
            {sousTitre && <span>{sousTitre}</span>}
          </div>
          <button className="en-icone" onClick={onFermer} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="en-modale-corps">{children}</div>
      </div>
    </div>
  );
}

/* ---------------- Styles ---------------- */

const CSS = `
.en-page{ display:flex; flex-direction:column; gap:${S.md}px; }
.en-barre{ display:flex; justify-content:space-between; align-items:flex-start; gap:${S.md}px; flex-wrap:wrap; }
.en-intro{ margin:0; font-size:13.5px; line-height:1.55; color:${C.textMuted}; max-width:62ch; }
.en-barre-actions{ display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.en-case{ display:flex; align-items:center; gap:6px; font-size:12.5px; color:${C.textMuted}; cursor:pointer; }
.en-case input{ accent-color:${C.primary}; }

.en-btn{
  display:inline-flex; align-items:center; gap:7px; border:none; border-radius:10px;
  background:${C.primary}; color:#fff; padding:10px 16px; font-family:inherit; font-size:13.5px;
  font-weight:600; cursor:pointer; white-space:nowrap;
}
.en-btn:disabled{ opacity:.55; cursor:default; }
.en-btn-clair{ background:${C.surface}; color:${C.text}; border:1px solid ${C.border}; }
.en-btn-petit{ padding:7px 12px; font-size:12.5px; }
.en-icone{
  display:inline-flex; align-items:center; justify-content:center; width:32px; height:32px;
  border:none; background:none; border-radius:8px; color:${C.textMuted}; cursor:pointer;
}
.en-icone:hover:not(:disabled){ background:${C.primarySoft}; color:${C.primary}; }
.en-icone.is-danger:hover:not(:disabled){ background:${C.dangerSoft}; color:${C.danger}; }
.en-icone:disabled{ opacity:.4; cursor:default; }

.en-alerte, .en-succes{
  display:flex; align-items:center; gap:8px; padding:10px 12px; border-radius:10px; font-size:13px;
}
.en-alerte{ background:${C.dangerSoft}; color:${C.danger}; }
.en-succes{ background:${C.successSoft}; color:${C.success}; }

.en-vide{
  display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center;
  padding:40px 16px; background:${C.surface}; border:1px dashed ${C.border}; border-radius:14px;
  color:${C.textSubtle}; font-size:13px;
}
.en-vide strong{ color:${C.text}; font-size:14.5px; }
.en-vide-petit{ padding:18px; border:none; background:none; }
.en-spin{ animation:en-tourne 1s linear infinite; }
@keyframes en-tourne{ to{ transform:rotate(360deg); } }

.en-arbre{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
.en-arbre .en-arbre{ margin-top:6px; }
.en-arbre.en-sous{ margin-top:0; }

.en-vue{ display:flex; flex-direction:column; gap:10px; }
.en-vue-titre{ margin:0; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:${C.textSubtle}; }
.en-appels-cours{ background:${C.surface}; border:1px solid ${C.border}; border-radius:14px; padding:6px 16px; }
.en-appels-cours-tete{ font-size:12px; font-weight:700; color:${C.textSubtle}; padding:6px 0 4px; }
.en-appel-cours{ display:flex; justify-content:space-between; align-items:center; gap:12px; padding:9px 0; border-top:1px dashed ${C.border}; flex-wrap:wrap; }
.en-appel-cours-nom{ display:flex; flex-direction:column; gap:2px; min-width:0; }
.en-appel-cours-nom strong{ font-size:14px; color:${C.text}; }
.en-lanceur{ font-size:11.5px; font-weight:600; color:${C.accent}; }
.en-lanceur.is-eglise{ color:${C.primary}; }
.en-appel-cours-chiffres{ display:flex; align-items:center; gap:10px; font-size:12px; color:${C.textSubtle}; }
.en-appel-cours-chiffres b{ color:${C.text}; }
.en-mini.is-large{ width:110px; }
.en-mini.is-large div{ background:${C.success}; }
.en-compte{ font-style:normal; font-size:11px; font-weight:700; color:${C.success}; background:${C.successSoft}; padding:2px 8px; border-radius:999px; margin-left:6px; vertical-align:middle; }

.en-membre section{ display:flex; flex-direction:column; gap:10px; }
.en-membre .en-titre-membre{ margin:6px 0 0; }
.en-heros{
  display:flex; justify-content:space-between; align-items:flex-end; gap:14px; flex-wrap:wrap;
  background:linear-gradient(135deg, ${C.primary}, #2B4FB5 60%, ${C.accent}); color:#fff;
  border-radius:18px; padding:18px 20px;
}
.en-heros > div:first-child{ display:flex; flex-direction:column; gap:2px; min-width:0; }
.en-heros-etiquette{ font-size:12.5px; font-weight:600; opacity:.85; }
.en-heros b{ font-size:30px; letter-spacing:-.02em; line-height:1.1; }
.en-heros b small{ font-size:16px; opacity:.8; }
.en-heros-sous{ font-size:12px; opacity:.8; }
.en-heros-pastille{ display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; padding:7px 12px; border-radius:999px; background:rgba(255,255,255,.16); }
.en-heros-pastille.is-ok{ background:#DCFCE7; color:#166534; }
.en-heros-pastille.is-a-payer{ background:#FFF7ED; color:#9A3412; }

.en-a-faire{ display:flex; flex-direction:column; gap:6px; }
.en-a-faire button{
  display:flex; align-items:center; gap:10px; width:100%; text-align:left; cursor:pointer; font-family:inherit;
  background:${C.warningSoft}; border:1px solid #FBD38D; color:#7C2D12; border-radius:12px; padding:11px 14px; font-size:13px;
}
.en-a-faire button span{ flex:1; }

.en-cartes-appels{ display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:12px; }
.en-carte-appel{
  background:${C.surface}; border:1px solid ${C.border}; border-radius:16px; padding:14px 16px;
  display:flex; flex-direction:column; gap:8px; border-left:5px solid ${C.warning};
}
.en-carte-appel.is-ok{ border-left-color:${C.success}; }
.en-carte-appel.is-attente{ border-left-color:${C.primaryLight}; }
.en-carte-appel-haut{ display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
.en-origine-badge{ font-size:11px; font-weight:700; color:${C.accent}; background:${C.accentSoft}; padding:3px 9px; border-radius:999px; }
.en-origine-badge.is-eglise{ color:${C.primary}; background:${C.primarySoft}; }
.en-delai{ display:inline-flex; align-items:center; gap:4px; font-size:11.5px; color:${C.textSubtle}; }
.en-delai.is-proche{ color:${C.danger}; font-weight:700; }
.en-carte-appel-titre{ font-size:16px; color:${C.text}; }
.en-carte-appel-montant{ display:flex; flex-direction:column; }
.en-carte-appel-montant b{ font-size:24px; letter-spacing:-.02em; color:${C.text}; }
.en-carte-appel-montant b.is-ok{ color:${C.success}; }
.en-carte-appel-montant span{ font-size:12px; color:${C.textSubtle}; }
.en-mini.is-plein{ width:100%; height:6px; }
.en-mini.is-plein div{ background:${C.primary}; }
.en-mini.is-moi div{ background:${C.success}; }
.en-carte-appel-groupe{ display:flex; align-items:flex-start; gap:6px; font-size:12px; color:${C.primary}; background:${C.bg}; border-radius:10px; padding:7px 10px; }
.en-carte-appel-groupe svg{ flex-shrink:0; margin-top:1px; }
.en-carte-appel-attente{ display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:600; color:${C.primary}; background:${C.primarySoft}; border-radius:10px; padding:9px 12px; }
.en-btn-payer{ justify-content:center; padding:11px 16px; font-size:14px; margin-top:2px; }

.en-cartes-groupes{ display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:12px; }
.en-carte-groupe{
  background:${C.surface}; border:1px solid ${C.border}; border-top:4px solid var(--teinte);
  border-radius:16px; padding:14px 16px; display:flex; flex-direction:column; gap:10px;
}
.en-carte-groupe-tete{ display:flex; align-items:center; gap:10px; }
.en-carte-groupe-tete > div{ flex:1; min-width:0; display:flex; flex-direction:column; }
.en-carte-groupe-tete strong{ font-size:15.5px; color:${C.text}; }
.en-carte-groupe-tete > div span{ font-size:11.5px; color:${C.textSubtle}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.en-rang-groupe{ font-size:13px; font-weight:800; color:var(--teinte); background:color-mix(in srgb, var(--teinte) 10%, white); padding:4px 9px; border-radius:10px; white-space:nowrap; }
.en-rang-groupe small{ font-size:10.5px; font-weight:600; opacity:.75; }
.en-rang-groupe.is-premier{ color:#92400E; background:#FEF3C7; }
.en-carte-groupe-chiffres{ display:flex; gap:18px; flex-wrap:wrap; }
.en-carte-groupe-chiffres div{ display:flex; flex-direction:column; }
.en-carte-groupe-chiffres b{ font-size:17px; color:var(--teinte); letter-spacing:-.01em; }
.en-carte-groupe-chiffres span{ font-size:11px; color:${C.textSubtle}; }
.en-carte-groupe-jauge{ display:flex; flex-direction:column; gap:4px; font-size:11.5px; color:${C.textSubtle}; }
.en-carte-groupe .en-mini.is-plein div{ background:var(--teinte); }

.en-versements-membre{ list-style:none; margin:0; padding:0; background:${C.surface}; border:1px solid ${C.border}; border-radius:14px; overflow:hidden; }
.en-versements-membre li{ display:flex; align-items:center; gap:12px; padding:11px 14px; border-top:1px solid ${C.border}; }
.en-versements-membre li:first-child{ border-top:none; }
.en-v-icone{ width:28px; height:28px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.en-v-icone.is-ok{ background:${C.successSoft}; color:${C.success}; }
.en-v-icone.is-attente{ background:${C.primarySoft}; color:${C.primary}; }
.en-v-icone.is-ko{ background:${C.dangerSoft}; color:${C.danger}; }
.en-v-texte{ flex:1; min-width:0; display:flex; flex-direction:column; gap:1px; }
.en-v-texte strong{ font-size:13.5px; color:${C.text}; }
.en-v-texte span{ font-size:11.5px; color:${C.textSubtle}; }
.en-versements-membre li.is-barre .en-v-texte strong, .en-versements-membre li.is-barre .en-v-montant{ text-decoration:line-through; color:${C.textSubtle}; }
.en-attente-texte{ color:${C.primary} !important; }
.en-v-montant{ font-size:14px; color:${C.text}; white-space:nowrap; }
.en-lien{ align-self:flex-start; border:none; background:none; color:${C.primary}; font-family:inherit; font-weight:600; font-size:13px; cursor:pointer; padding:2px 0; }
@media (max-width:520px){
  .en-heros b{ font-size:26px; }
  .en-heros-etat{ width:100%; }
}

.en-nuancier{ display:flex; gap:8px; flex-wrap:wrap; }
.en-nuance{ width:32px; height:32px; border-radius:10px; border:2px solid transparent; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#fff; padding:0; }
.en-nuance.is-on{ box-shadow:0 0 0 2px #fff, 0 0 0 4px ${C.text}; }
.en-nuance.is-auto{ width:auto; padding:0 10px; background:${C.bg}; color:${C.textMuted}; border-color:${C.border}; font-family:inherit; font-size:12px; font-weight:600; }
.en-apercu-couleur{ display:flex; align-items:center; gap:10px; margin-top:4px; padding:10px 12px; border:1px solid ${C.border}; border-top:4px solid var(--teinte); border-radius:12px; }
.en-apercu-couleur strong{ font-size:15px; color:${C.text}; }
.en-page.is-admin{ padding:${S.xl}px; }
@media (max-width:640px){ .en-page.is-admin{ padding:${S.md}px; } }

.en-synthese{ display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; }
.en-kpi{ background:${C.surface}; border:1px solid ${C.border}; border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; gap:4px; min-width:0; }
.en-kpi > span{ display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; color:${C.textSubtle}; }
.en-kpi b{ font-size:24px; letter-spacing:-.02em; color:${C.text}; line-height:1.15; white-space:nowrap; }
.en-kpi b small{ font-size:14px; font-weight:600; color:${C.textSubtle}; }
.en-kpi em{ font-style:normal; font-size:11.5px; color:${C.textSubtle}; }
.en-kpi.is-fort{ background:linear-gradient(135deg, ${C.primary}, #2B4FB5); border:none; }
.en-kpi.is-fort > span, .en-kpi.is-fort em, .en-kpi.is-fort b small{ color:rgba(255,255,255,.8); }
.en-kpi.is-fort b{ color:#fff; }
.en-kpi-jauge{ height:5px; background:${C.bg}; border-radius:999px; overflow:hidden; margin:3px 0 1px; }
.en-kpi-jauge div{ height:100%; background:${C.success}; border-radius:999px; }
@media (max-width:900px){ .en-synthese{ grid-template-columns:repeat(2, 1fr); } }
@media (max-width:420px){ .en-kpi b{ font-size:20px; } .en-kpi{ padding:12px; } }

.en-racines{ gap:14px !important; }
.en-carte{
  --teinte:${C.primary};
  background:${C.surface}; border:1px solid ${C.border}; border-radius:16px; overflow:hidden;
  box-shadow:0 1px 2px rgba(16,24,40,.04); border-top:4px solid var(--teinte);
}
.en-carte > .en-sous{ border-top:1px solid ${C.border}; background:#FAFBFD; padding:2px 0; }
.en-noeud{ display:flex; align-items:center; gap:8px; padding:10px 12px 10px 8px; }
.en-noeud.is-racine{ padding:14px 12px 14px 8px; }
.en-sous .en-noeud{ border-left:3px solid color-mix(in srgb, var(--teinte) 40%, transparent); }
.en-sous li + li > .en-noeud{ border-top:1px dashed ${C.border}; }
.en-noeud.is-ferme{ opacity:.6; }
.en-chevron{
  width:28px; height:28px; display:flex; align-items:center; justify-content:center; flex-shrink:0;
  border:none; background:none; color:${C.textMuted}; cursor:pointer; border-radius:6px;
}
.en-chevron:disabled{ cursor:default; }
.en-point{ width:7px; height:7px; border-radius:50%; background:var(--teinte); opacity:.5; }
.en-noeud-corps{ flex:1; min-width:0; cursor:pointer; padding:2px 4px; border-radius:8px; }
.en-noeud-titre{ display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.en-noeud-titre strong{ font-size:14.5px; color:${C.text}; }
.en-noeud.is-racine .en-noeud-titre strong{ font-size:17px; }
.en-pastille{
  width:32px; height:32px; border-radius:10px; display:inline-flex; align-items:center; justify-content:center;
  background:var(--teinte); color:#fff; font-size:12px; font-weight:800; letter-spacing:.02em;
}
.en-sigle{ font-size:11px; font-weight:700; color:var(--teinte); background:color-mix(in srgb, var(--teinte) 12%, white); padding:2px 7px; border-radius:6px; }
.en-nature{ font-size:11.5px; color:${C.textSubtle}; }
.en-tete-classement{ font-size:11px; font-weight:800; color:#92400E; background:#FEF3C7; padding:2px 8px; border-radius:999px; }
.en-ferme{ display:inline-flex; align-items:center; gap:3px; font-size:11px; color:${C.textSubtle}; }
.en-noeud-detail{ display:flex; gap:14px; flex-wrap:wrap; margin-top:4px; font-size:12px; color:${C.textSubtle}; }
.en-noeud.is-racine .en-noeud-detail{ padding-left:40px; margin-top:2px; }
.en-noeud-detail span{ display:inline-flex; align-items:center; gap:4px; }
.en-manque{ color:${C.warning}; }
.en-noeud-actions{ display:flex; gap:2px; flex-shrink:0; }

.en-chiffres{ display:flex; flex-direction:column; align-items:flex-end; gap:3px; min-width:150px; cursor:pointer; text-align:right; }
.en-chiffre-principal b{ display:block; font-size:16px; color:var(--teinte); letter-spacing:-.01em; white-space:nowrap; }
.en-noeud.is-racine .en-chiffre-principal b{ font-size:21px; }
.en-chiffre-principal span{ font-size:11px; color:${C.textSubtle}; }
.en-chiffre-appel{ display:flex; align-items:center; gap:6px; font-size:11px; color:${C.textSubtle}; }
.en-mini{ width:70px; height:5px; background:#E4E9EF; border-radius:999px; overflow:hidden; }
.en-mini div{ height:100%; background:var(--teinte); border-radius:999px; }
.en-caisse{ display:inline-flex; align-items:center; gap:4px; font-size:11px; color:${C.textSubtle}; }
@media (max-width:640px){
  .en-noeud{ flex-wrap:wrap; }
  .en-noeud-corps{ flex:1 1 0; }
  .en-noeud-actions .en-icone{ width:30px; height:30px; }
  .en-noeud{ align-items:flex-start; }
  .en-chevron{ margin-top:2px; }
  .en-chiffres{ order:3; flex-basis:100%; flex-direction:row; flex-wrap:wrap; align-items:center; justify-content:flex-start; gap:10px; padding-left:36px; min-width:0; text-align:left; }
  .en-noeud.is-racine .en-noeud-detail{ padding-left:0; }
  .en-noeud.is-racine .en-chiffre-principal b{ font-size:18px; }
}

.en-fond{
  position:fixed; inset:0; z-index:1000; background:rgba(15,23,42,.45);
  display:flex; align-items:flex-start; justify-content:center; padding:40px 12px; overflow-y:auto;
}
.en-modale{ background:${C.surface}; border-radius:16px; width:100%; max-width:480px; box-shadow:0 20px 50px rgba(0,0,0,.25); }
.en-modale.is-large{ max-width:680px; }
.en-modale-tete{ display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:16px 18px 10px; border-bottom:1px solid ${C.border}; }
.en-modale-tete h3{ margin:0; font-size:17px; }
.en-modale-tete span{ font-size:12.5px; color:${C.textSubtle}; }
.en-modale-corps{ padding:16px 18px 18px; display:flex; flex-direction:column; gap:14px; }

.en-form{ display:flex; flex-direction:column; gap:12px; }
.en-champ{ display:flex; flex-direction:column; gap:5px; flex:1; min-width:0; }
.en-champ > span{ font-size:12.5px; font-weight:600; color:${C.textMuted}; }
.en-champ em{ font-style:normal; font-weight:400; color:${C.textSubtle}; }
.en-deux{ display:flex; gap:10px; flex-wrap:wrap; }
.en-input{
  width:100%; box-sizing:border-box; border:1.5px solid ${C.border}; border-radius:10px;
  padding:9px 11px; font-family:inherit; font-size:14px; color:${C.text}; background:${C.surface}; outline:none;
}
.en-input:focus{ border-color:${C.primary}; }
.en-form-actions{ display:flex; justify-content:flex-end; gap:8px; margin-top:4px; }

.en-equipe h4, .en-section-tete h4{ margin:0 0 8px; font-size:13px; text-transform:uppercase; letter-spacing:.04em; color:${C.textSubtle}; }
.en-section-tete{ display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; }
.en-section-tete h4{ margin:0; }
.en-puces{ display:flex; flex-wrap:wrap; gap:6px; }
.en-puce{
  display:inline-flex; align-items:center; gap:6px; padding:5px 6px 5px 10px; border-radius:999px;
  font-size:12.5px; background:${C.bg}; border:1px solid ${C.border};
}
.en-puce b{ font-weight:600; color:${C.textMuted}; }
.en-puce.is-responsable{ background:${C.primarySoft}; border-color:transparent; }
.en-puce button{ display:inline-flex; border:none; background:none; cursor:pointer; color:${C.textSubtle}; padding:2px; border-radius:50%; }
.en-puce button:hover{ color:${C.danger}; }
.en-discret{ margin:0; font-size:13px; color:${C.textSubtle}; }

.en-membres{ list-style:none; margin:0; padding:0; border:1px solid ${C.border}; border-radius:12px; overflow:hidden; }
.en-membres li{ display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-bottom:1px solid ${C.border}; }
.en-membres li:last-child{ border-bottom:none; }
.en-membre-id{ min-width:0; display:flex; flex-direction:column; gap:2px; }
.en-membre-id strong{ font-size:14px; }
.en-membre-id > span{ display:flex; flex-wrap:wrap; align-items:center; gap:8px; font-size:12px; color:${C.textSubtle}; }
.en-roles{ font-size:12px; font-weight:600; color:${C.primary}; }
.en-ratt{ display:inline-flex; align-items:center; gap:3px; font-style:normal; font-size:11.5px; color:${C.textSubtle}; }
.en-ratt.is-ici{ color:${C.warning}; font-weight:600; }
.en-ratt.is-aucun{ color:${C.danger}; }
.en-membre-actions{ display:flex; align-items:center; gap:2px; flex-shrink:0; }
.en-select-petit{
  border:1px solid ${C.border}; border-radius:8px; padding:5px 6px; font-family:inherit; font-size:12.5px;
  color:${C.text}; background:${C.surface}; margin-right:4px;
}
.en-note{ display:flex; gap:6px; margin:8px 0 0; font-size:11.5px; color:${C.textSubtle}; line-height:1.5; }
.en-note svg{ flex-shrink:0; margin-top:2px; color:${C.warning}; }

.en-recherche{ display:flex; align-items:center; gap:8px; border:1.5px solid ${C.border}; border-radius:10px; padding:8px 11px; color:${C.textSubtle}; }
.en-recherche input{ flex:1; border:none; outline:none; font-family:inherit; font-size:14px; background:none; color:${C.text}; }
.en-candidats{ list-style:none; margin:0; padding:0; max-height:340px; overflow-y:auto; border:1px solid ${C.border}; border-radius:12px; }
.en-candidats li{ border-bottom:1px solid ${C.border}; }
.en-candidats li:last-child{ border-bottom:none; }
.en-candidats label{ display:flex; align-items:center; gap:10px; padding:9px 12px; cursor:pointer; font-size:13.5px; }
.en-candidats label.is-deja{ cursor:default; color:${C.textSubtle}; }
.en-candidats input{ accent-color:${C.primary}; width:16px; height:16px; }
.en-candidats span{ flex:1; }
.en-candidats em{ font-style:normal; color:${C.textSubtle}; font-size:12px; margin-left:6px; }
.en-candidats small{ font-size:11.5px; color:${C.textSubtle}; }

.en-titre-membre{ margin:0; font-size:16px; }
.en-mes{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.en-mes li{
  display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;
  background:${C.surface}; border:1px solid ${C.border}; border-radius:12px; padding:12px 14px;
}
.en-mes li.is-ratt{ border-color:${C.warning}; }
.en-mes li strong{ display:block; font-size:14.5px; }
.en-mes li span{ font-size:12px; color:${C.textSubtle}; }
.en-mes-badges{ display:flex; gap:6px; flex-wrap:wrap; }
.en-role-badge{ font-style:normal; font-size:11.5px; font-weight:600; color:${C.primary}; background:${C.primarySoft}; padding:3px 8px; border-radius:999px; }


.en-negatif{ color:${C.danger}; }
.en-onglets{ display:flex; gap:4px; background:${C.bg}; padding:4px; border-radius:12px; }
.en-onglets button{
  flex:1; display:inline-flex; align-items:center; justify-content:center; gap:6px; border:none; background:none;
  padding:8px 10px; border-radius:9px; font-family:inherit; font-size:13px; font-weight:600; color:${C.textMuted}; cursor:pointer;
}
.en-onglets button.is-on{ background:${C.surface}; color:${C.primary}; box-shadow:${SHADOW.xs}; }
.en-cadre{ border:1px solid ${C.border}; border-radius:12px; padding:14px; background:${C.bg}; margin-bottom:12px; }
.en-appels{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:8px; }
.en-appels li{ border:1px solid ${C.border}; border-radius:12px; padding:12px 14px; cursor:pointer; background:${C.surface}; }
.en-appels li:hover{ border-color:${C.primary}; }
.en-appels li.is-clos{ opacity:.7; }
.en-appel-tete{ display:flex; justify-content:space-between; gap:8px; align-items:center; }
.en-appel-tete strong{ font-size:14.5px; }
.en-statut{ font-size:11.5px; font-weight:600; padding:2px 8px; border-radius:999px; }
.en-statut.is-ouvert{ background:${C.successSoft}; color:${C.success}; }
.en-statut.is-clos{ background:${C.bg}; color:${C.textSubtle}; }
.en-appel-detail{ display:flex; flex-wrap:wrap; gap:12px; font-size:12px; color:${C.textSubtle}; margin:4px 0 8px; }
.en-jauge{ height:6px; background:${C.bg}; border-radius:999px; overflow:hidden; }
.en-jauge div{ height:100%; background:${C.primary}; border-radius:999px; }
.en-appel-chiffres{ font-size:12.5px; color:${C.textMuted}; margin-top:6px; }
.en-appel-chiffres b{ color:${C.text}; }
.en-retour{ display:inline-flex; align-items:center; gap:5px; border:none; background:none; color:${C.primary}; font-family:inherit; font-size:13px; font-weight:600; cursor:pointer; padding:0; margin-bottom:10px; }
.en-filtres{ display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap; }
.en-filtres button{ border:1px solid ${C.border}; background:${C.surface}; border-radius:999px; padding:5px 12px; font-family:inherit; font-size:12.5px; color:${C.textMuted}; cursor:pointer; }
.en-filtres button.is-on{ background:${C.primary}; border-color:${C.primary}; color:#fff; }
.en-ligne-appel{ flex-direction:column; align-items:stretch !important; }
.en-ligne-haut{ display:flex; align-items:center; gap:10px; }
.en-ligne-haut .en-membre-id{ flex:1; }
.en-montants{ display:flex; flex-direction:column; align-items:flex-end; font-size:12px; color:${C.textSubtle}; }
.en-montants b{ font-size:14px; color:${C.text}; }
.en-montants .is-ok{ color:${C.success}; }
.en-versements{ list-style:none; margin:6px 0 0; padding:0 0 0 10px; border-left:2px solid ${C.border}; }
.en-versements li{ display:flex; justify-content:space-between; align-items:center; gap:8px; padding:2px 0 !important; border:none !important; font-size:12px; color:${C.textSubtle}; }
.en-versements li.is-annule span{ text-decoration:line-through; }
.en-versements em{ font-style:normal; font-size:11.5px; color:${C.danger}; }
.en-versement-form{ display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; padding:12px; background:${C.bg}; border-radius:10px; }
.en-versement-form .en-champ{ flex:1 1 120px; }
.en-caisse-tete{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:12px; }
.en-caisse-tete div{ background:${C.bg}; border-radius:12px; padding:10px 12px; }
.en-caisse-tete span{ display:block; font-size:11.5px; color:${C.textSubtle}; font-weight:600; }
.en-caisse-tete b{ font-size:17px; }
.en-caisse-tete .is-solde{ background:${C.primarySoft}; }
.en-caisse-tete .is-negatif{ background:${C.dangerSoft}; color:${C.danger}; }
.en-ops{ list-style:none; margin:12px 0 0; padding:0; border:1px solid ${C.border}; border-radius:12px; overflow:hidden; }
.en-ops li{ display:flex; align-items:center; gap:10px; padding:9px 12px; border-bottom:1px solid ${C.border}; }
.en-ops li:last-child{ border-bottom:none; }
.en-ops li.is-annule{ opacity:.5; }
.en-ops li.is-annule strong{ text-decoration:line-through; }
.en-op-ico{ width:26px; height:26px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.en-op-ico.is-entree{ background:${C.successSoft}; color:${C.success}; }
.en-op-ico.is-sortie{ background:${C.dangerSoft}; color:${C.danger}; }
.en-op-texte{ flex:1; min-width:0; }
.en-op-texte strong{ display:block; font-size:13.5px; font-weight:600; }
.en-op-texte span{ font-size:11.5px; color:${C.textSubtle}; }
.en-op-montant{ font-size:13.5px; white-space:nowrap; }
.en-op-montant.is-entree{ color:${C.success}; }
.en-op-montant.is-sortie{ color:${C.danger}; }

.en-badge-attente{ color:${C.warning} !important; font-weight:600; }
.en-v-actions{ display:inline-flex; gap:2px; }
.en-declarations{ border:1.5px solid ${C.warning}; background:${C.warningSoft}; border-radius:12px; padding:12px; margin-bottom:14px; display:flex; flex-direction:column; gap:10px; }
.en-declarations-tete{ display:flex; align-items:center; gap:6px; font-weight:700; font-size:13.5px; color:${C.warning}; }
.en-declaration{ display:flex; flex-wrap:wrap; align-items:flex-end; gap:10px; background:${C.surface}; border-radius:10px; padding:10px 12px; }
.en-declaration-texte{ flex:1 1 240px; display:flex; flex-direction:column; gap:2px; font-size:12px; color:${C.textSubtle}; }
.en-declaration-texte strong{ font-size:14px; color:${C.text}; }
.en-declaration-texte b{ color:${C.text}; }
.en-recu-montant{ flex:0 1 140px; }
.en-declaration-actions{ display:flex; gap:6px; }
.en-numeros{ margin-bottom:14px; }
.en-numero, .en-numero-payer{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:8px 10px; border:1px solid ${C.border}; border-radius:10px; margin-bottom:6px; background:${C.surface}; }
.en-numero.is-inactif{ opacity:.5; }
.en-numero strong, .en-numero-payer strong{ font-size:15px; letter-spacing:.02em; }
.en-numero-payer{ margin-top:8px; }
.en-momo{ font-size:11px; font-weight:700; padding:3px 8px; border-radius:6px; color:#fff; background:${C.textMuted}; }
.en-momo.is-wave{ background:#1DC3FF; }
.en-momo.is-orange_money{ background:#FF7900; }
.en-momo.is-mtn_money{ background:#FFCB05; color:#111; }
.en-momo.is-moov_money{ background:#0066B3; }
.en-etapes{ margin:0; padding-left:18px; display:flex; flex-direction:column; gap:10px; font-size:13.5px; }
.en-attente{ display:inline-flex; align-items:center; gap:4px; font-style:normal; font-size:12px; font-weight:600; color:${C.warning}; }
.en-mes li.is-barre strong{ text-decoration:line-through; color:${C.textSubtle}; }
.en-mes li > div{ display:flex; flex-direction:column; gap:2px; min-width:0; }
a.en-btn{ text-decoration:none; }

.en-origine{ color:${C.primary}; font-weight:600; }
.en-a-remonter{ color:${C.warning}; font-weight:600; }
.en-remonter{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; background:${C.bg}; border-radius:12px; padding:10px 12px; margin-bottom:10px; }
.en-remonter span{ display:block; font-size:12px; color:${C.textSubtle}; }
.en-remonter b{ font-size:17px; color:${C.warning}; }
.en-declarations.is-remontees{ border-color:${C.primary}; background:${C.primarySoft}; }
.en-declarations.is-remontees .en-declarations-tete{ color:${C.primary}; }
.en-choix-collecte{ display:flex; flex-direction:column; gap:6px; }
.en-choix-collecte label{ display:flex; gap:10px; align-items:flex-start; border:1.5px solid ${C.border}; border-radius:10px; padding:9px 11px; cursor:pointer; background:${C.surface}; }
.en-choix-collecte label.is-on{ border-color:${C.primary}; }
.en-choix-collecte input{ margin-top:3px; accent-color:${C.primary}; }
.en-choix-collecte span{ font-size:12.5px; color:${C.textSubtle}; line-height:1.45; }
.en-choix-collecte strong{ display:block; font-size:13.5px; color:${C.text}; }
.en-conso{ border:1px solid ${C.border}; border-radius:12px; overflow:hidden; }
.en-conso-ligne{ display:grid; grid-template-columns:2.1fr 1.6fr 1fr 1.2fr 1.1fr; gap:8px; align-items:center; padding:9px 12px; border-bottom:1px solid ${C.border}; font-size:12.5px; }
.en-conso-ligne:last-of-type{ border-bottom:none; }
.en-conso-tete{ background:${C.bg}; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.03em; color:${C.textSubtle}; }
.en-conso-ligne.is-haut{ background:${C.surface}; }
.en-conso-ligne.is-haut strong{ font-size:13.5px; }
.en-conso-ligne em{ font-style:normal; color:${C.textSubtle}; font-size:11.5px; }
.en-conso .is-ok{ color:${C.success}; }
.en-conso .en-note{ padding:0 12px 10px; }
.en-rang{ margin-left:6px; background:${C.primarySoft}; color:${C.primary} !important; font-weight:700; padding:1px 6px; border-radius:999px; }
.en-mini-jauge{ display:inline-block; width:44px; height:5px; background:${C.bg}; border-radius:999px; overflow:hidden; vertical-align:middle; margin-right:6px; }
.en-mini-jauge span{ display:block; height:100%; background:${C.primary}; }
.en-eglise{ background:${C.surface}; border:1px solid ${C.border}; border-radius:14px; overflow:hidden; }
.en-eglise-tete{ width:100%; display:flex; align-items:center; gap:10px; padding:12px 14px; border:none; background:none; font-family:inherit; cursor:pointer; text-align:left; color:${C.primary}; }
.en-eglise-tete span{ flex:1; }
.en-eglise-tete strong{ display:block; font-size:14.5px; color:${C.text}; }
.en-eglise-tete em{ font-style:normal; font-size:12px; color:${C.textSubtle}; }
.en-eglise-corps{ padding:0 14px 14px; }
.en-stat-groupe{ color:${C.primary} !important; font-weight:600; }
@media (max-width:640px){
  .en-conso-ligne{ grid-template-columns:1.6fr 1fr 1fr; }
  .en-conso-ligne > span:nth-child(4){ display:none; }
  .en-conso-ligne > span:nth-child(2){ display:none; }
}
@media (max-width:560px){
  .en-noeud-detail{ gap:8px; }
  .en-membres li{ flex-direction:column; align-items:flex-start; }
  .en-caisse-tete b{ font-size:14.5px; }
  .en-ligne-haut{ flex-wrap:wrap; }
}
`;