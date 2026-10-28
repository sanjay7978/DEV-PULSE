-- CreateTable
CREATE TABLE "ProofSet" (
    "username" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "claim" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "commit" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "explanation" TEXT,
    "explanationSource" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProofSet_pkey" PRIMARY KEY ("username","repo","claim","version")
);

-- CreateIndex
CREATE INDEX "ProofSet_expiresAt_idx" ON "ProofSet"("expiresAt");
