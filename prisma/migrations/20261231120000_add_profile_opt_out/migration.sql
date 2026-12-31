-- CreateTable
CREATE TABLE "ProfileOptOut" (
    "username" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfileOptOut_pkey" PRIMARY KEY ("username")
);
