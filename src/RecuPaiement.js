import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { supabase } from "./supabaseClient";
import { PARAMS_DEFAUT, LOGO_DEFAUT, construireMatricule } from "./useParametrage";

/**
 * Reçu de paiement — modèle Babamoo.
 *
 * Mise en page A4 :
 *  - liseré de pagne Babamoo en tête et en pied (dessiné en vectoriel) ;
 *  - en-tête avec le logo et l'identité de l'organisation ;
 *  - carte du montant payé avec un tampon « SOLDÉ » ou « PARTIEL » ;
 *  - deux blocs « Membre » et « Paiement » ;
 *  - récapitulatif de la cotisation avec barre de progression ;
 *  - pied avec coordonnées, mention légale et horodatage.
 *
 * Traçabilité (script recus_tracabilite.sql) :
 *  - chaque paiement confirmé porte un numéro officiel, par organisation
 *    et par année (ex. 2026-00042), attribué par la base ;
 *  - un QR code renvoie vers la page publique de vérification
 *    (?recu=CODE) ; le code est aussi imprimé en clair ;
 *  - chaque impression est consignée : la première est l'« Original »,
 *    les suivantes des « Duplicata » numérotés ;
 *  - le récapitulatif reprend le total payé À LA DATE de ce paiement :
 *    un ancien reçu partiel reste partiel, même réimprimé après le solde.
 *  Sans connexion, ou tant que le script n'est pas exécuté, le reçu est
 *  produit comme avant (numéro court, sans QR code).
 *
 * La fonction est asynchrone : elle lit l'identité de l'organisation et
 * charge son logo avant de composer le reçu. Les appels existants (sans
 * await) restent valables, le fichier étant simplement enregistré une
 * fraction de seconde plus tard.
 */

// Couleurs (RVB)
const BLEU = [13, 71, 161];        // bleu Babamoo (#0D47A1)
const NUIT = [0, 24, 96];          // pagne : fond
const CYAN = [34, 181, 232];       // pagne : cercles
const VIOLET = [106, 43, 224];     // pagne : losanges
const ROI = [0, 72, 224];          // pagne : points
const BLANC = [255, 255, 255];
const ENCRE = [17, 24, 39];
const GRIS = [107, 114, 128];
const GRIS_CLAIR = [229, 231, 235];
const FOND = [244, 246, 251];
const VERT = [22, 163, 74];
const ORANGE = [217, 119, 6];

export async function genererRecu({ membre, cotisation, paiement, params }) {
  const officiel = await obtenirRecuOfficiel(paiement, cotisation);
  if (officiel && officiel.cumul_paye != null) {
    cotisation = { ...cotisation, montant_paye: Number(officiel.cumul_paye) };
  }
  const lienVerification = officiel ? adresseVerification(officiel.jeton) : null;
  const qr = lienVerification ? await dessinerQr(lienVerification) : null;
  const fraisService = await lireCommission(paiement);

  const org = params || (await lireParametrage());
  const logo = await chargerImage(org.logo_url || LOGO_DEFAUT)
    || (org.logo_url ? await chargerImage(LOGO_DEFAUT) : null);

  const sigle = propre(org.nom_mutuelle || PARAMS_DEFAUT.nom_mutuelle);
  const denomination = propre(org.adresse || "");
  const localite = propre(org.localite || "");
  const contact = propre(org.contact || "");
  let matricule = "";
  try { matricule = construireMatricule(org, membre) || ""; } catch { matricule = ""; }

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const M = 16;                       // marge

  // ---------------- Liseré de tête ----------------
  lisere(doc, 0, 0, W, 9);

  // ---------------- En-tête ----------------
  const yTete = 18;
  if (logo) {
    carre(doc, M, yTete, 24, 24, 4, BLANC, GRIS_CLAIR);
    try { doc.addImage(logo.data, logo.format, M + 2, yTete + 2, 20, 20, undefined, "FAST"); } catch { /* logo illisible : on garde le cadre */ }
  } else {
    carre(doc, M, yTete, 24, 24, 4, BLEU);
    texte(doc, initiales(sigle), M + 12, yTete + 15, { taille: 12, gras: true, couleur: BLANC, align: "center" });
  }
  texte(doc, sigle, M + 30, yTete + 9, { taille: 15, gras: true, couleur: ENCRE, largeurMax: 88 });
  if (denomination) {
    const l = doc.splitTextToSize(denomination, 88).slice(0, 2);
    texte(doc, l, M + 30, yTete + 15, { taille: 8.5, couleur: GRIS });
  }

  // Titre et numéro, à droite
  texte(doc, "REÇU DE PAIEMENT", W - M, yTete + 8, { taille: 16, gras: true, couleur: BLEU, align: "right" });
  const numero = "N° " + (officiel ? officiel.numero : String(paiement.id || "").slice(0, 8).toUpperCase());
  doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
  const lNum = doc.getTextWidth(numero) + 10;
  carre(doc, W - M - lNum, yTete + 12, lNum, 8, 4, FOND, GRIS_CLAIR);
  texte(doc, numero, W - M - lNum / 2, yTete + 17.4, { taille: 9.5, gras: true, couleur: ENCRE, align: "center" });
  texte(doc, "Émis le " + dateLongue(paiement.created_at), W - M, yTete + 27, { taille: 8.5, couleur: GRIS, align: "right" });
  if (officiel) {
    const duplicata = Number(officiel.edition) > 1;
    texte(doc, duplicata ? "Duplicata — édition n° " + officiel.edition : "Original",
      W - M, yTete + 32, { taille: 7.5, gras: true, couleur: duplicata ? ORANGE : VERT, align: "right" });
  }

  // ---------------- Carte du montant ----------------
  const yMontant = 54;
  const reste = Number(cotisation.montant_du || 0) - Number(cotisation.montant_paye || 0);
  const solde = reste <= 0;
  carre(doc, M, yMontant, W - 2 * M, 38, 5, BLEU);
  // motif discret dans la carte : quelques anneaux de pagne à droite
  doc.setLineWidth(1.6);
  [[W - M - 10, yMontant + 12, 8], [W - M - 6, yMontant + 31, 4]].forEach(([x, y, r]) => {
    doc.setDrawColor(40, 98, 186); doc.circle(x, y, r, "S");
    doc.setDrawColor(30, 86, 176); doc.circle(x, y, r * 0.45, "S");
  });
  texte(doc, "Montant payé", M + 9, yMontant + 11, { taille: 10, couleur: [198, 216, 245] });
  texte(doc, formaterMontant(paiement.montant) + " FCFA", M + 9, yMontant + 25, { taille: 26, gras: true, couleur: BLANC });
  texte(doc, libelleObjet(cotisation), M + 9, yMontant + 32.5, { taille: 9, couleur: [198, 216, 245], largeurMax: 110 });
  tampon(doc, W - M - 40, yMontant + 19, solde ? "SOLDÉ" : "PARTIEL", solde ? VERT : ORANGE);

  // ---------------- Blocs Membre / Paiement ----------------
  const yBlocs = 102;
  const lBloc = (W - 2 * M - 8) / 2;
  bloc(doc, M, yBlocs, lBloc, "MEMBRE", [
    ["Nom", propre(membre.nom)],
    matricule && ["Matricule", propre(matricule)],
    membre.poste && ["Fonction", propre(membre.poste)],
    membre.service && ["Service", propre(membre.service)],
    membre.telephone && ["Téléphone", propre(membre.telephone)],
    ["Membre depuis", membre.date_adhesion ? dateCourte(membre.date_adhesion) : "—"],
  ].filter(Boolean));
  bloc(doc, M + lBloc + 8, yBlocs, lBloc, "PAIEMENT", [
    cotisation.type === "exceptionnelle"
      ? ["Motif", propre(cotisation.motif || "Cotisation exceptionnelle")]
      : ["Période", formatPeriode(cotisation.periode)],
    ["Mode", formatMode(paiement.mode_paiement)],
    ["Référence", propre(paiement.reference_transaction || "—")],
    ["Date", dateCourte(paiement.created_at) + " à " + heure(paiement.created_at)],
    fraisService > 0 && ["Frais Babamoo", formaterMontant(fraisService) + " F (en plus de la cotisation)"],
  ].filter(Boolean));

  // ---------------- Récapitulatif ----------------
  const yRecap = 166;
  const du = Number(cotisation.montant_du || 0);
  const paye = Number(cotisation.montant_paye || 0);
  carre(doc, M, yRecap, W - 2 * M, 44, 4, FOND, GRIS_CLAIR);
  texte(doc, "RÉCAPITULATIF", M + 8, yRecap + 9, { taille: 8.5, gras: true, couleur: BLEU });
  const colonnes = [
    [cotisation.type === "exceptionnelle" ? "Montant demandé" : "Cotisation due", formaterMontant(du) + " FCFA", ENCRE],
    ["Total payé", formaterMontant(paye) + " FCFA", ENCRE],
    [solde ? "Reste à payer" : "Reste à payer", solde ? "0 FCFA" : formaterMontant(reste) + " FCFA", solde ? VERT : ORANGE],
  ];
  const lCol = (W - 2 * M - 16) / 3;
  colonnes.forEach(([lib, val, coul], i) => {
    const x = M + 8 + i * lCol;
    texte(doc, lib, x, yRecap + 18, { taille: 8.5, couleur: GRIS });
    texte(doc, val, x, yRecap + 25, { taille: 12, gras: true, couleur: coul });
  });
  // barre de progression
  const lBarre = W - 2 * M - 16;
  const part = du > 0 ? Math.max(0, Math.min(1, paye / du)) : 1;
  carre(doc, M + 8, yRecap + 32, lBarre, 3.2, 1.6, GRIS_CLAIR);
  if (part > 0) carre(doc, M + 8, yRecap + 32, Math.max(3.2, lBarre * part), 3.2, 1.6, solde ? VERT : BLEU);
  texte(doc, solde ? "Cotisation entièrement réglée" : Math.round(part * 100) + " % réglés",
    M + 8, yRecap + 40.5, { taille: 8.5, gras: true, couleur: solde ? VERT : ORANGE });

  const coordonnees = [localite, contact].filter(Boolean).join("   ·   ");
  let yLigne = 262;

  if (qr) {
    // ---------------- Vérification ----------------
    const yV = 215;
    carre(doc, M, yV, W - 2 * M, 33, 4, BLANC, GRIS_CLAIR);
    doc.setFillColor(...BLEU); doc.roundedRect(M, yV, 2.2, 33, 1.1, 1.1, "F");
    try { doc.addImage(qr, "PNG", M + 7, yV + 3.5, 26, 26, undefined, "FAST"); } catch { /* QR illisible */ }
    const xT = M + 40;
    texte(doc, "VÉRIFIER L'AUTHENTICITÉ", xT, yV + 9, { taille: 8.5, gras: true, couleur: BLEU });
    texte(doc, "Scannez ce QR code avec un téléphone, ou ouvrez la page", xT, yV + 15,
      { taille: 8.3, couleur: GRIS, largeurMax: W - M - xT - 6 });
    texte(doc, hote(lienVerification) + "/?recu=  puis saisissez ce code :", xT, yV + 19.6,
      { taille: 8.3, couleur: GRIS, largeurMax: W - M - xT - 6 });
    doc.setFont("courier", "bold"); doc.setFontSize(11.5); doc.setTextColor(...ENCRE);
    doc.text(codeLisible(officiel.jeton), xT, yV + 27.5);

    texte(doc, "Merci pour votre contribution.", W / 2, 255, { taille: 11, gras: true, couleur: BLEU, align: "center" });
    if (coordonnees) texte(doc, coordonnees, W / 2, 260.5, { taille: 8.2, couleur: GRIS, align: "center" });
    yLigne = 264;
  } else {
    // ---------------- Coordonnées ----------------
    if (coordonnees) {
      texte(doc, coordonnees, W / 2, 222, { taille: 8.5, couleur: GRIS, align: "center" });
    }

    // ---------------- Merci ----------------
    texte(doc, "Merci pour votre contribution.", W / 2, 236, { taille: 11, gras: true, couleur: BLEU, align: "center" });
    texte(doc, "Conservez ce reçu : il fait foi de votre paiement auprès du Bureau.", W / 2, 242, { taille: 8.5, couleur: GRIS, align: "center" });
  }

  // ---------------- Pied ----------------
  doc.setDrawColor(...GRIS_CLAIR); doc.setLineWidth(0.3); doc.line(M, yLigne, W - M, yLigne);
  texte(doc, "Reçu généré automatiquement par Babamoo pour " + sigle + " — document sans valeur fiscale.",
    M, yLigne + 6.5, { taille: 7.5, couleur: GRIS, largeurMax: W - 2 * M });
  texte(doc, "Édité le " + dateCourte(new Date()) + " à " + heure(new Date())
    + (officiel ? "   ·   Reçu n° " + officiel.numero : ""), M, yLigne + 11.5, { taille: 7.5, couleur: GRIS });
  lisere(doc, 0, 285, W, 12);

  doc.save("recu-" + motCle(sigle) + "-" + (officiel ? officiel.numero + "-" : "")
    + motCle(membre.nom) + "-" + motCle(cotisation.periode || "") + ".pdf");
}

/* ---------------- Reçu d'une contribution de groupe ---------------- */

// Reçu d'une contribution à un appel de groupe (module Entités et
// groupes) : même présentation que le reçu de cotisation, numéroté par
// entité (GED-2026-00003) et vérifiable par le même QR code.
export async function genererRecuContribution(contributionId) {
  const { data, error } = await supabase.rpc("recu_contribution", { p_contribution: contributionId });
  if (error) throw error;
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) throw new Error("Reçu introuvable.");

  const org = await lireParametrage();
  const logo = await chargerImage(org.logo_url || LOGO_DEFAUT)
    || (org.logo_url ? await chargerImage(LOGO_DEFAUT) : null);
  const lien = adresseVerification(r.jeton);
  const qr = await dessinerQr(lien);

  const sigle = propre(org.nom_mutuelle || r.organisation || PARAMS_DEFAUT.nom_mutuelle);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 16;
  const annule = r.statut !== "confirme";

  lisere(doc, 0, 0, W, 9);

  // En-tête
  const yTete = 18;
  if (logo) {
    carre(doc, M, yTete, 24, 24, 4, BLANC, GRIS_CLAIR);
    try { doc.addImage(logo.data, logo.format, M + 2, yTete + 2, 20, 20, undefined, "FAST"); } catch { /* logo illisible */ }
  } else {
    carre(doc, M, yTete, 24, 24, 4, BLEU);
    texte(doc, initiales(sigle), M + 12, yTete + 15, { taille: 12, gras: true, couleur: BLANC, align: "center" });
  }
  texte(doc, sigle, M + 30, yTete + 9, { taille: 15, gras: true, couleur: ENCRE, largeurMax: 88 });
  texte(doc, propre(String(r.chemin || r.entite).replace(/\s*›\s*/g, " / ")), M + 30, yTete + 15, { taille: 9, couleur: GRIS, largeurMax: 88 });

  texte(doc, "REÇU DE CONTRIBUTION", W - M, yTete + 8, { taille: 15, gras: true, couleur: BLEU, align: "right" });
  const numero = "N° " + r.numero;
  doc.setFont("helvetica", "bold"); doc.setFontSize(9.5);
  const lNum = doc.getTextWidth(numero) + 10;
  carre(doc, W - M - lNum, yTete + 12, lNum, 8, 4, FOND, GRIS_CLAIR);
  texte(doc, numero, W - M - lNum / 2, yTete + 17.4, { taille: 9.5, gras: true, couleur: ENCRE, align: "center" });
  texte(doc, "Émis le " + dateLongue(r.enregistre_le), W - M, yTete + 27, { taille: 8.5, couleur: GRIS, align: "right" });

  // Montant
  const yMontant = 54;
  carre(doc, M, yMontant, W - 2 * M, 38, 5, BLEU);
  texte(doc, "Montant versé", M + 9, yMontant + 11, { taille: 10, couleur: [198, 216, 245] });
  texte(doc, formaterMontant(r.montant) + " FCFA", M + 9, yMontant + 25, { taille: 26, gras: true, couleur: BLANC });
  texte(doc, propre(r.appel), M + 9, yMontant + 32.5, { taille: 9, couleur: [198, 216, 245], largeurMax: 110 });
  const solde = r.appel_montant_type === "fixe" && Number(r.total_paye) >= Number(r.appel_montant);
  if (annule) tampon(doc, W - M - 40, yMontant + 19, "ANNULÉ", [220, 38, 38]);
  else if (r.appel_montant_type === "fixe") tampon(doc, W - M - 40, yMontant + 19, solde ? "SOLDÉ" : "PARTIEL", solde ? VERT : ORANGE);

  // Blocs
  const yBlocs = 102;
  const lBloc = (W - 2 * M - 8) / 2;
  bloc(doc, M, yBlocs, lBloc, "FIDÈLE", [
    ["Nom", propre(r.membre)],
    r.telephone && ["Téléphone", propre(r.telephone)],
    ["Groupe", propre(r.entite)],
  ].filter(Boolean));
  bloc(doc, M + lBloc + 8, yBlocs, lBloc, "VERSEMENT", [
    ["Objet", propre(r.appel)],
    ["Mode", formatMode(r.mode)],
    ["Référence", propre(r.reference || "—")],
    ["Date", dateCourte(r.date_versement)],
  ]);

  // Récapitulatif (appel à montant fixe)
  if (r.appel_montant_type === "fixe") {
    const yRecap = 166;
    const du = Number(r.appel_montant || 0), paye = Number(r.total_paye || 0), reste = Math.max(0, du - paye);
    carre(doc, M, yRecap, W - 2 * M, 30, 4, FOND, GRIS_CLAIR);
    texte(doc, "RÉCAPITULATIF DE L'APPEL", M + 8, yRecap + 9, { taille: 8.5, gras: true, couleur: BLEU });
    const lCol = (W - 2 * M - 16) / 3;
    [["Montant demandé", formaterMontant(du) + " FCFA", ENCRE],
     ["Total versé", formaterMontant(paye) + " FCFA", ENCRE],
     ["Reste à verser", formaterMontant(reste) + " FCFA", reste ? ORANGE : VERT]].forEach(([lib, val, coul], i) => {
      texte(doc, lib, M + 8 + i * lCol, yRecap + 17, { taille: 8.5, couleur: GRIS });
      texte(doc, val, M + 8 + i * lCol, yRecap + 24, { taille: 12, gras: true, couleur: coul });
    });
  }

  // Vérification
  if (qr) {
    const yV = 206;
    carre(doc, M, yV, W - 2 * M, 33, 4, BLANC, GRIS_CLAIR);
    doc.setFillColor(...BLEU); doc.roundedRect(M, yV, 2.2, 33, 1.1, 1.1, "F");
    try { doc.addImage(qr, "PNG", M + 7, yV + 3.5, 26, 26, undefined, "FAST"); } catch { /* QR illisible */ }
    const xT = M + 40;
    texte(doc, "VÉRIFIER L'AUTHENTICITÉ", xT, yV + 9, { taille: 8.5, gras: true, couleur: BLEU });
    texte(doc, "Scannez ce QR code avec un téléphone, ou ouvrez la page", xT, yV + 15, { taille: 8.3, couleur: GRIS, largeurMax: W - M - xT - 6 });
    texte(doc, hote(lien) + "/?recu=  puis saisissez ce code :", xT, yV + 19.6, { taille: 8.3, couleur: GRIS, largeurMax: W - M - xT - 6 });
    doc.setFont("courier", "bold"); doc.setFontSize(11.5); doc.setTextColor(...ENCRE);
    doc.text(codeLisible(r.jeton), xT, yV + 27.5);
  }
  texte(doc, "Merci pour votre contribution.", W / 2, 252, { taille: 11, gras: true, couleur: BLEU, align: "center" });

  const yLigne = 264;
  doc.setDrawColor(...GRIS_CLAIR); doc.setLineWidth(0.3); doc.line(M, yLigne, W - M, yLigne);
  texte(doc, "Reçu généré automatiquement par Babamoo pour " + sigle + " — " + propre(r.entite) + ". Document sans valeur fiscale.",
    M, yLigne + 6.5, { taille: 7.5, couleur: GRIS, largeurMax: W - 2 * M });
  texte(doc, "Édité le " + dateCourte(new Date()) + " à " + heure(new Date()) + "   ·   Reçu n° " + r.numero,
    M, yLigne + 11.5, { taille: 7.5, couleur: GRIS });
  lisere(doc, 0, 285, W, 12);

  doc.save("recu-" + motCle(r.numero) + "-" + motCle(r.membre) + ".pdf");
}

/* ---------------- Dessin ---------------- */

// Lisière de pagne Babamoo : fond nuit, liseré blanc, anneaux cyan,
// losanges violets — mêmes motifs que pagne.jsx.
function lisere(doc, x, y, w, h) {
  doc.setFillColor(...NUIT); doc.rect(x, y, w, h, "F");
  const b = h * 0.07;
  doc.setFillColor(...BLANC); doc.rect(x, y, w, b, "F"); doc.rect(x, y + h - b, w, b, "F");
  const pas = h * 2, cy = y + h / 2;
  for (let t = x; t < x + w; t += pas) {
    // anneau cyan + point blanc
    doc.setDrawColor(...CYAN); doc.setLineWidth(h * 0.1);
    doc.circle(t + h * 0.5, cy, h * 0.27, "S");
    doc.setFillColor(...BLANC); doc.circle(t + h * 0.5, cy, h * 0.093, "F");
    // losange violet + point blanc
    const lx = t + h * 1.5, r = h * 0.285;
    doc.setFillColor(...VIOLET);
    doc.lines([[r, r], [-r, r], [-r, -r], [r, -r]], lx, cy - r, [1, 1], "F", true);
    doc.setFillColor(...BLANC); doc.circle(lx, cy, h * 0.07, "F");
    // petits points bleu roi
    doc.setFillColor(...ROI);
    doc.circle(t + h, y + h * 0.2, h * 0.05, "F");
    doc.circle(t + h, y + h * 0.8, h * 0.05, "F");
  }
}

function carre(doc, x, y, w, h, r, fond, bord) {
  if (fond) doc.setFillColor(...fond);
  if (bord) { doc.setDrawColor(...bord); doc.setLineWidth(0.3); }
  doc.roundedRect(x, y, w, h, r, r, fond && bord ? "FD" : fond ? "F" : "S");
}

function texte(doc, t, x, y, { taille = 10, gras = false, couleur = ENCRE, align = "left", largeurMax } = {}) {
  doc.setFont("helvetica", gras ? "bold" : "normal");
  doc.setFontSize(taille);
  doc.setTextColor(...couleur);
  let contenu = t;
  if (largeurMax && typeof t === "string" && doc.getTextWidth(t) > largeurMax) {
    contenu = t;
    while (contenu.length > 1 && doc.getTextWidth(contenu + "…") > largeurMax) contenu = contenu.slice(0, -1);
    contenu = contenu.trimEnd() + "…";
  }
  doc.text(contenu, x, y, { align });
}

function bloc(doc, x, y, w, titre, lignes) {
  const h = 54;
  carre(doc, x, y, w, h, 4, BLANC, GRIS_CLAIR);
  doc.setFillColor(...BLEU); doc.roundedRect(x, y, 2.2, h, 1.1, 1.1, "F");
  texte(doc, titre, x + 8, y + 9, { taille: 8.5, gras: true, couleur: BLEU });
  lignes.slice(0, 6).forEach(([lib, val], i) => {
    const ly = y + 17 + i * 6.4;
    texte(doc, lib, x + 8, ly, { taille: 8, couleur: GRIS });
    texte(doc, String(val), x + 33, ly, { taille: 8.8, gras: i === 0, couleur: ENCRE, largeurMax: w - 38 });
  });
}

// Tampon incliné « SOLDÉ » / « PARTIEL »
function tampon(doc, cx, cy, mot, couleur) {
  const w = 34, h = 13, a = -12 * Math.PI / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const pt = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  const coins = [pt(-w / 2, -h / 2), pt(w / 2, -h / 2), pt(w / 2, h / 2), pt(-w / 2, h / 2)];
  doc.setFillColor(...BLANC);
  const segs = coins.slice(1).map((c, i) => [c[0] - coins[i][0], c[1] - coins[i][1]]);
  doc.lines(segs, coins[0][0], coins[0][1], [1, 1], "F", true);
  doc.setDrawColor(...couleur); doc.setLineWidth(0.9);
  doc.lines(segs, coins[0][0], coins[0][1], [1, 1], "S", true);
  const int = [pt(-w / 2 + 1.6, -h / 2 + 1.6), pt(w / 2 - 1.6, -h / 2 + 1.6), pt(w / 2 - 1.6, h / 2 - 1.6), pt(-w / 2 + 1.6, h / 2 - 1.6)];
  doc.setLineWidth(0.35);
  doc.lines(int.slice(1).map((c, i) => [c[0] - int[i][0], c[1] - int[i][1]]), int[0][0], int[0][1], [1, 1], "S", true);
  doc.setFont("helvetica", "bold"); doc.setFontSize(mot.length > 5 ? 12 : 14); doc.setTextColor(...couleur);
  const [tx, ty] = pt(0, 2);
  doc.text(mot, tx, ty, { align: "center", angle: 12 });
}

/* ---------------- Commission Babamoo ---------------- */

// Frais de service payés par le membre en plus de la cotisation
// (commissions_babamoo.sql). 0 si aucun, si l'organisation les prend à sa
// charge, ou si le script n'est pas encore exécuté.
async function lireCommission(paiement) {
  if (!paiement || !paiement.id) return 0;
  try {
    const { data, error } = await supabase.from("commissions")
      .select("montant_commission, a_charge_org, statut")
      .eq("paiement_id", paiement.id).maybeSingle();
    if (error || !data || data.statut !== "due" || data.a_charge_org) return 0;
    return Number(data.montant_commission) || 0;
  } catch {
    return 0;
  }
}

/* ---------------- Traçabilité ---------------- */

// Numéro officiel, code de vérification et rang d'édition, fournis par la
// base. Renvoie null hors connexion ou si le script SQL n'est pas encore
// exécuté : le reçu est alors produit comme avant.
async function obtenirRecuOfficiel(paiement, cotisation) {
  try {
    const { data, error } = await supabase.rpc("obtenir_recu", {
      p_paiement: paiement && paiement.id ? paiement.id : null,
      p_cotisation: cotisation && cotisation.id ? cotisation.id : null,
      p_montant: paiement && paiement.montant != null ? Number(paiement.montant) : null,
    });
    if (error || !data) return null;
    const r = Array.isArray(data) ? data[0] : data;
    return r && r.numero && r.jeton ? r : null;
  } catch {
    return null;
  }
}

export function adresseVerification(jeton) {
  const base = typeof window !== "undefined" && window.location ? window.location.origin : "https://baamo.pages.dev";
  return base + "/?recu=" + encodeURIComponent(jeton);
}

// 20 caractères lus par groupes de 5 : 65F40-FE836-5448B-ABD9B
export function codeLisible(jeton) {
  return String(jeton || "").replace(/(.{5})(?=.)/g, "$1-");
}

function hote(url) {
  try { return new URL(url).host; } catch { return "baamo.pages.dev"; }
}

async function dessinerQr(texteQr) {
  try {
    return await QRCode.toDataURL(texteQr, {
      errorCorrectionLevel: "M", margin: 0, width: 360,
      color: { dark: "#001860ff", light: "#ffffffff" },
    });
  } catch {
    return null;
  }
}

/* ---------------- Utilitaires ---------------- */

async function lireParametrage() {
  try {
    const { data } = await supabase.from("parametrage").select("*").maybeSingle();
    return data ? { ...PARAMS_DEFAUT, ...data } : PARAMS_DEFAUT;
  } catch {
    return PARAMS_DEFAUT;
  }
}

// Charge une image en data URL pour l'intégrer au PDF (2,5 s au plus).
async function chargerImage(url) {
  if (!url) return null;
  try {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const minuteur = setTimeout(() => ctrl && ctrl.abort(), 2500);
    const rep = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    clearTimeout(minuteur);
    if (!rep.ok) return null;
    const blob = await rep.blob();
    const data = await new Promise((ok, ko) => {
      const fr = new FileReader();
      fr.onload = () => ok(fr.result);
      fr.onerror = ko;
      fr.readAsDataURL(blob);
    });
    const format = /png/i.test(blob.type) ? "PNG" : /jpe?g/i.test(blob.type) ? "JPEG" : /webp/i.test(blob.type) ? "WEBP" : "PNG";
    return { data, format };
  } catch {
    return null;
  }
}

// Les polices standard du PDF couvrent les accents français ; on remplace
// seulement les espaces insécables et les caractères hors de leur jeu.
function propre(texteBrut) {
  return String(texteBrut || "")
    .replace(/[   ]/g, " ")
    .replace(/[^\u0000-ÿ–—‘’“”•…€Œœ]/g, "");
}

function motCle(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

function initiales(t) {
  return String(t || "?").split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 3).join("").toUpperCase();
}

function libelleObjet(cotisation) {
  return cotisation.type === "exceptionnelle"
    ? "Cotisation exceptionnelle — " + propre(cotisation.motif || "")
    : "Cotisation de " + formatPeriode(cotisation.periode);
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function formatPeriode(periode) {
  const parts = String(periode || "").split("-");
  const i = parseInt(parts[1], 10) - 1;
  return MOIS[i] ? MOIS[i].charAt(0).toUpperCase() + MOIS[i].slice(1) + " " + parts[0] : propre(periode);
}

function dateCourte(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : [x.getDate(), x.getMonth() + 1].map((n) => String(n).padStart(2, "0")).join("/") + "/" + x.getFullYear();
}

function dateLongue(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : x.getDate() + " " + MOIS[x.getMonth()] + " " + x.getFullYear();
}

function heure(d) {
  const x = new Date(d);
  return isNaN(x) ? "" : String(x.getHours()).padStart(2, "0") + " h " + String(x.getMinutes()).padStart(2, "0");
}

function formaterMontant(montant) {
  return Math.round(Number(montant) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function formatMode(mode) {
  const map = {
    cash: "Espèces",
    especes: "Espèces",
    orange_money: "Orange Money",
    mtn_money: "MTN Mobile Money",
    moov_money: "Moov Money",
    wave: "Wave",
    virement: "Virement",
    prelevement: "Prélèvement sur intéressements",
  };
  return map[mode] || propre(mode || "—");
}