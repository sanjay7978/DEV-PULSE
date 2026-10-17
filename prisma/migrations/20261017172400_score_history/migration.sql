-- CreateTable
CREATE TABLE "ScoreSnapshot" (
    "username" TEXT NOT NULL,
    "analyzedAt" TIMESTAMP(3) NOT NULL,
    "scoringVersion" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "categories" JSONB NOT NULL,
    "technologies" TEXT[],
    "originalRepos" INTEGER NOT NULL,

    CONSTRAINT "ScoreSnapshot_pkey" PRIMARY KEY ("username","analyzedAt")
);

-- Backfill: one snapshot per cached analysis, so history starts with what's already stored.
INSERT INTO "ScoreSnapshot" ("username", "analyzedAt", "scoringVersion", "score", "categories", "technologies", "originalRepos")
SELECT
    a."username",
    ((a."result"->'meta'->>'analyzedAt')::timestamptz AT TIME ZONE 'UTC'),
    a."scoringVersion",
    ROUND((a."result"->>'score')::numeric)::int,
    COALESCE(
        (SELECT jsonb_object_agg(c->>'id', (c->>'score')::numeric) FROM jsonb_array_elements(a."result"->'scoring'->'categories') AS c),
        '{}'::jsonb
    ),
    ARRAY(
        SELECT t->>'name' FROM jsonb_array_elements(a."result"->'technologies') AS t
        WHERE t->>'strength' = 'strong' AND t->>'category' <> 'language'
        ORDER BY 1
    ),
    COALESCE((a."result"->'repoStats'->>'original')::int, 0)
FROM "Analysis" AS a
WHERE a."result"->'meta'->>'analyzedAt' IS NOT NULL
ON CONFLICT DO NOTHING;
