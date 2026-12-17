import React, { useState } from "react";
import { LogIn, UserPlus, KeyRound, Smartphone, Building2, CalendarDays, Sparkles } from "lucide-react";
import { useParametrage, LOGO_DEFAUT } from "./useParametrage";
import { useVocabulaire } from "./useVocabulaire";
import { C, R, S, SHADOW, PALETTE } from "./theme";
import { deviseAffichee, nomCourtType, COULEUR_ACCUEIL_DEFAUT, useImageDisponible, atoutAccueil, estApplicationInstallee } from "./accueil";

/* ------------------------------------------------------------------
   Écran d'accueil d'une organisation.

   Deux présentations, réglées dans Paramètres → Écran d'accueil :
   - avec une photo de couverture : la photo en haut, « Bienvenue à … »
     écrit dessus (direction A) ;
   - sans photo (ou si elle ne se charge pas) : le haut de l'écran à la
     couleur de l'organisation, le sigle en grand et quelques repères
     (direction C).
   Le prochain événement de l'agenda n'apparaît que si l'organisation
   l'a autorisé (il est visible de tout visiteur).
   ------------------------------------------------------------------ */

export default function WelcomeScreen({ onLogin, onAdhesion, onActivation, onRecuperation, onCreationMutuelle }) {
  const { params } = useParametrage();
  const { type, mot } = useVocabulaire();
  // La photo n'est affichée qu'une fois chargée : absente ou cassée, on
  // passe à la présentation à la couleur, sans erreur.
  const photoOk = useImageDisponible(params.photo_couverture_url || null);

  const sigle = params.nom_mutuelle;
  const denomination = params.adresse;
  const logo = params.logo_url || LOGO_DEFAUT;
  const teinte = params.couleur_accueil || COULEUR_ACCUEIL_DEFAUT;
  const devise = deviseAffichee(params, type);
  // Tant que la photo se charge, on garde sa place (fond neutre)
  const avecPhoto = !!params.photo_couverture_url && photoOk !== false;

  // Repères de la présentation sans photo : seulement ceux qui existent
  const reperes = [
    params.nb_groupes > 0 && { val: params.nb_groupes, lib: params.nb_groupes > 1 ? "groupes" : "groupe" },
    params.nb_departements > 0 && { val: params.nb_departements, lib: params.nb_departements > 1 ? "départements" : "département" },
    params.annee_fondation && { val: params.annee_fondation, lib: "fondée en" },
    params.localite && !params.nb_groupes && { val: params.localite, lib: "siège", texte: true },
  ].filter(Boolean).slice(0, 3);

  const evenement = params.prochain_evenement && (
    <div className="wl-evt" style={{ "--teinte": teinte }}>
      <span className="wl-evt-icone"><CalendarDays size={18} /></span>
      <span>
        <strong>{dateLongue(params.prochain_evenement_date)}</strong>
        <em>{params.prochain_evenement}</em>
      </span>
    </div>
  );

  // Sans événement à annoncer, un atout du type d'organisation occupe
  // l'espace libre (masqué sur les petits écrans, voir le CSS).
  const [atoutTitre, atoutTexte] = atoutAccueil(type);
  const atout = !params.prochain_evenement && (
    <div className="wl-evt wl-atout-carte" style={{ "--teinte": teinte }}>
      <span className="wl-evt-icone"><Sparkles size={18} /></span>
      <span>
        <strong>{atoutTitre}</strong>
        <em>{atoutTexte}</em>
      </span>
    </div>
  );

  // Dans l'application installée, c'est un membre qui l'ouvre : le lien de
  // création d'un espace pour une autre organisation n'y a pas sa place.
  const installee = estApplicationInstallee();

  const logoImg = (
    <img src={logo} alt={`Logo ${sigle}`} onError={(e) => { e.currentTarget.src = LOGO_DEFAUT; }} />
  );

  return (
    <div className="wl-fond">
      <style>{CSS}</style>
      <div className="wl-shell" style={{ "--teinte": teinte }}>

        {avecPhoto ? (
          /* ---- A : photo de couverture ---- */
          <>
            {/* Photo entière, sans texte dessus : sur un téléphone étroit,
                un titre posé sur la photo cachait les visages. */}
            <section className="wl-couv">
              {photoOk && <img className="wl-couv-photo" src={params.photo_couverture_url} alt="" />}
            </section>
            <div className="wl-logo-flottant">{logoImg}</div>
            <section className="wl-intro">
              <div className="wl-intro-titre">
                {denomination && <span className="wl-intro-org">{denomination}</span>}
                <h1>Bienvenue à <span>{sigle}</span></h1>
              </div>
              <p className="wl-devise">{devise}</p>
              {evenement}
              {atout}
            </section>
          </>
        ) : (
          /* ---- C : couleur et typographie ---- */
          <section className="wl-bloc">
            <div className="wl-bloc-haut">
              <div className="wl-logo-carre">{logoImg}</div>
              <span className="wl-type">{nomCourtType(type)}</span>
            </div>
            <div className="wl-bloc-titre">
              <span>Bienvenue à</span>
              <h1 className={String(sigle || "").length > 9 ? "is-long" : ""}>{sigle}</h1>
              {denomination && <span className="wl-bloc-org">{denomination}</span>}
            </div>
            <p className="wl-bloc-devise">{devise}</p>
            {reperes.length > 0 && (
              <div className="wl-reperes">
                {reperes.map((r) => (
                  <div key={r.lib}>
                    <strong className={r.texte ? "is-texte" : ""}>{r.val}</strong>
                    <span>{r.lib}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ---- Actions ---- */}
        <section className="wl-actions">
          <button className="wl-btn wl-btn-primaire" onClick={onLogin}>
            <LogIn size={19} /> Se connecter
          </button>
          <button className="wl-btn wl-btn-contour" onClick={onAdhesion}>
            <UserPlus size={19} /> {mot("adherer")}
          </button>
          <div className="wl-liens">
            <button className="wl-lien" onClick={onActivation}>
              <KeyRound size={15} /> Code d'activation
            </button>
            <button className="wl-lien" onClick={onRecuperation}>
              <Smartphone size={15} /> Nouveau téléphone
            </button>
          </div>

          {!avecPhoto && (evenement || atout)}

          {onCreationMutuelle && !installee && (
            <button className="wl-creation" onClick={onCreationMutuelle}>
              <Building2 size={16} /> Représenter une autre organisation
            </button>
          )}
        </section>
      </div>
    </div>
  );
}

function dateLongue(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  const t = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const CSS = `
.wl-fond{
  min-height:100vh; background:${C.bg};
  font-family:'Inter','Poppins',system-ui,sans-serif; color:${C.text};
  -webkit-font-smoothing:antialiased;
}
.wl-shell{
  max-width:480px; margin:0 auto; min-height:100vh; min-height:100dvh; background:${C.surface};
  display:flex; flex-direction:column; position:relative;
}
@media (min-width:600px){
  .wl-fond{ padding:${S.xl}px 0; }
  .wl-shell{ min-height:auto; border-radius:28px; overflow:hidden; box-shadow:${SHADOW.md}; }
}

/* ---- A : photo ---- */
/* Format 16:10 : la photo entière reste visible sur téléphone, sans
   couper les personnes aux extrémités. */
.wl-couv{ position:relative; aspect-ratio:16 / 10; max-height:400px; width:100%; background:${PALETTE.grey200}; flex-shrink:0; }
.wl-couv-photo{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.wl-logo-flottant{
  width:56px; height:56px; margin:-28px 0 0 ${S.xl}px; position:relative;
  background:#fff; border-radius:16px; box-shadow:0 6px 18px rgba(16,24,40,.16);
  display:flex; align-items:center; justify-content:center; padding:3px; box-sizing:border-box;
}
.wl-logo-flottant img, .wl-logo-carre img{ max-width:100%; max-height:100%; object-fit:contain; }
.wl-intro{ padding:${S.sm}px ${S.xl}px 0; display:flex; flex-direction:column; gap:${S.sm}px; }
.wl-intro-titre{ display:flex; flex-direction:column; gap:4px; }
.wl-intro-org{ font-size:12px; font-weight:600; color:${C.textSubtle}; line-height:1.4; }
.wl-intro-titre h1{
  margin:0; font-size:26px; font-weight:800; letter-spacing:-.02em; line-height:1.15;
  color:${C.text}; overflow-wrap:anywhere;
}
.wl-intro-titre h1 span{ color:var(--teinte); }
.wl-devise{ margin:0; font-size:15px; line-height:1.45; color:${C.textMuted}; }

/* ---- C : couleur ---- */
.wl-bloc{
  background:var(--teinte); color:#fff; padding:22px ${S.xl}px 20px;
  display:flex; flex-direction:column; gap:14px; box-sizing:border-box;
}
.wl-bloc-haut{ display:flex; align-items:center; justify-content:space-between; gap:${S.md}px; }
.wl-logo-carre{
  width:52px; height:52px; border-radius:14px; background:#fff; padding:3px; box-sizing:border-box;
  display:flex; align-items:center; justify-content:center; flex-shrink:0;
}
.wl-type{ font-size:12px; font-weight:600; background:rgba(255,255,255,.16); padding:6px 12px; border-radius:999px; }
.wl-bloc-titre{ margin-top:6px; display:flex; flex-direction:column; gap:6px; }
.wl-bloc-titre > span:first-child{ font-size:14px; font-weight:600; opacity:.85; }
.wl-bloc-titre h1{
  margin:0; font-size:52px; font-weight:900; letter-spacing:-.04em; line-height:.98;
  overflow-wrap:anywhere;
}
.wl-bloc-titre h1.is-long{ font-size:38px; }
.wl-bloc-org{ font-size:14px; opacity:.85; line-height:1.4; }
.wl-bloc-devise{ margin:0; font-size:17px; line-height:1.38; font-weight:600; max-width:26ch; }
.wl-reperes{ display:flex; gap:24px; flex-wrap:wrap; border-top:1px solid rgba(255,255,255,.25); padding-top:12px; }
.wl-reperes div{ display:flex; flex-direction:column; }
.wl-reperes strong{ font-size:20px; font-weight:700; }
.wl-reperes strong.is-texte{ font-size:15px; }
.wl-reperes span{ font-size:12px; opacity:.85; }

/* ---- Prochain événement ---- */
.wl-evt{
  display:flex; align-items:center; gap:12px;
  background:${C.surface}; border:1px solid ${C.border}; border-radius:16px; padding:12px 14px;
}
.wl-evt-icone{
  width:40px; height:40px; border-radius:12px; flex-shrink:0;
  background:color-mix(in srgb, var(--teinte) 10%, white); color:var(--teinte);
  display:flex; align-items:center; justify-content:center;
}
.wl-evt strong{ display:block; font-size:14px; }
.wl-atout-carte{ margin-top:${S.sm}px; }
@media (max-height:700px){ .wl-atout-carte{ display:none; } }
.wl-evt em{ display:block; font-style:normal; font-size:12.5px; color:${C.textSubtle}; margin-top:1px; }

/* ---- Actions ---- */
/* Tout l'écran tient sans défiler sur un téléphone courant. Les actions
   suivent directement la carte : sur un grand écran, aucun vide entre
   la carte et « Se connecter », l'espace libre reste sous les liens. */
.wl-actions{
  padding:${S.xl}px ${S.xl}px ${S.lg}px; display:flex; flex-direction:column; gap:8px;
}
.wl-btn{
  display:flex; align-items:center; justify-content:center; gap:10px;
  width:100%; min-height:48px; border-radius:14px; cursor:pointer;
  font-family:inherit; font-size:16px; font-weight:600;
  transition:transform .12s ease, filter .18s ease, background .18s ease;
}
.wl-btn:active{ transform:translateY(1px); }
.wl-btn-primaire{ background:var(--teinte); color:#fff; border:none; box-shadow:${SHADOW.sm}; }
.wl-btn-primaire:hover{ filter:brightness(.92); }
.wl-btn-contour{ background:${C.surface}; color:var(--teinte); border:1.5px solid ${C.border}; }
.wl-btn-contour:hover{ border-color:var(--teinte); }
.wl-liens{ display:flex; justify-content:center; column-gap:12px; row-gap:0; flex-wrap:wrap; }
.wl-lien{
  display:flex; align-items:center; gap:6px; background:none; border:none; cursor:pointer;
  font-family:inherit; font-size:12.5px; font-weight:600; color:${C.textMuted}; padding:8px 0; white-space:nowrap; gap:5px;
}
.wl-lien:hover{ color:var(--teinte); }
.wl-creation{
  display:flex; align-items:center; justify-content:center; gap:8px;
  width:100%; margin-top:2px; padding:10px 0;
  background:${C.bg}; border:1.5px dashed ${C.border}; border-radius:${R.lg}px; cursor:pointer;
  font-family:inherit; font-size:13.5px; font-weight:600; color:${C.textMuted};
}
.wl-creation:hover{ border-color:var(--teinte); color:var(--teinte); }
*:focus-visible{ outline:2px solid var(--teinte, ${C.primary}); outline-offset:2px; }
`;