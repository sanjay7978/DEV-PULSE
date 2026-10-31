-- CreateTable
CREATE TABLE "XraySet" (
    "username" TEXT NOT NULL,
    "repo" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "commit" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "descriptions" JSONB,
    "descriptionsSource" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XraySet_pkey" PRIMARY KEY ("username","repo","version")
);

-- CreateIndex
CREATE INDEX "XraySet_expiresAt_idx" ON "XraySet"("expiresAt");
