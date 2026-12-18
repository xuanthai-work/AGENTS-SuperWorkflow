const template = document.querySelector('template');
const main = document.querySelector('main');

for (const [agent, label] of [['claude', 'Claude'], ['codex', 'Codex']]) {
  const panel = template.content.firstElementChild.cloneNode(true);
  const container = panel.querySelector('.terminal');
  const form = panel.querySelector('form');
  const input = panel.querySelector('input');
  const button = panel.querySelector('button');
  const hook = panel.querySelector('.hook');
  const status = panel.querySelector('.status');
  panel.querySelector('h2').textContent = label;
  input.setAttribute('aria-label', `Lời nhắc cho ${label}`);
  main.append(panel);

  const terminal = new Terminal({ screenReaderMode: true });
  const fit = new FitAddon.FitAddon();
  terminal.loadAddon(fit);
  terminal.open(container);
  terminal.textarea.setAttribute('aria-label', `Terminal ${label}`);

  const address = new URL(`/term/${agent}`, location.href);
  address.protocol = 'ws:';
  const socket = new WebSocket(address);
  const send = (message) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const resize = ({ cols, rows }) => send({ type: 'resize', cols, rows });
  terminal.onData((data) => send({ type: 'input', data }));
  terminal.onResize(resize);
  new ResizeObserver(() => fit.fit()).observe(container);

  socket.addEventListener('open', () => {
    button.disabled = false;
    status.textContent = '';
    resize(terminal);
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'output') terminal.write(message.data);
    if (message.type === 'hook') {
      const time = new Date(message.at).toLocaleTimeString('vi-VN');
      const label = message.event === 'stop' ? 'Đã xong lượt' : 'Thông báo';
      hook.textContent = `${label} · ${time}`;
    }
  });
  socket.addEventListener('close', ({ reason }) => {
    button.disabled = true;
    status.textContent = reason || 'Đã ngắt kết nối. Tải lại trang để kết nối lại.';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const text = input.value;
    button.disabled = true;
    try {
      const response = await fetch('/inject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, text }),
      });
      if (!response.ok) {
        status.textContent = await response.text();
      } else {
        if (input.value === text) input.value = '';
        status.textContent = 'Đã gửi vào terminal.';
      }
    } catch {
      status.textContent = 'Không kết nối được máy chủ.';
    } finally {
      button.disabled = socket.readyState !== WebSocket.OPEN;
    }
  });
}
