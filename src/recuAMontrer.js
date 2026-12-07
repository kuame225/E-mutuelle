/**
 * Reçu à mettre en avant à l'ouverture de « Mes reçus ».
 *
 * Posé par la carte « Cotisation reçue » du tableau de bord ou par la
 * notification « Votre reçu est disponible » (?ouvrir=recus_membre&p=…),
 * puis lu une seule fois par MesRecus, qui fait défiler jusqu'au reçu de
 * ce paiement et le met en surbrillance.
 */
const CLE = "babamoo_recu_a_montrer";

export function demanderAffichageRecu(paiementId) {
  try {
    if (paiementId) sessionStorage.setItem(CLE, String(paiementId));
  } catch { /* stockage indisponible : la page s'ouvre simplement */ }
}

export function prendreRecuAMontrer() {
  try {
    const id = sessionStorage.getItem(CLE);
    sessionStorage.removeItem(CLE);
    return id || null;
  } catch {
    return null;
  }
}