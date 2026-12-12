import { describe, expect, it } from "vitest";
import { analyzeReadme, extractRepoFacts, parsePackageJson, parsePyproject, parseRequirements } from "../facts";
import { packageJson, repo } from "./fixtures";

describe("manifest parsing", () => {
  it("reads all dependency groups from package.json and ignores npm's placeholder test script", () => {
    const parsed = parsePackageJson(packageJson(["react"], ["jest"], 'echo "Error: no test specified" && exit 1'));
    expect(parsed.dependencies).toEqual(["react", "jest"]);
    expect(parsed.hasTestScript).toBe(false);
  });

  it("survives malformed package.json", () => {
    expect(parsePackageJson("{ not json")).toEqual({ dependencies: [], hasTestScript: false });
  });

  it("parses requirements.txt with versions, extras, comments, and flags", () => {
    const text = "# deps\nDjango==4.2\nuvicorn[standard]>=0.20\n-r base.txt\nscikit_learn ; python_version > '3.8'\n";
    expect(parseRequirements(text)).toEqual(["django", "uvicorn", "scikit-learn"]);
  });

  it("parses PEP 621 and Poetry dependencies from pyproject.toml", () => {
    const pep621 = '[project]\ndependencies = ["fastapi>=0.110", "SQLAlchemy"]\n';
    const poetry = '[tool.poetry.dependencies]\npython = "^3.11"\ntorch = "^2.0"\n\n[tool.other]\nx = 1\n';
    expect(parsePyproject(pep621).sort()).toEqual(["fastapi", "sqlalchemy"]);
    expect(parsePyproject(poetry)).toEqual(["torch"]);
  });
});

describe("technology detection", () => {
  it("detects technologies from dependencies and config files as strong evidence", () => {
    const facts = extractRepoFacts(
      repo({
        rootEntries: [{ name: "Dockerfile", type: "blob" }],
        files: { packageJson: packageJson(["express", "mongoose"]) },
        samples: { "src/server.ts": 'import express from "express";\nimport mongoose from "mongoose";' },
      }),
    );
    expect(facts.strongTech.get("Express.js")).toBe("dependency");
    expect(facts.strongTech.get("MongoDB")).toBe("dependency");
    expect(facts.strongTech.get("Docker")).toBe("config-file");
    expect(facts.capabilities).toEqual(new Set(["api", "database"]));
  });

  it("treats README mentions as weak evidence only", () => {
    const facts = extractRepoFacts(repo({ files: { readme: "Built with React, Kubernetes and Stripe." } }));
    expect(facts.strongTech.size).toBe(0);
    expect([...facts.weakTech.keys()].sort()).toEqual(["Kubernetes", "React", "Stripe"]);
    expect(facts.capabilities.size).toBe(0);
  });

  it("does not mistake Python imports in a README for Docker (old regex bug)", () => {
    const facts = extractRepoFacts(repo({ files: { readme: "```python\nfrom flask import Flask\n```" } }));
    expect(facts.strongTech.has("Docker")).toBe(false);
    expect(facts.weakTech.has("Docker")).toBe(false);
  });

  it("does not match the English word 'express' as Express.js", () => {
    const facts = extractRepoFacts(repo({ files: { readme: "An app to express gratitude every day." } }));
    expect(facts.weakTech.has("Express.js")).toBe(false);
  });

  it("matches npm scope wildcards", () => {
    const facts = extractRepoFacts(repo({
      files: { packageJson: packageJson(["@aws-sdk/client-s3", "@langchain/openai"]) },
      samples: { "src/model.ts": 'import { ChatOpenAI } from "@langchain/openai";' },
    }));
    expect(facts.strongTech.has("AWS")).toBe(true);
    expect(facts.strongTech.has("LangChain")).toBe(true);
  });

  it("detects tests from directories, frameworks, and a real test script", () => {
    const facts = extractRepoFacts(
      repo({ rootEntries: [{ name: "__tests__", type: "tree" }], files: { packageJson: packageJson([], ["jest"], "jest") } }),
    );
    expect(facts.tests).toEqual(["__tests__/ directory", "Jest", "npm test script"]);
  });

  it("only counts workflows that actually run something as CI", () => {
    const facts = extractRepoFacts(
      repo({ files: { workflows: { "ci.yml": "steps:\n  - run: npm test", "stale.yml": "uses: actions/stale@v9" } } }),
    );
    expect(facts.ci).toEqual(["ci.yml"]);
    expect(facts.strongTech.get("GitHub Actions")).toBe("workflow");
  });
});

describe("README analysis", () => {
  it("strips badges, images, and links before measuring content", () => {
    const badges = "[![CI](https://x/badge.svg)](https://x) ![shot](https://x/a.png) <img src='x'>";
    expect(analyzeReadme(badges)?.contentLength).toBeLessThan(10);
  });

  it("recognizes unmodified framework boilerplate", () => {
    const readme = "# Getting Started with Create React App\n\nThis project was bootstrapped with Create React App.";
    expect(analyzeReadme(readme)?.isBoilerplate).toBe(true);
  });
});
