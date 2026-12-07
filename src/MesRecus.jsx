import React, { useEffect, useMemo, useRef, useState } from "react";
import { Receipt, Download, Loader2, Share2, Check, WifiOff, ShieldCheck } from "lucide-react";
import { supabase } from "./supabaseClient";
import { sauverCache, lireCache, ressembleAUneCoupureReseau } from "./offlineCache";
import { useParametrage } from "./useParametrage";
import { C, R, SHADOW } from "./theme";
import { genererRecu, adresseVerification, codeLisible } from "./RecuPaiement";
import { prendreRecuAMontrer } from "./recuAMontrer";

/**
 * Espace membre — « Mes reçus ».
 *
 * Le registre de tous les reçus du membre (table recus, voir
 * recus_tracabilite.sql) : numéro officiel, objet, date, montant.
 * Chaque reçu peut être retéléchargé à tout moment (les rééditions sont
 * marquées « Duplicata » et consignées) et son lien de vérification
 * partagé, par exemple sur WhatsApp, avec le Bureau ou un tiers.
 * Un reçu dont le paiement a été annulé reste visible, barré.
 */
export default function MesRecus({ membre }) {
  const { params } = useParametrage();
  const [recus, setRecus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [annee, setAnnee] = useState(null);
  const [enCours, setEnCours] = useState(null);
  const [partage, setPartage] = useState(null);
  const [erreur, setErreur] = useState("");
  const [depuisCache, setDepuisCache] = useState(false);
  const [horodatageCache, setHorodatageCache] = useState(null);
  const [surbrillance, setSurbrillance] = useState(null);
  const aMontrer = useRef(prendreRecuAMontrer());   // paiement venu du flux ou d'une notification

  async function charger() {
    const idCache = `recus_${membre.id}`;
    const dejaEnCache = lireCache(idCache);
    if (dejaEnCache) {
      setRecus(dejaEnCache.donnees);
      setLoading(false);
      montrer(dejaEnCache.donnees);
    }

    try {
      const { data, error } = await supabase
        .from("recus")
        .select("id, numero, jeton, montant, date_paiement, periode, libelle, statut, annule_le, paiement_id, cotisation_id, annee, sequence")
        .eq("membre_id", membre.id)
        .order("date_paiement", { ascending: false })
        .order("sequence", { ascending: false });
      if (error) throw error;
      sauverCache(idCache, data || []);
      setRecus(data || []);
      setDepuisCache(false);
      montrer(data || []);
    } catch (e) {
      const secours = lireCache(idCache);
      if (secours) {
        setRecus(secours.donnees);
        montrer(secours.donnees);
        setDepuisCache(true);
        setHorodatageCache(secours.horodatage);
      } else if (!ressembleAUneCoupureReseau(e)) {
        setErreur("Impossible de charger vos reçus pour le moment.");
      }
    }
    setLoading(false);
  }

  useEffect(() => { charger(); }, [membre.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Met en avant le reçu demandé : bonne année, défilement, surbrillance.
  function montrer(liste) {
    const pid = aMontrer.current;
    if (!pid) return;
    const r = liste.find((x) => String(x.paiement_id) === pid);
    if (!r) return;   // reçu pas encore disponible : on réessaiera au prochain chargement
    aMontrer.current = null;
    setAnnee(r.annee);
    setSurbrillance(r.id);
  }

  useEffect(() => {
    if (!surbrillance) return;
    const el = document.getElementById("recu-" + surbrillance);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setSurbrillance(null), 2600);
    return () => clearTimeout(t);
  }, [surbrillance]);

  const annees = useMemo(
    () => [...new Set(recus.map((r) => r.annee))].sort((a, b) => b - a),
    [recus],
  );
  const anneeActive = annee ?? annees[0] ?? null;
  const visibles = recus.filter((r) => r.annee === anneeActive);
  const valides = visibles.filter((r) => r.statut !== "annule");
  const total = valides.reduce((s, r) => s + Number(r.montant || 0), 0);

  async function telecharger(r) {
    setEnCours(r.id);
    setErreur("");
    try {
      const [cRes, pRes] = await Promise.all([
        supabase.from("cotisations").select("*").eq("id", r.cotisation_id).maybeSingle(),
        supabase.from("paiements").select("*").eq("id", r.paiement_id).maybeSingle(),
      ]);
      if (cRes.error || pRes.error) throw cRes.error || pRes.error;
      if (!cRes.data || !pRes.data) throw new Error("introuvable");
      await genererRecu({ membre, cotisation: cRes.data, paiement: pRes.data, params });
    } catch (e) {
      setErreur(ressembleAUneCoupureReseau(e)
        ? "Connexion requise pour télécharger un reçu."
        : "Impossible de générer ce reçu pour le moment.");
    }
    setEnCours(null);
  }

  async function partager(r) {
    const lien = adresseVerification(r.jeton);
    const texte = `Reçu n° ${r.numero} — ${formaterMontant(r.montant)} FCFA. Vérification : ${lien}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Reçu n° ${r.numero}`, text: texte, url: lien });
        return;
      }
      await navigator.clipboard.writeText(texte);
      setPartage(r.id);
      setTimeout(() => setPartage((x) => (x === r.id ? null : x)), 2200);
    } catch { /* partage annulé */ }
  }

  if (loading) return <div style={{ color: C.textSubtle }}>Chargement…</div>;

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
      <h2 style={titrePage}>Mes reçus</h2>

      {depuisCache && (
        <div style={bandeauCache}>
          <WifiOff size={14} style={{ flexShrink: 0 }} />
          Dernières données connues du{" "}
          {new Date(horodatageCache).toLocaleDateString("fr-FR")} à{" "}
          {new Date(horodatageCache).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
        </div>
      )}

      {erreur && (
        <div style={{ background: C.dangerSoft, color: C.danger, borderRadius: 10, padding: 12, fontSize: 13, marginBottom: 14 }}>
          {erreur}
        </div>
      )}

      {recus.length === 0 ? (
        <div style={carteVide}>
          Aucun reçu pour le moment.<br />
          Chaque paiement confirmé par le Bureau apparaîtra ici avec son numéro officiel.
        </div>
      ) : (
        <>
          {/* Synthèse de l'année */}
          <div style={synthese}>
            <div>
              <div style={{ fontSize: 12.5, opacity: 0.8 }}>Total payé en {anneeActive}</div>
              <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em", marginTop: 2 }}>
                {formaterMontant(total)} FCFA
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{valides.length}</div>
              <div style={{ fontSize: 12.5, opacity: 0.8 }}>reçu{valides.length > 1 ? "s" : ""}</div>
            </div>
          </div>

          {annees.length > 1 && (
            <div style={{ display: "flex", gap: 8, marginBottom: 14, overflowX: "auto", paddingBottom: 2 }}>
              {annees.map((a) => (
                <button key={a} onClick={() => setAnnee(a)} style={puce(a === anneeActive)}>{a}</button>
              ))}
            </div>
          )}

          <div style={carteListe}>
            {visibles.map((r, i) => {
              const annule = r.statut === "annule";
              return (
                <div
                  key={r.id}
                  id={"recu-" + r.id}
                  className={surbrillance === r.id ? "mr-surbrillance" : undefined}
                  style={{
                    display: "flex", alignItems: "center", gap: 12, padding: "14px 16px",
                    borderBottom: i < visibles.length - 1 ? `1px solid ${C.border}` : "none",
                    opacity: annule ? 0.6 : 1,
                  }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    background: annule ? C.dangerSoft : C.primarySoft,
                    color: annule ? C.danger : C.primary,
                  }}>
                    <Receipt size={19} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: annule ? C.danger : C.primary }}>
                        N° {r.numero}
                      </span>
                      {annule && (
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: C.danger, background: C.dangerSoft, borderRadius: 999, padding: "2px 8px" }}>
                          ANNULÉ
                        </span>
                      )}
                    </div>
                    <div style={{
                      fontWeight: 600, fontSize: 14.5, marginTop: 2,
                      textDecoration: annule ? "line-through" : "none",
                      whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                    }}>
                      {libelle(r)}
                    </div>
                    <div style={{ fontSize: 12.5, color: C.textSubtle, marginTop: 2 }}>
                      {dateCourte(r.date_paiement)} · <strong style={{ color: C.text }}>{formaterMontant(r.montant)} FCFA</strong>
                    </div>
                  </div>

                  {!annule && (
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button
                        title="Partager le lien de vérification"
                        aria-label="Partager le lien de vérification"
                        onClick={() => partager(r)}
                        style={boutonIcone(false)}
                      >
                        {partage === r.id ? <Check size={17} color={C.success} /> : <Share2 size={17} />}
                      </button>
                      <button
                        title="Télécharger le reçu"
                        aria-label="Télécharger le reçu"
                        onClick={() => telecharger(r)}
                        disabled={enCours === r.id}
                        style={boutonIcone(true)}
                      >
                        {enCours === r.id ? <Loader2 size={17} className="mr-spin" /> : <Download size={17} />}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {partage && (
            <div style={{ fontSize: 12.5, color: C.success, marginTop: 10, textAlign: "center" }}>
              Lien de vérification copié.
            </div>
          )}

          <div style={encartVerif}>
            <ShieldCheck size={18} style={{ flexShrink: 0, color: C.primary }} />
            <div>
              Chaque reçu porte un QR code et un code de vérification
              {valides[0] ? <> (ex. <code style={{ fontSize: 11.5 }}>{codeLisible(valides[0].jeton)}</code>)</> : null}.
              N'importe qui peut confirmer son authenticité sur{" "}
              <a href="/?recu=" target="_blank" rel="noreferrer" style={{ color: C.primary, fontWeight: 600 }}>
                la page de vérification
              </a>, sans compte Babamoo.
            </div>
          </div>
        </>
      )}

      <style>{`.mr-spin{animation:mr-tourne .9s linear infinite}@keyframes mr-tourne{to{transform:rotate(360deg)}}
.mr-surbrillance{animation:mr-eclat 2.6s ease-out}
@keyframes mr-eclat{0%,35%{background:${C.primarySoft};box-shadow:inset 4px 0 0 ${C.primary}}100%{background:transparent;box-shadow:inset 4px 0 0 transparent}}`}</style>
    </div>
  );
}

/* ---------------- Utilitaires ---------------- */

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre"];

function libelle(r) {
  const m = /^(\d{4})-(\d{2})$/.exec(r.periode || "");
  if (m && (r.libelle || "").startsWith("Cotisation ")) {
    const mois = MOIS[parseInt(m[2], 10) - 1];
    if (mois) return `Cotisation de ${mois} ${m[1]}`;
  }
  return r.libelle || "Paiement";
}

function dateCourte(d) {
  const x = new Date(d);
  return isNaN(x) ? "—" : x.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function formaterMontant(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/* ---------------- Styles ---------------- */

const titrePage = {
  fontSize: 20, fontWeight: 700, color: C.text,
  letterSpacing: "-0.02em", margin: "0 0 16px",
};

const carteListe = {
  background: C.surface, borderRadius: R.xl,
  border: `1px solid ${C.border}`, overflow: "hidden", boxShadow: SHADOW.xs,
};

const carteVide = {
  background: C.surface, border: `1px solid ${C.border}`,
  borderRadius: R.xl, padding: 44, textAlign: "center",
  color: C.textSubtle, fontSize: 14, lineHeight: 1.6,
};

const bandeauCache = {
  display: "flex", alignItems: "center", gap: 8, background: "#FEF3C7",
  color: "#92400E", borderRadius: 10, padding: "10px 14px", fontSize: 12.5,
  marginBottom: 14, lineHeight: 1.4,
};

const synthese = {
  display: "flex", justifyContent: "space-between", alignItems: "center",
  background: `linear-gradient(135deg, ${C.primary}, ${C.primaryDark})`,
  color: "#fff", borderRadius: R.xl, padding: "18px 20px", marginBottom: 14,
  boxShadow: SHADOW.xs,
};

const encartVerif = {
  display: "flex", gap: 10, alignItems: "flex-start", marginTop: 14,
  background: C.primarySoft, color: C.textMuted, borderRadius: 12,
  padding: "12px 14px", fontSize: 12.5, lineHeight: 1.5,
};

function puce(actif) {
  return {
    padding: "7px 14px", borderRadius: 999, fontSize: 13, fontWeight: 600,
    border: `1px solid ${actif ? C.primary : C.border}`, cursor: "pointer",
    background: actif ? C.primary : C.surface, color: actif ? "#fff" : C.textMuted,
    fontFamily: "inherit", flexShrink: 0,
  };
}

function boutonIcone(principal) {
  return {
    width: 38, height: 38, borderRadius: 10, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
    border: principal ? "none" : `1px solid ${C.border}`,
    background: principal ? C.primary : C.surface,
    color: principal ? "#fff" : C.textMuted,
  };
}