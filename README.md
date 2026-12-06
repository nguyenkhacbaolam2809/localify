# Localify

![Offline-First](https://img.shields.io/badge/Offline--First-100%25-1DB954?style=flat-square)
![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify)
![SQLite](https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)

Localify là trình phát nhạc web tự lưu trữ (self-hosted) chạy trên máy cá nhân hoặc mạng LAN gia đình. Máy chủ Node.js đọc trực tiếp file nhạc từ ổ cứng, lưu metadata vào SQLite và phát qua HTTP `206 Partial Content` để tua mượt các file dung lượng lớn. Giao diện web đóng gói sẵn toàn bộ icon, font hệ thống và ảnh bìa mặc định để hoạt động mà không cần Internet.

## Ảnh chụp thực tế

### Giao diện chính và lời bài hát đồng bộ

![Localify Home](docs/screenshots/home.png)

### Bộ chỉnh âm Equalizer 10-band

![Localify Equalizer](docs/screenshots/equalizer.png)

### Tìm kiếm và tải MP3 từ YouTube

![Localify YouTube Downloader](docs/screenshots/youtube-dl.png)

## Tính năng chính

Localify quét đệ quy các thư mục chứa file `.mp3`, `.flac`, `.wav`, `.ogg` và `.m4a`. Khi quét, chương trình đọc tag ID3/Vorbis bằng `music-metadata`, tách ảnh bìa ra thư mục cache trên đĩa theo mã SHA-256 để tránh trùng lặp, đồng thời giữ nguyên toàn bộ file nhạc gốc ở chế độ chỉ đọc. Những lần quét lại sau đó bỏ qua file không thay đổi thời gian sửa đổi (`mtime`) và tự động xóa bản ghi của các file đã bị gỡ khỏi đĩa.

Trình phát nhạc hỗ trợ tua tức thì nhờ HTTP Range Requests (`206 Partial Content`), điều chỉnh tốc độ từ `0.5x` đến `2.0x` mà không méo giọng (`preservesPitch`), hẹn giờ tắt nhạc (`Sleep Timer`), và xử lý âm thanh qua Web Audio API với Equalizer 10-band (`32Hz` đến `16kHz`) cùng 7 cấu hình có sẵn. Nếu thư mục chứa file `.lrc` trùng tên với bài hát, lời bài hát sẽ chạy đồng bộ theo thời gian thực và cho phép bấm vào từng câu để tua.

Ở phần quản lý thư viện, giao diện dùng `@tanstack/react-virtual` để cuộn mượt hàng nghìn bài hát, hỗ trợ tìm kiếm offline theo tên bài, nghệ sĩ hoặc album, tạo và sắp xếp lại playlist, đánh dấu bài yêu thích và xem ba danh sách tự động gồm bài hát yêu thích, nghe nhiều nhất và mới thêm gần đây. Khi có kết nối mạng, tab **Tải từ YouTube** dùng `yt-dlp` và `ffmpeg` để tìm kiếm, theo dõi tiến độ tải qua Server-Sent Events (SSE) rồi lưu thẳng file MP3 vào thư viện.

## Yêu cầu hệ thống

- Node.js 22 trở lên và npm.
- `yt-dlp` và `ffmpeg` (chỉ bắt buộc nếu dùng tính năng tìm kiếm và tải MP3 từ YouTube).

## Cài đặt và chạy ứng dụng

Clone mã nguồn về máy và cài đặt các gói phụ thuộc (chỉ cần mạng ở bước này):

```bash
git clone https://github.com/nguyenkhacbaolam2809/localify.git
cd localify
npm install
```

### Chạy chế độ phát triển (Development)

Khởi chạy đồng thời backend Fastify (cổng `3001`) và frontend Vite (cổng `5173`):

```bash
npm run dev
```

Mở trình duyệt tại `http://localhost:5173`.

### Chạy bản Production (1 cổng duy nhất)

Build frontend và backend rồi khởi chạy toàn bộ ứng dụng trên một cổng duy nhất (mặc định `3000`):

```bash
cp .env.example .env
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:3000`. Nếu muốn nghe nhạc từ điện thoại hoặc máy tính bảng trong cùng Wi-Fi, sửa `HOST=0.0.0.0` trong file `.env` rồi khởi động lại. Cơ sở dữ liệu SQLite (`server/data/localify.db`) và cache ảnh bìa (`server/cache/covers/`) được tạo tự động ở lần chạy đầu tiên.

### Cài đặt thành ứng dụng Desktop (PWA) và chạy nền trên Linux

Khi truy cập `http://localhost:3000` bằng Chrome hoặc Edge, trình duyệt hỗ trợ cài đặt Localify ra màn hình Desktop như một ứng dụng độc lập nhờ `manifest.json` đóng gói sẵn.

Trên Linux, bạn có thể dùng mẫu `localify.service.example` để tự khởi động Localify bằng systemd:

```bash
mkdir -p ~/.config/systemd/user
cp localify.service.example ~/.config/systemd/user/localify.service
# Sửa WorkingDirectory và ExecStart trong file cho đúng với máy của bạn
systemctl --user daemon-reload
systemctl --user enable --now localify.service
```

## Cấu trúc thư mục

```text
localify/
├── client/                 # React 19, Vite, Tailwind CSS v4, Web Audio EQ, Virtual Scroll
├── server/                 # Fastify 5, Drizzle ORM, better-sqlite3, music-metadata, yt-dlp
├── shared/                 # TypeScript interfaces dùng chung giữa client và server
├── docs/screenshots/       # Ảnh chụp màn hình giao diện
├── .env.example            # Cấu hình mẫu cho Production (PORT, HOST)
└── localify.service.example
```

## Kiểm tra mã nguồn và test

```bash
npm run typecheck
npm test -w server
npm run build
```
