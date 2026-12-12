import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { useParametrage } from "./useParametrage";

/**
 * Permissions de la personne connectée dans l'organisation active.
 *
 * Une même personne peut détenir plusieurs rôles dans une mutuelle — par
 * exemple secrétaire général et responsable des adhésions : ses permissions
 * s'additionnent, c'est la fonction serveur mes_permissions qui les cumule.
 *
 * Ce hook sert à masquer ce qui n'est pas accessible. Il ne protège rien
 * par lui-même : la base doit refuser de son côté ce que l'écran cache,
 * sans quoi une adresse tapée à la main suffirait à contourner l'affichage.
 */
// Cache partagé par organisation : chaque écran qui s'ouvre lisait à
// nouveau les permissions (deux requêtes) et attendait leur retour. La
// dernière réponse connue sert désormais tout de suite — en mémoire entre
// deux écrans, en sessionStorage au rechargement — puis est rafraîchie.
const cachePermissions = new Map();   // orgId → { permissions, roles }
const requetes = new Map();           // orgId → Promise en cours
const abonnesPermissions = new Set();

// Changement de compte sur cet appareil : on oublie tout, pour que la
// personne suivante ne voie jamais, même un instant, le menu d'une autre.
let dernierUtilisateur;
function oublierPermissions() {
  cachePermissions.clear();
  requetes.clear();
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("babamoo_permissions_"))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch { /* rien */ }
}
supabase.auth.onAuthStateChange((_evenement, session) => {
  const id = session?.user?.id ?? null;
  if (dernierUtilisateur !== undefined && id !== dernierUtilisateur) oublierPermissions();
  dernierUtilisateur = id;
});

function lireCachePermissions(orgId) {
  if (!orgId) return null;
  if (cachePermissions.has(orgId)) return cachePermissions.get(orgId);
  try {
    const brut = sessionStorage.getItem(`babamoo_permissions_${orgId}`);
    if (brut) {
      const v = JSON.parse(brut);
      cachePermissions.set(orgId, v);
      return v;
    }
  } catch { /* rien */ }
  return null;
}

function chargerPermissions(orgId) {
  if (requetes.has(orgId)) return requetes.get(orgId);
  const p = Promise.all([
    supabase.rpc("mes_permissions", { p_org: orgId }),
    supabase.from("roles_admin").select("role").eq("organisation_id", orgId),
  ]).then(([permRes, rolesRes]) => {
    if (permRes.error && rolesRes.error) return lireCachePermissions(orgId);
    const v = {
      permissions: permRes.data || [],
      roles: (rolesRes.data || []).map((r) => r.role),
    };
    cachePermissions.set(orgId, v);
    try { sessionStorage.setItem(`babamoo_permissions_${orgId}`, JSON.stringify(v)); } catch { /* rien */ }
    abonnesPermissions.forEach((notifier) => notifier(orgId, v));
    return v;
  }).finally(() => {
    // Une lecture toutes les 5 s au plus : ouvrir plusieurs écrans à la
    // suite ne relance pas les mêmes requêtes, et un changement de rôle
    // fait par le Bureau est pris en compte au prochain écran ouvert.
    setTimeout(() => requetes.delete(orgId), 5000);
  });
  requetes.set(orgId, p);
  return p;
}

export function usePermissions() {
  const { params } = useParametrage();
  const orgId = params.organisation_id;
  const connu = lireCachePermissions(orgId);
  const [etat, setEtat] = useState(() => ({ orgId, ...(connu || { permissions: [], roles: [] }) }));
  const [loading, setLoading] = useState(!connu);

  useEffect(() => {
    if (!orgId) return;

    let actif = true;
    const deja = lireCachePermissions(orgId);
    if (deja) {
      setEtat({ orgId, ...deja });
      setLoading(false);
    } else {
      setLoading(true);
    }

    const notifier = (id, v) => {
      if (actif && id === orgId) { setEtat({ orgId, ...v }); setLoading(false); }
    };
    abonnesPermissions.add(notifier);

    chargerPermissions(orgId).then((v) => {
      if (!actif) return;
      if (v) setEtat({ orgId, ...v });
      setLoading(false);
    });

    return () => { actif = false; abonnesPermissions.delete(notifier); };
  }, [orgId]);

  const permissions = etat.orgId === orgId ? etat.permissions : [];
  const roles = etat.orgId === orgId ? etat.roles : [];

  /**
   * La personne a-t-elle accès à cet écran ?
   *
   * Tant que les permissions ne sont pas chargées, on répond « non » :
   * mieux vaut un menu qui se remplit une fraction de seconde plus tard
   * qu'un écran qui s'affiche puis disparaît.
   */
  const peut = (permission) => permissions.includes(permission);

  return { permissions, roles, peut, loading };
}