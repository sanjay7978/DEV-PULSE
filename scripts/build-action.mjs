// Bundles the GitHub Action (action/index.ts) into the committed action/dist/index.mjs.
import { build } from "esbuild";

await build({
  entryPoints: ["action/index.ts"],
  outfile: "action/dist/index.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  charset: "utf8",
  legalComments: "inline",
  banner: { js: "// Built by `npm run action:build` from action/index.ts. Don't edit: CI fails when it is out of date." },
});
