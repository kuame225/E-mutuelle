import React, { useEffect, useRef, useState } from "react";
import { LOGO_DEFAUT } from "./useParametrage";

/**
 * Écran de démarrage.
 *
 * Il reproduit à l'identique l'écran qu'Android affiche à l'ouverture de
 * l'application installée (couleur de fond et icône du manifeste, même
 * taille, même position) : on passe de l'un à l'autre sans rien voir
 * changer. Le même visuel est aussi posé dans index.html, pour couvrir
 * le temps de chargement du code avant que React ne démarre.
 *
 * Il ne reste pas affiché pendant une durée fixe mais le temps du
 * chargement réel. À la sortie, la page suivante est affichée tout de
 * suite en dessous, et un voile identique à l'écran de démarrage s'efface
 * par-dessus : plus d'écran blanc entre le démarrage et la page d'accueil.
 */

// Doit rester identique à background_color dans vite.config.js et à
// la couleur de #demarrage dans index.html.
export const COULEUR_DEMARRAGE = "#0D47A1";
// Même icône que celle du manifeste (écran de démarrage d'Android).
const ICONE = "/icons/icon-512.png";
const TAILLE_ICONE = "width:62vw;max-width:256px;height:auto;display:block;";

export default function SplashScreen({ onDone, pret = true, dureeMin = 400 }) {
  const [minEcoule, setMinEcoule] = useState(false);

  // onDone est souvent une fonction anonyme, recréée à chaque rendu du parent.
  // La conserver dans une référence évite que l'effet ne se relance.
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });
  const fini = useRef(false);

  // Le logo de la page d'accueil est chargé pendant le démarrage, pour
  // qu'il soit déjà là quand elle s'affiche.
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

    // Voile posé hors de React : il survit au démontage de ce composant
    // et s'efface par-dessus la page qui vient de s'afficher. Aucun
    // nettoyage ici, volontairement : annuler ces minuteurs au démontage
    // laisserait le voile bloqué à l'écran.
    const voile = document.createElement("div");
    voile.setAttribute("aria-hidden", "true");
    voile.style.cssText =
      "position:fixed;inset:0;z-index:500;display:flex;align-items:center;" +
      "justify-content:center;pointer-events:none;opacity:1;" +
      `background:${COULEUR_DEMARRAGE};transition:opacity .35s ease;`;
    const img = document.createElement("img");
    img.src = ICONE;
    img.alt = "";
    img.style.cssText = TAILLE_ICONE;
    voile.appendChild(img);
    document.body.appendChild(voile);

    if (onDoneRef.current) onDoneRef.current();

    // Un court délai laisse à la page suivante le temps de se dessiner
    // sous le voile avant qu'il ne s'efface.
    setTimeout(() => { voile.style.opacity = "0"; }, 120);
    setTimeout(() => { voile.remove(); }, 600);
  }, [pret, minEcoule]);

  return (
    <div className="sp-shell">
      <style>{CSS}</style>
      <img src={ICONE} alt="" className="sp-icone" />
      <div className="sp-barre"><span /></div>
    </div>
  );
}

const CSS = `
.sp-shell{
  position:fixed; inset:0; z-index:500; overflow:hidden;
  background:${COULEUR_DEMARRAGE};
  display:flex; align-items:center; justify-content:center;
}
.sp-icone{ ${TAILLE_ICONE} }

/* La barre ne bouge pas le logo (positionnée à part) et n'apparaît que si
   le chargement dure : sur un démarrage rapide, l'écran reste exactement
   celui d'Android. */
.sp-barre{
  position:absolute; left:50%; top:50%;
  margin-left:-48px; margin-top:calc(min(31vw, 128px) + 36px);
  width:96px; height:3px; border-radius:3px; overflow:hidden;
  background:rgba(255,255,255,.18);
  opacity:0; animation:spApparait .4s ease .9s forwards;
}
@supports not (margin-top:min(1px, 2px)){
  .sp-barre{ margin-top:164px; }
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