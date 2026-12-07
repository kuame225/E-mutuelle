import React, { useEffect, useRef, useState } from "react";
import { LOGO_DEFAUT } from "./useParametrage";
import { PAGNE_LISERE } from "./pagne";

/**
 * Écran de démarrage — « le pagne s'ouvre ».
 *
 * 1. Continuité : l'écran reproduit à l'identique celui qu'Android affiche
 *    à l'ouverture (couleur et icône du manifeste, même taille, même place).
 *    Le même visuel est posé dans index.html avant le chargement du code.
 * 2. Quand l'application est prête, une lisière de pagne Babamoo se trace
 *    en diagonale à travers l'écran, comme un fil qu'on tire.
 * 3. Le bleu s'ouvre en deux le long du pagne, comme un tissu qu'on écarte,
 *    et découvre la page — pendant que le logo s'envole se poser à sa place
 *    dans l'en-tête (élément marqué data-logo-entete), ou s'efface au centre
 *    si la page n'en a pas.
 *
 * La page suivante est affichée sous l'animation dès son début : aucun écran
 * blanc. L'animation vit hors de React, pour survivre au démontage de ce
 * composant, et se retire d'elle-même à la fin.
 */

// Doit rester identique à background_color dans vite.config.js et à
// la couleur de #demarrage dans index.html.
export const COULEUR_DEMARRAGE = "#0D47A1";
// Icône « maskable » du manifeste : c'est elle qu'Android affiche, sur sa
// tuile blanche aux coins arrondis. (icon-512.png, sans fond, paraîtrait
// sombre sur le bleu.)
const ICONE = "/icons/icon-512-maskable.png";
// Android n'affiche que la zone centrale (≈ 87 %) de l'icône maskable, sur
// une tuile blanche aux coins arrondis, centrée sur tout l'écran — barre
// d'état comprise. Mesuré sur un enregistrement d'écran : la tuile fait
// 62 % de la largeur (256 px au plus), coins à 24 %.
const ZOOM_ICONE = 1.15;
const RAYON = "24%";
const ANGLE = -24;          // inclinaison du pagne, en degrés
const LISERE = 30;          // épaisseur de chaque lisière, en pixels

export default function SplashScreen({ onDone, pret = true, dureeMin = 400 }) {
  const [minEcoule, setMinEcoule] = useState(false);

  // onDone est souvent une fonction anonyme, recréée à chaque rendu du parent.
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });
  const iconeRef = useRef(null);
  const fini = useRef(false);

  // Le logo de la page d'accueil est chargé pendant le démarrage.
  useEffect(() => {
    const img = new Image();
    img.src = LOGO_DEFAUT;
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setMinEcoule(true), dureeMin);
    return () => clearTimeout(t);
  }, [dureeMin]);

  useEffect(() => {
    if (!pret || !minEcoule || fini.current) return;
    fini.current = true;
    const depart = iconeRef.current ? iconeRef.current.getBoundingClientRect() : null;
    ouvrirLePagne(depart);
    if (onDoneRef.current) onDoneRef.current();
  }, [pret, minEcoule]);

  return (
    <div className="sp-shell">
      <style>{CSS}</style>
      <div ref={iconeRef} className="sp-tuile"><img src={ICONE} alt="" /></div>
      <div className="sp-barre"><span /></div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// L'animation de sortie, construite hors de React.
// ---------------------------------------------------------------------------
function el(tag, css, parent) {
  const n = document.createElement(tag);
  n.style.cssText = css;
  if (parent) parent.appendChild(n);
  return n;
}

function ouvrirLePagne(depart) {
  const doux = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anime = typeof Element !== "undefined" && "animate" in Element.prototype && !doux;

  const scene = el("div",
    "position:fixed;inset:0;z-index:500;pointer-events:none;overflow:hidden;", document.body);
  scene.setAttribute("aria-hidden", "true");

  // Les deux pans de tissu, dans un repère tourné de ANGLE autour du centre.
  const D = Math.ceil(Math.hypot(window.innerWidth, window.innerHeight)) * 2;
  const repere = el("div",
    `position:absolute;left:50%;top:50%;width:${D}px;height:${D}px;` +
    `margin-left:${-D / 2}px;margin-top:${-D / 2}px;transform:rotate(${ANGLE}deg);`, scene);
  const pan = (haut) => {
    const p = el("div",
      `position:absolute;left:0;width:${D}px;height:${D / 2}px;top:${haut ? 0 : D / 2}px;` +
      `background:${COULEUR_DEMARRAGE};will-change:transform;`, repere);
    const l = el("div",
      `position:absolute;left:0;width:${D}px;height:${LISERE}px;${haut ? "bottom" : "top"}:0;` +
      `background-image:${PAGNE_LISERE};background-repeat:repeat-x;` +
      `background-size:${LISERE * 2}px ${LISERE}px;transform-origin:0 50%;transform:scaleX(0);` +
      `box-shadow:0 ${haut ? 10 : -10}px 24px rgba(0,16,64,.35);`, p);
    return { p, l };
  };
  const haut = pan(true);
  const bas = pan(false);

  // Le logo : une copie posée exactement sur celui de l'écran de démarrage.
  const r = depart || { left: window.innerWidth / 2 - 128, top: window.innerHeight / 2 - 128, width: 256, height: 256 };
  const logo = el("div",
    `position:absolute;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` +
    `border-radius:${RAYON};background:#fff;overflow:hidden;transform-origin:0 0;will-change:transform;` +
    `box-shadow:0 18px 44px rgba(3,12,32,.30);`, scene);
  const logoImg = el("img",
    `width:100%;height:100%;display:block;transform:scale(${ZOOM_ICONE});`, logo);
  logoImg.src = ICONE;
  logoImg.alt = "";

  const retirer = () => {
    const cible = document.querySelector("[data-logo-entete]");
    if (cible) cible.style.visibility = "";
    scene.remove();
  };

  if (!anime) {
    scene.style.transition = "opacity .3s ease";
    setTimeout(() => { scene.style.opacity = "0"; }, 60);
    setTimeout(retirer, 450);
    return;
  }

  // On attend que la page suivante soit dessinée sous la scène, pour
  // connaître la place du logo dans son en-tête.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const cible = document.querySelector("[data-logo-entete]");
    const T = 1;                 // facteur de vitesse global
    const tracer = 340 * T;      // le pagne se trace
    const ouvrir = 620 * T;      // le tissu s'écarte
    const debutOuverture = 300 * T;

    // 1. Le pagne se trace d'un bord à l'autre.
    [haut.l, bas.l].forEach((l, i) => l.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: tracer, delay: i * 50, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards" }
    ));

    // 2. Le tissu s'écarte, chaque pan perpendiculairement au pagne.
    const cOuv = { duration: ouvrir, delay: debutOuverture, easing: "cubic-bezier(.7,0,.25,1)", fill: "forwards" };
    haut.p.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-D / 2}px)` }], cOuv);
    const fin = bas.p.animate([{ transform: "translateY(0)" }, { transform: `translateY(${D / 2}px)` }], cOuv);

    // 3. Le logo bat une fois, puis s'envole vers l'en-tête.
    const pulse = [
      { transform: "translate(0,0) scale(1)", offset: 0 },
      { transform: `translate(${r.width * -0.03}px,${r.height * -0.03}px) scale(1.06)`, offset: 0.12 },
      { transform: "translate(0,0) scale(1)", offset: 0.26 },
    ];
    if (cible) {
      const c = cible.getBoundingClientRect();
      cible.style.visibility = "hidden";
      const s = c.width / r.width;
      const dx = c.left - r.left, dy = c.top - r.top;
      logo.animate([
        ...pulse,
        { transform: "translate(0,0) scale(1)", boxShadow: "0 18px 44px rgba(3,12,32,.30)", offset: 0.34 },
        { transform: `translate(${dx}px,${dy}px) scale(${s})`, boxShadow: "0 0 0 rgba(3,12,32,0)", offset: 1 },
      ], { duration: debutOuverture + ouvrir, easing: "cubic-bezier(.6,0,.2,1)", fill: "forwards" });
      // Le vrai logo de l'en-tête prend le relais à l'arrivée.
      setTimeout(() => { cible.style.visibility = ""; }, debutOuverture + ouvrir - 20);
      logo.animate([{ opacity: 1 }, { opacity: 0 }],
        { duration: 120, delay: debutOuverture + ouvrir - 20, fill: "forwards" });
    } else {
      logo.animate([
        ...pulse,
        { transform: "translate(0,0) scale(1)", opacity: 1, offset: 0.4 },
        { transform: `translate(${r.width * 0.1}px,${r.height * 0.1}px) scale(.8)`, opacity: 0, offset: 1 },
      ], { duration: debutOuverture + ouvrir, easing: "ease-in", fill: "forwards" });
    }

    fin.onfinish = () => setTimeout(retirer, 140);
    // Filet de sécurité : la scène ne doit jamais rester bloquée à l'écran.
    setTimeout(retirer, debutOuverture + ouvrir + 900);
  }));
}

const CSS = `
.sp-shell{
  position:fixed; inset:0; z-index:500; overflow:hidden;
  background:${COULEUR_DEMARRAGE};
  display:flex; align-items:center; justify-content:center;
}
.sp-tuile{
  width:62vw; height:62vw; max-width:256px; max-height:256px;
  border-radius:${RAYON}; background:#fff; overflow:hidden;
  transform:translateY(calc(-1 * var(--decalage-demarrage, 0px)));
}
.sp-tuile img{ width:100%; height:100%; display:block; transform:scale(${ZOOM_ICONE}); }

/* La barre ne bouge pas le logo (positionnée à part) et n'apparaît que si
   le chargement dure : sur un démarrage rapide, l'écran reste exactement
   celui d'Android. */
.sp-barre{
  position:absolute; left:50%; top:50%;
  margin-left:-48px; margin-top:150px;
  width:96px; height:3px; border-radius:3px; overflow:hidden;
  background:rgba(255,255,255,.18);
  opacity:0; animation:spApparait .4s ease .9s forwards;
}
@supports (margin-top:min(1px, 2px)){
  .sp-barre{ margin-top:calc(min(31vw, 128px) + 36px); }
}
.sp-barre span{
  display:block; width:40%; height:100%; border-radius:3px;
  background:rgba(255,255,255,.75);
  animation:spGlisse 1.1s ease-in-out infinite;
}
@keyframes spApparait{ to{ opacity:1; } }
@keyframes spGlisse{
  0%{ transform:translateX(-100%); }
  100%{ transform:translateX(250%); }
}
@media (prefers-reduced-motion:reduce){
  .sp-barre span{ animation:none; width:100%; }
}
`;