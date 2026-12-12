import React from "react";
import { useState } from "react";

/**
 * Section repliable dont l'état est mémorisé sur cet appareil
 * (Comptabilité : journal, frais de service Babamoo, registre des reçus).
 */
export function useRepli(cle, replieParDefaut = false) {
  const id = "repli_" + cle;
  const [replie, setReplie] = useState(() => {
    try {
      const v = localStorage.getItem(id);
      return v === null ? replieParDefaut : v === "1";
    } catch {
      return replieParDefaut;
    }
  });
  function basculer() {
    setReplie((r) => {
      try { localStorage.setItem(id, r ? "0" : "1"); } catch { /* sans incidence */ }
      return !r;
    });
  }
  return [replie, basculer];
}

export const PAR_TRANCHE = 10;

// Pied de liste : « 10 sur 48 », puis afficher 10 de plus, tout, ou revenir
// aux 10 premières. Classes cp-plus de ComptabilitePage.
export function PlusDeLignes({ affichees, total, onPlus, onTout, onMoins }) {
  if (total <= PAR_TRANCHE) return null;
  const reste = total - affichees;
  return (
    <div className="cp-plus">
      <span>{affichees} sur {total}</span>
      <span className="cp-plus-actions">
        {reste > 0 && <button onClick={onPlus}>Afficher {Math.min(PAR_TRANCHE, reste)} de plus</button>}
        {reste > PAR_TRANCHE && <button onClick={onTout}>Tout afficher</button>}
        {reste <= 0 && <button onClick={onMoins}>N'afficher que les 10 premières</button>}
      </span>
    </div>
  );
}