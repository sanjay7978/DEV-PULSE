-- CreateTable
CREATE TABLE "MilestoneSet" (
    "username" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MilestoneSet_pkey" PRIMARY KEY ("username","repo","version")
);

-- CreateIndex
CREATE INDEX "MilestoneSet_expiresAt_idx" ON "MilestoneSet"("expiresAt");
