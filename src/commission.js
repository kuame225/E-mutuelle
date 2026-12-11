import { supabase } from "./supabaseClient";

/**
 * Commission de service Babamoo sur les paiements Mobile Money.
 *
 * Même formule que calculer_commission() côté base (commissions_babamoo.sql) :
 * un pourcentage du montant, arrondi, borné par un minimum et un plafond.
 * Les espèces n'ont jamais de commission.
 *
 * Le barème vient de la base (réglable dans la console d'exploitant) et
 * n'est lu qu'une fois par organisation et par session.
 */

const MODES_MOBILE_MONEY = ["wave", "orange_money", "mtn_money", "moov_money"];
const cache = new Map();

export function modeAvecCommission(mode) {
  return MODES_MOBILE_MONEY.includes(mode);
}

// { active, a_charge_org, taux, minimum, plafond, arrondi } ou null
export async function chargerBaremeCommission(organisationId) {
  if (!organisationId) return null;
  if (cache.has(organisationId)) return cache.get(organisationId);
  try {
    const { data, error } = await supabase.rpc("commission_info", { p_organisation_id: organisationId });
    if (error) return null;   // script SQL pas encore exécuté : aucune commission
    const b = Array.isArray(data) ? data[0] : data;
    const bareme = b ? {
      active: !!b.active,
      a_charge_org: !!b.a_charge_org,
      taux: Number(b.taux),
      minimum: Number(b.minimum),
      plafond: Number(b.plafond),
      arrondi: Math.max(1, Number(b.arrondi)),
    } : null;
    cache.set(organisationId, bareme);
    return bareme;
  } catch {
    return null;
  }
}

export function oublierBaremeCommission(organisationId) {
  cache.delete(organisationId);
}

export function calculerCommission(montant, bareme) {
  const m = Number(montant) || 0;
  if (!bareme || m <= 0) return 0;
  const brut = Math.round((m * bareme.taux) / 100 / bareme.arrondi) * bareme.arrondi;
  return Math.min(bareme.plafond, Math.max(bareme.minimum, brut));
}

// Commission que le MEMBRE doit ajouter à son paiement (0 si l'organisation
// la prend à sa charge, si la commission n'est pas active, ou pour les
// espèces). Pour plusieurs échéances, la commission est calculée échéance
// par échéance, exactement comme la base l'enregistrera.
export function commissionMembre(montants, bareme, mode = "wave") {
  if (!bareme || !bareme.active || bareme.a_charge_org || !modeAvecCommission(mode)) return 0;
  const liste = Array.isArray(montants) ? montants : [montants];
  return liste.reduce((s, m) => s + calculerCommission(m, bareme), 0);
}