import "dotenv/config";
import { defineConfig } from "prisma/config";

// Used only by the Prisma CLI (generate, migrate). The runtime client reads
// DATABASE_URL from prisma/schema.prisma. Migrations prefer a direct
// (non-pooled) connection because PgBouncer-style poolers break advisory locks.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || "",
  },
});
