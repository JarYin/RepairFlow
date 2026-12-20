import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every acceptance criterion of a Sprint needs a test whose name carries its code, at
// least at one level (docs/prd.md, Test Plan). This reads the names out of the test
// files, so a criterion that loses its test, or a Sprint that adds a criterion nobody
// tested, fails here and not in a review.
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Sprint 4: AC-11 to 18, AC-26 to 33, AC-35, AC-36, and the rest of AC-06. */
const SPRINT_4 = [6, ...range(11, 18), ...range(26, 33), 35, 36].map(code);

function range(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

function code(number: number) {
  return `AC-${String(number).padStart(2, '0')}`;
}

function filesUnder(directory: string, suffix: RegExp): string[] {
  return readdirSync(directory).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist' || name === '.next')
      return [];
    const path = join(directory, name);
    return statSync(path).isDirectory()
      ? filesUnder(path, suffix)
      : suffix.test(name)
        ? [path]
        : [];
  });
}

/** The names of every `describe`, `it` and `test` in a file, with their file. */
function titles(path: string) {
  const text = readFileSync(path, 'utf8');
  const call =
    /\b(?:describe|it|test)(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  return [...text.matchAll(call)].map((found) => found[2]);
}

function testFiles() {
  return [
    ...filesUnder(join(repo, 'apps/api/src'), /\.spec\.ts$/),
    ...filesUnder(
      join(repo, 'apps/api/test'),
      /\.(?:spec|integration-spec|e2e-spec)\.ts$/,
    ),
    ...filesUnder(join(repo, 'apps/web/e2e'), /\.spec\.ts$/),
  ];
}

describe('the test names of Sprint 4 (Test Plan)', () => {
  const named = new Map<string, string[]>();
  for (const path of testFiles()) {
    for (const title of titles(path)) {
      for (const [found] of title.matchAll(/AC-\d\d/g)) {
        named.set(found, [
          ...(named.get(found) ?? []),
          `${relative(repo, path).replaceAll('\\', '/')}: ${title}`,
        ]);
      }
    }
  }

  it.each(SPRINT_4)('%s has a test that carries its code', (ac) => {
    expect(named.get(ac) ?? [], `no test is named after ${ac}`).not.toEqual([]);
  });

  it('reads the names out of a test file', () => {
    expect(titles(fileURLToPath(import.meta.url))).toContain(
      'reads the names out of a test file',
    );
  });
});
