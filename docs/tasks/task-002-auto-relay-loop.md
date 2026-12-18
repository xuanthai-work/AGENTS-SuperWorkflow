# TASK-002 — Vòng chuyển tiếp tự động

- Ngày: 2026-12-18
- Dev: Codex
- QA: Claude
- Kết quả: **PASS** (User đồng ý chuyển 2 tiêu chí chạy thật sang TASK-003)

## Bối cảnh & yêu cầu

Chương trình đọc `justdoit.md` và gọi đúng AI; User chỉ còn duyệt và test. Phải xác nhận lời nhắc đã được nhận và chỉ gõ khi an toàn.

## Thay đổi theo file

- `src/orchestrator.ts`: luật chuyển tiếp thuần hàm, `parseSlot`.
- `src/orchestrator.test.ts`: 21 test.
- `src/server.ts`: đọc slot mỗi giây, `/approve`, `/auto`, `/resend`, WebSocket `/state`.
- `public/index.html`, `public/app.js`: thanh điều khiển và nhật ký.
- `scripts/notify.mjs`, `.claude/settings.json`: tín hiệu `prompt`.
- `package.json`: thêm file test.
- `AGENTS.md`: một quyết định kiến trúc.

## Kết quả kiểm

- `pnpm exec tsc --noEmit`: 0 lỗi.
- `pnpm test`: 23/23, tự thoát.
- Slot giả, không mở CLI: nút Duyệt, giới hạn 3 vòng, `FAILED`, request thiếu/sai Origin bị 403, task sai bị 409.

## Chưa kiểm (chuyển sang TASK-003)

- Duyệt → Codex → `DONE` → Claude nghiệm thu trên CLI thật.
- Lời nhắc tự động đúng dấu tiếng Việt trên CLI thật.

## Hạn chế đã biết

- Ngắt CLI bằng Esc có thể không phát `stop`, agent bị coi là bận mãi. Lỗ hổng của đặc tả, xử lý ở TASK-003.
- Origin không xác thực danh tính: tiến trình cục bộ vẫn tự đặt header được.
