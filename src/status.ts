import { readFileSync } from 'node:fs';
import { parseSlot } from './orchestrator.ts';

const slot = parseSlot(readFileSync(process.argv[2] ?? 'justdoit.md', 'utf8'));

if (!slot) {
  console.error('Slot không có dòng Status');
  process.exitCode = 1;
} else if (slot.status === 'IDLE' || slot.task === null) {
  console.log('Không có task');
} else {
  const task = /^TASK-\d+/.exec(slot.task)?.[0] ?? slot.task;
  console.log(`${task} | ${slot.status} | QA trả lại: ${slot.fixRounds}`);
}
