/* ============================================================
   Vocabulaire par type d'organisation

   Une amicale ne parle pas de « prestations santé », une ONG parle de
   « bénéficiaires » plutôt que de « membres », une coopérative de
   « parts sociales » plutôt que de « cotisations ». Le socle métier
   reste identique — seuls les mots changent.

   Le vocabulaire est figé par type, jamais réglable organisation par
   organisation : deux coopératives emploient les mêmes termes, et une
   organisation ne peut pas se retrouver avec des libellés incohérents
   entre deux écrans.

   Usage dans un écran :
     const { mot } = useVocabulaire();
     <h1>{mot("membres")}</h1>        → « Membres » / « Bénéficiaires »…
     <h1>{mot("membre_un")}</h1>      → « Un membre » / « Un bénéficiaire »…

   Toute clé absente d'un type retombe sur celle de « mutuelle », qui
   sert de référence complète — un type incomplet n'affiche donc jamais
   de libellé vide, seulement le terme générique.
   ============================================================ */

export const TYPES_ORGANISATION = [
  {
    id: "mutuelle",
    label: "Mutuelle",
    description: "Gestion des adhésions, cotisations, prestations santé et remboursements.",
  },
  {
    id: "association",
    label: "Association",
    description: "Gestion des membres, activités, projets et cotisations.",
  },
  {
    id: "cooperative",
    label: "Coopérative",
    description: "Gestion des membres, parts sociales, activités économiques et bénéfices.",
  },
  {
    id: "ong",
    label: "ONG",
    description: "Gestion des projets, bailleurs, bénéficiaires et rapports.",
  },
  {
    id: "avec",
    label: "AVEC / Groupe d'épargne",
    description: "Gestion des cycles d'épargne, prêts, caisse et fonds social.",
  },
  {
    id: "professionnelle",
    label: "Organisation professionnelle",
    description: "Gestion des membres, services, formations et événements.",
  },
  {
    id: "federation",
    label: "Fédération / Union",
    description: "Gestion des structures membres, instances et décisions.",
  },
  {
    id: "reseau",
    label: "Réseau",
    description: "Gestion des membres, partenaires et initiatives communes.",
  },
  {
    id: "eglise",
    label: "Église / communauté religieuse",
    description: "Fidèles, départements et groupes, contributions et appels de fonds.",
  },
  {
    id: "autre",
    label: "Autre organisation",
    description: "Personnalisez selon votre modèle de fonctionnement.",
  },
];

/* ---------------- Vocabulaire ---------------- */

// « mutuelle » sert de référence : elle contient toutes les clés, les
// autres types ne redéfinissent que ce qui diffère réellement.
//
// Les clés existent en plusieurs formes grammaticales (organisation,
// organisation_la, organisation_de…) parce que le français ne se
// recompose pas par concaténation : « Vie de » + « le groupe » donnerait
// « Vie de le groupe ». Chaque forme dont un écran a besoin est donc
// déclarée explicitement, plutôt que fabriquée à la volée.
const MUTUELLE = {
  organisation: "mutuelle",
  organisation_la: "la mutuelle",
  organisation_de: "de la mutuelle",   // « Vie de la mutuelle »
  organisation_notre: "notre mutuelle",
  organisation_votre: "votre mutuelle",

  membres: "Membres",
  membre_un: "un membre",
  membre_le: "le membre",
  membre_singulier: "Membre",

  adhesion: "Adhésion",
  adhesions: "Adhésions",
  adherer: "Adhérer à la mutuelle",
  demande_adhesion: "Demande d'adhésion",

  cotisation: "Cotisation",
  cotisations: "Cotisations",
  cotisation_la: "la cotisation",
  cotisation_ma: "Ma cotisation",

  aide: "Aide sociale",
  aides: "Aides sociales",
  demande_aide: "Demande d'aide",
  bareme: "Barème des aides",
  // Forme contractée ("de l'aide" / "du soutien" / "de la ristourne"), sur
  // le même principe que bureau_du : le genre d'« aide » varie selon le
  // type (masculin pour appui/service/soutien, féminin pour les autres),
  // impossible à déduire de l'orthographe, donc déclaré explicitement.
  aide_de: "de l'aide",

  bureau: "Bureau",
  bureau_le: "le Bureau",
  bureau_du: "du Bureau",              // « Rôles du Bureau »

  assemblee: "Assemblée générale",
  assemblees: "Assemblées générales",

  carte: "Carte de membre",
  matricule: "Matricule",

  // Libellés d'interface qui ne se déduisent d'aucune autre clé
  changer_organisation: "Changer de mutuelle",
  espace_membre: "Mon espace membre",
};

// Chaque type ne déclare que ses différences avec la référence ci-dessus.
const DIFFERENCES = {
  mutuelle: {},

  association: {
    organisation: "association",
    organisation_la: "l'association",
    organisation_de: "de l'association",
    organisation_notre: "notre association",
    organisation_votre: "votre association",
    adherer: "Adhérer à l'association",
    aide: "Soutien",
    aides: "Soutiens",
    demande_aide: "Demande de soutien",
    bareme: "Barème des soutiens",
    aide_de: "du soutien",
    carte: "Carte de membre",
    changer_organisation: "Changer d'association",
  },

  cooperative: {
    organisation: "coopérative",
    organisation_la: "la coopérative",
    organisation_de: "de la coopérative",
    organisation_notre: "notre coopérative",
    organisation_votre: "votre coopérative",
    membres: "Coopérateurs",
    membre_un: "un coopérateur",
    membre_le: "le coopérateur",
    membre_singulier: "Coopérateur",
    adherer: "Rejoindre la coopérative",
    // Pas de renommage de "cotisation" ici : les Parts sociales sont un
    // module à part (capital souscrit ponctuellement, cf. FicheMembre),
    // pas une variante de la cotisation périodique. Une coopérative qui a
    // aussi une cotisation de fonctionnement classique garde le mot
    // générique "Cotisation" pour ne pas entrer en collision avec lui.
    aide: "Ristourne",
    aides: "Ristournes",
    demande_aide: "Demande de ristourne",
    bareme: "Barème des ristournes",
    aide_de: "de la ristourne",
    bureau: "Conseil d'administration",
    bureau_le: "le Conseil d'administration",
    bureau_du: "du Conseil d'administration",
    carte: "Carte de coopérateur",
    changer_organisation: "Changer de coopérative",
    espace_membre: "Mon espace coopérateur",
  },

  ong: {
    organisation: "organisation",
    organisation_la: "l'organisation",
    organisation_de: "de l'organisation",
    organisation_notre: "notre organisation",
    organisation_votre: "votre organisation",
    // Les membres de l'ONG sont son personnel et ses volontaires — pas
    // les personnes qu'elle accompagne. Celles-ci vivent dans le module
    // "Bénéficiaires et appuis", où elles n'ont ni compte ni cotisation.
    // Les appeler toutes deux "bénéficiaires" mélangeait deux notions
    // qui n'ont rien à voir.
    membres: "Membres",
    membre_un: "un membre",
    membre_le: "le membre",
    membre_singulier: "Membre",
    adhesion: "Adhésion",
    adhesions: "Adhésions",
    adherer: "Adhérer",
    demande_adhesion: "Demande d'adhésion",
    cotisation: "Contribution",
    cotisations: "Contributions",
    cotisation_la: "la contribution",
    cotisation_ma: "Ma contribution",
    aide: "Appui",
    aides: "Appuis",
    demande_aide: "Demande d'appui",
    bareme: "Barème des appuis",
    aide_de: "de l'appui",
    bureau: "Coordination",
    bureau_le: "la Coordination",
    bureau_du: "de la Coordination",
    carte: "Carte de membre",
    matricule: "Référence",
    changer_organisation: "Changer d'organisation",
    espace_membre: "Mon espace membre",
  },

  avec: {
    organisation: "groupe",
    organisation_la: "le groupe",
    organisation_de: "du groupe",
    organisation_notre: "notre groupe",
    organisation_votre: "votre groupe",
    membres: "Membres du groupe",
    adherer: "Rejoindre le groupe",
    cotisation: "Épargne",
    cotisations: "Épargnes",
    cotisation_la: "l'épargne",
    cotisation_ma: "Mon épargne",
    aide: "Aide du fonds social",
    aides: "Aides du fonds social",
    demande_aide: "Demande au fonds social",
    bareme: "Barème du fonds social",
    bureau: "Comité de gestion",
    bureau_le: "le Comité de gestion",
    bureau_du: "du Comité de gestion",
    carte: "Carte de membre",
    changer_organisation: "Changer de groupe",
  },

  professionnelle: {
    organisation: "organisation",
    organisation_la: "l'organisation",
    organisation_de: "de l'organisation",
    organisation_notre: "notre organisation",
    organisation_votre: "votre organisation",
    membres: "Adhérents",
    membre_un: "un adhérent",
    membre_le: "l'adhérent",
    membre_singulier: "Adhérent",
    adherer: "Adhérer",
    cotisation: "Cotisation annuelle",
    cotisations: "Cotisations",
    cotisation_ma: "Ma cotisation",
    aide: "Service",
    aides: "Services",
    demande_aide: "Demande de service",
    bareme: "Barème des services",
    aide_de: "du service",
    bureau: "Bureau",
    carte: "Carte professionnelle",
    changer_organisation: "Changer d'organisation",
    espace_membre: "Mon espace adhérent",
  },

  federation: {
    organisation: "fédération",
    organisation_la: "la fédération",
    organisation_de: "de la fédération",
    organisation_notre: "notre fédération",
    organisation_votre: "votre fédération",
    membres: "Structures membres",
    membre_un: "une structure membre",
    membre_le: "la structure membre",
    membre_singulier: "Structure membre",
    adhesion: "Affiliation",
    adhesions: "Affiliations",
    adherer: "S'affilier à la fédération",
    demande_adhesion: "Demande d'affiliation",
    cotisation: "Contribution",
    cotisations: "Contributions",
    cotisation_la: "la contribution",
    cotisation_ma: "Ma contribution",
    bureau: "Instance dirigeante",
    bureau_le: "l'Instance dirigeante",
    bureau_du: "de l'Instance dirigeante",
    carte: "Attestation d'affiliation",
    changer_organisation: "Changer de fédération",
    espace_membre: "Mon espace",
  },

  reseau: {
    organisation: "réseau",
    organisation_la: "le réseau",
    organisation_de: "du réseau",
    organisation_notre: "notre réseau",
    organisation_votre: "votre réseau",
    membres: "Membres du réseau",
    adhesion: "Affiliation",
    adhesions: "Affiliations",
    adherer: "Rejoindre le réseau",
    demande_adhesion: "Demande d'affiliation",
    cotisation: "Contribution",
    cotisations: "Contributions",
    cotisation_la: "la contribution",
    cotisation_ma: "Ma contribution",
    bureau: "Coordination",
    bureau_le: "la Coordination",
    bureau_du: "de la Coordination",
    carte: "Carte de membre",
    changer_organisation: "Changer de réseau",
  },

  eglise: {
    organisation: "église",
    organisation_la: "l'église",
    organisation_de: "de l'église",
    organisation_notre: "notre église",
    organisation_votre: "votre église",

    membres: "Fidèles",
    membre_un: "un fidèle",
    membre_le: "le fidèle",
    membre_singulier: "Fidèle",

    adhesion: "Inscription",
    adhesions: "Inscriptions",
    adherer: "Rejoindre l'église",
    demande_adhesion: "Demande d'inscription",

    cotisation: "Contribution",
    cotisations: "Contributions",
    cotisation_la: "la contribution",
    cotisation_ma: "Ma contribution",

    aide: "Soutien",
    aides: "Soutiens",
    demande_aide: "Demande de soutien",
    bareme: "Barème des soutiens",
    aide_de: "du soutien",

    carte: "Carte de fidèle",
    changer_organisation: "Changer d'église",
    espace_membre: "Mon espace fidèle",
  },

  autre: {
    organisation: "organisation",
    organisation_la: "l'organisation",
    organisation_de: "de l'organisation",
    organisation_notre: "notre organisation",
    organisation_votre: "votre organisation",
    adherer: "Rejoindre l'organisation",
    changer_organisation: "Changer d'organisation",
  },
};

// Vocabulaire complet de chaque type : la référence, écrasée par ses
// propres différences.
const VOCABULAIRE = Object.fromEntries(
  Object.entries(DIFFERENCES).map(([type, diff]) => [type, { ...MUTUELLE, ...diff }])
);

/**
 * Mot correspondant à une clé, pour un type d'organisation donné.
 *
 * Un type inconnu (base plus récente que l'application, par exemple) ou
 * une clé absente retombent sur le vocabulaire « mutuelle », jamais sur
 * une chaîne vide.
 */
export function motPourType(type, cle) {
  const dico = VOCABULAIRE[type] || VOCABULAIRE.mutuelle;
  return dico[cle] ?? MUTUELLE[cle] ?? cle;
}

/**
 * Libellé lisible d'un type ("Coopérative", "ONG"…).
 */
export function libelleType(type) {
  return TYPES_ORGANISATION.find((t) => t.id === type)?.label || "Organisation";
}

/**
 * Même mot, première lettre en capitale — pour un début de phrase.
 * « le Bureau » → « Le Bureau », « la Coordination » → « La Coordination ».
 */
export function capitaliser(texte) {
  const t = String(texte || "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Préposition « de » avec élision automatique devant une voyelle.
 * de("cotisation") → "de cotisation" ; de("épargne") → "d'épargne"
 *
 * Utile pour composer une phrase autour d'un mot de vocabulaire dont on ne
 * connaît la première lettre qu'au moment du rendu (le type d'organisation
 * n'est jamais fixé à l'écriture du code). Ne couvre que l'élision — pas la
 * contraction avec un article défini (de+le → du) : pour « du Bureau » ou
 * « de l'aide », des clés dédiées (bureau_du, aide_de) restent nécessaires,
 * l'élision seule ne suffisant pas à deviner l'article.
 */
export function de(mot) {
  const t = String(mot || "");
  return /^[aeiouyàâäéèêëïîôöùûüh]/i.test(t) ? `d'${t}` : `de ${t}`;
}