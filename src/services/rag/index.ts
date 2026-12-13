import { AppError } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import type { AnalysisResult } from "@/lib/schemas";
import { configuredEmbedder, type Embedder, toVectorLiteral } from "@/services/ai/embeddings";
import { fetchReadmes } from "@/services/github/profile";
import { buildChunks, type Chunk, chunkSearchText, readmeRepos, reciprocalRankFusion } from "./chunks";

/**
 * The "Ask this profile" index: built lazily on the first question, reused
 * until the report changes. Retrieval is hybrid: pgvector cosine similarity
 * and Postgres full-text search, fused with reciprocal-rank fusion. There is
 * no ANN index on purpose: each profile has <100 chunks, so an exact scan
 * filtered by username is both faster and exact.
 */

export interface StoredChunk extends Chunk {
  chunkId: number;
}

export interface IndexStatus {
  rebuilt: boolean;
  chunks: number;
  readmeChunks: number;
  embedded: boolean;
}

const CANDIDATES_PER_RETRIEVER = 20;

export async function ensureProfileIndex(
  report: AnalysisResult,
  { embedder = configuredEmbedder(), readmes: loadReadmes = fetchReadmes }: { embedder?: Embedder | null; readmes?: typeof fetchReadmes } = {},
): Promise<IndexStatus> {
  const username = report.profile.username.toLowerCase();
  const analyzedAt = new Date(report.meta.analyzedAt);

  const readExisting = async (db: Pick<Prisma.TransactionClient, "profileChunk">): Promise<IndexStatus | null> => {
    const existing = await db.profileChunk.findFirst({ where: { username }, select: { analyzedAt: true, embeddingModel: true } });
    if (existing && existing.analyzedAt > analyzedAt) {
      throw new AppError("This report changed. Reopen it and try again.", 409, "REPORT_CHANGED");
    }
    const sameReport = existing?.analyzedAt.getTime() === analyzedAt.getTime();
    // Rebuild when the report changed or the embedding model changed. An index built without
    // embeddings (no key, or embedding failed) is kept until the report changes, so a failing
    // embeddings API can't trigger a rebuild on every question.
    const modelChanged = Boolean(embedder && existing?.embeddingModel && existing.embeddingModel !== embedder.model);
    if (existing && sameReport && !modelChanged) {
      const [chunks, readmeChunks] = await Promise.all([
        db.profileChunk.count({ where: { username } }),
        db.profileChunk.count({ where: { username, kind: "readme" } }),
      ]);
      return { rebuilt: false, chunks, readmeChunks, embedded: existing.embeddingModel !== null };
    }
    return null;
  };

  const cached = await readExisting(prisma);
  if (cached) return cached;

  return prisma.$transaction(async (tx) => {
    const [lock] = await tx.$queryRaw<Array<{ acquired: boolean }>>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${`profile-index:${username}`}, 0)) AS acquired
    `;
    if (!lock?.acquired) {
      throw new AppError("This profile is already being indexed. Try again in a few seconds.", 503, "SERVICE_UNAVAILABLE", 3);
    }
    const builtWhileWaiting = await readExisting(tx);
    if (builtWhileWaiting) return builtWhileWaiting;

    let readmes = new Map<string, string>();
    try {
      readmes = await loadReadmes(report.profile.username, readmeRepos(report), { signal: AbortSignal.timeout(12_000) });
    } catch (error) {
      // The facts alone still answer most questions; don't fail the chat over READMEs.
      logger.warn("profile_index_readmes_failed", { username, error });
    }
    const chunks = buildChunks(report, readmes);

    let vectors: number[][] | null = null;
    if (embedder) {
      try {
        vectors = await embedder.embed(chunks.map(chunkSearchText), "RETRIEVAL_DOCUMENT", AbortSignal.timeout(10_000));
      } catch (error) {
        logger.warn("profile_index_embeddings_failed", { username, error });
      }
    }

    await tx.profileChunk.deleteMany({ where: { username } });
    await tx.profileChunk.createMany({
      data: chunks.map((chunk, index) => ({
        username,
        chunkId: index + 1,
        analyzedAt,
        repo: chunk.repo,
        kind: chunk.kind,
        heading: chunk.heading,
        text: chunk.text,
        embeddingModel: vectors ? embedder!.model : null,
      })),
    });
    if (vectors) {
      // Prisma can't write vector columns; one UPDATE … FROM (VALUES …) sets them all.
      const rows = vectors.map((vector, index) => Prisma.sql`(${index + 1}, ${toVectorLiteral(vector)}::vector)`);
      await tx.$executeRaw`
        UPDATE "ProfileChunk" AS c SET "embedding" = v.embedding
        FROM (VALUES ${Prisma.join(rows)}) AS v("chunkId", embedding)
        WHERE c."username" = ${username} AND c."chunkId" = v."chunkId"`;
    }
    return { rebuilt: true, chunks: chunks.length, readmeChunks: chunks.filter((chunk) => chunk.kind === "readme").length, embedded: vectors !== null };
  }, { timeout: 35_000 });
}

export interface RetrievalResult {
  chunks: StoredChunk[];
  usedVectors: boolean;
  /** Candidates found by each retriever, for logging. */
  candidates: { fullText: number; vector: number };
}

/** Full-text query with OR semantics over the question's stemmed terms (AND would miss most chunks). */
async function fullTextCandidates(username: string, question: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ chunkId: number }[]>`
    WITH q AS (
      SELECT to_tsquery('simple', COALESCE(NULLIF(array_to_string(ARRAY(
        SELECT quote_literal(lexeme) FROM unnest(tsvector_to_array(to_tsvector('english', ${question}))) AS lexeme
      ), ' | '), ''), quote_literal('-'))) AS query
    )
    SELECT c."chunkId"
    FROM "ProfileChunk" AS c, q
    WHERE c."username" = ${username}
      AND to_tsvector('english', COALESCE(c."repo", '') || ' ' || COALESCE(c."heading", '') || ' ' || c."text") @@ q.query
    ORDER BY ts_rank_cd(to_tsvector('english', COALESCE(c."repo", '') || ' ' || COALESCE(c."heading", '') || ' ' || c."text"), q.query) DESC, c."chunkId"
    LIMIT ${CANDIDATES_PER_RETRIEVER}`;
  return rows.map((row) => row.chunkId);
}

async function vectorCandidates(username: string, vector: number[]): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ chunkId: number }[]>`
    SELECT "chunkId" FROM "ProfileChunk"
    WHERE "username" = ${username} AND "embedding" IS NOT NULL
    ORDER BY "embedding" <=> ${toVectorLiteral(vector)}::vector, "chunkId"
    LIMIT ${CANDIDATES_PER_RETRIEVER}`;
  return rows.map((row) => row.chunkId);
}

export async function retrieve(
  username: string,
  question: string,
  { limit = 6, embedder = configuredEmbedder(), embedded = true }: { limit?: number; embedder?: Embedder | null; embedded?: boolean } = {},
): Promise<RetrievalResult> {
  const user = username.toLowerCase();
  let queryVector: number[] | null = null;
  if (embedder && embedded) {
    try {
      [queryVector] = await embedder.embed([question], "RETRIEVAL_QUERY");
    } catch (error) {
      logger.warn("profile_query_embedding_failed", { username: user, error });
    }
  }

  const [fullText, vector] = await Promise.all([fullTextCandidates(user, question), queryVector ? vectorCandidates(user, queryVector) : Promise.resolve([])]);
  const ids = reciprocalRankFusion([vector, fullText]).slice(0, limit).map((item) => item.id);
  const candidates = { fullText: fullText.length, vector: vector.length };
  if (ids.length === 0) return { chunks: [], usedVectors: queryVector !== null, candidates };

  const rows = await prisma.profileChunk.findMany({ where: { username: user, chunkId: { in: ids } } });
  const byId = new Map(rows.map((row) => [row.chunkId, row]));
  const chunks = ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ chunkId: row.chunkId, kind: row.kind === "readme" ? ("readme" as const) : ("fact" as const), repo: row.repo, heading: row.heading, text: row.text }] : [];
  });

  return { chunks, usedVectors: queryVector !== null, candidates };
}
