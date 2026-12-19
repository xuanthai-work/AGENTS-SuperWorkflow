# AGENTS SuperWorkflow

Quy trình để hai AI agent cùng làm một dự án: **Claude** phân tích yêu cầu và nghiệm thu, **Codex** viết code. Bạn chỉ làm việc với Claude trong terminal: giao việc, duyệt đặc tả, nhận kết quả.

## Cách hoạt động

```mermaid
flowchart LR
    U([Bạn]) -->|yêu cầu| S[Claude viết đặc tả]
    S -->|bạn duyệt| D[Codex viết code]
    D --> Q{Claude nghiệm thu}
    Q -->|FAIL, tối đa 3 lượt sửa| D
    Q -->|PASS| C[Commit và báo cáo]
```

- Claude gọi Codex bằng `codex exec`, không cần mở Codex hay chuyển lời bằng tay.
- Hai bên trao đổi qua một file task duy nhất (`justdoit.md`, không đưa vào git).
- Phiên Codex được giữ qua các lượt; khi context từ 30% trở lên, task mới mở phiên mới.
- Claude không viết code ứng dụng, Codex không commit, không bên nào tự push.

## Yêu cầu

- [Claude Code](https://claude.com/claude-code) và Codex CLI, đã đăng nhập
- Git
- Node.js 22 và pnpm 10

## Bắt đầu

```bash
pnpm install
claude
```

Sau đó nói yêu cầu của bạn. Thêm "làm luôn" nếu muốn bỏ bước duyệt đặc tả.

## Cấu trúc

| Đường dẫn | Nội dung |
| :-------- | :------- |
| `CLAUDE.md` | Quy trình của Claude (BA và QA) |
| `DEV.md` | Quy tắc của Codex (Dev) |
| `AGENTS.md` | Quyết định kiến trúc |
| `roadmap.md` | Hướng phát triển |
| `docs/` | [Lịch sử task](docs/task-history.md) và hồ sơ nghiệm thu |
| `src/`, `public/`, `scripts/` | Bản web điều phối (ngừng phát triển) |

## Kiểm tra

```bash
pnpm exec tsc --noEmit
pnpm test
```

## Bản web điều phối

Phiên bản đầu nhúng hai terminal vào trình duyệt, chạy bằng `pnpm start` tại `http://127.0.0.1:4700`. Mã được giữ lại để tham khảo, quy trình hiện tại không cần đến.
