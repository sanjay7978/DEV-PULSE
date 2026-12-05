/** Fix kinds and ecosystems for "Fix my profile", kept apart from the planner so the wire schema can import them cheaply. */
export const FIX_KINDS = ["tests", "test-runner", "ci", "types", "docker", "license", "readme", "demo", "about"] as const;
export type FixKind = (typeof FIX_KINDS)[number];

export const ECOSYSTEMS = ["node", "python", "go", "rust", "maven", "gradle", "cmake", "make", "other"] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];
