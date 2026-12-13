ALTER TABLE "VivaSet"
  ADD COLUMN "id" TEXT,
  ADD COLUMN "partial" BOOLEAN NOT NULL DEFAULT false;

UPDATE "VivaSet" SET "id" = gen_random_uuid()::text;

ALTER TABLE "VivaSet"
  ALTER COLUMN "id" SET NOT NULL,
  DROP CONSTRAINT "VivaSet_pkey",
  ADD CONSTRAINT "VivaSet_pkey" PRIMARY KEY ("id");

CREATE INDEX "VivaSet_username_version_analyzedAt_createdAt_idx"
  ON "VivaSet"("username", "version", "analyzedAt", "createdAt");
