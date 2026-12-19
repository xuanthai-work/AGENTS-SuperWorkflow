const template = document.querySelector('template');
const main = document.querySelector('main');
const slot = document.querySelector('#slot');
const auto = document.querySelector('#auto');
const approve = document.querySelector('#approve');
const approvalHint = document.querySelector('#approval-hint');
const resend = document.querySelector('#resend');
const waiting = document.querySelector('#waiting');
const idle = document.querySelector('#idle');
const warning = document.querySelector('#warning');
const controlStatus = document.querySelector('#control-status');
const log = document.querySelector('#log');

function connect(path) {
  const address = new URL(path, location.href);
  address.protocol = 'ws:';
  return new WebSocket(address);
}

let state = null;
let posting = false;
function renderControls() {
  if (state) {
    slot.textContent = `${state.slot?.task ?? '—'} · ${state.slot?.status ?? 'Chưa đọc được slot'} · ${state.slot?.fixRounds ?? 0}/3`;
    auto.checked = state.auto;
    approve.textContent = state.approve ?? '';
    warning.textContent = state.warning ?? '';
    log.replaceChildren(...state.log.map(({ at, message }) => {
      const line = document.createElement('li');
      line.textContent = `${new Date(at).toLocaleTimeString('vi-VN')} · ${message}`;
      return line;
    }));
    log.scrollTop = log.scrollHeight;
  }
  auto.disabled = !state || posting;
  approve.hidden = !state?.approve;
  approve.disabled = posting;
  const approvalText = state?.approvalHint ?? '';
  if (approvalHint.textContent !== approvalText) approvalHint.textContent = approvalText;
  resend.hidden = !state?.retry;
  resend.disabled = posting || !state?.canResend;
  const agent = state?.waiting;
  const label = agent === 'codex' ? 'Codex' : 'Claude';
  const waitingText = agent ? `Đang chờ ${label} xong lượt.` : '';
  if (waiting.textContent !== waitingText) waiting.textContent = waitingText;
  idle.textContent = agent ? `Coi ${label} đã rảnh` : '';
  idle.hidden = !agent;
  idle.disabled = posting || !agent;
}

const stateSocket = connect('/state');
stateSocket.addEventListener('message', ({ data }) => {
  state = JSON.parse(data);
  renderControls();
});
stateSocket.addEventListener('close', () => {
  state = null;
  controlStatus.textContent = 'Đã ngắt kết nối điều phối. Tải lại trang để kết nối lại.';
  renderControls();
});

async function postControl(path, body) {
  posting = true;
  controlStatus.textContent = '';
  renderControls();
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) controlStatus.textContent = await response.text();
  } catch {
    controlStatus.textContent = 'Không kết nối được máy chủ.';
  } finally {
    posting = false;
    renderControls();
  }
}

auto.addEventListener('change', () => postControl('/auto', { on: auto.checked }));
approve.addEventListener('click', () => postControl('/approve', { task: state.slot.task }));
resend.addEventListener('click', () => postControl('/resend', {}));
idle.addEventListener('click', () => postControl('/idle', { agent: state.waiting }));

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

  const socket = connect(`/term/${agent}`);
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
      const label = { stop: 'Đã xong lượt', prompt: 'Đã nhận lời nhắc', notification: 'Thông báo' }[message.event];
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
