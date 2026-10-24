-- CreateTable
CREATE TABLE "ResumeClaimSet" (
    "textHash" TEXT NOT NULL,
    "extractorVersion" TEXT NOT NULL,
    "claims" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "droppedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResumeClaimSet_pkey" PRIMARY KEY ("textHash","extractorVersion")
);

-- CreateIndex
CREATE INDEX "ResumeClaimSet_expiresAt_idx" ON "ResumeClaimSet"("expiresAt");

