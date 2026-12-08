import {
  BOSS_QUESTION_COUNT,
  HIT_CORRECT_PENALTY,
  STANDARD_QUESTIONS_PER_ZONE,
  STARTING_HP,
  TIMEOUT_PENALTY,
} from '@fps/shared';
import type { GameMode, Theme } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { flags } from '../flags';
import { HubBadge } from '../hub/HubBadge';

interface Props {
  themes: Theme[];
  starting: boolean;
  error: string | null;
  onStart: (mode: GameMode) => void;
  onLeaderboard: () => void;
  onHistory: () => void;
  onAdmin: () => void;
}

export function MenuScreen({ themes, starting, error, onStart, onLeaderboard, onHistory, onAdmin }: Props) {
  // Flag éteint : l'entraînement comme sur main. Allumé : le contrat v0.4 propose NORMAL ou ASSISTED.
  const assisted = flags.durationAssisted;
  const { user, logout } = useAuth();
  return (
    <main className="panel">
      <header className="panel__header">
        <div>
          <h1 className="title">Pan ! Mauvaise réponse</h1>
          <p className="tagline">Salut {user?.pseudo} ! Élimine les mauvaises réponses, épargne la bonne.</p>
        </div>
        <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
          Se déconnecter
        </button>
      </header>

      <HubBadge />
      <div className="menu-actions">
        <button
          type="button"
          className="btn btn--primary btn--big"
          disabled={starting}
          onClick={() => onStart('NORMAL')}
        >
          Jouer
        </button>
        {assisted ? (
          <button type="button" className="btn btn--big" disabled={starting} onClick={() => onStart('ASSISTED')}>
            Mode assisté
          </button>
        ) : (
          <button type="button" className="btn btn--big" disabled={starting} onClick={() => onStart('TRAINING')}>
            Entraînement
          </button>
        )}
        <button type="button" className="btn" onClick={onLeaderboard}>
          Classement
        </button>
        {assisted && (
          <button type="button" className="btn" onClick={onHistory}>
            Mes parties
          </button>
        )}
        {user?.role === 'ADMIN' && (
          <button type="button" className="btn" onClick={onAdmin}>
            Back-office
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <section className="rules-grid">
        <div>
          <h2>Règles</h2>
          <ul>
            <li>{STARTING_HP} PV au départ.</li>
            <li>Chaque cible porte une réponse : abats toutes les mauvaises avant la fin du chrono.</li>
            <li>
              Tirer sur la bonne réponse : −{HIT_CORRECT_PENALTY} PV. Chrono écoulé : −{TIMEOUT_PENALTY} PV.
            </li>
            <li>Les réussites enchaînées montent le combo, jusqu’à ×4. Plus tu es rapide, plus tu marques.</li>
            <li>Des bonus tombent parfois : ralenti, réponse retirée, soin.</li>
            {assisted ? (
              <>
                <li>À score égal, la partie la plus rapide passe devant au classement.</li>
                <li>
                  Mode assisté, pour débuter : pas de chrono, aucun PV perdu, une mauvaise réponse déjà retirée à chaque
                  question. Hors classement.
                </li>
              </>
            ) : (
              <li>L’entraînement ne coûte aucun PV et ne compte pas au classement.</li>
            )}
          </ul>
        </div>
        <div>
          <h2>Parcours</h2>
          <ol>
            {themes.map((t) => (
              <li key={t.id}>
                <strong>{t.name}</strong> — {STANDARD_QUESTIONS_PER_ZONE} questions
              </li>
            ))}
            <li>
              <strong>Boss final</strong> — {BOSS_QUESTION_COUNT} questions mélangées
            </li>
          </ol>
        </div>
      </section>
    </main>
  );
}
