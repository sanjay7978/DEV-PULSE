import type { ResumeClaims } from "@/lib/schemas";

/**
 * The example job description and resume the sample report's tools start with.
 * Both are made up. They mix things the sample profile's code shows with
 * things it doesn't, so the result has something of each.
 */

export const SAMPLE_JOB = `Full-stack engineer

Requirements:
- TypeScript and React
- Node.js and REST APIs
- PostgreSQL
- Automated testing and CI/CD
- Kubernetes
- 2+ years of professional experience

Nice to have:
- Experience with LLM APIs
- Docker
- GraphQL`;

export const SAMPLE_RESUME = `EXAMPLE RESUME
Full-stack developer

SKILLS
TypeScript, React, Next.js, Node.js, PostgreSQL, Python, Docker, Kubernetes, GraphQL

PROJECTS
DevPulse (2026) - developer reports built with Next.js, React and Prisma, tested with Vitest.
Kernel Log Analyzer (2026) - root-cause analysis of Linux kernel logs, with pytest tests.
Bakery AI Agent (2026) - ordering assistant built with Express, Gemini and MongoDB.
Chat App (2025) - real-time chat built with Socket.io and Redis.

EXPERIENCE
Software Engineering Intern, Example Labs, 2025
B.E. Computer Science, 2022 - 2026`;

const project = (name: string, summary: string, technologies: string[], year: number) => ({ name, summary, technologies, year, endYear: null });

/** What the resume above claims, listed by hand. Signed in, AI does this for any resume. */
export const SAMPLE_CLAIMS: ResumeClaims = {
  skills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "Python", "Docker", "Kubernetes", "GraphQL"],
  projects: [
    project("DevPulse", "developer reports built with Next.js, React and Prisma, tested with Vitest", ["Next.js", "React", "Prisma", "Vitest"], 2026),
    project("Kernel Log Analyzer", "root-cause analysis of Linux kernel logs, with pytest tests", ["pytest"], 2026),
    project("Bakery AI Agent", "ordering assistant built with Express, Gemini and MongoDB", ["Express", "Gemini", "MongoDB"], 2026),
    project("Chat App", "real-time chat built with Socket.io and Redis", ["Socket.io", "Redis"], 2025),
  ],
  experience: [
    { title: "Software Engineering Intern", organization: "Example Labs", kind: "internship", startYear: 2025, endYear: null },
    { title: "B.E. Computer Science", organization: null, kind: "education", startYear: 2022, endYear: 2026 },
  ],
};
