# AI LAB — Kho thiết bị CLB

Ứng dụng quản lý thiết bị, kệ, mượn trả và lịch sử thao tác. Thành viên đăng nhập bằng MSSV và PIN do quản lý cấp. DeepSeek hỗ trợ nhận diện ảnh và xử lý câu lệnh quản lý.

## Cài đặt trên máy mới

1. Cài Node.js 24 và chạy `npm ci` tại thư mục dự án.
2. Tạo dự án Supabase riêng. Trên cơ sở dữ liệu trống, chạy lần lượt `lab.sql`, `members.sql` và `member-history.sql` trong SQL Editor. Không chạy lại các tệp này trên kho đang dùng.
3. Tạo thư mục `data` và cấu hình máy chủ theo bảng dưới. Mỗi tệp chứa một giá trị. Có thể dùng biến môi trường thay thế.
4. Chạy `node photos.js` để tạo bucket riêng tư `lab-equipment`, sau đó chạy `node server.js` hoặc mở `Start-AI-LAB.cmd` trên Windows. Lần khởi động đầu với cơ sở dữ liệu trống và thư mục mới tạo 7 tủ trống.

| Tệp trong data/ | Biến môi trường | Nội dung |
| --- | --- | --- |
| supabase-url.txt | SUPABASE_URL | URL dự án Supabase, bắt buộc |
| supabase-key.txt | SUPABASE_SECRET_KEY | Secret key dành riêng cho máy chủ, bắt buộc |
| deepseek-key.txt | DEEPSEEK_API_KEY | Khóa DeepSeek cho nhận diện và chat |
| lan-host.txt | | IPv4 của máy chủ để mở thêm truy cập cùng mạng nội bộ |

## Sử dụng

- Mở [Quản lý](http://127.0.0.1:8317/admin) trên máy chủ. Trang này không yêu cầu mật khẩu. Chỉ cho phép người quản lý sử dụng máy và không chuyển tiếp địa chỉ loopback qua proxy.
- Vào Quản lý → Thành viên để cấp tài khoản. Thành viên mở địa chỉ IPv4 của máy chủ trên cổng 8317. Kết nối HTTP chỉ phù hợp để thử nghiệm trên mạng tin cậy.
- Bật Tự lưu để lưu một thiết bị mỗi ảnh. Chọn Tự động để xếp theo model, tên hoặc thẻ. Nếu chưa xác định được tủ, chọn thủ công.
- Ảnh nhận diện và câu lệnh chat được gửi tới DeepSeek. Kiểm tra đề xuất trước khi duyệt lệnh thay đổi kho.

## Dữ liệu và sao lưu

Supabase lưu dữ liệu kho, thành viên, nhật ký và ảnh. Máy chủ giữ bản sao ảnh trong `uploads/`. Thư mục `data/` chứa cấu hình riêng, mã truy cập nội bộ, phiên đăng nhập và bí mật dùng để xác minh PIN trong `sessions.sqlite`. Khi chuyển máy, dừng máy chủ cũ và sao lưu an toàn cả hai thư mục. Nếu mất bí mật xác minh, cần đặt lại PIN. Chỉ chạy một máy chủ trên mỗi kho.

Git không chứa dữ liệu vận hành. Không đưa tệp cấu hình, bản sao cơ sở dữ liệu hoặc ảnh thiết bị vào commit.
