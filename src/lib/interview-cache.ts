import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { SCORING_VERSION } from "@/engine";
import { prisma } from "@/lib/prisma";
import { type InterviewQuestionSet, interviewQuestionSchema } from "@/lib/schemas";

/** Stored questions for a report, or null if missing or generated from an older analysis. */
export async function getInterviewQuestions(username: string, analyzedAt: string): Promise<InterviewQuestionSet | null> {
  const row = await prisma.interviewQuestionSet.findUnique({
    where: { username_scoringVersion: { username: username.toLowerCase(), scoringVersion: SCORING_VERSION } },
  });
  if (!row || row.analyzedAt.toISOString() !== new Date(analyzedAt).toISOString()) return null;
  const questions = z.array(interviewQuestionSchema).safeParse(row.questions);
  if (!questions.success) return null;
  const source = row.source === "gemini" || row.source === "openrouter" ? row.source : "rules";
  return { questions: questions.data, source, generatedAt: row.createdAt.toISOString(), analyzedAt: row.analyzedAt.toISOString() };
}

export async function storeInterviewQuestions(username: string, set: InterviewQuestionSet): Promise<void> {
  const key = { username: username.toLowerCase(), scoringVersion: SCORING_VERSION };
  const data = {
    analyzedAt: new Date(set.analyzedAt),
    questions: set.questions as unknown as Prisma.InputJsonValue,
    source: set.source,
    createdAt: new Date(set.generatedAt),
  };
  await prisma.interviewQuestionSet.upsert({
    where: { username_scoringVersion: key },
    update: data,
    create: { ...key, ...data },
  });
}
