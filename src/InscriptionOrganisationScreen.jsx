import React, { useState, useEffect, useRef } from "react";
import {
  Building2, ArrowLeft, ArrowRight, Loader2, AlertCircle,
  CheckCircle2, Mail, Lock, MapPin, Briefcase, ShieldCheck, Sliders,
  HeartHandshake, Users2, Handshake, Globe, PiggyBank, Network, Share2, Church,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import { TYPES_ORGANISATION, motPourType } from "./vocabulaire";
import { rafraichirIdentite } from "./useParametrage";
import { C, R, S, SHADOW, PALETTE } from "./theme";
import { deviseParDefaut, discoursConnexion, useImageDisponible } from "./accueil";

// Inscription avec Google : le navigateur part chez Google puis revient
// sur une page neuve. Tout ce qui a été saisi est donc mis de côté ici,
// puis repris par App.jsx au retour (voir lireInscriptionGoogleEnAttente).
const CLE_INSCRIPTION_GOOGLE = "babamoo_inscription_google";
const DUREE_VALIDITE_MS = 60 * 60 * 1000; // une heure

export function lireInscriptionGoogleEnAttente() {
  try {
    const brut = localStorage.getItem(CLE_INSCRIPTION_GOOGLE);
    if (!brut) return null;
    const donnees = JSON.parse(brut);
    if (!donnees?.sigle || !donnees?.nom
        || Date.now() - (donnees.enregistre_le || 0) > DUREE_VALIDITE_MS) {
      localStorage.removeItem(CLE_INSCRIPTION_GOOGLE);
      return null;
    }
    return donnees;
  } catch {
    return null;
  }
}

function oublierInscriptionGoogle() {
  try { localStorage.removeItem(CLE_INSCRIPTION_GOOGLE); } catch { /* rien */ }
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 01-1.8 2.71v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.61z"/>
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.98v2.33A9 9 0 009 18z"/>
      <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 013.68 9c0-.59.1-1.17.27-1.7V4.97H.98A9 9 0 000 9c0 1.45.35 2.83.98 4.03l2.97-2.33z"/>
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 00.98 4.97l2.97 2.33C4.66 5.17 6.65 3.58 9 3.58z"/>
    </svg>
  );
}

// Un exemple de dénomination par type, pour que le placeholder du champ
// ne suggère plus systématiquement une mutuelle — repéré comme un oubli
// isolé, le reste de l'écran adaptait déjà correctement son vocabulaire.
const EXEMPLES_DENOMINATION = {
  mutuelle: "Mutuelle Générale des Fonctionnaires",
  association: "Association des Femmes Entrepreneures",
  cooperative: "Coopérative des Planteurs de Cacao",
  ong: "Fondation pour l'Éducation des Filles",
  avec: "Association Villageoise d'Épargne et de Crédit de Divo",
  professionnelle: "Ordre des Experts-Comptables",
  federation: "Fédération des Mutuelles de Santé",
  reseau: "Réseau des Coopératives Agricoles",
  eglise: "Assemblée de Dieu de San Pedro",
  autre: "Nom de votre organisation",
};

// Les 14 modules réellement optionnels (colonnes module_* de
// parametrage) — le socle (membres, cotisations, communications...)
// n'est jamais un module à cocher, il est toujours présent.
const LABELS_MODULES = {
  module_qr_carte: "Carte de membre (QR code)",
  module_assemblees: "Assemblées générales",
  module_documents: "Documents",
  module_aides: "Aides sociales",
  module_prets: "Prêts et avances",
  module_tontine: "Tontine",
  module_tombola: "Tombola",
  module_sanctions: "Sanctions",
  module_parts_sociales: "Parts sociales",
  module_activites_economiques: "Activité économique",
  module_projets: "Projets et bailleurs",
  module_services: "Services offerts",
  module_formations: "Formations",
  module_partenariats: "Partenariats",
  module_dons: "Dons publics",
  module_entites: "Entités et groupes",
};

// Une icône par type, pour que le choix ne soit plus qu'un nom et une
// phrase — repéré comme l'un des écrans les plus plats du parcours.
const ICONES_TYPE = {
  mutuelle: HeartHandshake,
  association: Users2,
  cooperative: Handshake,
  ong: Globe,
  avec: PiggyBank,
  professionnelle: Briefcase,
  federation: Network,
  reseau: Share2,
  eglise: Church,
  autre: Building2,
};

// Le socle n'a pas de colonne module_* — toujours présent, jamais une
// bascule. Montré ici seulement pour que l'étape Modules donne une vue
// complète (« Essentiels » + « Recommandés » + « Optionnels »), comme
// dans la maquette, plutôt qu'une liste des seuls modules facultatifs.
function socleParType(type) {
  const base = ["Adhésions et fiches membres", "Comptabilité", "Communications", "Rôles du Bureau"];
  if (type !== "cooperative") base.splice(1, 0, "Cotisations et paiements");
  return base;
}

const ETAPES_PARCOURS = [
  { id: "type", label: "Type" },
  { id: "formulaire", label: "Informations" },
  { id: "modules", label: "Modules" },
  { id: "recapitulatif", label: "Confirmation" },
];

function BarreEtapes({ etapeActuelle }) {
  const indexActuel = ETAPES_PARCOURS.findIndex((e) => e.id === etapeActuelle);

  return (
    <div className="io-etapes">
      {ETAPES_PARCOURS.map((e, i) => (
        <React.Fragment key={e.id}>
          <div className={`io-etape ${i < indexActuel ? "is-fait" : ""} ${i === indexActuel ? "is-actuel" : ""}`}>
            <span className="io-etape-rond">
              {i < indexActuel ? <CheckCircle2 size={13} /> : i + 1}
            </span>
            <span className="io-etape-label">{e.label}</span>
          </div>
          {i < ETAPES_PARCOURS.length - 1 && <span className="io-etape-trait" />}
        </React.Fragment>
      ))}
    </div>
  );
}

// Panneau permanent, mis à jour en direct — visible dès qu'il y a
// quelque chose à récapituler (à partir du formulaire), pas à l'étape
// Type où rien n'est encore rempli.
function PanneauRecap({ type, sigle, nom, secteur, localite, modules }) {
  const nbModules = Object.values(modules).filter(Boolean).length;
  const typeLabel = TYPES_ORGANISATION.find((t) => t.id === type)?.label;

  return (
    <aside className="io-panneau">
      <div className="io-panneau-titre">Récapitulatif</div>
      <div className="io-panneau-ligne">
        <Building2 size={14} /><strong>{typeLabel || "—"}</strong>
      </div>
      {sigle && <div className="io-panneau-ligne"><span className="io-panneau-lbl">Sigle</span><strong>{sigle}</strong></div>}
      {nom && <div className="io-panneau-ligne"><span className="io-panneau-lbl">Nom</span><strong>{nom}</strong></div>}
      {secteur && <div className="io-panneau-ligne"><span className="io-panneau-lbl">Secteur</span><strong>{secteur}</strong></div>}
      {localite && <div className="io-panneau-ligne"><span className="io-panneau-lbl">Localité</span><strong>{localite}</strong></div>}
      <div className="io-panneau-sep" />
      <div className="io-panneau-ligne">
        <span className="io-panneau-lbl">Modules sélectionnés</span><strong>{nbModules}</strong>
      </div>
    </aside>
  );
}

// Panneau de marque permanent — même traitement que LoginScreen.jsx
// (dégradé sombre, argumentaire, icônes), pour que ce parcours ne soit
// plus le seul écran resté au style plus sobre du reste de l'application.
// Une seule <style>{CSS}</style>, hissée ici plutôt que répétée à
// chacun des six écrans du parcours.
// Les types mis en avant sur le panneau de présentation, chacun avec sa
// couleur. Les autres types restent proposés à droite, dans le parcours.
const TYPES_VITRINE = [
  { id: "mutuelle", nom: "Mutuelle", couleur: "#1E3A8A" },
  { id: "association", nom: "Association", couleur: "#B45309" },
  { id: "eglise", nom: "Église", couleur: "#5B21B6" },
  { id: "cooperative", nom: "Coopérative", couleur: "#2E7D32" },
  { id: "avec", nom: "AVEC", couleur: "#0E7490" },
  { id: "ong", nom: "ONG", couleur: "#BE185D" },
];

// Panneau de présentation de Babamoo + contenu de l'étape à droite.
// Le visiteur choisit son type sur le panneau : l'aperçu change (devise,
// atouts), et, à la première étape, le choix est repris dans le parcours.
function PageInscription({ children, type = null, onType = null }) {
  const [survol, setSurvol] = useState(null);
  const idApercu = survol || type || "eglise";
  const vitrine = TYPES_VITRINE.find((t) => t.id === idApercu)
    || { id: idApercu, nom: "Votre organisation", couleur: C.primary };
  const discours = discoursConnexion(idApercu, "Votre organisation");
  const captureUrl = `/vitrine/${TYPES_VITRINE.some((t) => t.id === idApercu) ? idApercu : "association"}.png`;
  const captureOk = useImageDisponible(captureUrl);

  return (
    <div className="io-shell-duo">
      <style>{CSS}</style>

      <aside className="io-marque">
        <div className="io-marque-contenu">
          <div className="io-marque-mark">
            <div className="io-marque-logo">
              <img src="/logo-babamoo.png" alt="Babamoo" />
            </div>
            <span className="io-marque-nom">Babamoo</span>
          </div>

          <h1 className="io-marque-titre">
            L'espace en ligne de votre organisation, prêt en quelques minutes.
          </h1>
          <p className="io-marque-sous">
            Membres, cotisations, reçus, paiements Mobile Money : Babamoo s'adapte à votre
            type d'organisation, avec ses mots et ses fonctions.
          </p>

          <div className="io-vitrine">
            <span className="io-vitrine-label">Vous êtes…</span>
            <div className="io-vitrine-types">
              {TYPES_VITRINE.map((t) => {
                const on = t.id === (type || null);
                return (
                  <button
                    key={t.id} type="button"
                    className={`io-vitrine-type ${on ? "is-on" : ""}`}
                    style={{ "--teinte": t.couleur }}
                    onMouseEnter={() => setSurvol(t.id)}
                    onMouseLeave={() => setSurvol(null)}
                    onFocus={() => setSurvol(t.id)}
                    onBlur={() => setSurvol(null)}
                    onClick={() => onType && onType(t.id)}
                    disabled={!onType && !on}
                    aria-pressed={on}
                  >
                    {t.nom}
                  </button>
                );
              })}
            </div>

            <div className="io-apercu" style={{ "--teinte": vitrine.couleur }}>
              <div className="io-apercu-texte">
                <span className="io-apercu-type">Espace {vitrine.nom}</span>
                <strong className="io-apercu-devise">« {deviseParDefaut(idApercu)} »</strong>
                <ul>
                  {discours.atouts.map(([, texte]) => (
                    <li key={texte}>
                      <span className="io-apercu-coche"><CheckCircle2 size={14} /></span>
                      {texte}
                    </li>
                  ))}
                </ul>
              </div>
              {/* Vraie capture de l'écran d'accueil de ce type (public/vitrine/) */}
              {captureOk && (
                <div className="io-apercu-tel">
                  <img key={idApercu} src={captureUrl} alt={`Écran d'accueil d'un espace ${vitrine.nom} sur Babamoo`} />
                </div>
              )}
            </div>

            <p className="io-vitrine-note">
              <CheckCircle2 size={14} /> Gratuit pour votre organisation. De petits frais de service s'ajoutent
              seulement aux paiements Mobile Money des membres.
            </p>
            <p className="io-vitrine-note">
              <ShieldCheck size={14} /> Chaque organisation a son espace, isolé et sécurisé.
            </p>
          </div>
        </div>
      </aside>

      <main className="io-contenu">
        {children}
      </main>
    </div>
  );
}

/**
 * Inscription d'une nouvelle organisation.
 *
 * Deux temps : le compte de la personne se crée d'abord (signUp), puis une
 * fonction serveur crée l'organisation, son paramétrage et le rattachement
 * en une seule transaction — voir creer_organisation en base.
 *
 * Si la création du compte réussit mais que celle de l'organisation
 * échoue (sigle déjà pris, par exemple), la personne garde sa session :
 * on lui redemande seulement un sigle, sans repasser par le mot de passe.
 */
export default function InscriptionOrganisationScreen({ onBack, reprise = null }) {
  // Le choix du type vient en premier : il détermine le vocabulaire et les
  // modules de toute l'organisation, et donne au formulaire suivant des
  // libellés déjà adaptés (« Sigle de l'association », etc.).
  //
  // « reprise » : retour de Google avec une session ouverte. Les données
  // mises de côté avant le départ sont reprises telles quelles, et la
  // création de l'organisation se lance d'elle-même.
  const [etape, setEtape] = useState(reprise ? "reprise" : "type"); // type | formulaire | modules | recapitulatif | sigle_seul | succes | reprise

  const [type, setType] = useState(reprise?.type || null);
  const [nom, setNom] = useState(reprise?.nom || "");
  const [sigle, setSigle] = useState(reprise?.sigle || "");
  const [secteur, setSecteur] = useState(reprise?.secteur || "");
  const [localite, setLocalite] = useState(reprise?.localite || "");
  const [contact, setContact] = useState(reprise?.contact || "");
  const [email, setEmail] = useState(reprise?.email || "");
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [modules, setModules] = useState(reprise?.modules || {});
  // Google proposé en premier ; le mot de passe reste possible.
  const [acces, setAcces] = useState("google"); // google | motdepasse
  const repriseLancee = useRef(false);

  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  // Dès le type choisi, on récupère les vrais défauts depuis la même
  // fonction que la création utilisera — jamais une copie de cette
  // logique réécrite ici, qui finirait par diverger du serveur.
  useEffect(() => {
    // En reprise, les modules choisis avant le départ chez Google font foi.
    if (!type || reprise) return;
    supabase.rpc("modules_par_defaut", { p_type: type }).then(({ data }) => {
      if (data) setModules(data);
    });
  }, [type]);

  // Le champ Contact accepte un numéro OU une adresse e-mail : on ne peut
  // pas filtrer les caractères non numériques sans casser la saisie d'un
  // e-mail. Tant que la saisie ne contient que des chiffres (un numéro en
  // cours de frappe), on la limite à 10 — la longueur d'un numéro ivoirien.
  // Dès qu'une lettre ou un @ apparaît, la limite ne s'applique plus.
  function onChangerContact(v) {
    const estUniquementChiffres = /^\d*$/.test(v);
    setContact(estUniquementChiffres ? v.slice(0, 10) : v);
  }

  function validerFormulaire() {
    if (!nom.trim()) return "Indiquez la dénomination complète de l'organisation.";
    if (!sigle.trim()) return "Indiquez un sigle.";
    if (sigle.trim().length > 20) return "Le sigle doit rester court : 20 caractères au maximum.";
    if (acces === "google") return null;
    if (!email.trim()) return "Indiquez une adresse e-mail.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return "Adresse e-mail invalide.";
    if (motDePasse.length < 8) return "Le mot de passe doit contenir au moins 8 caractères.";
    if (motDePasse !== confirmation) return "Les deux mots de passe ne correspondent pas.";
    return null;
  }

  async function creerOrganisation() {
    const { data, error } = await supabase.rpc("creer_organisation", {
      p_nom: nom,
      p_sigle: sigle,
      p_secteur: secteur || null,
      p_localite: localite || null,
      p_contact: contact || null,
      p_type: type || "mutuelle",
      p_modules: modules,
    });

    if (error) {
      // Le compte existe déjà, mais pas encore d'organisation : on ne
      // redemande que le sigle, la session reste acquise.
      setErreur(error.message);
      setEtape("sigle_seul");
      return;
    }

    // Notification au représentant — indépendante du système d'e-mails
    // d'authentification (voir notifier-inscription). Ne bloque jamais la
    // suite : un échec d'envoi ne doit pas empêcher l'inscription elle-même,
    // qui a déjà réussi à ce stade.
    supabase.functions.invoke("notifier-inscription", {
      body: { nom: nom.trim(), sigle: sigle.trim(), email: (reprise?.email || email).trim().toLowerCase() },
    }).catch((e) => console.error("[InscriptionOrganisationScreen] notifier-inscription a échoué :", e));

    // Notification push à l'exploitant, si un appareil est abonné — voir
    // push_abonnements_exploitant. Même logique de non-blocage : un échec
    // ici ne doit jamais remettre en cause une inscription déjà réussie.
    supabase.functions.invoke("envoyer-push-exploitant", {
      body: { organisation_id: data.organisation_id },
    }).catch((e) => console.error("[InscriptionOrganisationScreen] envoyer-push-exploitant a échoué :", e));

    // Drapeau explicite plutôt qu'un pari sur la vitesse de résolution de
    // l'organisation : Shell() (App.jsx) le lit pour ne jamais proposer la
    // configuration du PIN à un compte qui vient tout juste de s'inscrire,
    // quelle que soit la rapidité de useParametrage à ce moment précis.
    // Retiré par Shell() lui-même dès que l'état de l'organisation est connu.
    sessionStorage.setItem("post_inscription_org", "1");

    // L'organisation existe : plus rien à reprendre au prochain chargement.
    // Retiré AVANT rafraichirIdentite(), qui fait réafficher App.jsx.
    oublierInscriptionGoogle();

    // Point corrigé : useParametrage() avait déjà résolu "aucune organisation"
    // juste après signUp() (avant que creer_organisation() n'ait fini), et
    // gardait ce résultat en cache indéfiniment — rien ne le rafraîchissait
    // ensuite, d'où le blocage prolongé sur "Chargement…" observé plus tôt.
    //
    // Ce composant n'est de toute façon rendu que tant qu'aucune session
    // n'existe (voir App.jsx, "if (!session)") : dès que signUp() réussit,
    // il disparaît de l'arbre avant même que l'écran "succès" ci-dessous
    // n'ait la moindre chance de s'afficher — un délai ici ne protège donc
    // rien. Le vrai message de confirmation vit maintenant dans l'écran
    // "Espace non actif" d'App.jsx, le seul qui s'affiche réellement après
    // une inscription. On rafraîchit donc immédiatement, sans délai.
    await rafraichirIdentite();

    setEtape("succes");
    // En pratique, ce composant disparaît de l'arbre bien avant ce délai
    // (dès que Shell() bascule vers "Espace non actif"). Ce rechargement
    // ne reste utile que dans le cas marginal où, pour une raison ou une
    // autre, ce basculement tarderait anormalement.
    setTimeout(() => window.location.reload(), 5000);
  }

  function passerAuxModules(e) {
    e.preventDefault();
    const probleme = validerFormulaire();
    if (probleme) { setErreur(probleme); return; }
    setErreur("");
    setEtape("modules");
  }

  // Retour de Google : la session est ouverte, on crée l'organisation.
  // useRef évite un double appel (React en mode strict monte deux fois).
  useEffect(() => {
    if (!reprise || repriseLancee.current) return;
    repriseLancee.current = true;
    sessionStorage.setItem("post_inscription_org", "1");
    creerOrganisation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function abandonnerReprise() {
    oublierInscriptionGoogle();
    sessionStorage.removeItem("post_inscription_org");
    await supabase.auth.signOut();
    window.location.reload();
  }

  async function partirChezGoogle() {
    setEnvoi(true);
    setErreur("");
    try {
      localStorage.setItem(CLE_INSCRIPTION_GOOGLE, JSON.stringify({
        type: type || "mutuelle",
        nom: nom.trim(), sigle: sigle.trim(),
        secteur: secteur.trim(), localite: localite.trim(), contact: contact.trim(),
        modules,
        enregistre_le: Date.now(),
      }));
    } catch {
      setEnvoi(false);
      setErreur("Votre navigateur bloque l'enregistrement temporaire des données. Utilisez plutôt un e-mail et un mot de passe.");
      return;
    }
    sessionStorage.setItem("post_inscription_org", "1");

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      oublierInscriptionGoogle();
      sessionStorage.removeItem("post_inscription_org");
      setEnvoi(false);
      setErreur("Connexion à Google impossible : " + error.message);
    }
    // Sans erreur, le navigateur part chez Google : la suite se fait au retour.
  }

  async function soumettre(e) {
    e?.preventDefault();

    if (acces === "google") {
      await partirChezGoogle();
      return;
    }

    setEnvoi(true);
    setErreur("");

    // Posé ICI, avant tout appel à Supabase — pas après creerOrganisation()
    // comme précédemment. signUp() ouvre la session presque instantanément,
    // et Shell() peut y réagir avant même que le code n'atteigne la ligne
    // suivante : pour que le drapeau serve à quelque chose, il doit exister
    // avant la moindre chance qu'une session apparaisse.
    sessionStorage.setItem("post_inscription_org", "1");

    const courriel = email.trim().toLowerCase();

    const { error: erreurCompte } = await supabase.auth.signUp({
      email: courriel,
      password: motDePasse,
    });

    if (erreurCompte) {
      const dejaInscrit = /already registered|already exists/i.test(erreurCompte.message);

      if (!dejaInscrit) {
        setEnvoi(false);
        setErreur(traduireErreurCompte(erreurCompte.message));
        return;
      }

      // Tous les comptes de la plateforme partagent la même base : cette
      // adresse appartient sans doute déjà à quelqu'un qui administre ou
      // est membre d'une autre organisation. Plutôt que de bloquer, on tente
      // de se connecter avec le mot de passe saisi — la même personne
      // peut ainsi rattacher une seconde organisation à son compte.
      const { error: erreurConnexion } = await supabase.auth.signInWithPassword({
        email: courriel,
        password: motDePasse,
      });

      if (erreurConnexion) {
        setEnvoi(false);
        setErreur(
          "Un compte existe déjà avec cette adresse, et ce mot de passe ne " +
          "correspond pas à ce compte. Connectez-vous d'abord avec votre " +
          "mot de passe habituel, puis revenez créer l'espace de votre " +
          "nouvelle organisation."
        );
        return;
      }
    }

    await creerOrganisation();
    setEnvoi(false);
  }

  async function reessayerAvecAutreSigle(e) {
    e.preventDefault();
    if (!sigle.trim()) { setErreur("Indiquez un sigle."); return; }
    if (sigle.trim().length > 20) { setErreur("Le sigle doit rester court : 20 caractères au maximum."); return; }

    // Toujours reposé ici aussi, par précaution : la session existe déjà
    // à ce stade (compte créé lors du premier essai), donc le risque est
    // moindre, mais rien ne coûte à s'assurer que le drapeau est bien là.
    sessionStorage.setItem("post_inscription_org", "1");

    setEnvoi(true);
    setErreur("");
    await creerOrganisation();
    setEnvoi(false);
  }

  /* ---------------- Choix du type ---------------- */
  if (etape === "type") {
    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-page">
          <BarreEtapes etapeActuelle="type" />
          <div className="io-carte io-carte-large">
            {onBack && (
              <button className="io-retour" onClick={onBack}>
                <ArrowLeft size={15} /> Retour
              </button>
            )}

            <div className="io-icone"><Building2 size={26} /></div>
            <h1 className="io-titre">Quel type d'organisation ?</h1>
            <p className="io-sous">
              Ce choix adapte le vocabulaire et les fonctions proposées.
              Il reste modifiable plus tard depuis les paramètres.
            </p>

            <div className="io-types">
              {TYPES_ORGANISATION.map((t) => {
                const IconeType = ICONES_TYPE[t.id] || Building2;
                return (
                  <button
                    key={t.id}
                    className={`io-type ${type === t.id ? "is-on" : ""}`}
                    onClick={() => setType(t.id)}
                  >
                    {type === t.id && (
                      <span className="io-type-coche"><CheckCircle2 size={15} /></span>
                    )}
                    <span className="io-type-icone"><IconeType size={19} /></span>
                    <span className="io-type-nom">{t.label}</span>
                    <span className="io-type-desc">{t.description}</span>
                  </button>
                );
              })}
            </div>

            <button
              className="io-btn"
              onClick={() => setEtape("formulaire")}
              disabled={!type}
            >
              Continuer <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </PageInscription>
    );
  }

  if (etape === "reprise") {
    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-carte io-carte-centree">
          <div className="io-icone"><Loader2 size={28} className="io-spin" /></div>
          <h1 className="io-titre">Création de l'espace {sigle}…</h1>
          <p className="io-sous" style={{ margin: "8px auto 0" }}>
            Votre compte Google est bien relié. Encore un instant.
          </p>
        </div>
      </PageInscription>
    );
  }

  if (etape === "succes") {
    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-carte io-carte-centree">
          <div className="io-icone io-icone-ok"><CheckCircle2 size={30} /></div>
          <h1 className="io-titre">Demande envoyée</h1>
          <p className="io-sous">
            Votre demande d'inscription pour {nom} a bien été enregistrée.
            Notre équipe la valide sous peu et vous préviendra dès que
            votre espace sera actif.
          </p>
          <div className="io-rappel-tarif io-rappel-succes">
            <ShieldCheck size={16} />
            <p>
              Babamoo est gratuit pour votre organisation, sans abonnement.
              Seuls les membres qui paient par Mobile Money règlent de petits
              frais de service ; les paiements en espèces restent sans frais.
            </p>
          </div>
          <div className="io-barre"><span /></div>
        </div>
      </PageInscription>
    );
  }

  if (etape === "sigle_seul") {
    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-carte">
          <div className="io-icone"><Building2 size={26} /></div>
          <h1 className="io-titre">Un autre sigle</h1>
          <p className="io-sous">
            Votre compte est créé. Il ne manque qu'un sigle disponible pour
            ouvrir l'espace de votre organisation.
          </p>

          <form onSubmit={reessayerAvecAutreSigle} className="io-form">
            <Champ label="Sigle" value={sigle} onChange={setSigle}
              placeholder="Ex : MUGEFCI" maxLength={20} />

            {erreur && (
              <div className="io-erreur"><AlertCircle size={16} /> {erreur}</div>
            )}

            <button type="submit" className="io-btn" disabled={envoi}>
              {envoi
                ? <><Loader2 size={17} className="io-spin" /> Création…</>
                : <>Créer l'espace <ArrowRight size={17} /></>}
            </button>

            {reprise && (
              <button type="button" className="io-lien-alt" onClick={abandonnerReprise} disabled={envoi}>
                Abandonner et se déconnecter
              </button>
            )}
          </form>
        </div>
      </PageInscription>
    );
  }

  /* ---------------- Modules recommandés ---------------- */
  if (etape === "modules") {
    const recommandes = Object.entries(LABELS_MODULES).filter(([cle]) => modules[cle]);
    const optionnels = Object.entries(LABELS_MODULES).filter(([cle]) => !modules[cle]);

    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-page">
          <BarreEtapes etapeActuelle="modules" />
          <div className="io-layout-duo">
            <div className="io-carte io-carte-large">
              <button className="io-retour" onClick={() => setEtape("formulaire")}>
                <ArrowLeft size={15} /> Retour
              </button>

              <div className="io-icone"><Sliders size={26} /></div>
              <h1 className="io-titre">Quels modules activer ?</h1>
              <p className="io-sous">
                Une sélection déjà adaptée à {motPourType(type, "organisation_votre")}.
                Ajustez si besoin — rien n'est figé, tout reste modifiable depuis
                les paramètres une fois l'espace créé.
              </p>

              <div className="io-modules-groupe">
                <div className="io-modules-titre">
                  <span className="io-point io-point-essentiel" /> Essentiels — toujours inclus
                </div>
                <div className="io-modules-liste">
                  {socleParType(type).map((libelle) => (
                    <div key={libelle} className="io-module io-module-fixe">
                      <span>{libelle}</span>
                      <CheckCircle2 size={16} />
                    </div>
                  ))}
                </div>
              </div>

              {recommandes.length > 0 && (
                <div className="io-modules-groupe">
                  <div className="io-modules-titre">
                    <span className="io-point io-point-recommande" /> Recommandés pour {motPourType(type, "organisation_votre")}
                  </div>
                  <div className="io-modules-liste">
                    {recommandes.map(([cle, libelle]) => (
                      <label key={cle} className={`io-module ${modules[cle] ? "is-on" : ""}`}>
                        <span>{libelle}</span>
                        <span className="io-bascule-wrap">
                          <input
                            type="checkbox"
                            checked={Boolean(modules[cle])}
                            onChange={() => setModules((m) => ({ ...m, [cle]: !m[cle] }))}
                          />
                          <span className="io-bascule" />
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="io-modules-groupe">
                <div className="io-modules-titre">
                  <span className="io-point io-point-optionnel" /> Autres modules disponibles
                </div>
                <div className="io-modules-liste">
                  {optionnels.map(([cle, libelle]) => (
                    <label key={cle} className={`io-module ${modules[cle] ? "is-on" : ""}`}>
                      <span>{libelle}</span>
                      <span className="io-bascule-wrap">
                        <input
                          type="checkbox"
                          checked={Boolean(modules[cle])}
                          onChange={() => setModules((m) => ({ ...m, [cle]: !m[cle] }))}
                        />
                        <span className="io-bascule" />
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <button className="io-btn" onClick={() => setEtape("recapitulatif")}>
                Continuer <ArrowRight size={17} />
              </button>
            </div>

            <PanneauRecap type={type} sigle={sigle} nom={nom} secteur={secteur} localite={localite} modules={modules} />
          </div>
        </div>
      </PageInscription>
    );
  }

  /* ---------------- Récapitulatif ---------------- */
  if (etape === "recapitulatif") {
    const modulesActifs = Object.entries(LABELS_MODULES).filter(([cle]) => modules[cle]);

    return (
      <PageInscription type={type} onType={etape === "type" ? setType : null}>
        <div className="io-page">
          <BarreEtapes etapeActuelle="recapitulatif" />
          <div className="io-layout-duo">
            <div className="io-carte io-carte-large">
              <button className="io-retour" onClick={() => setEtape("modules")}>
                <ArrowLeft size={15} /> Retour
              </button>

              <div className="io-icone"><ShieldCheck size={26} /></div>
              <h1 className="io-titre">Vérifiez avant de créer votre espace</h1>

              <div className="io-recap">
                <div className="io-recap-ligne">
                  <span>Type</span>
                  <strong>{TYPES_ORGANISATION.find((t) => t.id === type)?.label}</strong>
                </div>
                <div className="io-recap-ligne"><span>Sigle</span><strong>{sigle}</strong></div>
                <div className="io-recap-ligne"><span>Dénomination</span><strong>{nom}</strong></div>
                {secteur && <div className="io-recap-ligne"><span>Secteur</span><strong>{secteur}</strong></div>}
                {localite && <div className="io-recap-ligne"><span>Localité</span><strong>{localite}</strong></div>}
                {contact && <div className="io-recap-ligne"><span>Contact</span><strong>{contact}</strong></div>}
                <div className="io-recap-ligne">
                  <span>Votre accès</span>
                  <strong>{acces === "google" ? "Compte Google" : email}</strong>
                </div>
              </div>

              <div className="io-section-titre io-section-suite">Modules activés</div>
              {modulesActifs.length === 0 ? (
                <p className="io-sous" style={{ margin: 0 }}>
                  Aucun module optionnel — seul le socle commun.
                </p>
              ) : (
                <ul className="io-recap-modules">
                  {modulesActifs.map(([cle, libelle]) => <li key={cle}>{libelle}</li>)}
                </ul>
              )}

              <div className="io-rappel-tarif">
                <ShieldCheck size={16} />
                <p>
                  <strong>Gratuit pour votre organisation</strong>, accès complet,
                  sans abonnement. Seuls les membres qui paient leur cotisation par
                  Mobile Money règlent de petits frais de service (4 %, 250 F au
                  plus) ; les paiements en espèces restent sans frais. Votre demande
                  doit d'abord être validée par notre équipe avant toute activation.
                </p>
              </div>

              {erreur && (
                <div className="io-erreur"><AlertCircle size={16} /> {erreur}</div>
              )}

              {acces === "google" ? (
                <button className="io-btn io-btn-google" onClick={soumettre} disabled={envoi}>
                  {envoi
                    ? <><Loader2 size={17} className="io-spin" /> Redirection vers Google…</>
                    : <><GoogleIcon /> Confirmer avec Google</>}
                </button>
              ) : (
                <button className="io-btn" onClick={soumettre} disabled={envoi}>
                  {envoi
                    ? <><Loader2 size={17} className="io-spin" /> Création…</>
                    : <>Confirmer et créer mon espace <ArrowRight size={17} /></>}
                </button>
              )}

              <p className="io-legal">
                Vous devenez administrateur de cette organisation. Vous pourrez ensuite
                régler ses cotisations, son barème d'aides et les fonctions
                activées depuis les paramètres.
              </p>
            </div>

            <PanneauRecap type={type} sigle={sigle} nom={nom} secteur={secteur} localite={localite} modules={modules} />
          </div>
        </div>
      </PageInscription>
    );
  }

  return (
    <PageInscription>
      <div className="io-page">
        <BarreEtapes etapeActuelle="formulaire" />
        <div className="io-layout-duo">
          <div className="io-carte">
            <button className="io-retour" onClick={() => setEtape("type")}>
              <ArrowLeft size={15} /> Changer de type
            </button>

            <div className="io-icone"><Building2 size={26} /></div>
            <h1 className="io-titre">
              Ouvrir l'espace de {motPourType(type, "organisation_votre")}
            </h1>
            <p className="io-sous">
              Créez l'espace de votre organisation et votre propre accès administrateur.
            </p>

            <form onSubmit={passerAuxModules} className="io-form">
              <div className="io-section-titre">
                {motPourType(type, "organisation").toUpperCase()}
              </div>

              <Champ label="Sigle" value={sigle} onChange={setSigle}
                placeholder="Ex : MUGEFCI" maxLength={20}
                aide={`Nom court, affiché aux membres. Sert aussi d'adresse propre à ${motPourType(type, "organisation_votre")}.`} />

              <Champ label="Dénomination complète" value={nom} onChange={setNom}
                placeholder={`Ex : ${EXEMPLES_DENOMINATION[type] || EXEMPLES_DENOMINATION.autre}...`} />

              <div className="io-duo">
                <Champ label="Secteur d'activité de l'organisation" value={secteur} onChange={setSecteur}
                  placeholder="Ex : Santé, Agriculture, Éducation…" Icon={Briefcase}
                  aide="Le domaine où intervient l'organisation — pas votre métier à vous. Facultatif." />
                <Champ label="Localité" value={localite} onChange={setLocalite}
                  placeholder="Ex : Abidjan" Icon={MapPin} />
              </div>

              <Champ label="Contact" value={contact} onChange={onChangerContact}
                placeholder="Téléphone ou e-mail du Bureau"
                aide="Facultatif — affiché aux membres en cas de besoin. Un numéro de téléphone est limité à 10 chiffres." />

              <div className="io-section-titre io-section-suite">Votre accès</div>

              {acces === "google" ? (
                <>
                  <div className="io-acces-google">
                    <span className="io-acces-google-logo"><GoogleIcon /></span>
                    <div>
                      <strong>Avec votre compte Google</strong>
                      <span>
                        Aucun mot de passe à créer. Vous choisirez votre compte
                        Google à la dernière étape.
                      </span>
                    </div>
                    <CheckCircle2 size={18} className="io-acces-google-coche" />
                  </div>
                  <button type="button" className="io-lien-alt" onClick={() => { setAcces("motdepasse"); setErreur(""); }}>
                    Je préfère un e-mail et un mot de passe
                  </button>
                </>
              ) : (
                <>
                  <Champ label="Votre adresse e-mail" value={email} onChange={setEmail}
                    type="email" Icon={Mail} placeholder="vous@exemple.com" />

                  <div className="io-duo">
                    <Champ label="Mot de passe" value={motDePasse} onChange={setMotDePasse}
                      type="password" Icon={Lock} placeholder="••••••••" />
                    <Champ label="Confirmer" value={confirmation} onChange={setConfirmation}
                      type="password" Icon={Lock} placeholder="••••••••" />
                  </div>

                  <button type="button" className="io-lien-alt" onClick={() => { setAcces("google"); setErreur(""); }}>
                    <GoogleIcon /> Utiliser plutôt mon compte Google
                  </button>
                </>
              )}

              {erreur && (
                <div className="io-erreur"><AlertCircle size={16} /> {erreur}</div>
              )}

              <button type="submit" className="io-btn">
                Continuer <ArrowRight size={17} />
              </button>
            </form>
          </div>

          <PanneauRecap type={type} sigle={sigle} nom={nom} secteur={secteur} localite={localite} modules={modules} />
        </div>
      </div>
    </PageInscription>
  );
}

/* ---------------- Sous-composants ---------------- */

function Champ({ label, value, onChange, placeholder, type = "text", Icon, maxLength, aide }) {
  return (
    <div className="io-champ">
      <label className="io-label">{label}</label>
      <div className="io-input-wrap">
        {Icon && <Icon size={16} className="io-input-icon" />}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          className={`io-input ${Icon ? "io-input-avec-icone" : ""}`}
        />
      </div>
      {aide && <span className="io-aide">{aide}</span>}
    </div>
  );
}

/* ---------------- Utilitaires ---------------- */

function traduireErreurCompte(message = "") {
  if (message.includes("already registered") || message.includes("already exists"))
    return "Un compte existe déjà avec cette adresse e-mail. Connectez-vous plutôt.";
  if (message.includes("Password"))
    return "Le mot de passe est trop simple. Choisissez-en un de 8 caractères au moins.";
  return message;
}

/* ---------------- Styles ---------------- */

const CSS = `
.io-shell-duo{
  min-height:100vh; display:grid; grid-template-columns:1fr;
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text};
}
@media (min-width:960px){ .io-shell-duo{ grid-template-columns:0.8fr 1.2fr; } }

/* ---- Panneau de marque ---- */
.io-marque{
  display:flex; flex-direction:column; justify-content:center;
  position:relative; overflow:hidden;
  background:${C.surface}; color:${C.text};
  border-bottom:1px solid ${C.border};
  padding:${S.xl}px ${S.lg}px;
}
@media (min-width:960px){
  .io-marque{ align-items:center; padding:${S.xxxl}px; border-bottom:none; border-right:1px solid ${C.border}; }
}
.io-marque-contenu{ position:relative; z-index:1; max-width:560px; margin:0 auto; width:100%; }
.io-marque-mark{ display:flex; align-items:center; gap:10px; margin-bottom:${S.lg}px; }
@media (min-width:960px){ .io-marque-mark{ margin-bottom:${S.xxl}px; } }
.io-marque-logo{
  width:36px; height:36px; border-radius:${R.md}px; flex-shrink:0;
  background:#fff; border:1px solid ${C.border}; display:flex; align-items:center; justify-content:center; padding:4px;
}
.io-marque-logo img{ width:100%; height:100%; object-fit:contain; }
.io-marque-nom{ font-size:17px; font-weight:800; letter-spacing:.01em; color:${C.primary}; }
.io-marque-titre{ font-size:22px; font-weight:800; line-height:1.18; letter-spacing:-.025em; margin:0 0 ${S.sm}px; }
@media (min-width:960px){ .io-marque-titre{ font-size:38px; margin-bottom:${S.lg}px; } }
.io-marque-sous{ font-size:13.5px; line-height:1.55; color:${C.textMuted}; margin:0; max-width:46ch; }
@media (min-width:960px){ .io-marque-sous{ font-size:16.5px; } }

/* Choix du type et aperçu : sur grand écran seulement */
.io-vitrine{ display:none; }
@media (min-width:960px){ .io-vitrine{ display:flex; flex-direction:column; gap:${S.md}px; margin-top:${S.xxl}px; } }
.io-vitrine-label{ font-size:13px; font-weight:700; color:${C.textSubtle}; }
.io-vitrine-types{ display:flex; gap:8px; flex-wrap:wrap; }
.io-vitrine-type{
  font-family:inherit; font-size:14px; font-weight:600; padding:10px 16px; border-radius:999px;
  border:1.5px solid ${C.border}; background:${C.surface}; color:${C.textMuted}; cursor:pointer;
  transition:all .16s ease;
}
.io-vitrine-type:not(.is-on):hover:not(:disabled){ border-color:var(--teinte); color:var(--teinte); }
.io-vitrine-type.is-on{ background:var(--teinte); border-color:var(--teinte); color:#fff; }
.io-vitrine-type:disabled{ cursor:default; }
.io-apercu{
  margin-top:${S.sm}px; background:${C.bg}; border-radius:20px; padding:22px 24px;
  display:flex; gap:18px; align-items:center; border-top:4px solid var(--teinte);
  transition:border-color .2s ease;
}
.io-apercu-texte{ flex:1; min-width:0; display:flex; flex-direction:column; gap:12px; }
.io-apercu-tel{
  width:132px; flex-shrink:0; border-radius:20px; overflow:hidden; background:#fff;
  border:5px solid #111827; box-shadow:0 12px 26px rgba(15,23,42,.18); aspect-ratio:390 / 720;
}
.io-apercu-tel img{ width:100%; height:100%; object-fit:cover; display:block; animation:ioFondu .3s ease; }
@keyframes ioFondu{ from{ opacity:.3; } to{ opacity:1; } }
.io-apercu-type{ font-size:12px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--teinte); }
.io-apercu-devise{ font-size:20px; line-height:1.35; color:${C.text}; }
.io-apercu ul{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:9px; }
.io-apercu li{ display:flex; align-items:center; gap:10px; font-size:14.5px; color:${C.textMuted}; }
.io-apercu-coche{ color:var(--teinte); display:flex; flex-shrink:0; }
.io-vitrine-note{ display:flex; align-items:flex-start; gap:7px; line-height:1.45; font-size:12.5px; color:${C.textSubtle}; margin:0; }

/* ---- Barre d'étapes ---- */
.io-etapes{ display:flex; align-items:center; width:100%; }
.io-etape{ display:flex; align-items:center; gap:8px; flex-shrink:0; }
.io-etape-rond{
  width:26px; height:26px; border-radius:50%; flex-shrink:0;
  background:${PALETTE.grey200}; color:${C.textSubtle};
  display:flex; align-items:center; justify-content:center;
  font-size:12px; font-weight:700; transition:all .18s ease;
}
.io-etape-label{ font-size:12.5px; font-weight:600; color:${C.textSubtle}; white-space:nowrap; }
.io-etape.is-actuel .io-etape-rond{ background:${C.primary}; color:#fff; }
.io-etape.is-actuel .io-etape-label{ color:${C.text}; }
.io-etape.is-fait .io-etape-rond{ background:${C.success}; color:#fff; }
.io-etape.is-fait .io-etape-label{ color:${C.textMuted}; }
.io-etape-trait{ flex:1; height:2px; background:${PALETTE.grey200}; margin:0 8px; min-width:16px; }
@media (max-width:560px){ .io-etape-label{ display:none; } }

/* ---- Panneau récapitulatif permanent ---- */
.io-panneau{
  background:${C.surface}; border:1px solid ${C.border}; border-radius:${R.xl}px;
  padding:${S.lg}px; box-shadow:${SHADOW.xs}; position:sticky; top:${S.xl}px;
}
.io-panneau-titre{
  font-size:12px; font-weight:700; text-transform:uppercase;
  letter-spacing:.06em; color:${C.textSubtle}; margin-bottom:${S.md}px;
}
.io-panneau-ligne{
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  padding:7px 0; font-size:13px; border-bottom:1px solid ${C.border};
}
.io-panneau-ligne:first-of-type{ justify-content:flex-start; color:${C.primary}; font-weight:700; }
.io-panneau-ligne:last-child{ border-bottom:none; }
.io-panneau-lbl{ color:${C.textSubtle}; }
.io-panneau-ligne strong{ color:${C.text}; text-align:right; }
.io-panneau-sep{ height:1px; background:${C.border}; margin:${S.sm}px 0; }
@media (max-width:820px){ .io-panneau{ position:static; } }

/* ---- Cartes de modules (étape Modules) ---- */
.io-modules-groupe{ margin-bottom:${S.lg}px; }
.io-modules-titre{
  display:flex; align-items:center; gap:7px; font-size:12.5px; font-weight:700;
  color:${C.textMuted}; margin-bottom:${S.sm}px; text-transform:uppercase; letter-spacing:.04em;
}
.io-point{ width:8px; height:8px; border-radius:50%; flex-shrink:0; }
.io-point-essentiel{ background:${C.success}; }
.io-point-recommande{ background:${C.primary}; }
.io-point-optionnel{ background:${PALETTE.grey300}; }
.io-modules-liste{ display:flex; flex-direction:column; gap:6px; }
.io-module{
  display:flex; align-items:center; justify-content:space-between; gap:10px;
  padding:10px 14px; background:${C.bg}; border:1px solid ${C.border};
  border-left:3px solid ${PALETTE.grey300};
  border-radius:${R.md}px; font-size:13.5px; font-weight:600; color:${C.text};
  cursor:pointer; transition:border-color .15s ease, background .15s ease;
}
.io-module.is-on{ border-left-color:${C.primary}; background:${PALETTE.blue50}; }
.io-module-fixe{ cursor:default; color:${C.textMuted}; border-left-color:${C.success}; }
.io-module-fixe svg{ color:${C.success}; flex-shrink:0; }

.io-bascule-wrap{ position:relative; width:38px; height:22px; flex-shrink:0; }
.io-bascule-wrap input{ position:absolute; inset:0; opacity:0; cursor:pointer; margin:0; z-index:1; }
.io-bascule{
  position:absolute; inset:0; background:${PALETTE.grey300}; border-radius:999px;
  transition:background .18s ease; pointer-events:none;
}
.io-bascule::after{
  content:""; position:absolute; top:2px; left:2px; width:18px; height:18px;
  background:#fff; border-radius:50%; transition:transform .18s ease;
  box-shadow:0 1px 3px rgba(0,0,0,.25);
}
.io-bascule-wrap input:checked + .io-bascule{ background:${C.primary}; }
.io-bascule-wrap input:checked + .io-bascule::after{ transform:translateX(16px); }

/* ---- Choix du type d'organisation ---- */
.io-types{
  display:grid; grid-template-columns:1fr 1fr; gap:${S.md}px;
  margin-bottom:${S.xl}px;
}
@media (max-width:520px){ .io-types{ grid-template-columns:1fr; } }
.io-type{
  display:flex; flex-direction:column; gap:4px; text-align:left; position:relative;
  padding:${S.md}px ${S.lg}px; cursor:pointer;
  background:${C.surface}; border:1.5px solid ${C.border};
  border-radius:${R.lg}px; font-family:inherit;
  transition:border-color .15s ease, background .15s ease, box-shadow .15s ease, transform .15s ease;
}
.io-type:hover{ border-color:${PALETTE.grey300}; background:${C.bg}; transform:translateY(-1px); box-shadow:${SHADOW.sm}; }
.io-type.is-on{
  border-color:${C.primary}; background:${PALETTE.blue50};
  box-shadow:${SHADOW.focus};
}
.io-type-icone{
  width:36px; height:36px; border-radius:${R.md}px; margin-bottom:6px;
  background:${PALETTE.blue100}; color:${C.primary};
  display:flex; align-items:center; justify-content:center;
}
.io-type.is-on .io-type-icone{ background:${C.primary}; color:#fff; }
.io-type-coche{
  position:absolute; top:12px; right:12px; color:${C.primary}; display:flex;
}
.io-type-nom{ font-size:14.5px; font-weight:600; color:${C.text}; }
.io-type-desc{ font-size:12px; color:${C.textSubtle}; line-height:1.45; }

.io-retour{
  display:flex; align-items:center; gap:6px;
  background:none; border:none; padding:0; margin-bottom:${S.lg}px;
  cursor:pointer; font-family:inherit; font-size:14px;
  font-weight:600; color:${C.primary};
}
.io-retour:hover{ text-decoration:underline; }

.io-icone{
  width:56px; height:56px; border-radius:16px; margin:0 auto ${S.lg}px;
  background:${PALETTE.blue100}; color:${C.primary};
  display:flex; align-items:center; justify-content:center;
  box-shadow:0 6px 16px -6px ${C.primary}55;
}
.io-icone-ok{ background:#DCFCE7; color:${C.success}; box-shadow:0 6px 16px -6px ${C.success}55; }

.io-titre{ font-size:21px; font-weight:700; letter-spacing:-.02em; margin:0; }
.io-sous{
  font-size:14px; color:${C.textSubtle}; line-height:1.6;
  margin:${S.sm}px 0 ${S.xl}px; max-width:36ch;
}
.io-carte:not(.io-carte-centree) .io-titre{ text-align:left; }
.io-carte:not(.io-carte-centree) .io-sous{ text-align:left; margin-left:0; }

.io-form{ display:flex; flex-direction:column; gap:${S.md}px; text-align:left; }
.io-section-titre{
  font-size:11.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase;
  color:${C.textSubtle}; margin:0 0 -4px;
}
.io-section-suite{ margin-top:${S.sm}px; padding-top:${S.md}px; border-top:1px solid ${C.border}; }

.io-duo{ display:grid; gap:${S.md}px; grid-template-columns:1fr 1fr; }
@media (max-width:420px){ .io-duo{ grid-template-columns:1fr; } }

.io-champ{ display:flex; flex-direction:column; gap:6px; }
.io-label{ font-size:13px; font-weight:600; color:${C.textMuted}; }
.io-input-wrap{ position:relative; display:flex; align-items:center; }
.io-input-icon{
  position:absolute; left:9px; width:24px; height:24px; border-radius:50%;
  background:${PALETTE.blue50}; color:${C.primary};
  display:flex; align-items:center; justify-content:center; pointer-events:none;
}
.io-input{
  width:100%; box-sizing:border-box; padding:12px 14px;
  border:1.5px solid ${C.border}; border-radius:${R.md}px;
  background:${C.surface}; color:${C.text};
  font-family:inherit; font-size:14.5px; outline:none;
  transition:border-color .15s ease, box-shadow .15s ease;
}
.io-input-avec-icone{ padding-left:46px; }
.io-input::placeholder{ color:${PALETTE.grey300}; }
.io-input:focus{ border-color:${C.primary}; box-shadow:${SHADOW.focus}; }
.io-aide{ font-size:12px; color:${C.textSubtle}; line-height:1.5; }

.io-erreur{
  display:flex; align-items:flex-start; gap:9px; text-align:left;
  background:#FEE2E2; color:${C.danger}; border:1px solid ${C.danger}33;
  border-radius:${R.md}px; padding:12px 14px; font-size:13.5px; line-height:1.5;
  animation:ioIn .2s ease;
}

.io-btn{
  display:flex; align-items:center; justify-content:center; gap:9px;
  width:100%; background:linear-gradient(135deg, ${C.primary} 0%, ${C.primaryDark} 100%);
  color:#fff; border:none;
  border-radius:${R.md}px; padding:15px 0; cursor:pointer;
  font-family:inherit; font-size:15px; font-weight:600;
  box-shadow:0 4px 14px -4px ${C.primary}88; margin-top:4px;
  transition:transform .15s ease, box-shadow .15s ease, opacity .15s ease;
}
.io-btn:hover:not(:disabled){ transform:translateY(-1px); box-shadow:0 6px 18px -4px ${C.primary}aa; }
.io-btn:disabled{ opacity:.6; cursor:not-allowed; }
.io-btn-google{
  background:${C.surface}; color:${C.text}; border:1.5px solid ${C.border};
  box-shadow:${SHADOW.sm};
}
.io-btn-google:hover:not(:disabled){ box-shadow:${SHADOW.md}; border-color:${PALETTE.grey300}; }

.io-acces-google{
  display:flex; align-items:center; gap:12px;
  background:${PALETTE.blue50}; border:1.5px solid ${C.primary};
  border-radius:${R.md}px; padding:13px 15px;
}
.io-acces-google > div{ display:flex; flex-direction:column; gap:2px; flex:1; min-width:0; }
.io-acces-google strong{ font-size:14px; color:${C.text}; }
.io-acces-google span{ font-size:12.5px; color:${C.textMuted}; line-height:1.45; }
.io-acces-google-logo{
  width:36px; height:36px; border-radius:50%; background:${C.surface}; flex-shrink:0;
  display:flex !important; align-items:center; justify-content:center; box-shadow:${SHADOW.xs};
}
.io-acces-google-coche{ color:${C.primary}; flex-shrink:0; }
.io-lien-alt{
  display:flex; align-items:center; justify-content:center; gap:8px;
  background:none; border:none; padding:4px 0; cursor:pointer;
  font-family:inherit; font-size:13px; font-weight:600; color:${C.primary};
}
.io-lien-alt:hover:not(:disabled){ text-decoration:underline; }

.io-legal{
  font-size:12px; color:${C.textSubtle}; line-height:1.55;
  text-align:center; margin:${S.sm}px 0 0;
}

.io-rappel-tarif{
  display:flex; align-items:flex-start; gap:10px;
  background:${PALETTE.blue50}; border:1px solid ${PALETTE.blue100};
  border-radius:${R.md}px; padding:13px 15px; color:${C.primary};
}
.io-rappel-tarif p{ margin:0; font-size:12.5px; line-height:1.55; color:${C.textMuted}; }
.io-rappel-tarif strong{ color:${C.text}; }

.io-modules{
  display:grid; grid-template-columns:1fr 1fr; gap:${S.sm}px;
  margin-bottom:${S.lg}px;
}
@media (max-width:520px){ .io-modules{ grid-template-columns:1fr; } }
.io-module{
  display:flex; align-items:center; gap:10px; text-align:left;
  padding:11px 14px; cursor:pointer;
  background:${C.surface}; border:1.5px solid ${C.border};
  border-radius:${R.md}px; font-size:13.5px; font-weight:600; color:${C.textMuted};
  transition:border-color .15s ease, background .15s ease, color .15s ease;
}
.io-module:hover{ border-color:${PALETTE.grey300}; }
.io-module.is-on{ border-color:${C.primary}; background:${PALETTE.blue50}; color:${C.text}; }
.io-module input{ accent-color:${C.primary}; width:16px; height:16px; flex-shrink:0; }

.io-recap{
  background:${C.bg}; border:1px solid ${C.border}; border-radius:${R.lg}px;
  padding:${S.md}px ${S.lg}px; margin-bottom:${S.md}px;
}
.io-recap-ligne{
  display:flex; justify-content:space-between; gap:${S.md}px;
  padding:6px 0; font-size:13.5px; border-bottom:1px solid ${C.border};
}
.io-recap-ligne:last-child{ border-bottom:none; }
.io-recap-ligne span{ color:${C.textSubtle}; }
.io-recap-ligne strong{ color:${C.text}; text-align:right; }
.io-recap-modules{
  margin:0 0 ${S.md}px; padding-left:20px; font-size:13.5px;
  color:${C.textMuted}; line-height:1.9;
}

.io-barre{
  height:4px; border-radius:4px; background:${PALETTE.grey200};
  overflow:hidden; margin-top:${S.lg}px;
}
.io-barre span{
  display:block; height:100%; border-radius:4px;
  background:${C.success}; animation:ioProgres 5s linear forwards;
}

.io-spin{ animation:ioSpin 1s linear infinite; }
@keyframes ioSpin{ to{ transform:rotate(360deg); } }
@keyframes ioIn{ from{ opacity:0; transform:translateY(8px); } to{ opacity:1; transform:none; } }
@keyframes ioProgres{ from{ width:0; } to{ width:100%; } }
*:focus-visible{ outline:2px solid ${C.primary}; outline-offset:2px; }
`;