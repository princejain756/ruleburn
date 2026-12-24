import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { discoverRuleFiles, estimateTokens, scanRepo } from "../src/scanner.mjs";

const CLI = path.resolve("bin/ruleburn.mjs");

function mkTmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleburn-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("estimateTokens handles empty and prose text", () => {
  assert.equal(estimateTokens(""), 0);
  assert.ok(estimateTokens("Always run npm test before opening a pull request.") >= 8);
});

test("discovers standard agent rule files and skips node_modules", () => {
  const dir = mkTmp({
    "CLAUDE.md": "# Claude\n",
    "AGENTS.md": "# Agents\n",
    ".cursorrules": "Use pnpm\n",
    ".github/copilot-instructions.md": "# Copilot\n",
    "node_modules/pkg/CLAUDE.md": "ignore me\n",
  });
  const found = discoverRuleFiles(dir);
  assert.deepEqual(found, [".cursorrules", ".github/copilot-instructions.md", "AGENTS.md", "CLAUDE.md"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("flags dead file paths and ignores placeholders or URLs", () => {
  const dir = mkTmp({
    "src/live.ts": "export const ok = true;\n",
    "CLAUDE.md": [
      "Edit `src/live.ts` for core logic.",
      "Also check `src/deleted/old-handler.ts` before changes.",
      "Example URL: `https://example.com/docs/guide.md`",
      "Placeholder: `path/to/file.ts` and `src/<module>.ts`",
    ].join("\n"),
  });
  const report = scanRepo(dir);
  const dead = report.findings.filter((f) => f.rule === "dead-path");
  assert.equal(dead.length, 1);
  assert.equal(dead[0].target, "src/deleted/old-handler.ts");
  assert.equal(dead[0].line, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("flags missing npm scripts and Makefile targets", () => {
  const dir = mkTmp({
    "package.json": JSON.stringify({ scripts: { test: "node --test", build: "tsc" } }),
    "Makefile": "lint:\n\t@echo ok\n",
    "AGENTS.md": [
      "Run `npm run build` and `npm run test`.",
      "Before shipping run `npm run legacy-deploy` and `make deploy-prod`.",
      "Use `make lint` for checks.",
    ].join("\n"),
  });
  const report = scanRepo(dir);
  const missingNpm = report.findings.filter((f) => f.rule === "missing-script");
  const missingMake = report.findings.filter((f) => f.rule === "missing-make-target");
  assert.equal(missingNpm.length, 1);
  assert.equal(missingNpm[0].target, "legacy-deploy");
  assert.equal(missingMake.length, 1);
  assert.equal(missingMake[0].target, "deploy-prod");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("flags cross-file duplicate directives and contradictions", () => {
  const dir = mkTmp({
    "CLAUDE.md": [
      "- Always use pnpm for every dependency install in this repo.",
      "- Always use single quotes across all TypeScript files.",
      "- Never commit generated build artifacts inside this repository.",
    ].join("\n"),
    ".cursorrules": [
      "- Always use npm for installing workspace packages.",
      "- Prefer double quotes for strings.",
      "- Never commit generated build artifacts inside this repository.",
    ].join("\n"),
  });
  const report = scanRepo(dir);
  const contradictions = report.findings.filter((f) => f.rule === "contradiction");
  const dupes = report.findings.filter((f) => f.rule === "duplicate-rule");
  assert.equal(contradictions.length, 2);
  assert.equal(dupes.length, 1);
  assert.ok(report.summary.score < 70);
  assert.equal(report.summary.failedCi, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("clean repo scores 100 and passes --ci", () => {
  const dir = mkTmp({
    "src/app.ts": "export default 1;\n",
    "package.json": JSON.stringify({ scripts: { test: "node --test" } }),
    "AGENTS.md": "Use `src/app.ts` as the entry point and run `npm run test`.\n",
  });
  const out = execFileSync(process.execPath, [CLI, dir, "--json", "--ci"], { encoding: "utf8" });
  const parsed = JSON.parse(out);
  assert.equal(parsed.summary.score, 100);
  assert.equal(parsed.summary.grade, "A");
  assert.equal(parsed.summary.errorCount, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("CLI --ci exits 1 when errors are present", () => {
  const dir = mkTmp({
    "CLAUDE.md": "Read `src/does-not-exist.ts` first.\n",
  });
  assert.throws(
    () => execFileSync(process.execPath, [CLI, dir, "--ci"], { stdio: "pipe" }),
    (err) => err.status === 1
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test("flags oversized inline code blocks inside rule files", () => {
  const bigBlock = Array.from({ length: 30 }, (_, i) => `const x${i} = ${i};`).join("\n");
  const dir = mkTmp({
    "CLAUDE.md": `# Rules\n\n\`\`\`ts\n${bigBlock}\n\`\`\`\n`,
  });
  const report = scanRepo(dir);
  assert.equal(report.findings.filter((f) => f.rule === "large-code-block").length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
