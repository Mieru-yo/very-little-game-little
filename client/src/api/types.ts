/**
 * Types de l'API, générés par `npm run generate:api` depuis :
 * - `contracts/openapi.yaml` : le contrat de l'équipe (notre API) → `schema.d.ts` ;
 * - `contracts/integration-v1.yaml` : le contrat du hub Full-Stack Quest → `hub-schema.d.ts`.
 * Ne pas modifier les `.d.ts` à la main : changer le contrat, puis régénérer.
 */
import type { components } from './schema';

type Schemas = components['schemas'];

export type ApiError = Schemas['ApiError'];
export type ApiErrorCode = ApiError['error']['code'];
export type PublicUser = Schemas['PublicUser'];
export type AuthResponse = Schemas['AuthResponse'];
export type LoginRequest = Schemas['LoginRequest'];
export type RegisterRequest = Schemas['RegisterRequest'];

export type GameMode = Schemas['GameMode'];
export type QuestionKind = Schemas['QuestionKind'];
export type BonusType = Schemas['BonusType'];
export type ShotOutcome = Schemas['ShotOutcome'];

export type Theme = Schemas['Theme'];
export type PublicAnswer = Schemas['PublicAnswer'];
export type PublicQuestion = Schemas['PublicQuestion'];
export type SessionState = Schemas['SessionState'];
export type CreateSessionRequest = Schemas['CreateSessionRequest'];
export type CreateSessionResponse = Schemas['CreateSessionResponse'];
export type SessionDetail = Schemas['SessionDetail'];
export type QuestionReveal = Schemas['QuestionReveal'];
export type BonusDrop = Schemas['BonusDrop'];
export type ShotRequest = Schemas['ShotRequest'];
export type ShotResponse = Schemas['ShotResponse'];
export type EndSessionResponse = Schemas['EndSessionResponse'];
export type SessionSummary = Schemas['SessionSummary'];
export type DurationMs = Schemas['DurationMs'];
export type SessionHistoryItem = Schemas['SessionHistoryItem'];

export type PageMeta = Schemas['PageMeta'];
export type LeaderboardEntry = Schemas['LeaderboardEntry'];
export type QuestionStat = Schemas['QuestionStat'];
export type ThemePage = Schemas['ThemePage'];
export type LeaderboardPage = Schemas['LeaderboardPage'];
export type QuestionStatPage = Schemas['QuestionStatPage'];
export type SessionHistoryPage = Schemas['SessionHistoryPage'];

export type AdminAnswerInput = Schemas['AdminAnswerInput'];
export type AdminQuestionInput = Schemas['AdminQuestionInput'];
export type AdminQuestion = Schemas['AdminQuestion'];
export type AdminQuestionPage = Schemas['AdminQuestionPage'];

/** Relais du hub Full-Stack Quest par notre back (`Player` et `ScoreResponse` viennent de `integration-v1.yaml`). */
export type HubPlayer = Schemas['HubPlayer'];
export type HubLinkRequest = Schemas['HubLinkRequest'];
export type HubLink = Schemas['HubLink'];
export type HubScoreStatus = Schemas['HubScoreStatus'];
export type HubScoreResult = Schemas['HubScoreResult'];
export type HubScore = Schemas['HubScore'];
