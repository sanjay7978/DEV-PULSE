-- CreateTable
CREATE TABLE "Analysis" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "scoringVersion" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Analysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Analysis_expiresAt_idx" ON "Analysis"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Analysis_username_scoringVersion_key" ON "Analysis"("username", "scoringVersion");

