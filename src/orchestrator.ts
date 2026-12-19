import type { Agent } from './pty.ts';

export type Slot = { task: string | null; status: string; fixRounds: number };
export type HookEvent = 'prompt' | 'stop' | 'notification';

export function parseSlot(text: string): Slot | null {
  const content = text.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const status = /^## Status: (.*)$/m.exec(content)?.[1].trim();
  if (!status) return null;
  const task = /^## Task: (.*)$/m.exec(content)?.[1].trim();
  const fixRounds = [...content.matchAll(/^### Yêu cầu sửa \(QA lần/gm)].length;
  return { task: !task || task === '(none)' ? null : task, status, fixRounds };
}

type Work = { key: string; agent: Agent; text: string };
type Attempt = { work: Work; deadline: number | null; earlyStop?: true };
type Terminal = { open: boolean; busy: boolean };

type State = {
  slot: Slot | null;
  auto: boolean;
  approved: ReadonlySet<string>;
  sent: ReadonlySet<string>;
  terminals: Record<Agent, Terminal>;
  attempt: Attempt | null;
};

type Event = { now: number; slot?: Slot | null } & (
  | { type: 'tick' | 'resend' | 'injectFailed' }
  | { type: 'approve'; task: string }
  | { type: 'auto'; on: boolean }
  | { type: 'terminal'; agent: Agent; open: boolean }
  | { type: 'manual' | 'idle'; agent: Agent }
  | { type: 'hook'; agent: Agent; event: HookEvent }
);

type Action = ({ type: 'inject' } & Work) | { type: 'warning'; message: string };

export function initialState(): State {
  return {
    slot: null,
    auto: false,
    approved: new Set(),
    sent: new Set(),
    terminals: { claude: { open: false, busy: false }, codex: { open: false, busy: false } },
    attempt: null,
  };
}

function workFor(slot: Slot | null): Work | null {
  if (!slot?.task) return null;
  const key = JSON.stringify([slot.task, slot.status, slot.fixRounds]);
  if (slot.status === 'DONE') {
    return { key, agent: 'claude', text: 'Dev đã xong task trong justdoit.md. Nghiệm thu theo CLAUDE.md.' };
  }
  if (slot.status !== 'APPROVED' || slot.fixRounds >= 3) return null;
  const text = slot.fixRounds === 0
    ? 'Đọc DEV.md và justdoit.md rồi làm task.'
    : 'Đọc lại justdoit.md, sửa theo mục Yêu cầu sửa mới nhất.';
  return { key, agent: 'codex', text };
}

export function controls(state: State) {
  const { slot, attempt } = state;
  const work = workFor(slot);
  const approved = !!slot?.task && state.approved.has(slot.task);
  const approve = work && !approved
    ? (work.agent === 'codex' ? 'Duyệt & giao Codex' : 'Duyệt & giao nghiệm thu')
    : null;
  const retry = !!work && attempt?.work.key === work.key && attempt.deadline === null;
  const approvalHint = work && approved && !state.auto && !state.sent.has(work.key)
    ? 'Đã duyệt. Bật "Tự động" để gửi.'
    : null;
  const terminal = work && state.terminals[work.agent];
  const waiting = work && approved && state.auto && terminal?.open && terminal.busy &&
    !state.sent.has(work.key) && (!attempt || attempt.deadline === null) ? work.agent : null;
  let warning = null;
  if (slot?.task && slot.status === 'FAILED') {
    warning = 'Task FAILED, cần User kiểm tra.';
  } else if (slot?.task && slot.status === 'APPROVED' && slot.fixRounds >= 3) {
    warning = 'Đã tới giới hạn 3 vòng sửa, cần User kiểm tra.';
  } else if (retry && work) {
    const label = work.agent === 'codex' ? 'Codex' : 'Claude';
    warning = `${label} chưa nhận lời nhắc, kiểm tra khung terminal`;
  }
  return {
    approve, approved, approvalHint, warning, retry, waiting,
    canResend: retry && state.auto && !!work && state.terminals[work.agent].open,
  };
}

export function step(state: State, event: Event): { state: State; actions: Action[] } {
  const next = { ...state, slot: event.slot === undefined ? state.slot : event.slot };
  const actions: Action[] = [];
  const setTerminal = (agent: Agent, terminal: Terminal) => {
    next.terminals = { ...next.terminals, [agent]: terminal };
  };
  const work = workFor(next.slot);
  // A readable slot that has moved on invalidates the old attempt, including a late Codex acknowledgment.
  if (next.slot && next.attempt && next.attempt.work.key !== work?.key) {
    if (next.attempt.earlyStop && (next.slot.status === 'DONE' || next.slot.status === 'FAILED') &&
      workFor({ ...next.slot, status: 'APPROVED' })?.key === next.attempt.work.key) {
      setTerminal('codex', { ...next.terminals.codex, busy: false });
    }
    next.attempt = null;
  }

  switch (event.type) {
    case 'approve':
      if (work && next.slot?.task === event.task) next.approved = new Set([...next.approved, event.task]);
      break;
    case 'auto':
      next.auto = event.on;
      break;
    case 'terminal':
      setTerminal(event.agent, { open: event.open, busy: false });
      if (!event.open) {
        next.auto = false;
        if (next.attempt?.work.agent === event.agent) next.attempt = { ...next.attempt, deadline: null };
      }
      break;
    case 'manual':
    case 'idle':
      setTerminal(event.agent, { ...next.terminals[event.agent], busy: event.type === 'manual' });
      break;
    case 'hook':
      if (event.event === 'notification' || !next.terminals[event.agent].open) break;
      if (event.agent === 'codex' && event.event === 'stop' &&
        next.attempt?.work.agent === 'codex' && next.attempt.deadline !== null) {
        next.attempt = { ...next.attempt, earlyStop: true };
        break;
      }
      setTerminal(event.agent, { open: true, busy: event.event === 'prompt' });
      if (event.agent === 'claude' && event.event === 'prompt' && next.attempt?.work.agent === 'claude') {
        next.attempt = null;
      }
      break;
    case 'injectFailed':
      if (next.attempt) {
        const { agent } = next.attempt.work;
        setTerminal(agent, { ...next.terminals[agent], busy: false });
        next.attempt = { ...next.attempt, deadline: null };
      }
      break;
  }

  const attempt = next.attempt;
  if (attempt && attempt.deadline !== null && event.now >= attempt.deadline) {
    next.attempt = { ...attempt, deadline: null };
    if (attempt.work.agent === 'codex') {
      setTerminal('codex', { ...next.terminals.codex, busy: false });
    }
  }

  const { approved, canResend, warning } = controls(next);
  if (warning && warning !== controls(state).warning) actions.push({ type: 'warning', message: warning });

  const retry = event.type === 'resend' && canResend;
  if (work && approved && next.auto && next.terminals[work.agent].open &&
    (retry || (!next.terminals[work.agent].busy && !next.sent.has(work.key)))) {
    next.sent = new Set([...next.sent, work.key]);
    setTerminal(work.agent, { open: true, busy: true });
    next.attempt = { work, deadline: event.now + (work.agent === 'claude' ? 15_000 : 120_000) };
    actions.push({ type: 'inject', ...work });
  }
  return { state: next, actions };
}
