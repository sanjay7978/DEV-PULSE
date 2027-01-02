import { describe, expect, it } from "vitest";
import demoMilestones from "@/demo/demo-milestones.json";
import { cleanMessage, type CommitPatch, isBlockedPath, mayHoldSecret, parsePatch, pickMoment } from "@/lib/commit-moment";
import { commitMomentSchema, milestonesSchema } from "@/lib/milestones";

const added = (filename: string, text: string): CommitPatch => ({ filename, status: "added", patch: `@@ -0,0 +1,${text.split("\n").length} @@\n${text.split("\n").map((line) => `+${line}`).join("\n")}` });
const TEST = 'import { add } from "./add";\n\ndescribe("add", () => {\n  it("adds", () => {\n    expect(add(1, 2)).toBe(3);\n  });\n});';
const WORKFLOW = "name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test";
const snippet = (keys: string[], ...files: CommitPatch[]) => pickMoment(keys, "add things", files).snippet;
// Built here so no key-shaped text sits in the repo.
const AWS = `AKIA${"ABCDEFGH".repeat(2)}`;

describe("parsePatch", () => {
  it("numbers the lines as they are after the commit, and drops removed ones", () => {
    expect(parsePatch("@@ -10,3 +10,3 @@ scripts\n a\n-b\n+c\n d\n\\ No newline at end of file\n@@ -40 +40,2 @@\n x\n+y")).toEqual([
      { n: 10, text: "a", added: false }, { n: 11, text: "c", added: true }, { n: 12, text: "d", added: false },
      { n: 40, text: "x", added: false }, { n: 41, text: "y", added: true },
    ]);
  });
});

describe("pickMoment", () => {
  it("shows the dependency lines, not a script or a README that says the name", () => {
    const pkg = '{\n  "scripts": {\n    "vitest": "vitest run"\n  },\n  "dependencies": {\n    "next": "^15.0.0",\n    "react": "^19.0.0"\n  },\n  "devDependencies": {\n    "vitest": "^3.0.0"\n  }\n}';
    const files = [added("README.md", "react\nvitest\nnext"), added("package.json", pkg)];
    expect(snippet(["tech:Vitest"], ...files)!.lines.filter((line) => line.hit)).toEqual([{ n: 10, text: '    "vitest": "^3.0.0"', hit: true }]);
    const both = snippet(["tech:Next.js", "tech:React"], ...files)!;
    expect(both.path).toBe("package.json");
    expect(both.lines.filter((line) => line.hit).map((line) => line.n)).toEqual([6, 7]);
  });

  it("never credits a line the commit didn't add", () => {
    expect(snippet(["tech:React"], { filename: "package.json", status: "modified", patch: '@@ -5,3 +5,4 @@\n   "dependencies": {\n     "react": "^19.0.0",\n+    "zod": "^4.0.0",\n     "pg": "^8.0.0"' })).toBeNull();
  });

  it("shows a config file, a Python package, a test case and a workflow step", () => {
    expect(snippet(["tech:Docker"], added("Dockerfile", "# build\nFROM node:22\nWORKDIR /app\nCOPY . .\nRUN npm ci"))!.lines[0]).toEqual({ n: 2, text: "FROM node:22", hit: true });
    expect(snippet(["tech:pytest"], added("requirements.txt", "flask==3.0\npytest>=8.0\n# pytest notes\nrequests"))!.lines.filter((line) => line.hit).map((line) => line.text)).toEqual(["pytest>=8.0"]);
    expect(snippet(["tests"], added("src/helper.ts", TEST), added("src/add.test.ts", TEST))).toMatchObject({ path: "src/add.test.ts", lines: [{ n: 4, hit: true }, { n: 5 }, { n: 6 }, { n: 7 }] });
    expect(snippet(["ci"], added(".github/workflows/ci.yml", WORKFLOW))!.lines.at(-1)).toEqual({ n: 9, text: "      - run: npm test", hit: true });
  });

  it("always gives 3 to 8 lines, or none", () => {
    expect(snippet(["tests"], added("a.test.ts", 'it("a", () => {\n});'))).toBeNull();
    expect(snippet(["tests"], added("a.test.ts", `it("a", () => {\n${"  step();\n".repeat(40)}});`))!.lines).toHaveLength(8);
  });

  it("leaves out secrets, and moves on to lines without one", () => {
    const withKey = `it("signs in", () => {\n  const password = "hunter2hunter2";\n  login(password);\n});\nit("signs out", () => {\n  logout();\n  expect(user()).toBeNull();\n});`;
    expect(snippet(["tests"], added("a.test.ts", withKey))!.lines[0].text).toContain("signs out");
    // A known key format anywhere in the file rules the whole file out.
    expect(snippet(["tests"], added("a.test.ts", `${TEST}\n${"\n".repeat(30)}const id = "${AWS}";`))).toBeNull();
    expect(snippet(["ci"], added(".github/workflows/ci.yml", "on: push\nenv:\n  API_KEY: abcd1234efgh\n  X: 1"))).toBeNull();
  });

  it("stops before a line with a password, even a default one", () => {
    const compose = "services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-local_password}\n      POSTGRES_DB: app";
    expect(snippet(["tech:Docker"], added("docker-compose.yml", compose))!.lines.map((line) => line.text)).toEqual(["services:", "  db:", "    image: postgres:16", "    environment:"]);
  });

  it("leaves out generated, minified, oversized and disguised code", () => {
    expect(snippet(["tests"], added("a.test.ts", `// @generated\n${TEST}`))).toBeNull();
    expect(snippet(["tests"], added("a.test.ts", `it("a", () => {\n  ${"x();".repeat(60)}\n  y();\n});`))).toBeNull();
    expect(snippet(["tests"], added("a.test.ts", 'it("a", () => {\n  check("\u202eabc");\n  y();\n});'))).toBeNull();
    expect(snippet(["tests"], { filename: "a.test.ts", status: "added" })).toBeNull();
  });
});

describe("isBlockedPath", () => {
  it("blocks env files, keys, lockfiles and build output", () => {
    for (const path of [".env", "api/.env.local", ".env.example", "prod.env", "certs/server.pem", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "bun.lockb", "go.sum", "dist/index.js", "web/app.min.js", "a/__snapshots__/x.snap", "node_modules/a/package.json"]) expect(isBlockedPath(path), path).toBe(true);
    for (const path of ["package.json", "Dockerfile", "src/lock.test.ts", ".github/workflows/ci.yml", "tests/test_env.py"]) expect(isBlockedPath(path), path).toBe(false);
  });
});

describe("mayHoldSecret", () => {
  it("catches literals, logins in URLs and random strings", () => {
    for (const text of ['password: "postgres"', "DB_TOKEN=abcd1234", "postgres://app:pw@localhost/db", `id = "${"aB3".repeat(12)}"`, `key ${"0123abcd".repeat(5)}`]) expect(mayHoldSecret(text), text).toBe(true);
  });
  it("lets references, package names, pinned actions and ordinary messages through", () => {
    for (const text of ["token: ${{ secrets.GITHUB_TOKEN }}", "const apiKey = process.env.API_KEY;", `- uses: actions/checkout@${"0123abcd".repeat(5)}`]) expect(mayHoldSecret(text), text).toBe(false);
    expect(mayHoldSecret('"jsonwebtoken": "^9.0.2"', "manifest")).toBe(false);
    expect(mayHoldSecret("fix token: refresh it before expiry", "message")).toBe(false);
  });
});

describe("cleanMessage", () => {
  it("keeps the first line as plain text", () => {
    expect(cleanMessage("feat: add <b>tests</b>\n\nbody")).toBe("feat: add <b>tests</b>");
    expect(cleanMessage("\n  spaced\t out \u202e\u200b ")).toBe("spaced out");
    expect([...cleanMessage("🎉".repeat(300))!]).toHaveLength(140);
  });
  it("hides an empty message and one with a key", () => {
    expect(cleanMessage("  \n ")).toBeNull();
    expect(cleanMessage(`rotate ${AWS}`)).toBeNull();
    expect(cleanMessage("password=hunter22")).toBeNull();
  });
});

describe("the saved sample", () => {
  it("has a commit behind its milestones, within the same limits", () => {
    const moments = Object.values(milestonesSchema.parse(demoMilestones)).flatMap((events) => Object.values(events).flatMap((event) => event?.moment ?? []));
    expect(moments.length).toBeGreaterThan(5);
    for (const moment of moments) expect(commitMomentSchema.safeParse(moment).success).toBe(true);
    expect(moments.some((moment) => moment.snippet?.lines.some((line) => mayHoldSecret(line.text, "manifest")))).toBe(false);
  });
});
