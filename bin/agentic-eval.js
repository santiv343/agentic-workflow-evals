#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  applySemanticReviews,
  compareReports,
  formatComparison,
  runSuite,
  validateSuite,
} from '../src/index.js';

function option(args, name, required = false) {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : undefined;
  if (required && (!value || value.startsWith('--'))) {
    throw new Error(`${name} is required`);
  }
  return value;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(path.resolve(filePath), 'utf8'));
}

async function writeOutput(filePath, value) {
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  if (filePath) {
    await writeFile(path.resolve(filePath), serialized, 'utf8');
  } else {
    process.stdout.write(serialized);
  }
}

async function main() {
  const [, , command, ...args] = process.argv;
  if (command === 'validate') {
    const suite = await readJson(option(args, '--suite', true));
    const result = validateSuite(suite);
    if (args.includes('--json')) {
      process.stdout.write(`${JSON.stringify(result)}\n`);
    } else {
      process.stdout.write(
        result.valid
          ? 'Suite is valid.\n'
          : `${result.issues
              .map((issue) => `${issue.path}: ${issue.message}`)
              .join('\n')}\n`,
      );
    }
    if (!result.valid) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'run') {
    const suitePath = path.resolve(option(args, '--suite', true));
    const profilePath = path.resolve(option(args, '--profile', true));
    const condition = option(args, '--condition', true);
    const repeatValue = option(args, '--repeat');
    const report = await runSuite({
      condition,
      cwd: path.resolve(option(args, '--cwd') ?? process.cwd()),
      profile: await readJson(profilePath),
      repeat: repeatValue ? Number.parseInt(repeatValue, 10) : 1,
      suite: await readJson(suitePath),
    });
    await writeOutput(option(args, '--out'), report);
    return;
  }

  if (command === 'review') {
    const report = await readJson(option(args, '--report', true));
    const reviews = await readJson(option(args, '--reviews', true));
    await writeOutput(
      option(args, '--out'),
      applySemanticReviews(report, reviews),
    );
    return;
  }

  if (command === 'compare') {
    const comparison = compareReports(
      await readJson(option(args, '--baseline', true)),
      await readJson(option(args, '--toolkit', true)),
    );
    if (args.includes('--json')) {
      await writeOutput(option(args, '--out'), comparison);
    } else {
      const markdown = formatComparison(comparison);
      const output = option(args, '--out');
      if (output) {
        await writeFile(path.resolve(output), markdown, 'utf8');
      } else {
        process.stdout.write(markdown);
      }
    }
    return;
  }

  process.stdout.write(`Usage:
  agentic-eval validate --suite <file> [--json]
  agentic-eval run --suite <file> --profile <file> --condition <baseline|toolkit> [--repeat N] [--cwd <path>] [--out <file>]
  agentic-eval review --report <file> --reviews <file> [--out <file>]
  agentic-eval compare --baseline <file> --toolkit <file> [--json] [--out <file>]
`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
