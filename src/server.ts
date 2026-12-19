import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import type { IPty } from 'node-pty';
import { WebSocket, WebSocketServer } from 'ws';
import { inject, port, spawnAgent, type Agent } from './pty.ts';
import { controls, initialState, parseSlot, step, type HookEvent } from './orchestrator.ts';

type Hook = { type: 'hook'; event: HookEvent; at: string };
type Session = { terminal: IPty; clients: Set<WebSocket>; output: string };

const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const origins = new Set([...hosts].map((host) => `http://${host}`));
const sessions = new Map<Agent, Session>();
const hooks = new Map<Agent, Hook>();
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
const stateClients = new Set<WebSocket>();
const controlPaths = new Set(['/approve', '/auto', '/resend', '/idle']);
const injectDelay: Record<Agent, number> = { codex: 1000, claude: 200 };
const slotPath = resolve(process.cwd(), 'justdoit.md');
const log: { at: number; message: string }[] = [];
let orchestration = initialState();
let published = '';

const assets = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['public/favicon.svg', 'image/svg+xml']],
  ['/xterm.css', ['node_modules/@xterm/xterm/css/xterm.css', 'text/css']],
  ['/xterm.js', ['node_modules/@xterm/xterm/lib/xterm.js', 'text/javascript']],
  ['/addon-fit.js', ['node_modules/@xterm/addon-fit/lib/addon-fit.js', 'text/javascript']],
]);

function allowed({ headers: { host, origin } }: IncomingMessage): boolean {
  return host !== undefined && hosts.has(host) && (origin === undefined || origins.has(origin));
}

function readSlot() {
  try {
    return parseSlot(readFileSync(slotPath, 'utf8'));
  } catch {
    return null;
  }
}

function record(at: number, message: string): void {
  log.push({ at, message });
  if (log.length > 20) log.shift();
}

function publishState(): void {
  const { slot, auto, terminals, attempt } = orchestration;
  const payload = JSON.stringify({
    slot, auto, terminals, awaiting: attempt && attempt.deadline !== null ? attempt.work.agent : null,
    ...controls(orchestration), log,
  });
  if (payload === published) return;
  published = payload;
  broadcast(stateClients, payload);
}

function dispatch(event: Parameters<typeof step>[1]): void {
  const result = step(orchestration, event);
  orchestration = result.state;
  for (const action of result.actions) {
    if (action.type === 'warning') {
      record(event.now, action.message);
      continue;
    }
    try {
      const session = sessions.get(action.agent);
      if (!session) throw new Error('Terminal chưa kết nối.');
      inject(session.terminal, action.text, injectDelay[action.agent]);
      const label = action.agent === 'codex' ? 'Codex' : 'Claude';
      const verb = event.type === 'resend' ? 'Gửi lại' : 'Gửi';
      record(event.now, `${verb} lời nhắc cho ${label}.`);
    } catch (error) {
      console.error(action.agent, error);
      dispatch({ type: 'injectFailed', now: event.now });
    }
  }
  publishState();
}

function isAgent(value: unknown): value is Agent {
  return value === 'claude' || value === 'codex';
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Invalid JSON has no usable fields.
  }
  return null;
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 64 * 1024) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return parseObject(Buffer.concat(chunks).toString('utf8'));
}

function broadcast(clients: Set<WebSocket>, payload: string): void {
  for (const client of clients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (client.bufferedAmount > 1024 * 1024) client.terminate();
    else client.send(payload);
  }
}

function getSession(agent: Agent): Session {
  const existing = sessions.get(agent);
  if (existing) return existing;

  const terminal = spawnAgent(agent, process.cwd());
  const session: Session = { terminal, clients: new Set(), output: '' };
  sessions.set(agent, session);
  terminal.onData((data) => {
    // shortcut: replay the last 256 Ki UTF-16 units, use a terminal snapshot for exact redraws.
    session.output = (session.output + data).slice(-256 * 1024);
    broadcast(session.clients, JSON.stringify({ type: 'output', data }));
  });
  terminal.onExit(() => {
    sessions.delete(agent);
    if (orchestration.auto) record(Date.now(), 'Tắt Tự động vì một CLI đã thoát.');
    dispatch({ type: 'terminal', agent, open: false, now: Date.now() });
    for (const client of session.clients) client.close(1000, 'CLI đã thoát');
  });
  dispatch({ type: 'terminal', agent, open: true, now: Date.now(), slot: readSlot() });
  return session;
}

function isDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 500;
}

const server = createServer(async (request, response) => {
  const send = (status: number, body?: string) => {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(body);
  };
  try {
    if (request.method === 'POST') {
      if (!allowed(request)) return send(403, 'Host hoặc Origin không được phép.');
      const path = request.url ?? '';
      if (controlPaths.has(path)) {
        if (!request.headers.origin) return send(403, 'Cần Origin của trang điều khiển.');
        const body = await readBody(request);
        if (!body) return send(400, 'Cần nội dung JSON hợp lệ.');
        const slot = readSlot();
        const now = Date.now();
        if (path === '/approve') {
          if (typeof body.task !== 'string') return send(400, 'Task không hợp lệ.');
          if (body.task !== slot?.task) return send(409, 'Task trong slot đã thay đổi.');
          if (controls({ ...orchestration, slot }).approve) record(now, `Duyệt ${body.task}.`);
          dispatch({ type: 'approve', task: body.task, now, slot });
        } else if (path === '/auto') {
          if (typeof body.on !== 'boolean') return send(400, 'Trạng thái Tự động không hợp lệ.');
          if (body.on !== orchestration.auto) record(now, body.on ? 'Bật Tự động.' : 'Tắt Tự động.');
          dispatch({ type: 'auto', on: body.on, now, slot });
        } else if (path === '/idle') {
          const { agent } = body;
          if (!isAgent(agent)) return send(400, 'Agent không hợp lệ.');
          if (controls({ ...orchestration, slot }).waiting !== agent) return send(409, 'Không chờ agent này.');
          record(now, `User coi ${agent === 'codex' ? 'Codex' : 'Claude'} đã rảnh.`);
          dispatch({ type: 'idle', agent, now, slot });
        } else {
          if (Object.keys(body).length !== 0) return send(400, 'Nội dung Gửi lại phải là {}.');
          if (!controls({ ...orchestration, slot }).canResend) return send(409, 'Chưa thể gửi lại lời nhắc.');
          dispatch({ type: 'resend', now, slot });
        }
        return send(204);
      }
      if (path !== '/inject' && path !== '/hook') return send(404);

      const body = await readBody(request);
      if (!body) return send(400, 'Cần nội dung JSON hợp lệ.');
      const { agent, text, event, detail } = body;
      if (!isAgent(agent)) return send(400, 'Agent không hợp lệ.');
      const session = sessions.get(agent);
      if (request.url === '/inject') {
        if (typeof text !== 'string' || /[\r\n]/.test(text)) return send(400, 'Chỉ gửi được một dòng.');
        if (!session) return send(409, 'Terminal chưa kết nối.');
        try {
          inject(session.terminal, text, injectDelay[agent]);
        } catch (error) {
          return send(409, error instanceof Error ? error.message : 'Không gửi được dòng.');
        }
        dispatch({ type: 'manual', agent, now: Date.now() });
      } else {
        if (event !== 'stop' && event !== 'notification' && event !== 'prompt') {
          return send(400, 'Sự kiện không hợp lệ.');
        }
        const now = Date.now();
        const hook: Hook = { type: 'hook', event, at: new Date(now).toISOString() };
        hooks.set(agent, hook);
        const detailLog = typeof detail === 'string' ? detail.slice(0, 300)
          .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ') : '';
        console.log(hook.at, agent, event, ...(detailLog ? [detailLog] : []));
        if (session) broadcast(session.clients, JSON.stringify(hook));
        dispatch({ type: 'hook', agent, event, now, slot: readSlot() });
      }
      return send(204);
    }

    const asset = request.method === 'GET' ? assets.get(request.url ?? '') : undefined;
    if (!asset) return send(404);
    const [file, contentType] = asset;
    const data = await readFile(new URL(`../${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType }).end(data);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) send(500, 'Lỗi máy chủ.');
  }
});

server.on('upgrade', (request, socket, head) => {
  if (!allowed(request)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }

  if (request.url === '/state') {
    wss.handleUpgrade(request, socket, head, (client) => {
      stateClients.add(client);
      client.on('error', (error) => console.error(error));
      client.on('close', () => stateClients.delete(client));
      client.send(published);
    });
    return;
  }

  const agent = request.url?.slice('/term/'.length);
  if (!request.url?.startsWith('/term/') || !isAgent(agent)) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }

  wss.handleUpgrade(request, socket, head, (client) => {
    client.on('error', (error) => console.error(agent, error));
    try {
      const session = getSession(agent);
      const { terminal, clients } = session;
      clients.add(client);
      client.on('close', () => clients.delete(client));
      if (session.output) client.send(JSON.stringify({ type: 'output', data: session.output }));
      const hook = hooks.get(agent);
      if (hook) client.send(JSON.stringify(hook));

      client.on('message', (data) => {
        if (sessions.get(agent) !== session) return;
        const message = parseObject(data.toString());
        if (!message) return;
        try {
          if (message.type === 'input' && typeof message.data === 'string') {
            terminal.write(message.data);
          } else if (message.type === 'resize' && isDimension(message.cols) && isDimension(message.rows)) {
            const { cols, rows } = message;
            if (terminal.cols !== cols || terminal.rows !== rows) terminal.resize(cols, rows);
          }
        } catch (error) {
          console.error(agent, error);
          client.close(1011, 'Lỗi terminal');
        }
      });
    } catch (error) {
      console.error(agent, error);
      client.close(1011, 'Không mở được CLI');
    }
  });
});

function pollSlot(): void {
  dispatch({ type: 'tick', now: Date.now(), slot: readSlot() });
}

pollSlot();
setInterval(pollSlot, 1000);
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
