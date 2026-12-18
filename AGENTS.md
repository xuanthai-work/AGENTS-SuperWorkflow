> **Chỉ dành cho Codex (Dev).** Claude bỏ qua khối này.
>
> - Trước khi làm, đọc `DEV.md` (bắt buộc tuân thủ) và `justdoit.md` (slot task của bạn).
> - Khi nhận một task code, nạp skill `ponytail` trước khi viết code. Luật nào của Ponytail vướng `DEV.md` thì làm theo `DEV.md` mục 5.

## Architecture decisions

<!--
Mỗi quyết định kiến trúc một dòng gạch đầu dòng, nêu cả "cái gì" lẫn "vì sao".
Quy tắc: task nào tạo quyết định kiến trúc mới thì Dev thêm một dòng vào đây.
Ví dụ kiểu dòng tốt:
- Quyền truy cập chỉ đi qua <cơ chế>, nên UI và API đọc cùng một nguồn sự thật.
-->

- Mỗi CLI dùng một PTY trong tiến trình server để tải lại trang vẫn giữ phiên tương tác.
- Server chỉ nghe loopback và kiểm tra Host cùng Origin của WebSocket và POST để trang web bên ngoài không thể điều khiển terminal.
- Claude dùng hook và Codex dùng `notify` để báo sự kiện cho server từ CLI.
- Chỉ chương trình điều phối chuyển lời giữa hai AI. Chương trình chỉ đọc slot để quyết định lúc chuyển lời và không ghi vào slot.

## Chuẩn UI

- TODO: xem `PRODUCT.md` và `DESIGN.md` (do skill impeccable sinh, khi có).
