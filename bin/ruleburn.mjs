#!/usr/bin/env node
import path from "node:path";
import process from "node:process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { scanRepo } from "../src/scanner.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "../package.json"), "utf8"));

function printHelp() {
  console.log(`ruleburn ${pkg.version}

Audit CLAUDE.md, AGENTS.md, .cursorrules, .windsurfrules, and
.github/copilot-instructions.md for token bloat, dead paths,
missing npm/make scripts, duplicate directives, and conflicts.

Usage:
  ruleburn [dir] [options]

Options:
  --json              Emit machine-readable JSON report
  --ci                Exit 1 on errors or score below --min-score
  --min-score <n>     Minimum score for --ci (default: 70)
  --max-tokens <n>    Total token budget threshold (default: 4000)
  -v, --version       Print version
  -h, --help          Show help

Examples:
  npx -y ruleburn
  npx -y ruleburn ./my-repo --ci
  npx -y ruleburn --json`);
}

function parseArgs(argv) {
  const opts = {
    dir: ".",
    json: false,
    ci: false,
    minScore: 70,
    maxTokens: 4000,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "-v" || arg === "--version") opts.version = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--ci") opts.ci = true;
    else if (arg === "--min-score" && argv[i + 1]) {
      opts.minScore = Number.parseInt(argv[++i], 10);
    } else if (arg === "--max-tokens" && argv[i + 1]) {
      opts.maxTokens = Number.parseInt(argv[++i], 10);
    } else if (!arg.startsWith("-")) {
      opts.dir = arg;
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

function colorEnabled() {
  return process.stdout.isTTY && !process.env.NO_COLOR;
}

function c(code, text, useColor) {
  return useColor ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function printPretty(report) {
  const useColor = colorEnabled();
  const { summary, files, findings } = report;
  const bold = (t) => c("1", t, useColor);
  const red = (t) => c("31", t, useColor);
  const yellow = (t) => c("33", t, useColor);
  const green = (t) => c("32", t, useColor);
  const dim = (t) => c("2", t, useColor);

  const scoreColor = summary.score >= 85 ? green : summary.score >= 70 ? yellow : red;

  console.log(bold(`ruleburn ${pkg.version}`) + dim(`  ${report.root}`));
  if (files.length === 0) {
    console.log(dim("No agent rule files found (CLAUDE.md, AGENTS.md, .cursorrules, etc.)."));
    return;
  }

  console.log("");
  console.log(
    `Score: ${scoreColor(bold(`${summary.score}/100 (${summary.grade})`))}   ` +
      `Files: ${bold(String(summary.fileCount))}   ` +
      `Est. tokens/turn: ${bold(summary.totalTokens.toLocaleString())}   ` +
      `Errors: ${summary.errorCount > 0 ? red(bold(String(summary.errorCount))) : green("0")}   ` +
      `Warnings: ${summary.warnCount > 0 ? yellow(bold(String(summary.warnCount))) : green("0")}   ` +
      dim(`${summary.durationMs}ms`)
  );
  console.log(
    dim(
      `Est. input cost at 100 turns/day (30d): $${summary.monthlyUncachedUsd.toFixed(2)} uncached / $${summary.monthlyCachedUsd.toFixed(2)} cached ($3/$0.30 per 1M)`
    )
  );
  console.log("");

  const maxFileLen = Math.min(54, Math.max(8, ...files.map((f) => f.file.length)));
  console.log(dim(`${"File".padEnd(maxFileLen)}  Lines  Tokens  Issues`));
  for (const f of files) {
    const name = f.file.length > maxFileLen ? `...${f.file.slice(-(maxFileLen - 3))}` : f.file;
    console.log(
      `${name.padEnd(maxFileLen)}  ${String(f.lines).padStart(5)}  ${String(f.tokens).padStart(6)}  ${String(f.findings).padStart(6)}`
    );
  }

  if (findings.length > 0) {
    console.log("");
    console.log(bold("Findings:"));
    for (const f of findings) {
      const tag = f.severity === "error" ? red("ERR ") : yellow("WARN");
      const loc = f.file === "." ? "repo" : `${f.file}:${f.line}`;
      console.log(`  ${tag} ${dim(`[${f.rule}]`)} ${loc} ${f.message}`);
    }
  } else {
    console.log("");
    console.log(green("Clean. No dead paths, missing scripts, duplicates, or conflicts found."));
  }
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  if (opts.version) {
    console.log(pkg.version);
    process.exit(0);
  }
  const report = scanRepo(opts.dir, {
    minScore: Number.isFinite(opts.minScore) ? opts.minScore : 70,
    maxTokens: Number.isFinite(opts.maxTokens) ? opts.maxTokens : 4000,
  });
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printPretty(report);
  }
  if (opts.ci && report.summary.failedCi) {
    process.exit(1);
  }
} catch (err) {
  console.error(`ruleburn error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
}
