# PAOS Web Lite (PWA Cộng đồng)

Phiên bản Web/PWA nhẹ, **100% chạy trên trình duyệt (client-only)** của **PAOS (PersonalAIOS)** — dùng cho máy tính (Windows/Mac/Linux) và iPhone/Android mà không cần máy chủ trung gian.

## Tính năng chính
* **BYOK (Bring Your Own Key):** Hỗ trợ DeepSeek, Google Gemini, OpenAI, Anthropic Claude, Ollama (AI offline trên PC) và mọi điểm cuối OpenAI-compatible. Khóa API chỉ lưu trong trình duyệt của bạn.
* **Chạy offline lệnh ngắn & PWA:** Ghi chú, thêm việc, tính toán an toàn, xem giờ hoạt động ngay cả khi không có mạng; có thể cài lên màn hình chính (PWA).
* **Tương thích chuẩn `.paos` và `.paos-kynang`:** Dùng chung lõi `PaosNao` với ứng dụng PAOS Android, tích hợp sẵn Chợ kỹ năng cộng đồng (kiểm tra SHA-256 trước khi nạp).
* **Quản lý nhiều hội thoại, Ghi chú/Buổi học & Sao lưu:** Tìm kiếm hội thoại không dấu, đính kèm tệp văn bản, xuất ghi chú `.md`, sao lưu toàn bộ dữ liệu ra `.json` (mặc định không xuất khóa API).

## Chạy thử trên máy cá nhân
```bash
npx serve .
# hoặc dùng Python:
python -m http.server 8080
```
Mở `http://localhost:8080` trên trình duyệt.

## Triển khai miễn phí lên cộng đồng (0 đồng server)
* **GitHub Pages:** Đẩy thư mục này lên một kho GitHub mới → *Settings → Pages → Source: Deploy from a branch (`main` / `/root`)*.
* **Cloudflare Pages:** Kết nối kho GitHub → Framework preset: *None*, Build output directory: `.`.

## Kiểm thử tự động
```bash
node tests/paos-web.test.js
```

## Điều khoản & Giấy phép
* Mã nguồn phát hành theo giấy phép **Apache-2.0** (xem `LICENSE`). Bản fork cần đổi tên, không dùng tên thương hiệu và biểu tượng PAOS.
* **Cảnh báo y khoa:** Nội dung liên quan đến y khoa chỉ mang tính tham khảo học tập, không dùng để chẩn đoán hay điều trị.
