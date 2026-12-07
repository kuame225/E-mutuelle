import React from "react";

/**
 * Motif « pagne Babamoo » — signature visuelle de la plateforme.
 *
 * Une lisière de pagne wax dessinée avec les couleurs du logo : fond bleu
 * nuit, cercles concentriques cyan et blanc (les membres réunis du logo),
 * losanges violets, liseré blanc. Utilisé à l'ouverture de l'application,
 * et prévu pour les reçus de cotisation, la carte de membre et l'écran de
 * confirmation de paiement.
 *
 * Tout est en SVG : aucune image à charger, net à toutes les tailles.
 */

export const PAGNE_COULEURS = {
  nuit: "#001860",
  roi: "#0048E0",
  cyan: "#22B5E8",
  violet: "#6A2BE0",
  blanc: "#FFFFFF",
};

const { nuit, roi, cyan, violet, blanc } = PAGNE_COULEURS;

function versUri(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Lisière : une bande horizontale qui se répète en largeur (hauteur 28).
const SVG_LISERE =
  `<svg xmlns='http://www.w3.org/2000/svg' width='56' height='28' viewBox='0 0 56 28'>` +
  `<rect width='56' height='28' fill='${nuit}'/>` +
  `<rect y='0' width='56' height='2' fill='${blanc}'/>` +
  `<rect y='26' width='56' height='2' fill='${blanc}'/>` +
  `<circle cx='14' cy='14' r='7.5' fill='none' stroke='${cyan}' stroke-width='3'/>` +
  `<circle cx='14' cy='14' r='2.6' fill='${blanc}'/>` +
  `<path d='M42 6 L49 14 L42 22 L35 14Z' fill='${violet}'/>` +
  `<circle cx='42' cy='14' r='2' fill='${blanc}'/>` +
  `<circle cx='28' cy='5.5' r='1.4' fill='${roi}'/><circle cx='28' cy='22.5' r='1.4' fill='${roi}'/>` +
  `</svg>`;

// Tuile pleine : pour remplir une surface (fond de carte, bandeau large).
const SVG_TUILE =
  `<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150'>` +
  `<rect width='150' height='150' fill='${nuit}'/>` +
  `<g fill='none' stroke-width='9'>` +
  `<circle cx='37' cy='37' r='28' stroke='${cyan}'/><circle cx='37' cy='37' r='12' stroke='${blanc}'/>` +
  `<circle cx='112' cy='112' r='28' stroke='${violet}'/><circle cx='112' cy='112' r='12' stroke='${cyan}'/></g>` +
  `<circle cx='37' cy='37' r='4' fill='${violet}'/><circle cx='112' cy='112' r='4' fill='${blanc}'/>` +
  `<path d='M112 12 L132 37 L112 62 L92 37Z' fill='${roi}'/><path d='M37 87 L57 112 L37 137 L17 112Z' fill='${roi}'/>` +
  `<circle cx='112' cy='37' r='5' fill='${blanc}'/><circle cx='37' cy='112' r='5' fill='${blanc}'/>` +
  `</svg>`;

/** Valeur CSS « background-image » de la lisière (tuile 56 × 28). */
export const PAGNE_LISERE = versUri(SVG_LISERE);
/** Valeur CSS « background-image » du motif plein (tuile 150 × 150). */
export const PAGNE_TUILE = versUri(SVG_TUILE);

/**
 * Liseré de pagne prêt à poser en haut d'un reçu, d'une carte ou d'un écran.
 * hauteur : épaisseur en pixels (le motif s'ajuste à cette hauteur).
 */
export function LiserePagne({ hauteur = 14, style }) {
  return (
    <div
      aria-hidden="true"
      style={{
        height: hauteur,
        backgroundImage: PAGNE_LISERE,
        backgroundRepeat: "repeat-x",
        backgroundSize: `${hauteur * 2}px ${hauteur}px`,
        ...style,
      }}
    />
  );
}