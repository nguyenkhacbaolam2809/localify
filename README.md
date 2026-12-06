# Localify

Localify là trình phát nhạc web chạy hoàn toàn trên máy cá nhân hoặc mạng LAN. Máy chủ đọc trực tiếp file nhạc từ ổ cứng, lưu metadata vào SQLite và stream qua HTTP `206 Partial Content` để tua mượt các file dung lượng lớn như FLAC hay WAV. Toàn bộ font chữ, icon và ảnh bìa mặc định đều nằm sẵn trong mã nguồn, không gọi CDN hay dịch vụ ngoài Internet.

## Tính năng chính

Localify quét đệ quy các thư mục nhạc bạn chọn (hỗ trợ `.mp3`, `.flac`, `.wav`, `.ogg`, `.m4a`), trích xuất tag ID3/Vorbis và lưu ảnh bìa vào cache đĩa theo mã SHA-256 để tránh trùng lặp. Ứng dụng chỉ đọc file gốc và không bao giờ sửa hay xóa file nhạc trên ổ cứng.

Trên trình duyệt, giao diện chia làm ba cột với danh sách bài hát dùng virtual scroll để cuộn mượt khi thư viện lên tới hàng nghìn bài. Bạn có thể tìm kiếm offline theo tên bài hát, nghệ sĩ hoặc album, tạo và sắp xếp playlist, xem lời bài hát đồng bộ từ file `.lrc` đặt cùng thư mục, chỉnh Equalizer 10-band qua Web Audio API, đổi tốc độ phát từ `0.5x` đến `2.0x` và đặt hẹn giờ tắt nhạc.

## Yêu cầu hệ thống

- Node.js 22 trở lên và npm.

## Cài đặt

Clone repository về máy và cài các gói phụ thuộc (chỉ cần kết nối mạng một lần ở bước này):

```bash
npm install
```

Sau khi cài xong, toàn bộ quá trình chạy, quét nhạc và phát nhạc đều hoạt động offline.

## Chạy ứng dụng

### Chế độ phát triển (localhost)

Chạy đồng thời máy chủ Fastify (cổng `3001`) và giao diện Vite (cổng `5173`):

```bash
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`. Cơ sở dữ liệu SQLite (`server/data/localify.db`) và thư mục cache ảnh bìa (`server/cache/covers/`) sẽ tự động được tạo khi khởi động lần đầu.

### Build và chạy cho mạng LAN

Nếu muốn mở nhạc trên điện thoại hoặc máy tính bảng trong cùng mạng Wi-Fi, build mã nguồn trước:

```bash
npm run build
```

Sau đó khởi chạy backend lắng nghe trên toàn bộ card mạng bằng biến môi trường `HOST`:

```bash
HOST=0.0.0.0 PORT=3001 npm run start -w server
```

Ở một cửa sổ terminal khác, chạy preview giao diện với cờ `--host`:

```bash
npm run preview -w client -- --host
```

Khi đó các thiết bị khác trong nhà có thể truy cập theo địa chỉ IP LAN của máy chủ ở cổng `4173`. Hàng đợi phát, cấu hình Equalizer, tốc độ phát và Sleep Timer được lưu riêng trên `localStorage` của từng trình duyệt nên các thiết bị không ghi đè trạng thái của nhau.

## Cấu hình đường dẫn thư mục nhạc

1. Mở Localify trên trình duyệt và chọn mục **Thư mục nhạc** ở thanh bên trái.
2. Nhập đường dẫn tuyệt đối tới thư mục chứa nhạc trên máy (ví dụ `/home/ten_ban/Music` hoặc `D:\Music`) và tên gợi nhớ nếu muốn.
3. Nhấn **Thêm & Quét**. Thanh tiến độ sẽ hiển thị số file đã xử lý.

Nếu có file lời bài hát `.lrc` cùng tên đặt cạnh file nhạc (ví dụ `bai-hat.flac` đi kèm `bai-hat.lrc`), Localify sẽ tự nhận diện để hiển thị trong tab **Lyrics**. Khi bạn thêm hoặc xóa file nhạc trong thư mục, chỉ cần nhấn **Quét lại**; các file không thay đổi thời gian sửa (`mtime`) sẽ được bỏ qua để rút ngắn thời gian quét.

## Biến môi trường tùy chọn (Backend)

Nếu muốn đổi nơi lưu database hoặc thư mục cache ảnh bìa, bạn có thể truyền các biến sau khi chạy `server`:

| Biến | Mặc định | Ý nghĩa |
| :--- | :--- | :--- |
| `PORT` | `3001` | Cổng HTTP của Fastify |
| `HOST` | `127.0.0.1` | Địa chỉ bind mạng (`0.0.0.0` để mở qua LAN) |
| `LOCALIFY_DATA_DIR` | `server/data` | Thư mục chứa file SQLite |
| `LOCALIFY_DB_PATH` | `server/data/localify.db` | Đường dẫn trực tiếp tới file SQLite |
| `LOCALIFY_CACHE_DIR` | `server/cache` | Thư mục lưu cache ảnh bìa (`covers/`) |

## Kiểm tra mã nguồn và test

```bash
npm run typecheck
npm test -w server
npm run build
```
