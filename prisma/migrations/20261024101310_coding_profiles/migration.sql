-- AlterTable
ALTER TABLE "Candidate" ADD COLUMN     "codeforcesHandle" TEXT,
ADD COLUMN     "codeforcesKey" TEXT,
ADD COLUMN     "leetcodeKey" TEXT,
ADD COLUMN     "leetcodeUsername" TEXT;

-- CreateTable
CREATE TABLE "CodingProfile" (
    "platform" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "version" INTEGER NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodingProfile_pkey" PRIMARY KEY ("platform","handle")
);
