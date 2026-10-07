import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

// Resolve the project's aliases for Node's native TS test runner. Next supplies
// server-only at build time; tests exercise these modules in a Node process.
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
  const candidate = specifier.startsWith('@/')
    ? pathToFileURL(`${process.cwd()}/${specifier.slice(2)}.ts`)
    : specifier.startsWith('.') && context.parentURL?.startsWith('file:')
      ? new URL(`${specifier}.ts`, context.parentURL) : null;
  if (candidate && existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
  return nextResolve(specifier, context);
} });
