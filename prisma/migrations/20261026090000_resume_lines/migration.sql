-- CreateTable
CREATE TABLE "ResumeLineSet" (
    "keyHash" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "lines" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "replaced" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResumeLineSet_pkey" PRIMARY KEY ("keyHash","version")
);

-- CreateIndex
CREATE INDEX "ResumeLineSet_expiresAt_idx" ON "ResumeLineSet"("expiresAt");
