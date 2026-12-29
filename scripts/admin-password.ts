// Prints the ADMIN_PASSWORD_HASH line for the server's environment. See docs/ADMIN.md.
import { hashPassword } from '../apps/server/src/admin/password';
import { ADMIN_PASSWORD_MIN_LENGTH, AdminLoginSchema } from '../packages/shared/src/index';

const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACES = ['\u0008', '\u007f'];

/** Reads one line from the terminal without showing it. */
function askHidden(question: string): Promise<string> {
  const { stdin } = process;
  process.stderr.write(question);
  return new Promise((resolve) => {
    let typed = '';
    const finish = (): void => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write('\n');
    };
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === CTRL_C) {
          finish();
          process.exit(1);
        }
        if (ch === '\r' || ch === '\n' || ch === CTRL_D) {
          finish();
          resolve(typed);
          return;
        }
        typed = BACKSPACES.includes(ch) ? [...typed].slice(0, -1).join('') : typed + ch;
      }
    };
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    stdin.on('data', onData);
    stdin.resume();
  });
}

async function readPiped(): Promise<string> {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += String(chunk);
  return text.replace(/\r?\n$/, '');
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const password = process.stdin.isTTY
  ? await askHidden(`Admin password (${ADMIN_PASSWORD_MIN_LENGTH} or more characters): `)
  : await readPiped();
if (password.length < ADMIN_PASSWORD_MIN_LENGTH) fail(`Use ${ADMIN_PASSWORD_MIN_LENGTH} or more characters.`);
if (!AdminLoginSchema.safeParse({ password }).success) fail('This password is too long.');
if (process.stdin.isTTY && (await askHidden('Type it again: ')) !== password) fail('The two passwords are not the same.');

process.stdout.write(`ADMIN_PASSWORD_HASH=${await hashPassword(password)}\n`);
