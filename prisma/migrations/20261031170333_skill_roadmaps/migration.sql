-- CreateTable
CREATE TABLE "SkillRoadmap" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "requirements" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillRoadmap_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SkillRoadmap_userId_createdAt_idx" ON "SkillRoadmap"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "SkillRoadmap" ADD CONSTRAINT "SkillRoadmap_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
