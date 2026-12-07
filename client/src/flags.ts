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
