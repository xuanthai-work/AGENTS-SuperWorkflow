# TASK-005: Lệnh `pnpm status`

Ngày: 2026-12-19. Dev: Codex. QA: Claude. Kết quả: **PASS** (không có lượt sửa).

## Bối cảnh & yêu cầu

Xem nhanh slot bằng một dòng gồm mã task, trạng thái, số lần QA trả lại. Dùng lại `parseSlot` trong `src/orchestrator.ts`. Slot `IDLE` thì in `Không có task`. Kèm test.

## Thay đổi

- `src/status.ts` (mới): đọc `justdoit.md` (hoặc đường dẫn ở tham số đầu), in `TASK-NNN | TRẠNG_THÁI | QA trả lại: N`; `IDLE` hoặc không có task thì in `Không có task`; thiếu dòng `Status` thì báo ra stderr và exit 1.
- `src/status.test.ts` (mới): 5 ca, chạy thật lệnh trên slot giả trong thư mục tạm.
- `package.json`: thêm script `status`, thêm test mới vào `test`.

## Gates (Codex chạy)

- `pnpm exec tsc --noEmit`: exit 0.
- `pnpm test`: 38/38 pass (chạy ngoài sandbox vì trong sandbox gặp `spawn EPERM`).

QA chạy thêm `pnpm status` với slot `DONE` và slot `IDLE`.
