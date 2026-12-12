import React, { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [roles, setRoles] = useState([]);
  const [isExploitant, setIsExploitant] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // Dépend de l'identifiant du compte, pas de l'objet session : Supabase
  // remplace cet objet à chaque renouvellement de jeton (et au retour sur
  // l'onglet), ce qui relançait ces lectures pour rien.
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setRoles([]);
      setIsExploitant(false);
      return;
    }

    // Les rôles connus la dernière fois sur cet appareil s'appliquent tout
    // de suite (pas d'écran qui change de forme au rechargement), puis
    // sont relus. La base reste seule juge de ce qui est autorisé.
    const cle = `babamoo_roles_${userId}`;
    try {
      const connu = JSON.parse(localStorage.getItem(cle) || "null");
      if (connu) {
        setRoles(connu.roles || []);
        setIsExploitant(Boolean(connu.exploitant));
      }
    } catch { /* cache illisible : on attend la base */ }

    let actif = true;
    Promise.all([
      supabase.from("roles_admin").select("role").eq("user_id", userId),
      // Un exploitant n'appartient à aucune organisation : c'est une table à
      // part, distincte de roles_admin, qui reste toujours scopée à une
      // mutuelle précise.
      supabase.from("exploitants").select("user_id").eq("user_id", userId).maybeSingle(),
    ]).then(([rRes, eRes]) => {
      if (!actif) return;
      const nouveauxRoles = !rRes.error && rRes.data ? rRes.data.map((r) => r.role) : null;
      const exploitant = !eRes.error ? Boolean(eRes.data) : null;
      if (nouveauxRoles) setRoles(nouveauxRoles);
      if (exploitant !== null) setIsExploitant(exploitant);
      if (nouveauxRoles && exploitant !== null) {
        try { localStorage.setItem(cle, JSON.stringify({ roles: nouveauxRoles, exploitant })); } catch { /* rien */ }
      }
    });
    return () => { actif = false; };
  }, [userId]);

  async function signInWithEmail(email, password) {
    return supabase.auth.signInWithPassword({ email, password });
  }

  // Un seul champ, côté écran de connexion — la détection e-mail/téléphone
  // se fait ici, pas dans l'écran lui-même. "@" suffit à distinguer les
  // deux : aucun numéro de téléphone valable n'en contient.
  async function signInWithIdentifiant(identifiant, password) {
    const valeur = identifiant.trim();
    if (valeur.includes("@")) {
      return supabase.auth.signInWithPassword({ email: valeur, password });
    }
    return supabase.auth.signInWithPassword({ phone: valeur, password });
  }

  async function signUpWithEmail(email, password) {
    return supabase.auth.signUp({ email, password });
  }

  async function signInWithPhone(phone) {
    return supabase.auth.signInWithOtp({ phone });
  }

  async function verifyPhoneOtp(phone, token) {
    return supabase.auth.verifyOtp({ phone, token, type: "sms" });
  }

  async function signOut() {
    await supabase.auth.signOut();
    // Appareil partagé : rien de ce compte ne reste en mémoire locale
    // (rôles, fiche membre, statut de l'organisation, permissions).
    try {
      [localStorage, sessionStorage].forEach((stock) =>
        Object.keys(stock)
          .filter((k) => /^babamoo_(roles|membre|org_actif|permissions)_/.test(k))
          .forEach((k) => stock.removeItem(k)));
    } catch { /* stockage indisponible */ }
  }

  const hasRole = (role) => roles.includes(role);
  const isAdmin = roles.length > 0;

  return (
    <AuthContext.Provider
      value={{
        session, roles, loading, hasRole, isAdmin, isExploitant,
        signInWithEmail, signInWithIdentifiant, signUpWithEmail,
        signInWithPhone, verifyPhoneOtp, signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans un AuthProvider");
  return ctx;
}