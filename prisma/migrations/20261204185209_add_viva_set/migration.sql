-- CreateTable
CREATE TABLE "VivaSet" (
    "username" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL,
    "commitByRepo" JSONB NOT NULL,
    "questions" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VivaSet_pkey" PRIMARY KEY ("username","version")
);

-- CreateIndex
CREATE INDEX "VivaSet_expiresAt_idx" ON "VivaSet"("expiresAt");
