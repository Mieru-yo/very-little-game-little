/**
 * Flags de fonctionnalité, lus au build (variables `VITE_FLAG_*` du `.env` racine).
 * Un flag éteint garde l'écran tel qu'il est sur `main` : on bascule quand le back est prêt.
 */
function flag(name: string, defaultValue: boolean): boolean {
  const value = (import.meta.env as Record<string, string | undefined>)[name];
  return value === undefined || value === '' ? defaultValue : value === 'true';
}

/** Contre les maquettes, les nouveautés sont allumées par défaut : MSW suit déjà le contrat. */
const mock = import.meta.env.MODE === 'mock';

export const flags = {
  /**
   * Contrat v0.4 (#32, back #33) : durée de partie au bilan et au classement, mode `ASSISTED`
   * à la place de l'entraînement, historique « Mes parties » (`GET /sessions`).
   */
  durationAssisted: flag('VITE_FLAG_DURATION_ASSISTED', mock),
};

/**
 * Date à laquelle chaque flag doit avoir disparu du code : une fois la bascule faite, on supprime
 * le flag et la branche « éteint ». Passé cette date, le mode développement le rappelle en console.
 */
export const flagRemoveBy: Record<keyof typeof flags, string> = {
  durationAssisted: '2027-01-31',
};

if (import.meta.env.DEV) {
  for (const [name, date] of Object.entries(flagRemoveBy)) {
    if (Date.now() > Date.parse(date)) console.warn(`Flag « ${name} » à retirer depuis le ${date}.`);
  }
}
