import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';
import pty, { type IPty } from 'node-pty';

export type Agent = 'claude' | 'codex';
export const port = 4700;
const injecting = new WeakSet<IPty>();

export function spawnAgent(agent: Agent, cwd: string): IPty {
  const executable = execFileSync('where.exe', [agent], { encoding: 'utf8', cwd })
    .split(/\r?\n/)
    .find((path) => /\.(exe|cmd)$/i.test(path));
  if (!executable) throw new Error(`Không tìm thấy ${agent}.exe hoặc ${agent}.cmd.`);

  const env: NodeJS.ProcessEnv = { ...process.env, AGENT_WF_AGENT: agent, AGENT_WF_PORT: String(port) };
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === 'CLAUDECODE') delete env[key];
  }

  const args = agent === 'codex'
    ? ['--no-daemon', '-c', "notify=['node','scripts/notify.mjs']", '-c', 'disable_paste_burst=true']
    : [];
  const options = { cwd, env, cols: 80, rows: 24 };
  if (extname(executable).toLowerCase() === '.cmd') {
    // cmd /s strips the outer pair and keeps the script path quoted.
    if (executable.includes('%')) throw new Error('Đường dẫn .cmd chứa ký tự %.');
    return pty.spawn('cmd.exe', `/d /v:off /s /c ""${executable}" ${args.join(' ')}"`, options);
  }
  return pty.spawn(executable, args, options);
}

export function inject(terminal: IPty, text: string, delayMs = 200): void {
  if (/[\r\n]/.test(text)) throw new Error('Chỉ gửi được một dòng.');
  if (injecting.has(terminal)) throw new Error('Đang gửi dòng trước.');

  terminal.write(text);
  injecting.add(terminal);
  let exited = false;
  const listener = terminal.onExit(() => { exited = true; });
  setTimeout(() => {
    listener.dispose();
    injecting.delete(terminal);
    if (!exited) terminal.write('\r');
  }, delayMs);
}
