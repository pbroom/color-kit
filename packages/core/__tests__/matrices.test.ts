import { describe, expect, it } from 'vitest';
import * as matrices from '../src/conversion/matrices.js';
import * as xyz from '../src/conversion/xyz.js';

// Core has no @types/node, so load the Node built-ins through non-literal
// specifiers with the minimal shapes this test needs.
interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
interface NodePath {
  dirname(path: string): string;
  resolve(...parts: string[]): string;
}
interface NodeUrl {
  fileURLToPath(url: string): string;
}
const fsModule = 'node:fs';
const pathModule = 'node:path';
const urlModule = 'node:url';
const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as NodeFs;
const { dirname, resolve } = (await import(
  /* @vite-ignore */ pathModule
)) as NodePath;
const { fileURLToPath } = (await import(
  /* @vite-ignore */ urlModule
)) as NodeUrl;

const CONVERSION = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/conversion',
);

/**
 * Every `decodeMatrix3(...)` constant in a source file with the decimal
 * values written in the comment lines inside the call.
 */
function documentedMatrices(file: string): [string, number[]][] {
  const source = readFileSync(resolve(CONVERSION, file), 'utf8');
  // Prettier puts long declarations' initializer on its own line.
  const pattern =
    /export const (\w+): Matrix3 =\s+\/\* @__PURE__ \*\/ decodeMatrix3\(\n((?:\s*\/\/ .*\n)+)\s*'[A-Za-z0-9+/=]+',\n\s*\);/g;
  return [...source.matchAll(pattern)].map(([, name, comment]) => [
    name,
    comment
      .replace(/\/\//g, ',')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
      .map(Number),
  ]);
}

describe('packed conversion matrices', () => {
  const modules: [string, Record<string, unknown>][] = [
    ['matrices.ts', matrices],
    ['xyz.ts', xyz],
  ];

  for (const [file, exports] of modules) {
    const documented = documentedMatrices(file);

    it(`${file}: every matrix is packed and documented`, () => {
      const source = readFileSync(resolve(CONVERSION, file), 'utf8');
      const declared = source.match(/: Matrix3 =\s/g) ?? [];
      expect(documented.length).toBeGreaterThan(0);
      expect(documented.length).toBe(declared.length);
    });

    it.each(documented)(
      `${file}: %s decodes to the decimal values in its comment`,
      (name, values) => {
        expect(values).toHaveLength(9);
        const decoded = (exports[name] as number[][]).flat();
        expect(decoded).toHaveLength(9);
        decoded.forEach((value, i) => {
          // Object.is: identical float64 bits, including the sign of zero.
          expect(Object.is(value, values[i]), `${name}[${i}]`).toBe(true);
        });
      },
    );
  }
});
