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
function PageInscription({ children }) {
  return (
    <div className="io-shell-duo">
      <style>{CSS}</style>

      <aside className="io-marque">
        <div className="io-marque-glow io-marque-glow-1" />
        <div className="io-marque-glow io-marque-glow-2" />

        <div className="io-marque-contenu">
          <div className="io-marque-mark">
            <div className="io-marque-logo">
              <img src="/logo-babamoo.png" alt="Babamoo" />
            </div>
            <span className="io-marque-nom">Babamoo</span>
          </div>

          <h1 className="io-marque-titre">
            Votre organisation,<br />prête en quelques minutes.
          </h1>
          <p className="io-marque-sous">
            Cotisations, membres et activités : tout ce que vous gérez
            aujourd'hui à la main, réuni au même endroit.
          </p>

          <ul className="io-marque-atouts">
            <li>
              <span className="io-marque-icone"><ShieldCheck size={16} /></span>
              Chaque organisation isolée et sécurisée
            </li>
            <li>
              <span className="io-marque-icone"><Sliders size={16} /></span>
              Un espace déjà adapté à votre type d'organisation
            </li>
            <li>
              <span className="io-marque-icone"><CheckCircle2 size={16} /></span>
              Gratuit pour votre organisation, sans engagement
            </li>
          </ul>

          <IllustrationTableauBord />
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
function IllustrationTableauBord() {
  return (
    <div className="illus-scene" aria-hidden="true">
      <div className="illus-laptop">
        <div className="illus-laptop-ecran">
          <div className="illus-barre-titre"><span /><span /><span /></div>

          <div className="illus-vue illus-vue-a">
            <div className="illus-titre-ecran">Tableau de bord</div>
            <div className="illus-stats">
              <div className="illus-stat">
                <span className="illus-stat-val">250</span>
                <span className="illus-stat-label">Membres</span>
              </div>
              <div className="illus-stat">
                <span className="illus-stat-val">2 450 000</span>
                <span className="illus-stat-label">FCFA</span>
              </div>
              <div className="illus-stat">
                <span className="illus-stat-val">15</span>
                <span className="illus-stat-label">Prestations</span>
              </div>
            </div>
            <div className="illus-corps">
              <div className="illus-lignes">
                <div className="illus-lignes-titre">Activités récentes</div>
                <div className="illus-ligne"><span className="illus-puce illus-puce-verte" />Paiement cotisation — Mai 2026</div>
                <div className="illus-ligne"><span className="illus-puce illus-puce-bleue" />Demande de promotion — K. Marie</div>
                <div className="illus-ligne"><span className="illus-puce illus-puce-orange" />Réunion Conseil d'administration</div>
              </div>
              <div className="illus-donut-bloc">
                <div className="illus-lignes-titre">Répartition</div>
                <svg viewBox="0 0 36 36" className="illus-donut">
                  <circle className="illus-donut-fond" cx="18" cy="18" r="15.5" />
                  <circle className="illus-donut-remplissage" cx="18" cy="18" r="15.5" />
                </svg>
              </div>
            </div>
          </div>

          <div className="illus-vue illus-vue-b">
            <div className="illus-titre-ecran">Évolution des cotisations</div>
            <div className="illus-stats">
              <div className="illus-stat">
                <span className="illus-stat-val">98%</span>
                <span className="illus-stat-label">À jour</span>
              </div>
              <div className="illus-stat">
                <span className="illus-stat-val">12</span>
                <span className="illus-stat-label">Formations</span>
              </div>
            </div>
            <div className="illus-barres-bloc">
              <div className="illus-barres">
                <div className="illus-barre-1" />
                <div className="illus-barre-2" />
                <div className="illus-barre-3" />
                <div className="illus-barre-4" />
              </div>
              <div className="illus-barres-legende">
                <span>2024</span><span>2025</span><span>2026</span>
              </div>
            </div>
          </div>
        </div>
        <div className="illus-laptop-base" />
      </div>

      <div className="illus-phone">
        <div className="illus-phone-statut">
          <span>9:41</span>
          <span className="illus-phone-statut-icones">
            <span className="illus-phone-signal"><span /><span /><span /></span>
            <span className="illus-phone-batterie" />
          </span>
        </div>
        <div className="illus-phone-ecran">
          <div className="illus-phone-salut">Bonjour Koffi 👋</div>
          <div className="illus-phone-notif">
            <div className="illus-phone-notif-icone">✓</div>
            <div>
              <div className="illus-phone-notif-titre">Demande validée</div>
              <div className="illus-phone-notif-texte">Votre aide sociale a été acceptée</div>
            </div>
          </div>
          <div className="illus-phone-carte">
            <div className="illus-phone-val">250</div>
            <div className="illus-phone-label">membres actifs</div>
          </div>
          <div className="illus-phone-bouton">Voir mes notifications</div>
          <div className="illus-phone-nav" />
        </div>
      </div>
    </div>
  );
}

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
      <PageInscription>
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
      <PageInscription>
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
      <PageInscription>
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
      <PageInscription>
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
      <PageInscription>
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
      <PageInscription>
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
  background:linear-gradient(150deg, ${PALETTE.blue900} 0%, ${PALETTE.blue800} 55%, ${PALETTE.blue600} 130%);
  color:#fff; padding:${S.xl}px ${S.lg}px;
}
@media (min-width:960px){ .io-marque{ align-items:center; padding:${S.xxxl}px; } }
.io-marque-glow{ position:absolute; border-radius:50%; filter:blur(4px); }
.io-marque-glow-1{ width:280px; height:280px; right:-90px; top:-90px; background:rgba(255,255,255,.06); }
.io-marque-glow-2{ width:200px; height:200px; left:-70px; bottom:-60px; background:rgba(255,255,255,.05); }
@media (min-width:960px){
  .io-marque-glow-1{ width:420px; height:420px; right:-140px; top:-120px; }
  .io-marque-glow-2{ width:300px; height:300px; left:-100px; bottom:-90px; }
}
.io-marque-contenu{ position:relative; z-index:1; max-width:600px; margin:0 auto; width:100%; }
.io-marque-mark{ display:flex; align-items:center; gap:10px; margin-bottom:${S.lg}px; }
@media (min-width:960px){ .io-marque-mark{ margin-bottom:${S.xxxl}px; } }
.io-marque-logo{
  width:36px; height:36px; border-radius:${R.md}px; flex-shrink:0;
  background:#fff; display:flex; align-items:center; justify-content:center; padding:4px;
}
.io-marque-logo img{ width:100%; height:100%; object-fit:contain; }
.io-marque-nom{ font-size:16px; font-weight:700; letter-spacing:.02em; }
.io-marque-titre{ font-size:22px; font-weight:700; line-height:1.25; letter-spacing:-.02em; margin:0 0 ${S.sm}px; }
@media (min-width:960px){ .io-marque-titre{ font-size:34px; margin-bottom:${S.lg}px; } }
.io-marque-sous{ font-size:13.5px; line-height:1.55; opacity:.85; margin:0 0 ${S.lg}px; max-width:36ch; }
@media (min-width:960px){ .io-marque-sous{ font-size:15.5px; margin-bottom:${S.xxxl}px; } }
.io-marque-atouts{ list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:${S.sm}px; }
@media (min-width:960px){ .io-marque-atouts{ gap:${S.md}px; } }
.io-marque-atouts li{ display:flex; align-items:center; gap:${S.sm}px; font-size:12.5px; opacity:.92; }
@media (min-width:960px){ .io-marque-atouts li{ font-size:14px; } }
.io-marque-icone{
  width:28px; height:28px; border-radius:${R.sm}px; flex-shrink:0;
  background:rgba(255,255,255,.12); display:flex; align-items:center; justify-content:center;
}

/* ---- Illustration animée (décorative, aucune vraie donnée) ---- */
/* Écrans blancs, comme de vraies captures — coque sombre pour se
   détacher du panneau bleu derrière. Les deux appareils sont ancrés au
   même bas (bottom:0) plutôt que l'un depuis le haut et l'autre depuis
   le bas : sans ça, garantir leur alignement exige un calcul de pixels
   fragile, jamais vérifiable sans pouvoir observer le rendu réel. */
.illus-scene{
  position:relative; margin-top:${S.xxxl}px; height:300px;
  display:none;
}
@media (min-width:960px){ .illus-scene{ display:block; } }

.illus-laptop{
  position:absolute; left:0; bottom:0; width:420px;
  filter:drop-shadow(0 22px 40px rgba(0,0,0,.45));
}
.illus-laptop-ecran{
  position:relative; height:250px; background:#fff;
  border:3px solid #12172A; border-bottom:2px solid #2A3352;
  border-radius:10px 10px 0 0;
  overflow:hidden; padding:16px 18px;
}
.illus-laptop-base{
  position:relative; height:20px; margin:0 -16px;
  background:linear-gradient(180deg, #1E2648, #10142A);
  border:3px solid #12172A; border-top:none;
  border-radius:6px 6px 18px 18px;
}
.illus-laptop-base::after{
  content:""; position:absolute; left:50%; top:5px; transform:translateX(-50%);
  width:60px; height:3px; background:#3A4368; border-radius:2px;
}
.illus-barre-titre{ display:flex; gap:5px; margin-bottom:14px; }
.illus-barre-titre span{
  width:8px; height:8px; border-radius:50%; background:${PALETTE.grey200};
}

.illus-vue{ position:absolute; inset:42px 18px 16px; }
.illus-vue-a{ animation:illusVueA 10s ease-in-out infinite; }
.illus-vue-b{ animation:illusVueB 10s ease-in-out infinite; }
@keyframes illusVueA{
  0%,40%{ opacity:1; } 50%,90%{ opacity:0; } 100%{ opacity:1; }
}
@keyframes illusVueB{
  0%,40%{ opacity:0; } 50%,90%{ opacity:1; } 100%{ opacity:0; }
}

.illus-titre-ecran{ font-size:15px; font-weight:700; margin-bottom:14px; color:${C.text}; }
.illus-stats{ display:flex; gap:26px; margin-bottom:16px; }
.illus-stat{ display:flex; flex-direction:column; }
.illus-stat-val{ font-size:19px; font-weight:700; color:${C.primary}; }
.illus-stat-label{ font-size:11px; color:${C.textSubtle}; }

.illus-corps{ display:flex; gap:20px; align-items:flex-start; }
.illus-lignes-titre{ font-size:11px; font-weight:700; color:${C.text}; margin-bottom:9px; }
.illus-lignes{ flex:1.3; min-width:0; }
.illus-ligne{
  display:flex; align-items:center; gap:7px; font-size:10.5px; color:${C.textMuted};
  padding:5px 0; border-bottom:1px solid ${C.border};
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.illus-ligne:last-child{ border-bottom:none; }
.illus-puce{ width:6px; height:6px; border-radius:50%; flex-shrink:0; }
.illus-puce-verte{ background:${C.success}; }
.illus-puce-bleue{ background:${C.primary}; }
.illus-puce-orange{ background:${C.warning}; }

.illus-donut-bloc{ flex:1; display:flex; flex-direction:column; align-items:center; }
.illus-donut{ width:78px; height:78px; }
.illus-donut-fond{ fill:none; stroke:${PALETTE.grey200}; stroke-width:3; }
.illus-donut-remplissage{
  fill:none; stroke:${C.primary}; stroke-width:3; stroke-linecap:round;
  stroke-dasharray:97.4; stroke-dashoffset:97.4;
  transform:rotate(-90deg); transform-origin:50% 50%;
  animation:illusDonut 3s ease-in-out infinite;
}
@keyframes illusDonut{
  0%{ stroke-dashoffset:97.4; } 60%{ stroke-dashoffset:34; } 100%{ stroke-dashoffset:34; }
}

.illus-barres-bloc{ display:flex; flex-direction:column; gap:8px; }
.illus-barres{ display:flex; align-items:flex-end; gap:10px; height:80px; }
.illus-barres > div{ width:26px; background:${C.primary}; border-radius:3px 3px 0 0; opacity:.85; }
.illus-barre-4{ opacity:1; }
.illus-barre-1{ animation:illusB1 3s ease-in-out infinite; }
.illus-barre-2{ animation:illusB2 3s ease-in-out infinite .1s; }
.illus-barre-3{ animation:illusB3 3s ease-in-out infinite .2s; }
.illus-barre-4{ animation:illusB4 3s ease-in-out infinite .3s; }
@keyframes illusB1{ 0%{ height:0; } 60%,100%{ height:40%; } }
@keyframes illusB2{ 0%{ height:0; } 60%,100%{ height:75%; } }
@keyframes illusB3{ 0%{ height:0; } 60%,100%{ height:55%; } }
@keyframes illusB4{ 0%{ height:0; } 60%,100%{ height:100%; } }
.illus-barres-legende{ display:flex; gap:36px; font-size:9.5px; color:${C.textSubtle}; }

.illus-phone{
  position:absolute; left:452px; bottom:0; width:118px; height:242px;
  background:#fff; border:3px solid #12172A;
  border-radius:20px; padding:8px 9px 14px;
  box-shadow:0 22px 44px -10px rgba(0,0,0,.5);
  display:flex; flex-direction:column;
}
.illus-phone-statut{
  display:flex; align-items:center; justify-content:space-between;
  font-size:8px; font-weight:700; color:${C.text}; margin-bottom:8px; flex-shrink:0;
}
.illus-phone-statut-icones{ display:flex; align-items:center; gap:3px; }
.illus-phone-signal{ display:flex; align-items:flex-end; gap:1.5px; height:7px; }
.illus-phone-signal span{ width:2px; background:${C.text}; border-radius:1px; }
.illus-phone-signal span:nth-child(1){ height:3px; }
.illus-phone-signal span:nth-child(2){ height:5px; }
.illus-phone-signal span:nth-child(3){ height:7px; }
.illus-phone-batterie{
  width:15px; height:7px; border:1px solid ${C.text}; border-radius:2px;
  position:relative; margin-left:2px;
}
.illus-phone-batterie::after{
  content:""; position:absolute; top:1px; left:1px; bottom:1px; width:70%;
  background:${C.text}; border-radius:1px;
}
.illus-phone-ecran{ display:flex; flex-direction:column; gap:8px; flex:1; min-height:0; }
.illus-phone-nav{
  margin-top:auto; width:42px; height:3px; border-radius:2px;
  background:${PALETTE.grey300}; align-self:center;
}
.illus-phone-salut{ font-size:10.5px; font-weight:700; color:${C.text}; }
.illus-phone-notif{
  display:flex; align-items:flex-start; gap:6px;
  background:${PALETTE.blue50}; border-radius:8px; padding:7px 8px;
}
.illus-phone-notif-icone{
  width:16px; height:16px; border-radius:50%; flex-shrink:0;
  background:${C.success}; color:#fff; font-size:9px; font-weight:700;
  display:flex; align-items:center; justify-content:center;
}
.illus-phone-notif-titre{ font-size:8.5px; font-weight:700; color:${C.text}; }
.illus-phone-notif-texte{ font-size:7px; color:${C.textSubtle}; margin-top:1px; line-height:1.3; }
.illus-phone-carte{
  background:${C.bg}; border:1px solid ${C.border}; border-radius:8px; padding:8px;
  display:flex; flex-direction:column; align-items:center; gap:2px;
}
.illus-phone-val{ font-size:18px; font-weight:700; color:${C.primary}; }
.illus-phone-label{ font-size:8px; color:${C.textSubtle}; }
.illus-phone-bouton{
  margin-top:auto; background:${C.primary}; color:#fff;
  border-radius:7px; padding:9px 0; text-align:center;
  font-size:9.5px; font-weight:700;
}


.io-contenu{
  min-height:100%; display:flex; align-items:center; justify-content:center;
  background:linear-gradient(160deg, ${PALETTE.blue50} 0%, ${C.bg} 55%);
  padding:${S.xl}px;
}

.io-carte{
  width:100%; max-width:460px; background:${C.surface};
  border:1px solid ${C.border}; border-radius:${R.xxl}px;
  padding:${S.xxl}px ${S.xl}px; box-shadow:${SHADOW.md};
  animation:ioIn .3s ease; position:relative; overflow:hidden;
}
.io-carte::before{
  content:""; position:absolute; top:0; left:0; right:0; height:4px;
  background:linear-gradient(90deg, ${C.primary}, ${PALETTE.blue600});
}
.io-carte-centree{ text-align:center; }
.io-carte-large{ max-width:620px; }

.io-page{ width:100%; max-width:920px; display:flex; flex-direction:column; align-items:center; gap:${S.lg}px; }
.io-layout-duo{ width:100%; display:grid; grid-template-columns:1fr 300px; gap:${S.lg}px; align-items:start; }
@media (max-width:820px){ .io-layout-duo{ grid-template-columns:1fr; } }
.io-layout-duo .io-carte{ max-width:none; width:100%; }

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