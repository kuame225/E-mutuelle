import { useEffect, useState } from "react";
/* ============================================================
   Discours d'accueil selon le type d'organisation.

   Écran d'accueil (WelcomeScreen) et panneau de marque de l'écran de
   connexion (LoginScreen) : une église ne parle pas comme une mutuelle
   de santé. Chaque organisation peut aussi écrire sa propre devise dans
   Paramètres ; elle remplace alors la phrase par défaut.
   ============================================================ */

// Phrase d'accueil par défaut, sous « Bienvenue <sigle> »
const DEVISES = {
  mutuelle:        "Ensemble pour votre bien-être, celui de votre famille et un avenir plus sûr.",
  association:     "Ensemble, faisons vivre notre association.",
  professionnelle: "Ensemble, faisons avancer notre profession.",
  eglise:          "Unis dans la foi, engagés ensemble.",
  cooperative:     "Produire, épargner et grandir ensemble.",
  avec:            "Épargner ensemble, s'entraider toujours.",
  ong:             "Suivre nos actions, mesurer notre impact.",
  federation:      "Unir nos forces, coordonner nos actions.",
  reseau:          "Unir nos forces, coordonner nos actions.",
  autre:           "Votre organisation, simple et transparente pour tous ses membres.",
};

export function deviseParDefaut(type) {
  return DEVISES[type] || DEVISES.autre;
}

// La devise affichée : celle de l'organisation, sinon celle du type
export function deviseAffichee(params, type) {
  const propre = (params?.devise || "").trim();
  return propre || deviseParDefaut(type);
}

// Panneau de marque de l'écran de connexion (grand écran)
export function discoursConnexion(type, organisationLaMaj) {
  switch (type) {
    case "mutuelle":
      return {
        titre: ["Plus simple,", "plus proche,", "plus solidaire."],
        sousTitre: `${organisationLaMaj} vous accompagne, vous et votre famille, vers un avenir plus sûr.`,
        atouts: [
          ["bouclier", "Cotisations suivies en toute transparence"],
          ["coeur", "Aides sociales accessibles en quelques clics"],
          ["groupe", "Une entraide organisée entre membres"],
        ],
        notification: ["Demande validée", "Votre aide sociale a été acceptée"],
        statistique: "Prestations",
      };
    case "eglise":
      return {
        titre: ["Plus simple,", "plus clair,", "plus proche."],
        sousTitre: "Suivez la vie de votre église, de vos groupes et de vos contributions.",
        atouts: [
          ["bouclier", "Contributions suivies, reçus disponibles en ligne"],
          ["groupe", "Vos groupes et leurs appels en un coup d'œil"],
          ["coeur", "Annonces et agenda de l'église au même endroit"],
        ],
        notification: ["Contribution reçue", "Votre reçu est disponible"],
        statistique: "Groupes",
      };
    case "cooperative":
      return {
        titre: ["Plus simple,", "plus clair,", "plus fort ensemble."],
        sousTitre: `Suivez vos parts sociales, les activités et les résultats de ${organisationLaMaj.toLowerCase()}.`,
        atouts: [
          ["bouclier", "Parts sociales et cotisations suivies"],
          ["coeur", "Activités économiques et partage des bénéfices"],
          ["groupe", "Assemblées et décisions partagées"],
        ],
        notification: ["Paiement confirmé", "Votre reçu est disponible"],
        statistique: "Activités",
      };
    case "avec":
      return {
        titre: ["Plus simple,", "plus clair,", "plus solidaire."],
        sousTitre: "Suivez votre épargne, vos prêts et la caisse du groupe en toute confiance.",
        atouts: [
          ["bouclier", "Épargne et prêts suivis à chaque réunion"],
          ["coeur", "Un fonds social transparent"],
          ["groupe", "Les décisions du groupe partagées avec tous"],
        ],
        notification: ["Versement enregistré", "Votre épargne a été mise à jour"],
        statistique: "Réunions",
      };
    case "ong":
    case "federation":
    case "reseau":
      return {
        titre: ["Plus simple,", "plus clair,", "plus coordonné."],
        sousTitre: `Suivez les projets, les actions et les contributions de ${organisationLaMaj.toLowerCase()}.`,
        atouts: [
          ["bouclier", "Contributions suivies en toute transparence"],
          ["coeur", "Projets et actions suivis sur le terrain"],
          ["groupe", "Une information partagée avec tous les membres"],
        ],
        notification: ["Paiement confirmé", "Votre reçu est disponible"],
        statistique: "Projets",
      };
    default: // association, professionnelle, autre
      return {
        titre: ["Plus simple,", "plus clair,", "plus proche."],
        sousTitre: `Suivez la vie de ${organisationLaMaj.toLowerCase()}, vos cotisations et ses activités.`,
        atouts: [
          ["bouclier", "Cotisations suivies en toute transparence"],
          ["coeur", "Activités et agenda partagés"],
          ["groupe", "Les informations du Bureau en temps réel"],
        ],
        notification: ["Paiement confirmé", "Votre reçu est disponible"],
        statistique: "Activités",
      };
  }
}

// Couleurs proposées pour l'écran d'accueil : toutes assez foncées pour
// porter du texte blanc lisible.
export const COULEURS_ACCUEIL = ["#1E3A8A", "#0F766E", "#5B21B6", "#0E7490", "#B45309", "#2E7D32", "#BE185D", "#334155"];
export const COULEUR_ACCUEIL_DEFAUT = "#1E3A8A";

const NOMS_COURTS = {
  mutuelle: "Mutuelle", association: "Association", professionnelle: "Organisation professionnelle",
  eglise: "Église", cooperative: "Coopérative", avec: "AVEC", ong: "ONG",
  federation: "Fédération", reseau: "Réseau", autre: "Organisation",
};
export function nomCourtType(type) {
  return NOMS_COURTS[type] || NOMS_COURTS.autre;
}

// Illustrations fournies par Babamoo, à utiliser comme photo de couverture
// quand l'organisation n'a pas de photo à elle (fichiers dans public/couvertures/).
const COUVERTURES = {
  mutuelle: "mutuelle", association: "association", professionnelle: "association",
  eglise: "eglise", cooperative: "cooperative", avec: "avec", ong: "ong",
  federation: "association", reseau: "association", autre: "association",
};
export function couvertureParDefaut(type) {
  return `/couvertures/${COUVERTURES[type] || "association"}.png`;
}
export function estCouvertureBabamoo(url) {
  return typeof url === "string" && url.startsWith("/couvertures/");
}

// Vérifie qu'une image existe AVANT de l'afficher. Une balise <img> qui
// échoue déclenche une erreur que la surveillance du démarrage (index.html)
// peut prendre pour un plantage ; une image chargée hors de la page, non.
export function useImageDisponible(url) {
  const [ok, setOk] = useState(null);   // null = en cours, true / false
  useEffect(() => {
    if (!url) { setOk(false); return; }
    let actif = true;
    setOk(null);
    const im = new Image();
    im.onload = () => actif && setOk(true);
    im.onerror = () => actif && setOk(false);
    im.src = url;
    return () => { actif = false; };
  }, [url]);
  return ok;
}

// Une phrase d'atout pour l'écran d'accueil, quand aucun événement n'est
// affiché : elle occupe l'espace libre des grands écrans.
const ATOUTS_ACCUEIL = {
  mutuelle:    ["Cotisez depuis votre téléphone", "Paiement Mobile Money, reçu disponible aussitôt dans votre espace."],
  association: ["Suivez la vie de l'association", "Vos cotisations, vos reçus et l'agenda, au même endroit."],
  professionnelle: ["Suivez la vie de votre organisation", "Vos cotisations, vos reçus et l'agenda, au même endroit."],
  eglise:      ["Vos groupes, vos contributions", "Les appels en cours et vos reçus, où que vous soyez."],
  cooperative: ["Vos parts et vos activités", "Suivez vos parts sociales et les résultats de la coopérative."],
  avec:        ["Votre épargne, en toute confiance", "Chaque versement enregistré, chaque prêt suivi."],
  ong:         ["Suivez nos actions", "Projets, contributions et nouvelles, au même endroit."],
};
export function atoutAccueil(type) {
  return ATOUTS_ACCUEIL[type] || ATOUTS_ACCUEIL.association;
}

// Vrai quand Babamoo est ouvert comme application installée (icône sur
// l'écran d'accueil du téléphone), et non dans le navigateur.
export function estApplicationInstallee() {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  } catch {
    return false;
  }
}