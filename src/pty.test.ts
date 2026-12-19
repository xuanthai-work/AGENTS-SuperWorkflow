import assert from 'node:assert/strict';
import { test } from 'node:test';
import pty, { type IPty } from 'node-pty';
import { inject } from './pty.ts';

test('inject rejects line breaks before using the terminal', () => {
  for (const invalid of ['first\nsecond', 'first\rsecond', 'first\r\nsecond']) {
    assert.throws(() => inject(undefined as never, invalid), /một dòng/);
  }
});

test('inject writes Enter only after the requested delay', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const writes: (string | Buffer)[] = [];
  const terminal: Pick<IPty, 'write' | 'onExit'> = {
    write: (data) => { writes.push(data); },
    onExit: () => ({ dispose() {} }),
  };
  inject(terminal as IPty, 'prompt', 1000);
  assert.deepEqual(writes, ['prompt']);
  context.mock.timers.tick(999);
  assert.deepEqual(writes, ['prompt']);
  context.mock.timers.tick(1);
  assert.deepEqual(writes, ['prompt', '\r']);
});

test('inject submits a command to cmd.exe through the PTY', { timeout: 8000 }, async (context) => {
  const terminal = pty.spawn('cmd.exe', ['/d', '/q', '/v:on'], { cwd: process.cwd() });
  context.after(() => terminal.kill());
  let output = '';
  const code = await new Promise<number>((resolve) => {
    terminal.onData((data) => { output += data; });
    terminal.onExit(({ exitCode }) => resolve(exitCode));
    inject(terminal, 'set "WF_PART=pty-" & echo !WF_PART!smoke & exit /b 0');
  });
  assert.equal(code, 0);
  assert.match(output, /pty-smoke/);
});
