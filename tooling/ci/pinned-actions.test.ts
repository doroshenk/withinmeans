import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const dir = fileURLToPath(new URL('../../.github/workflows', import.meta.url));
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

interface Workflow {
  jobs: Record<string, { uses?: string; steps?: { uses?: string }[] }>;
}

/** Every `uses:` in a workflow: reusable workflows on jobs and actions on steps. */
function uses(file: string): string[] {
  const wf = parse(readFileSync(`${dir}/${file}`, 'utf8')) as Workflow;
  return Object.values(wf.jobs).flatMap((job) => [
    ...(job.uses === undefined ? [] : [job.uses]),
    ...(job.steps ?? []).flatMap((s) => (s.uses === undefined ? [] : [s.uses])),
  ]);
}

describe('H-10: workflows pin every action to a commit', () => {
  it('H-10: finds the workflows and their actions', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap(uses).some((u) => u.startsWith('actions/checkout@'))).toBe(true);
  });

  it.each(files)(
    'H-10: %s uses each action by its 40-character commit SHA (local ./ workflows excepted)',
    (file) => {
      for (const ref of uses(file).filter((u) => !u.startsWith('./'))) {
        expect(ref, `${file}: ${ref}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/);
      }
    },
  );

  it.each(files)(
    'H-10: %s names the version next to each SHA, for people and for Dependabot',
    (file) => {
      const lines = readFileSync(`${dir}/${file}`, 'utf8').split('\n');
      // Commented-out lines don't run; a quoted value ends with its quote before the comment.
      const actionLines = lines.filter(
        (l) => !l.trim().startsWith('#') && /\buses:\s+['"]?(?!\.\/)\S+@/.test(l),
      );
      for (const line of actionLines) {
        expect(line, `${file}: ${line.trim()}`).toMatch(/@[0-9a-f]{40}['"]? # v\d+\.\d+\.\d+\b/);
      }
    },
  );
});
