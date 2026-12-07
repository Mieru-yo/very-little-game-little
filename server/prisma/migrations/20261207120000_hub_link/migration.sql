-- CreateEnum
CREATE TYPE "HubScoreStatus" AS ENUM ('SENT', 'NOT_LINKED', 'NOT_RANKED', 'FAILED');

-- AlterTable
ALTER TABLE "GameSession" ADD COLUMN     "hubAccepted" BOOLEAN,
ADD COLUMN     "hubStatus" "HubScoreStatus",
ADD COLUMN     "hubXpGained" INTEGER;

-- CreateTable
CREATE TABLE "HubLink" (
    "userId" TEXT NOT NULL,
    "playerId" VARCHAR(64) NOT NULL,
    "pseudo" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubLink_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "HubLink" ADD CONSTRAINT "HubLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

