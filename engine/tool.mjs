// Starts one of the user's tools for an assistant: node engine/tool.mjs <id>. The assistant speaks with it over standard input and output.
import { spawn } from 'child_process';
import * as T from './tools.mjs';
const fail = m => {
  process.stderr.write(m + '\n');
  process.exit(1);
};
let x;
try {
  x = T.raw(process.argv[2]);
} catch (e) {
  fail(e.message);
}
if (x.kind !== 'command') fail('This tool is not a program.');
const c = spawn(x.command[0], x.command.slice(1), { env: T.surroundings(x), cwd: process.env.HOME, stdio: 'inherit' });
c.on('error', e => fail(e.message));
c.on('exit', (n, s) => process.exit(s ? 1 : n));
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => c.kill(/** @type {any} */ (s)));
