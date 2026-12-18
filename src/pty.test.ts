import assert from 'node:assert/strict';
import { test } from 'node:test';
import pty from 'node-pty';
import { inject } from './pty.ts';

test('inject rejects line breaks before using the terminal', () => {
  for (const invalid of ['first\nsecond', 'first\rsecond', 'first\r\nsecond']) {
    assert.throws(() => inject(undefined as never, invalid), /một dòng/);
  }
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
