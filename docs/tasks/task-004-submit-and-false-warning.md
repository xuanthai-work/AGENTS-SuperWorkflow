# TASK-004 — Gửi được Enter cho Codex, hết cảnh báo giả, nhắc bật Tự động

- **Ngày**: 2026-12-19
- **Dev**: Codex
- **Kết quả**: PASS

## Bối cảnh & yêu cầu

Lần chạy vòng tự động đầu tiên lộ ba lỗi: lời nhắc nằm lại trong ô chat Codex; cảnh báo giả "Codex chưa nhận lời nhắc"; bấm Duyệt khi "Tự động" tắt thì trang không nói gì.

## Thay đổi

- `src/pty.ts`: spawn Codex thêm `-c disable_paste_burst=true`; `inject` nhận `delayMs` (mặc định 200).
- `src/server.ts`: trễ Enter 1000 ms cho Codex, 200 ms cho Claude; in `detail` của hook ra log (cắt 300 ký tự, lọc ký tự điều khiển).
- `src/orchestrator.ts`: `stop` của Codex khi lượt gửi chưa được xác nhận thì bỏ qua; quá 120 giây mới cảnh báo và đặt rảnh; thêm `approvalHint`.
- `scripts/notify.mjs`: gửi kèm `thread-id`, `turn-id`, 60 ký tự đầu của input cuối.
- `public/app.js`, `public/index.html`: hiện dòng "Đã duyệt".
- `src/pty.test.ts`, `src/orchestrator.test.ts`: test cho độ trễ và các luồng `stop`.

## Gates

- `pnpm exec tsc --noEmit`: 0 lỗi.
- `pnpm test` (QA, ngoài sandbox): 33/33 pass.

## Chưa kiểm (cần server thật)

- Lời nhắc cho Codex ở phiên mới tự được gửi đi.
- Không còn cảnh báo giả; `detail` của `stop` sớm cho biết nguồn (nguyên nhân gốc vẫn là giả thuyết).
- Dòng "Đã duyệt" trên trình duyệt.
