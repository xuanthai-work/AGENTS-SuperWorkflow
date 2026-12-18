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
