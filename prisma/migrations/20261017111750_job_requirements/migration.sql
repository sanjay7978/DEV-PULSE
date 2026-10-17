-- CreateTable
CREATE TABLE "JobRequirementSet" (
    "descriptionHash" TEXT NOT NULL,
    "extractorVersion" TEXT NOT NULL,
    "requirements" JSONB NOT NULL,
    "source" TEXT NOT NULL,
    "droppedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobRequirementSet_pkey" PRIMARY KEY ("descriptionHash","extractorVersion")
);
