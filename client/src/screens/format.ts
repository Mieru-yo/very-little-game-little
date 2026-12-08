/** Durée lisible : « 12 min 05 s », « 45 s » ; `—` si inconnue (partie en cours, ancien back). */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  const total = Math.round(ms / 1000);
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return min === 0 ? `${sec} s` : `${min} min ${String(sec).padStart(2, '0')} s`;
}
