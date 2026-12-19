# Agent_wf — lộ trình

## Mục tiêu

Web chạy trên máy User, nối Claude (BA/QA) và Codex (Dev) qua `justdoit.md`, để User không phải chuyển tiếp tay. Dùng cho việc code của chính User. Human gate: lên ý tưởng, duyệt plan, test.

## Đã chốt

- Trang web hiển thị hai **terminal thật** (CLI chạy tương tác), không gọi ngầm `claude -p` / `codex exec`. Lý do: giữ đủ tính năng CLI, thấy AI đang làm gì, chen lời được, không mở thêm cửa sổ trong Warp.
- Chương trình điều phối là code thường (không dùng AI), theo dõi `justdoit.md` và gõ lời nhắc một dòng vào đúng terminal.
- **Context:** phiên sống liên tục, không resume/continue cho mỗi lượt. User tự dùng `/context`, `/compact`, `/clear` (Claude) và `/new` (Codex).

## Đề xuất, chờ User chọn

- Task mới thì Codex bắt đầu phiên mới (`/new`), giữ phiên qua các vòng sửa của task đó. Phiên Claude BA để User tự quản vì đang chứa phần bàn ý tưởng.
- Giới hạn 3 vòng FAIL rồi gọi User.

## Các chặng

1. **Thử nghiệm** (TASK-001): hai terminal trong trình duyệt, gõ lời nhắc tự động, nhận tín hiệu AI đã xong lượt.
2. Vòng tự động theo trạng thái slot, nút Duyệt / Dừng, giới hạn vòng.
3. Bảng theo dõi: bước hiện tại, file đã đổi, diff. Hiện % context nếu tìm được nguồn số liệu tin cậy.
4. Hình ảnh hóa sinh động.

## Đổi hướng (2026-12-19)

User thấy web khó dùng hơn CLI và chỉ cần giao việc rồi nhận kết quả. Bỏ hướng web: Claude trong terminal tự gọi `codex exec` (`CLAUDE.md` mục 4b). Code web (TASK-001..004) giữ lại, không phát triển tiếp; các chặng trên không còn hiệu lực.

## Phát hiện từ TASK-001 (cần xử lý ở chặng 2)

- Gõ tự động khi CLI đang hiện hộp thoại thì Enter sẽ **chọn luôn mục mặc định** (đã xảy ra: chấp nhận "Trust this folder" của Codex). Chỉ được gõ khi chắc CLI đang ở khung chat; không chắc thì chờ User.
- Enter sau khi gõ tự động **không phải lúc nào cũng gửi** trong Codex: một dòng gửi qua `/inject` nằm lại trong ô chat và bị gộp với lời nhắc sau. Nguyên nhân chưa rõ. Chặng 2 phải xác nhận lời nhắc đã được gửi (qua tín hiệu từ CLI), không chỉ dựa vào HTTP 204.
- Gửi `/inject` từ shell trên Windows làm **hỏng dấu tiếng Việt** (`bằng mấy` thành `b?ng m?y`); gửi từ trình duyệt thì đúng. Chương trình điều phối phải tự gửi bằng UTF-8, không qua tham số dòng lệnh.
- Bấm Duyệt khi "Tự động" đang tắt: nút biến mất, không gửi và không nói gì, User tưởng hỏng. Cần dòng "Đã duyệt, bật Tự động để gửi" (hoặc Duyệt thì bật luôn). (Gặp ở lần chạy thật đầu tiên.)
- **Cảnh báo giả** "Codex chưa nhận lời nhắc" lúc 21:50:05 khi Codex đang làm (xong lúc 21:51). Chưa tới hạn 120 giây, nên chỉ có thể do nhận `stop` khi slot còn `APPROVED`. Giả thuyết chưa kiểm: `notify` của Codex bắn cả cho lượt phụ (ví dụ đặt tên phiên). Nếu đúng thì chương trình còn tưởng Codex đã rảnh khi nó đang làm. Cần ghi lại payload của `notify` để xác minh.
