-- pgvector for semantic retrieval (supported on Neon and the pgvector/pgvector Docker image).
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "ProfileChunk" (
    "username" TEXT NOT NULL,
    "chunkId" INTEGER NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL,
    "repo" TEXT,
    "kind" TEXT NOT NULL,
    "heading" TEXT,
    "text" TEXT NOT NULL,
    "embeddingModel" TEXT,
    "embedding" vector(768),

    CONSTRAINT "ProfileChunk_pkey" PRIMARY KEY ("username","chunkId")
);
