import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controls, initialState, parseSlot, step, type Slot } from './orchestrator.ts';

const approved: Slot = { task: 'TASK-002', status: 'APPROVED', fixRounds: 0 };
const done = { ...approved, status: 'DONE' };
const codex = { type: 'inject', agent: 'codex', text: 'Đọc DEV.md và justdoit.md rồi làm task.' };
const fix = { type: 'inject', agent: 'codex', text: 'Đọc lại justdoit.md, sửa theo mục Yêu cầu sửa mới nhất.' };
const claude = { type: 'inject', agent: 'claude', text: 'Dev đã xong task trong justdoit.md. Nghiệm thu theo CLAUDE.md.' };

function ready(isApproved = true) {
  const state = initialState();
  state.auto = true;
  state.terminals = { codex: { open: true, busy: false }, claude: { open: true, busy: false } };
  if (isApproved) state.approved = new Set(['TASK-002']);
  return state;
}

test('parseSlot selects the first real headings and counts QA rounds', () => {
  const text = [
    '## Task: TASK-002', '## Status: APPROVED', '## Status: FAILED',
    '### Yêu cầu sửa (QA lần 1)', '### Yêu cầu sửa (QA lần 2)',
    '<!--', '## Task: TEMPLATE', '## Status: DRAFT', '### Yêu cầu sửa (QA lần N)', '-->',
  ].join('\r\n');
  assert.deepEqual(parseSlot(text), { ...approved, fixRounds: 2 });
  assert.deepEqual(parseSlot('## Task: (none)\n## Status: IDLE'), { task: null, status: 'IDLE', fixRounds: 0 });
  assert.equal(parseSlot('## Task: TASK-002\n<!--\n## Status: APPROVED\n-->'), null);
});

const rules = [
  { status: 'APPROVED', rounds: 0, approved: false, button: 'Duyệt & giao Codex' },
  { status: 'APPROVED', rounds: 0, approved: true, inject: codex },
  { status: 'APPROVED', rounds: 1, approved: true, inject: fix },
  { status: 'APPROVED', rounds: 2, approved: true, inject: fix },
  { status: 'APPROVED', rounds: 2, approved: false, button: 'Duyệt & giao Codex' },
  { status: 'APPROVED', rounds: 3, approved: true, warning: /giới hạn 3 vòng/ },
  { status: 'DONE', rounds: 0, approved: true, inject: claude },
  { status: 'DONE', rounds: 0, approved: false, button: 'Duyệt & giao nghiệm thu' },
  { status: 'FAILED', rounds: 0, approved: true, warning: /FAILED/ },
  { status: 'DRAFT', rounds: 0, approved: true },
  { status: 'IN_PROGRESS', rounds: 0, approved: true },
  { status: 'IDLE', rounds: 0, approved: true },
];

for (const rule of rules) {
  test(`${rule.status}, vòng ${rule.rounds}, đã duyệt: ${rule.approved}`, () => {
    const slot = { ...approved, status: rule.status, fixRounds: rule.rounds };
    const result = step(ready(rule.approved), { type: 'tick', now: 0, slot });
    const injections = result.actions.filter((action) => action.type === 'inject');
    assert.deepEqual(injections.map(({ key, ...action }) => action), rule.inject ? [rule.inject] : []);
    assert.equal(controls(result.state).approve, rule.button ?? null);
    const warnings = result.actions.filter((action) => action.type === 'warning');
    if (rule.warning) assert.match(warnings[0]?.message ?? '', rule.warning);
    else assert.deepEqual(warnings, []);
  });
}

test('approval waits with auto off and until the terminal opens', () => {
  const start = step(initialState(), { type: 'approve', task: 'TASK-002', slot: approved, now: 0 });
  assert.equal(start.state.auto, false);
  assert.deepEqual(start.actions, []);
  assert.equal(controls(start.state).approvalHint, 'Đã duyệt. Bật "Tự động" để gửi.');
  assert.equal(controls(start.state).warning, null);
  const enabled = step(start.state, { type: 'auto', on: true, now: 1 });
  assert.deepEqual(enabled.actions, []);
  assert.equal(controls(enabled.state).approvalHint, null);
  const opened = step(enabled.state, { type: 'terminal', agent: 'codex', open: true, now: 2 });
  assert.equal(opened.actions[0]?.type, 'inject');
  const other = step(start.state, { type: 'tick', now: 2, slot: { ...approved, task: 'OTHER' } });
  assert.equal(controls(other.state).approved, false);
  assert.equal(controls(other.state).approvalHint, null);
  const paused = step(opened.state, { type: 'auto', on: false, now: 3 });
  assert.equal(controls(paused.state).approvalHint, null);
});

test('deduplicates every tuple across rereads and status changes', () => {
  const first = step(ready(), { type: 'tick', slot: approved, now: 0 });
  assert.equal(first.actions[0]?.type, 'inject');
  const repeated = step(first.state, { type: 'tick', slot: approved, now: 1000 });
  assert.deepEqual(repeated.actions, []);
  const acked = step(repeated.state, { type: 'hook', event: 'stop', agent: 'codex', now: 2000,
    slot: { ...approved, status: 'IN_PROGRESS' } });
  assert.deepEqual(acked.actions, []);
  const reverted = step(acked.state, { type: 'tick', slot: approved, now: 3000 });
  assert.deepEqual(reverted.actions, []);
  const revision = step(reverted.state, { type: 'tick', slot: { ...approved, fixRounds: 1 }, now: 4000 });
  assert.equal(revision.actions[0]?.type, 'inject');
});

test('busy waits through notification, then sends on stop', () => {
  const busy = step(ready(), { type: 'hook', event: 'prompt', agent: 'claude', now: 0, slot: done });
  assert.deepEqual(busy.actions, []);
  const notified = step(busy.state, { type: 'hook', event: 'notification', agent: 'claude', now: 1000 });
  assert.equal(notified.state.terminals.claude.busy, true);
  assert.deepEqual(notified.actions, []);
  const stopped = step(notified.state, { type: 'hook', event: 'stop', agent: 'claude', now: 2000 });
  assert.equal(stopped.actions[0]?.type, 'inject');
});

for (const [slot, agent, prompt] of [[approved, 'codex', codex], [done, 'claude', claude]] as const) {
  test(`waits for busy ${agent} only when unsent work can be queued`, () => {
    const { state } = step(ready(), { type: 'manual', agent, now: 0, slot });
    assert.equal(controls(state).waiting, agent);
    assert.equal(controls({ ...state, auto: false }).waiting, null);
    assert.equal(controls({ ...state, approved: new Set() }).waiting, null);
    assert.equal(controls({ ...state, slot: null }).waiting, null);
    const terminals = { ...state.terminals, [agent]: { open: false, busy: true } };
    assert.equal(controls({ ...state, terminals }).waiting, null);

    const sent = step(ready(), { type: 'tick', now: 0, slot });
    const { attempt } = sent.state;
    assert.ok(attempt);
    assert.equal(controls(sent.state).waiting, null);
    assert.equal(controls({ ...sent.state, attempt: null }).waiting, null);
    assert.equal(controls({ ...state, attempt }).waiting, null);
    assert.equal(controls({ ...state, attempt: { ...attempt, deadline: null } }).waiting, agent);
  });

  test(`marking ${agent} idle sends the queued prompt once`, () => {
    const { state } = step(ready(), { type: 'manual', agent, now: 0, slot });
    const late = step(state, { type: 'tick', now: 600_000 });
    assert.deepEqual(late.actions, []);
    assert.equal(controls(late.state).waiting, agent);

    const idle = step(late.state, { type: 'idle', agent, now: 600_001 });
    assert.deepEqual(idle.actions.filter((action) => action.type === 'inject').map(({ key, ...action }) => action), [prompt]);
    assert.equal(controls(idle.state).waiting, null);
    assert.deepEqual(step(idle.state, { type: 'idle', agent, now: 600_002 }).actions, []);
  });
}

for (const [slot, timeout] of [[done, 15_000], [approved, 120_000]] as const) {
  test(`${slot.status} times out at ${timeout}ms and retries only by request`, () => {
    const first = step(ready(), { type: 'tick', slot, now: 0 });
    const early = step(first.state, { type: 'tick', now: timeout - 1 });
    assert.deepEqual(early.actions, []);
    const expired = step(early.state, { type: 'tick', now: timeout });
    assert.equal(expired.actions[0]?.type, 'warning');
    assert.equal(controls(expired.state).canResend, true);
    assert.deepEqual(step(expired.state, { type: 'tick', now: timeout + 1 }).actions, []);

    const paused = step(expired.state, { type: 'auto', now: timeout + 1, on: false });
    assert.deepEqual(step(paused.state, { type: 'resend', now: timeout + 2 }).actions, []);
    const retried = step(expired.state, { type: 'resend', now: timeout + 2 });
    assert.deepEqual(retried.actions, first.actions);
    assert.equal(controls(retried.state).retry, false);
  });
}

test('Claude prompt acknowledges receipt and keeps Claude busy', () => {
  const sent = step(ready(), { type: 'tick', slot: done, now: 0 });
  const prompt = step(sent.state, { type: 'hook', event: 'prompt', agent: 'claude', now: 1000 });
  assert.equal(prompt.state.attempt, null);
  assert.equal(prompt.state.terminals.claude.busy, true);
  assert.deepEqual(step(prompt.state, { type: 'tick', now: 15_000 }).actions, []);
});

test('Codex stop leaves an unacknowledged prompt busy until the deadline', () => {
  const sent = step(ready(), { type: 'tick', slot: approved, now: 0 });
  const stopped = step(sent.state, { type: 'hook', event: 'stop', agent: 'codex', now: 1000 });
  assert.deepEqual(stopped.actions, []);
  assert.equal(stopped.state.terminals.codex.busy, true);
  assert.equal(controls(stopped.state).canResend, false);
  const early = step(stopped.state, { type: 'tick', now: 119_999 });
  assert.deepEqual(early.actions, []);
  assert.equal(early.state.terminals.codex.busy, true);
  const expired = step(early.state, { type: 'tick', now: 120_000 });
  assert.equal(expired.actions[0]?.type, 'warning');
  assert.equal(expired.state.terminals.codex.busy, false);
  assert.equal(controls(expired.state).canResend, true);
  assert.deepEqual(step(expired.state, { type: 'resend', now: 120_001 }).actions, sent.actions);
});

test('a temporarily unreadable slot does not turn a Codex stop into a warning', () => {
  const sent = step(ready(), { type: 'tick', slot: approved, now: 0 });
  const stopped = step(sent.state, { type: 'hook', event: 'stop', agent: 'codex', slot: null, now: 1000 });
  const readAgain = step(stopped.state, { type: 'tick', slot: approved, now: 2000 });
  assert.deepEqual(readAgain.actions, []);
  assert.equal(readAgain.state.terminals.codex.busy, true);
});

for (const status of ['DONE', 'FAILED', 'IN_PROGRESS']) {
  test(`Codex acknowledges ${status} after an early stop`, () => {
    const sent = step(ready(), { type: 'tick', slot: approved, now: 0 });
    const stopped = step(sent.state, { type: 'hook', event: 'stop', agent: 'codex', now: 1000 });
    const acked = step(stopped.state, { type: 'tick', slot: { ...approved, status }, now: 2000 });
    assert.equal(acked.state.terminals.codex.busy, status === 'IN_PROGRESS');
    if (status === 'DONE') {
      assert.deepEqual(acked.actions.map(({ type }) => type), ['inject']);
      assert.equal(acked.state.attempt?.work.agent, 'claude');
    } else {
      assert.equal(acked.state.attempt, null);
    }
    const finished = step(acked.state, { type: 'hook', event: 'stop', agent: 'codex', now: 3000 });
    assert.equal(finished.state.terminals.codex.busy, false);
  });
}

test('Codex stays busy when the slot finishes before any stop', () => {
  const sent = step(ready(), { type: 'tick', slot: approved, now: 0 });
  const acked = step(sent.state, { type: 'tick', slot: done, now: 1000 });
  assert.equal(acked.state.terminals.codex.busy, true);
  const stopped = step(acked.state, { type: 'hook', event: 'stop', agent: 'codex', now: 2000 });
  assert.equal(stopped.state.terminals.codex.busy, false);
});

test('replacing a closed terminal requires re-enabling auto', () => {
  const first = step(ready(), { type: 'terminal', agent: 'codex', open: false, now: 0, slot: approved });
  const reopened = step(first.state, { type: 'terminal', agent: 'codex', open: true, now: 1 });
  assert.equal(reopened.state.auto, false);
  assert.deepEqual(reopened.actions, []);
});
