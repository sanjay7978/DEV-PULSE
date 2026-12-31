import type { RepoInput } from "./types";

/**
 * Kinds of engineering that dependencies don't show. `TECH_RULES` reads npm
 * and PyPI manifests, so it sees web and ML stacks; an editor in C, an iOS
 * app or a published library would otherwise look like no field at all.
 * Structure only: bytes per language, manifests, releases. Never prose.
 */

export const FIELD_IDS = ["systems", "native-apps", "data", "graphics", "hardware", "packages"] as const;
export type FieldId = (typeof FIELD_IDS)[number];

export const FIELD_LABELS: Record<FieldId, string> = {
  systems: "Systems programming",
  "native-apps": "Native apps",
  data: "Data and scientific computing",
  graphics: "Graphics and games",
  hardware: "Hardware design",
  packages: "Released packages",
};

const LANGUAGES: Partial<Record<FieldId, readonly string[]>> = {
  systems: ["C", "C++", "Rust", "Zig", "Assembly", "Cuda", "Nim"],
  "native-apps": ["Swift", "Objective-C", "Kotlin", "Dart"],
  data: ["Jupyter Notebook", "R", "Julia", "MATLAB"],
  graphics: ["GLSL", "HLSL", "ShaderLab", "GDScript", "Metal"],
  hardware: ["Verilog", "SystemVerilog", "VHDL"],
};

/** Source in a field's languages that one repo needs before it counts. */
const MIN_FIELD_BYTES = 40_000;
/** Releases, or tags, that show a package is really published. */
const MIN_PACKAGE_RELEASES = 3;
const PACKAGE_MANIFESTS = new Set(["cargo.toml", "go.mod", "setup.py", "pyproject.toml", "package.swift", "composer.json", "pom.xml", "build.gradle", "build.gradle.kts"]);

/** npm refuses to publish a package marked private. */
function isPublicNpmPackage(text: string | undefined): boolean {
  if (!text) return false;
  try {
    const json = JSON.parse(text) as { name?: unknown; version?: unknown; private?: unknown } | null;
    return typeof json?.name === "string" && typeof json.version === "string" && json.private !== true;
  } catch {
    return false;
  }
}

/** The fields one repo shows, each with what proves it. */
export function repoFields(repo: RepoInput): Map<FieldId, string> {
  const fields = new Map<FieldId, string>();
  for (const [field, languages] of Object.entries(LANGUAGES) as Array<[FieldId, readonly string[]]>) {
    const used = languages.filter((language) => (repo.languages[language] ?? 0) > 0).sort((a, b) => repo.languages[b] - repo.languages[a]);
    if (used.reduce((sum, language) => sum + repo.languages[language], 0) >= MIN_FIELD_BYTES) fields.set(field, used.slice(0, 3).join(", "));
  }
  const releases = Math.max(repo.releases ?? 0, repo.tags ?? 0);
  const manifest = (repo.rootEntries ?? []).find((entry) => PACKAGE_MANIFESTS.has(entry.name.toLowerCase()) || /\.gemspec$/i.test(entry.name))?.name;
  const published = isPublicNpmPackage(repo.files?.packageJson) ? "package.json" : manifest;
  if (published && releases >= MIN_PACKAGE_RELEASES) fields.set("packages", `${published}, ${releases} releases`);
  return fields;
}
