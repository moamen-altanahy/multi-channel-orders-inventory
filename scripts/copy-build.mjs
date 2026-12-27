// The TypeScript source lives in src/ and compiles to dist/. This copies the compiled files to the
// paths the app, the tests and the host already use: lib/, api/ and server.js. Keeping the output
// paths identical is what lets the source become TypeScript without touching the deployed routing,
// the static dashboard or the CI commands.
import { cpSync, mkdirSync, rmSync, existsSync, statSync, copyFileSync } from 'node:fs';
import { dirname } from 'node:path';

const copies = [
  ['dist/lib', 'lib'],
  ['dist/api', 'api'],
  ['dist/server.js', 'server.js'],
];

for (const [from, to] of copies) {
  if (!existsSync(from)) {
    console.log(`skipped ${from}: it was not produced by this build`);
    continue;
  }
  if (statSync(from).isFile()) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    continue;
  }
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}
console.log('copied the compiled output to lib/, api/ and server.js');
