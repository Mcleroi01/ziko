const NBSP = ' ';

/**
 * 35000 -> « 35 000 FC ».
 * Écrit à la main plutôt qu'avec Intl.NumberFormat : le séparateur produit par Intl
 * varie selon le moteur JS et l'appareil (espace fine, espace normale...).
 * Espaces insécables : le montant ne se coupe jamais en fin de ligne.
 */
export function formatFC(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const digits = Math.abs(Math.trunc(amount)).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}${NBSP}FC`;
}

export function formatStock(stock: number): string {
  if (stock === 0) return 'Rupture de stock';
  return stock === 1 ? '1 en stock' : `${stock} en stock`;
}
