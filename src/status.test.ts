import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const cases = [
  {
    name: 'IN_PROGRESS rút gọn mã task và in số vòng QA bằng 0',
    slot: '## Task: TASK-007-ABC\n## Status: IN_PROGRESS',
    stdout: 'TASK-007 | IN_PROGRESS | QA trả lại: 0\n',
  },
  {
    name: 'APPROVED đếm hai vòng QA và giữ nguyên tên task không khớp mẫu',
    slot: '## Task: CHECK-STATUS\n## Status: APPROVED\n### Yêu cầu sửa (QA lần 1)\n### Yêu cầu sửa (QA lần 2)',
    stdout: 'CHECK-STATUS | APPROVED | QA trả lại: 2\n',
  },
  {
    name: 'IDLE bỏ qua dòng trạng thái trong comment mẫu',
    slot: '## Task: (none)\n<!--\n## Status: APPROVED\n-->\n## Status: IDLE',
    stdout: 'Không có task\n',
  },
  {
    name: 'IDLE in Không có task dù có tên task',
    slot: '## Task: TASK-007-ABC\n## Status: IDLE',
    stdout: 'Không có task\n',
  },
  {
    name: 'thiếu trạng thái trả exit code 1 và thông báo ra stderr',
    slot: '## Task: TASK-007-ABC',
    stdout: '',
    stderr: 'Slot không có dòng Status\n',
    exitCode: 1,
  },
];

for (const fixture of cases) {
  test(fixture.name, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'agent-wf-status-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'slot.md');
    writeFileSync(path, fixture.slot, 'utf8');

    const result = spawnSync(process.execPath, ['src/status.ts', path], { encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, fixture.exitCode ?? 0, result.stderr);
    assert.equal(result.stdout, fixture.stdout);
    assert.equal(result.stderr, fixture.stderr ?? '');
  });
}
