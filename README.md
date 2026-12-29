# Club-Equipment — Kho thiết bị CLB

Web app và API nội bộ hỗ trợ chụp ảnh nhận diện, phân loại và quản lý kho thiết bị cho câu lạc bộ (mở rộng được các tính năng cho mượn/giới hạn thiết bị) bằng Codex CLI (`@openai/codex`).

## Yêu cầu

- Node.js (đã kiểm tra trên Windows).
- `@openai/codex` CLI tại `~/.tools/node/node_modules/@openai/codex/bin/codex.js` (có thể chỉnh biến `CODEX` trong `server.js`).
- Quyền/đăng nhập Codex CLI sẵn trên máy chạy server.

## Cài đặt

```powershell
npm install
```

## Chạy server

Đặt biến môi trường `LOCAL_API_KEY` rồi khởi động `server.js`:

```powershell
$env:LOCAL_API_KEY = "mat-khau-api-cua-ban"
node server.js
```

Server mặc định lắng nghe tại `http://127.0.0.1:8317`. Thư mục `data/`, `uploads/` và file `data/devices.json` sẽ được tự động tạo khi chạy lần đầu.

> **Lưu ý khi mở trên điện thoại:** Trình duyệt yêu cầu `localhost` hoặc **HTTPS** để cấp quyền camera. Có thể dùng Cloudflare Tunnel hoặc reverse proxy HTTPS trỏ về `http://127.0.0.1:8317`.

## API endpoints

- `GET /health` — Kiểm tra trạng thái server (không cần key).
- `GET /` — Giao diện web (`public/index.html`, không cần key).
- `GET /api/devices` — Danh sách thiết bị đã lưu (yêu cầu `Authorization: Bearer <LOCAL_API_KEY>`).
- `GET /api/devices/:id/image` — Lấy ảnh của thiết bị (yêu cầu Bearer key).
- `POST /api/classify` — Gửi 1–3 ảnh (base64 data URL) để AI phân loại và lưu thiết bị (yêu cầu Bearer key).
