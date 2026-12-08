import { sessionDurationMs, type LeaderboardEntry, type Page, type QuestionStatDTO } from '@fps/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { paginate } from '../lib/page.js';

/**
 * Meilleure partie NORMAL terminée (gagnée ou perdue) de chaque joueur.
 * Tri : score décroissant, puis durée croissante, puis fin de partie la plus ancienne.
 * `rank` est le rang global, calculé avant la pagination.
 */
export async function leaderboard(limit: number, offset: number): Promise<Page<LeaderboardEntry>> {
  const rows = await prisma.$queryRaw<{ pseudo: string; score: number; startedAt: Date; endedAt: Date }[]>`
    SELECT DISTINCT ON (s."userId") u.pseudo, s.score, s."startedAt", s."endedAt"
    FROM "GameSession" s
    JOIN "User" u ON u.id = s."userId"
    WHERE s.mode = 'NORMAL' AND s.status IN ('WON', 'LOST') AND s."endedAt" IS NOT NULL
    ORDER BY s."userId", s.score DESC, s."endedAt" - s."startedAt" ASC, s."endedAt" ASC
  `;
  const ranked = rows
    .map((r) => ({ ...r, durationMs: sessionDurationMs(r.startedAt, r.endedAt)! }))
    .sort((a, b) => b.score - a.score || a.durationMs - b.durationMs || a.endedAt.getTime() - b.endedAt.getTime())
    .map((r, i) => ({
      rank: i + 1,
      pseudo: r.pseudo,
      score: r.score,
      durationMs: r.durationMs,
      endedAt: r.endedAt.toISOString(),
    }));
  return paginate(ranked, limit, offset);
}

/**
 * Taux de réussite et temps moyen par question, sur les questions closes (réussies ou ratées).
 * Les parties assistées sont exclues : sans chrono et avec une réponse retirée d'office, elles
 * fausseraient le temps moyen et le taux de réussite.
 */
export async function questionStats(): Promise<QuestionStatDTO[]> {
  const rows = await prisma.$queryRaw<
    {
      questionId: string;
      statement: string;
      themeSlug: string;
      kind: 'STANDARD' | 'BOSS';
      isActive: boolean;
      attempts: bigint;
      cleared: bigint;
      avgMs: Prisma.Decimal | number | null;
    }[]
  >`
    SELECT q.id AS "questionId", q.statement, t.slug AS "themeSlug", q.kind, q."isActive",
           COUNT(sq.id) AS attempts,
           COUNT(sq.id) FILTER (WHERE sq.status = 'CLEARED') AS cleared,
           AVG(EXTRACT(EPOCH FROM (sq."resolvedAt" - sq."startedAt")) * 1000) AS "avgMs"
    FROM "Question" q
    JOIN "Theme" t ON t.id = q."themeId"
    LEFT JOIN ("SessionQuestion" sq JOIN "GameSession" gs ON gs.id = sq."sessionId" AND gs.mode <> 'ASSISTED')
      ON sq."questionId" = q.id AND sq.status IN ('CLEARED', 'FAILED') AND sq."resolvedAt" IS NOT NULL
    GROUP BY q.id, t.slug, t."order"
    ORDER BY t."order", q.kind, q."createdAt"
  `;
  return rows.map((r) => {
    const attempts = Number(r.attempts);
    return {
      questionId: r.questionId,
      statement: r.statement,
      themeSlug: r.themeSlug,
      kind: r.kind,
      isActive: r.isActive,
      attempts,
      successRate: attempts > 0 ? Number(r.cleared) / attempts : null,
      averageElapsedMs: r.avgMs === null ? null : Math.round(Number(r.avgMs)),
    };
  });
}
