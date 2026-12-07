import { useEffect, useState } from 'react';
import type { GameMode, SessionHistoryPage, SessionState } from '../api/types';
import { gameApi } from '../api/endpoints';
import { formatDuration } from './format';

const PAGE_SIZE = 20;

const MODES: Record<GameMode, string> = {
  NORMAL: 'Normal',
  ASSISTED: 'Assisté',
  TRAINING: 'Entraînement',
};

const STATUSES: Record<SessionState['status'], string> = {
  WON: 'Victoire',
  LOST: 'Perdue',
  ABANDONED: 'Abandonnée',
  IN_PROGRESS: 'En cours',
};

/** « Mes parties » : historique du joueur (`GET /sessions`, contrat v0.4), page par page. */
export function HistoryScreen({ onBack }: { onBack: () => void }) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<SessionHistoryPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    gameApi.history(PAGE_SIZE, offset).then(setPage, (e: Error) => setError(`Historique indisponible : ${e.message}`));
  }, [offset]);

  const last = page ? Math.min(page.offset + page.items.length, page.total) : 0;

  return (
    <main className="panel panel--narrow">
      <header className="panel__header">
        <h1 className="title">Mes parties</h1>
        <button type="button" className="btn btn--ghost" onClick={onBack}>
          Retour
        </button>
      </header>
      <p className="muted">
        De la plus récente à la plus ancienne. Seules les parties normales terminées sont classées.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!page && !error && <p>Chargement…</p>}
      {page && page.total === 0 && <p>Tu n’as encore joué aucune partie. Lance-toi depuis le menu !</p>}
      {page && page.items.length > 0 && (
        <>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Mode</th>
                <th>Résultat</th>
                <th className="num">Score</th>
                <th className="num">Durée</th>
                <th>Classement</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((s) => (
                <tr key={s.id}>
                  <td>{new Date(s.startedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td>{MODES[s.mode]}</td>
                  <td>{STATUSES[s.status]}</td>
                  <td className="num">{s.score}</td>
                  <td className="num">{formatDuration(s.durationMs)}</td>
                  <td>{s.ranked ? 'Classée' : 'Hors classement'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {page.total > PAGE_SIZE && (
            <div className="menu-actions">
              <button
                type="button"
                className="btn btn--ghost"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Plus récentes
              </button>
              <span className="muted">
                {page.offset + 1}–{last} sur {page.total}
              </span>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={last >= page.total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Plus anciennes
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
