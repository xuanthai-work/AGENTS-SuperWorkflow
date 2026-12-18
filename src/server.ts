import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import type { IPty } from 'node-pty';
import { WebSocket, WebSocketServer } from 'ws';
import { inject, port, spawnAgent, type Agent } from './pty.ts';

type Hook = { type: 'hook'; event: 'stop' | 'notification'; at: string };
type Session = { terminal: IPty; clients: Set<WebSocket>; output: string };

const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const origins = new Set([...hosts].map((host) => `http://${host}`));
const sessions = new Map<Agent, Session>();
const hooks = new Map<Agent, Hook>();
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

const assets = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['public/index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/xterm.css', ['node_modules/@xterm/xterm/css/xterm.css', 'text/css']],
  ['/xterm.js', ['node_modules/@xterm/xterm/lib/xterm.js', 'text/javascript']],
  ['/addon-fit.js', ['node_modules/@xterm/addon-fit/lib/addon-fit.js', 'text/javascript']],
]);

function allowed({ headers: { host, origin } }: IncomingMessage): boolean {
  return host !== undefined && hosts.has(host) && (origin === undefined || origins.has(origin));
}

function isAgent(value: unknown): value is Agent {
  return value === 'claude' || value === 'codex';
}

function parseObject(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Invalid JSON has no usable fields.
  }
  return {};
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 64 * 1024) {
      request.resume();
      return {};
    }
    chunks.push(chunk);
  }
  return parseObject(Buffer.concat(chunks).toString('utf8'));
}

function broadcast(session: Session, message: Hook | { type: 'output'; data: string }): void {
  const payload = JSON.stringify(message);
  for (const client of session.clients) {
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
    broadcast(session, { type: 'output', data });
  });
  terminal.onExit(() => {
    sessions.delete(agent);
    for (const client of session.clients) client.close(1000, 'CLI đã thoát');
  });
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
      if (request.url !== '/inject' && request.url !== '/hook') return send(404);

      const { agent, text, event } = await readBody(request);
      if (!isAgent(agent)) return send(400, 'Agent không hợp lệ.');
      const session = sessions.get(agent);
      if (request.url === '/inject') {
        if (typeof text !== 'string' || /[\r\n]/.test(text)) return send(400, 'Chỉ gửi được một dòng.');
        if (!session) return send(409, 'Terminal chưa kết nối.');
        try {
          inject(session.terminal, text);
        } catch (error) {
          return send(409, error instanceof Error ? error.message : 'Không gửi được dòng.');
        }
      } else {
        if (event !== 'stop' && event !== 'notification') return send(400, 'Sự kiện không hợp lệ.');
        const hook: Hook = { type: 'hook', event, at: new Date().toISOString() };
        hooks.set(agent, hook);
        console.log(hook.at, agent, event);
        if (session) broadcast(session, hook);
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

server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
