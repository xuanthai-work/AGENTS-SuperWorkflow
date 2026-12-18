# TASK-003 — Gỡ kẹt khi chờ agent và favicon

- Ngày: 2026-12-18
- Dev: Codex
- QA: Claude
- Kết quả: **PASS**

## Bối cảnh & yêu cầu

Ngắt Claude hoặc Codex bằng Esc có thể không phát tín hiệu `stop`, agent bị coi là `busy` mãi và việc tiếp theo xếp chờ mà trang không nói gì. Trang cần cho User thấy đang chờ ai và cho gỡ kẹt bằng tay (không tự gỡ theo thời gian). Kèm theo: sửa lỗi 404 favicon. Đây cũng là lần chạy thật đầu tiên của vòng tự động TASK-002.

## Thay đổi theo file

- `src/orchestrator.ts`: `controls()` trả thêm `waiting: Agent | null`; sự kiện `idle` đặt `busy = false` rồi áp luật gửi như thường.
- `src/orchestrator.test.ts`: 4 test mới (cho Claude và Codex): điều kiện `waiting`, không tự gỡ sau 10 phút, `idle` gửi lời nhắc đúng một lần.
- `src/server.ts`: `POST /idle` thuộc nhóm điều khiển (bắt buộc `Origin`), 409 khi `waiting` khác agent, ghi nhật ký `User coi <agent> đã rảnh.`; asset `/favicon.svg`.
- `public/index.html`, `public/app.js`: dòng `Đang chờ <agent> xong lượt.` và nút `Coi <agent> đã rảnh`.
- `public/favicon.svg` (mới): hai chấm nối nhau.

## Kết quả kiểm

- `pnpm exec tsc --noEmit`: 0 lỗi (Dev chạy).
- `pnpm test` (QA chạy ngoài sandbox): 27/27 pass.
- Server 4700 đang chứa phiên Claude nên không khởi động lại được. QA chạy bản sao code mới ở cổng 4799 trong scratchpad, CLI giả, slot giả:
  - `GET /favicon.svg` 200 `image/svg+xml`; trang không còn response 4xx hay lỗi console.
  - `POST /idle` thiếu `Origin` 403; sai agent 409; agent không hợp lệ 400.
  - Codex bận + Duyệt + Tự động: hiện `Đang chờ Codex xong lượt.` và nút `Coi Codex đã rảnh`, vẫn còn sau 1,5 giây. Bấm nút: dòng chờ ẩn, nhật ký `User coi Codex đã rảnh.` → `Gửi lời nhắc cho Codex.`, lời nhắc hiện trong terminal Codex.
- Vòng TASK-002 trên CLI thật (server 4700): nhật ký `Duyệt` → `Bật Tự động` → `Gửi lời nhắc cho Codex` → slot `DONE` → `Gửi lời nhắc cho Claude`; Claude nhận `Dev đã xong task trong justdoit.md. Nghiệm thu theo CLAUDE.md.` đúng dấu.

## Ghi chú

- Lần chạy thật hiện cảnh báo `Codex chưa nhận lời nhắc, kiểm tra khung terminal` lúc Codex vẫn đang làm (Codex phát `stop` trước khi slot thành `DONE`). Ngoài phạm vi task này, đã báo User.
- Code mới chỉ có hiệu lực trên server 4700 sau khi User khởi động lại.
