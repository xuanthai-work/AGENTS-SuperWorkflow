# TASK-001 — Thử nghiệm: hai terminal Claude và Codex trong trình duyệt

- Ngày: 2026-12-18
- Dev: Codex
- QA: Claude
- Kết quả: **PASS** (thử nghiệm, còn 2 lỗi chuyển sang chặng 2)

## Bối cảnh & yêu cầu

Trả lời ba câu trên Windows: hiện được CLI tương tác thật trong trình duyệt không, server gõ một dòng thì CLI có gửi đi không, CLI có tự báo xong lượt không.

## Thay đổi theo file

- `package.json`, `pnpm-lock.yaml`, `tsconfig.json`: khởi tạo dự án Node 22 + TypeScript.
- `src/server.ts`: HTTP + WebSocket trên loopback, kiểm Host/Origin, `/inject`, `/hook`.
- `src/pty.ts`: mở PTY cho `claude` / `codex`, gõ một dòng.
- `src/pty.test.ts`: smoke test PTY.
- `public/index.html`, `public/app.js`: hai khung terminal.
- `scripts/notify.mjs`, `.claude/settings.json`: tín hiệu xong lượt.
- `AGENTS.md`: ba quyết định kiến trúc.
- `.gitignore`: thêm `node_modules/`.

## Kết quả kiểm

- `pnpm exec tsc --noEmit`: 0 lỗi.
- `pnpm test`: 2/2 đạt, tự thoát (có dòng nhiễu `AttachConsole failed` từ `node-pty`).
- Claude QA: hiện CLI Claude, gửi lời nhắc, tín hiệu xong lượt, tải lại không sinh tiến trình mới, Origin lạ bị 403.
- User: gõ tay được cả hai terminal; Codex nhận lời nhắc, trả lời và báo xong lượt.
- Chưa kiểm: hook `Notification` của Claude.

## Vòng sửa

1. Sandbox Codex chặn mạng, QA cài dependencies thay.
2. Test không tự thoát, sửa bằng `terminal.kill()` trong `context.after`.

## Còn lại cho chặng 2

Xem `roadmap.md`, mục "Phát hiện từ TASK-001".
