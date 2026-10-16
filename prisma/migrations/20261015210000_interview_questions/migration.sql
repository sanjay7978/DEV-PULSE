-- CreateTable
CREATE TABLE "InterviewQuestionSet" (
    "username" TEXT NOT NULL,
    "scoringVersion" TEXT NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL,
    "questions" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterviewQuestionSet_pkey" PRIMARY KEY ("username","scoringVersion")
);

