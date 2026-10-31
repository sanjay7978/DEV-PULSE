import { findUngroundedTechnologies } from "@/engine/grounding";
import { normalizePythonName, parsePackageJson, parsePyproject, parseRequirements, TEST_DIRECTORIES } from "@/engine/facts";
import { TECH_RULES, type TechRule } from "@/engine/rules";
import type { TechCategory } from "@/engine/types";
import { TEST_FILE } from "@/lib/proof";

/**
 * Repo X-ray: a repository's architecture as boxes and arrows, drawn from
 * its file tree and manifests. Pure and deterministic. A box exists only
 * because files of that kind exist (by path and extension, never by prose),
 * and its technologies are the engine's own dependency rules, limited to what
 * the report already stands behind.
 */

/** Bump when the classification or layout rules change (it keys the cache). */
export const XRAY_VERSION = "2026.10.1";
export const MAX_XRAY_PATHS = 1_500;
export const MAX_BOX_PATHS = 80;
export const MAX_LINE_WORDS = 20;

export const XRAY_LAYERS = ["client", "server", "core", "data", "ai", "tests", "ci", "ship"] as const;
export type XrayLayer = (typeof XRAY_LAYERS)[number];

export const LAYER_LABELS: Record<XrayLayer, string> = {
  client: "Frontend",
  server: "API & server",
  core: "Core code",
  data: "Data",
  ai: "AI",
  tests: "Tests",
  ci: "CI",
  ship: "Deploy",
};

export interface XrayPath {
  path: string;
  type: "blob" | "tree";
}

export interface XrayInput {
  commit: string;
  paths: XrayPath[];
  /** Root manifests by path: package.json, requirements.txt, pyproject.toml. */
  texts: Record<string, string>;
}

export interface XrayBox {
  id: XrayLayer;
  label: string;
  /** Files of this kind in the repo. */
  files: number;
  /** Their paths (capped), sorted shallowest first. */
  paths: string[];
  /** Up to four paths that best show what the box is. */
  keyPaths: string[];
  technologies: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface XrayEdge {
  from: XrayLayer;
  to: XrayLayer;
  label: string;
}

export interface Xray {
  commit: string;
  /** Files that went into the diagram. */
  files: number;
  boxes: XrayBox[];
  edges: XrayEdge[];
  width: number;
  height: number;
}

// ---------------------------------------------------------------- classifying paths

const IGNORED_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", "coverage", "vendor",
  "__pycache__", ".venv", "venv", "env", ".idea", ".vscode", "target", ".turbo", ".cache",
]);
const CODE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|rb|php|cs|cpp|cc|c|h|hpp|swift|dart|scala|ex|exs|lua|r)$/i;
const MARKUP = /\.(?:jsx|tsx|vue|svelte|astro|html?|css|scss|sass|less|hbs|ejs|pug|jinja2?)$/i;
const DATA_FILES = /\.(?:sql|prisma)$/i;
const NOTEBOOK = /\.ipynb$/i;
const SHIP_FILES = /^(?:dockerfile(?:\..+)?|(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml|vercel\.json|netlify\.toml|procfile|render\.yaml|fly\.toml|app\.yaml|serverless\.ya?ml|railway\.json|nixpacks\.toml|.+\.tf)$/i;
const SHIP_DIRS = new Set(["k8s", "helm", "charts", "terraform", "deploy", "infra"]);

const CLIENT_DIRS = new Set(["components", "pages", "hooks", "public", "static", "frontend", "client", "ui", "layouts", "styles", "views", "templates", "screens"]);
const SERVER_DIRS = new Set(["api", "routes", "route", "controllers", "server", "backend", "middleware", "middlewares", "handlers", "resolvers", "endpoints"]);
const DATA_DIRS = new Set(["models", "prisma", "migrations", "migration", "db", "database", "schema", "schemas", "entities", "repositories", "seeds", "drizzle", "supabase"]);
const AI_DIRS = new Set(["prompts", "ai", "ml", "llm", "agents", "agent", "notebooks", "embeddings", "rag", "training"]);
const SERVER_ENTRY = /^(?:server|app|index|main)\.(?:[cm]?[jt]s)$/i;
const PYTHON_WEB_ENTRY = /^(?:app|main|wsgi|asgi|manage|views|urls|routes|api)\.py$/i;
const DATA_ENTRY = /^(?:models?|schema|db|database|seeds?)\.(?:py|[cm]?[jt]s)$/i;
/** Files named after an AI service or technique: `gemini.js`, `llm_client.py`, `prompts.ts`. */
const AI_NAME = /^(?:.*[_-])?(?:gemini|openai|openrouter|anthropic|claude|groq|ollama|mistral|cohere|huggingface|llm|prompts?|agents?|embeddings?|langchain|rag|chatbot)(?:[_-].*)?\.(?:py|[cm]?[jt]s)$/i;
/** Build and tool configuration: part of the repo, not of its architecture. */
const TOOL_CONFIG = /(?:^|\.)(?:config|rc)\.[cm]?[jt]s$|^(?:eslint|babel|postcss|tailwind|vite|webpack|rollup|jest|vitest|playwright|next|nuxt|svelte|astro|prettier|tsup)\.[\w.]+$|^setup\.py$|^conftest\.py$|^__init__\.py$/i;

export interface PathContext {
  /** The repo depends on a web server framework (Express, Flask, FastAPI…). */
  webServer: boolean;
  /** Next.js app router: `app/**` holds pages and route handlers. */
  next: boolean;
}

/** Which box a file belongs to, or null when it isn't part of the architecture (docs, assets, lock files, config). */
export function classifyPath(path: string, context: PathContext): XrayLayer | null {
  const parts = path.split("/").filter(Boolean);
  const name = parts[parts.length - 1] ?? "";
  const dirs = parts.slice(0, -1).map((part) => part.toLowerCase());
  if (dirs.some((dir) => IGNORED_DIRS.has(dir))) return null;

  if (dirs[0] === ".github" && dirs[1] === "workflows" && /\.ya?ml$/i.test(name)) return "ci";
  if (SHIP_FILES.test(name) || (dirs.some((dir) => SHIP_DIRS.has(dir)) && /\.(?:ya?ml|tf|json|sh)$/i.test(name))) return "ship";
  if (dirs.some((dir) => dir.startsWith(".")) || name.startsWith(".")) return null;

  const code = CODE.test(name);
  const markup = MARKUP.test(name);
  if (code && TOOL_CONFIG.test(name)) return null;
  if ((code || markup) && (dirs.some((dir) => TEST_DIRECTORIES.has(dir)) || TEST_FILE.test(name))) return "tests";

  if (DATA_FILES.test(name)) return "data";
  if (NOTEBOOK.test(name)) return "ai";
  if (!code && !markup) return null;

  // Next.js route handlers live under app/ but are server code.
  if (context.next && name.match(/^route\.[cm]?[jt]s$/)) return "server";
  if (code && (dirs.some((dir) => DATA_DIRS.has(dir)) || DATA_ENTRY.test(name))) return "data";
  if (code && (dirs.some((dir) => AI_DIRS.has(dir)) || AI_NAME.test(name))) return "ai";
  if (code && dirs.some((dir) => SERVER_DIRS.has(dir))) return "server";
  if (dirs.some((dir) => CLIENT_DIRS.has(dir))) return "client";
  if (code && context.webServer && dirs.length <= 1 && (SERVER_ENTRY.test(name) || PYTHON_WEB_ENTRY.test(name))) return "server";
  if (markup || dirs.some((dir) => CLIENT_DIRS.has(dir)) || (context.next && dirs[0] === "app") || (context.next && dirs[0] === "src" && dirs[1] === "app")) return "client";
  return "core";
}

// ---------------------------------------------------------------- technologies

const LAYER_FOR_CATEGORY: Record<TechCategory, XrayLayer> = {
  frontend: "client",
  backend: "server",
  database: "data",
  ai: "ai",
  testing: "tests",
  devops: "ship",
};
const WEB_SERVERS = new Set(["Express.js", "NestJS", "Fastify", "Hono", "Django", "Flask", "FastAPI"]);

function npmMatches(rule: TechRule, dependency: string): boolean {
  return (rule.npm ?? []).some((name) => (name.endsWith("/*") ? dependency.startsWith(name.slice(0, -1)) : dependency === name));
}

function rootFileMatches(rule: TechRule, names: string[]): boolean {
  return (rule.files ?? []).some((pattern) =>
    names.some((name) => (pattern.startsWith("*.") ? name.toLowerCase().endsWith(pattern.slice(1).toLowerCase()) : name.toLowerCase() === pattern.toLowerCase())),
  );
}

/** Technologies the manifests and root files prove, by the engine's own rules. */
export function manifestTechnologies(input: Pick<XrayInput, "paths" | "texts">): string[] {
  const npm = parsePackageJson(input.texts["package.json"]).dependencies;
  const python = new Set([...parseRequirements(input.texts["requirements.txt"]), ...parsePyproject(input.texts["pyproject.toml"])].map(normalizePythonName));
  const root = input.paths.filter((item) => !item.path.includes("/")).map((item) => item.path);
  return TECH_RULES.filter(
    (rule) => npm.some((dependency) => npmMatches(rule, dependency)) || (rule.python ?? []).some((name) => python.has(name)) || rootFileMatches(rule, root),
  )
    .map((rule) => rule.name)
    .sort();
}

// ---------------------------------------------------------------- building

const BOX = { width: 236, height: 128 };
const WIDTH = 1040;
const ROWS = [64, 262, 460];

/** Shallow, entry-like paths first: they say the most about a box. */
const ENTRY = /^(?:page|layout|route|index|main|app|server|schema|models?|urls|views)\.\w+$|\.(?:prisma|sql)$|^dockerfile/i;
function rank(path: string): [number, number, string] {
  const name = path.split("/").pop() ?? path;
  return [ENTRY.test(name) ? 0 : 1, path.split("/").length, path.toLowerCase()];
}
function byRank(a: string, b: string): number {
  const [x1, y1, z1] = rank(a);
  const [x2, y2, z2] = rank(b);
  return x1 - x2 || y1 - y2 || z1.localeCompare(z2);
}

function place(row: XrayLayer[], y: number, boxes: Map<XrayLayer, XrayBox>) {
  const present = row.filter((id) => boxes.has(id));
  const gap = present.length > 1 ? (WIDTH - 2 * 40 - BOX.width) / (present.length - 1) : 0;
  present.forEach((id, index) => {
    const box = boxes.get(id)!;
    box.x = Math.round(present.length === 1 ? (WIDTH - BOX.width) / 2 : 40 + index * gap);
    box.y = y;
  });
}

/**
 * The X-ray of one repo. `allowed` limits technologies to what the report
 * stands behind for this repo (its code-backed technologies).
 */
export function buildXray(input: XrayInput, allowed: string[]): Xray {
  const proven = manifestTechnologies(input);
  const allowedSet = new Set(allowed.map((name) => name.toLowerCase()));
  const technologies = proven.filter((name) => allowedSet.has(name.toLowerCase()));
  const context: PathContext = {
    webServer: proven.some((name) => WEB_SERVERS.has(name)),
    next: proven.includes("Next.js"),
  };

  const grouped = new Map<XrayLayer, string[]>();
  let files = 0;
  for (const item of input.paths.slice(0, MAX_XRAY_PATHS)) {
    if (item.type !== "blob") continue;
    const layer = classifyPath(item.path, context);
    if (!layer) continue;
    files += 1;
    grouped.set(layer, [...(grouped.get(layer) ?? []), item.path]);
  }
  // A lone script next to a web app is still "core"; but a core box with no other code boxes keeps the diagram honest for CLIs.
  const boxes = new Map<XrayLayer, XrayBox>();
  for (const layer of XRAY_LAYERS) {
    const paths = grouped.get(layer);
    if (!paths || paths.length === 0) continue;
    const sorted = [...paths].sort(byRank);
    const rules = new Map(TECH_RULES.map((rule) => [rule.name, rule]));
    const boxTech = technologies.filter((name) => {
      const rule = rules.get(name);
      if (!rule) return false;
      if (name === "GitHub Actions") return layer === "ci";
      return LAYER_FOR_CATEGORY[rule.category] === layer;
    });
    boxes.set(layer, { id: layer, label: LAYER_LABELS[layer], files: paths.length, paths: sorted.slice(0, MAX_BOX_PATHS), keyPaths: sorted.slice(0, 4), technologies: boxTech, x: 0, y: 0, ...BOX });
  }
  // Technologies whose layer has no files of its own (Prisma with only a schema dir counted elsewhere, say) stay off the diagram.

  // Layout: the app on top, supporting code in the middle, quality and shipping at the bottom.
  const hasServer = boxes.has("server");
  place(hasServer ? ["client", "server", "data"] : ["client", "core", "data"], ROWS[0], boxes);
  place(hasServer ? ["core", "ai"] : ["ai"], ROWS[1], boxes);
  place(["tests", "ci", "ship"], ROWS[2], boxes);

  const edges: XrayEdge[] = [];
  const has = (layer: XrayLayer) => boxes.has(layer);
  const link = (from: XrayLayer, to: XrayLayer, label: string) => {
    if (has(from) && has(to)) edges.push({ from, to, label });
  };
  const app: XrayLayer | null = has("server") ? "server" : has("core") ? "core" : has("client") ? "client" : null;
  link("client", "server", "requests");
  if (!has("server")) link("client", "core", "calls");
  if (app) link(app, "data", "reads & writes");
  else link("client", "data", "reads & writes");
  if (has("server")) link("core", "server", "used by");
  if (app && app !== "client") link(app, "ai", "prompts");
  else link("client", "ai", "prompts");
  const tested: XrayLayer | null = has("server") ? "server" : has("core") ? "core" : has("client") ? "client" : null;
  if (tested) link("tests", tested, "checks");
  if (has("tests")) link("ci", "tests", "runs");
  else if (tested) link("ci", tested, "builds");
  if (tested) link("ship", has("server") ? "server" : has("client") ? "client" : tested, "deploys");

  const height = Math.max(...[...boxes.values()].map((box) => box.y + box.height), ROWS[0] + BOX.height) + 48;
  return { commit: input.commit, files, boxes: XRAY_LAYERS.flatMap((layer) => (boxes.has(layer) ? [boxes.get(layer)!] : [])), edges, width: WIDTH, height };
}

// ---------------------------------------------------------------- checking AI lines

const INJECTION = /(https?:\/\/|www\.|[<>{}]|\b(ignore|instructions?|system prompt|as an ai)\b)/i;
export type BoxLineRejection = "empty" | "too-long" | "injection" | "unknown-technology" | "invented-number";

/** Accepts an AI-written one-liner for a box only if it stays inside what the box's files and technologies show. */
export function checkBoxLine(text: string, box: Pick<XrayBox, "technologies" | "paths" | "label">, languages: string[] = []): { ok: true } | { ok: false; reason: BoxLineRejection } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  if (trimmed.split(/\s+/).length > MAX_LINE_WORDS) return { ok: false, reason: "too-long" };
  if (INJECTION.test(trimmed)) return { ok: false, reason: "injection" };
  // File names can contain anything; only the prose around backticked names is checked.
  const prose = trimmed.replace(/`[^`]*`/g, " ");
  if (findUngroundedTechnologies(prose, [...box.technologies, ...languages]).length > 0) return { ok: false, reason: "unknown-technology" };
  const numbers = new Set(box.paths.join(" ").match(/\d+/g) ?? []);
  if ((prose.match(/\d+/g) ?? []).some((number) => !numbers.has(number))) return { ok: false, reason: "invented-number" };
  return { ok: true };
}

/** A GitHub link to a file or folder at the X-ray's commit. */
export function xrayUrl(repoUrl: string, commit: string, path: string): string {
  return `${repoUrl.replace(/\/$/, "")}/blob/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
