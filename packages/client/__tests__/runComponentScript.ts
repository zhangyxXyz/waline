// oxlint-disable import/no-nodejs-modules -- This helper only runs in Vitest's Node process.
import { stripTypeScriptTypes } from 'node:module';
import { compileFunction } from 'node:vm';

// Evaluate only local SFC source snippets with the test's mock bindings.
// This keeps the tests independent of the TypeScript compiler API.
export const runComponentScript = (
  source: string,
  bindings: Record<string, unknown>,
  expression: string,
): unknown => {
  const script = compileFunction(
    `${stripTypeScriptTypes(source)}\nreturn ${expression};`,
    Object.keys(bindings),
  ) as (...args: unknown[]) => unknown;

  return script(...Object.values(bindings));
};
