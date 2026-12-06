# PLAN.md — Kế hoạch triển khai Localify

Tài liệu này chia lộ trình xây dựng **Localify** thành 6 giai đoạn theo đúng `AGENTS.md`, triển khai cuốn chiếu theo từng Vertical Slice (DB → API → UI → Test).

---

## Giai đoạn 1: Brainstorm & Chốt Spec *(Hoàn thành)*
- [x] Phân tích yêu cầu từ `AGENTS.md`.
- [x] Chốt Database Schema, REST API Endpoints và luồng tính năng nâng cao trong `SPEC.md`.
- [x] Lập kế hoạch triển khai `PLAN.md`.
- [x] Người dùng duyệt `SPEC.md` & `PLAN.md`.
- [x] Khởi tạo Git repository và commit thiết kế & code.

---

## Giai đoạn 2: Thiết kế UI giống Spotify (`DESIGN.md`) *(Hoàn thành)*
- [x] Dùng skill `ui-ux-pro-max` thiết kế hệ thống Dark Mode chuẩn Spotify:
  - Bảng màu, typography local (system font stack / font đóng gói local), spacing & tokens.
  - Bố cục 3 cột: Sidebar (Menu & Playlists) — Main View (Library / Album / Artist / Search) — Right Panel (Play Queue / Lyrics / Equalizer).
  - Player Bar cố định ở đáy (Cover, Info, Controls, Seek bar, Volume, Speed, EQ, Sleep Timer).
- [x] Xuất file `DESIGN.md`.

---

## Giai đoạn 3: Dựng khung Monorepo (`shared/`, `server/`, `client/`) *(Hoàn thành)*
- [x] Tra cứu tài liệu mới nhất qua `context7` (Vite, Tailwind CSS, Fastify, Drizzle ORM + `better-sqlite3`).
- [x] Khởi tạo workspace:
  - `shared/`: TypeScript types/interfaces dùng chung (`Track`, `Folder`, `Playlist`, `LyricsLine`, `ScanStatus`, `ApiError`).
  - `server/`: Fastify + TypeScript + Drizzle ORM + SQLite (`localify.db` + thư mục `cache/covers/`).
  - `client/`: React + Vite + TypeScript + Tailwind CSS + `lucide-react` + `@tanstack/react-virtual`.
- [x] Cấu hình script chạy đồng thời `server` và `client` ở môi trường dev (`npm run dev`), đảm bảo SQLite tự khởi tạo bảng khi start.

---

## Giai đoạn 4: Code cuốn chiếu theo từng Vertical Slice

### Slice 1 — Quét thư mục & Đọc Metadata *(Hoàn thành)*
- [x] **Backend:** Service quét đệ quy, trích xuất metadata bằng `music-metadata`, cache ảnh bìa SHA-256, incremental scan & API `/api/folders`, `/api/scan/status`, `/api/covers/:hash`.
- [x] **Frontend:** Trang quản lý thư mục nhạc (`FolderManager.tsx`) kèm thanh tiến độ quét.
- [x] **Test:** Unit test cho `coverCache` và `scanner`.

### Slice 2 — Audio Streaming Engine & Player Bar *(Hoàn thành)*
- [x] **Backend:** `GET /api/stream/:id` hỗ trợ HTTP `206 Partial Content` Range requests; `POST/GET /api/history`.
- [x] **Frontend:** `useAudioPlayer` hook + `PlayerBar` (Play/Pause, Next/Prev, Seek, Volume/Mute, Shuffle, Repeat).
- [x] **Test:** Unit & integration test cho `parseByteRange`, `200`/`206`/`416`/`404` streaming và `/api/history`.

### Slice 3 — Thư viện, Tìm kiếm & Playlist *(Hoàn thành)*
- [x] **Backend:** `GET /api/tracks` (tìm kiếm offline, lọc, sắp xếp), `GET /api/artists`, `GET /api/albums`, và đầy đủ CRUD + reorder `/api/playlists`.
- [x] **Frontend:** `VirtualizedTrackList` (`@tanstack/react-virtual`), tab Artists/Albums/Recently Played, tìm kiếm debounce, `PlaylistView` và modal thêm bài vào playlist.
- [x] **Test:** Integration test cho search/filter, artists/albums và toàn bộ luồng CRUD + reorder playlist.

### Slice 4 — Tính năng nâng cao kiểu VLC
- **Backend:**
  - API `GET /api/tracks/:id/lyrics` đọc và parse file `.lrc` (hỗ trợ `[offset:]` và nhiều timestamp).
- **Frontend:**
  - **Equalizer 10-band** (Web Audio API `BiquadFilterNode` 32Hz–16kHz + Presets + Master toggle + lưu `localStorage`).
  - **Lyrics Panel** đồng bộ real-time theo `currentTime`, auto-scroll, click để tua.
  - **Playback Speed** (`0.5x` – `2.0x`, `preservesPitch = true`).
  - **Play Queue Panel** (Manual Queue + Context Queue, thêm/xóa/xóa sạch hàng đợi).
  - **Sleep Timer** (đếm ngược + "Hết bài hiện tại" + fade-out âm lượng trước khi pause).
- **Test:** Unit test cho `.lrc` parser, logic Shuffle/Queue, Sleep Timer countdown & Web Audio EQ preset mapping.

---

## Giai đoạn 5: Kiểm thử thực tế (E2E) & Tối ưu hiệu năng
- [ ] Chuẩn bị thư mục nhạc mẫu (MP3, FLAC/WAV + file `.lrc`).
- [ ] Dùng `playwright` chạy test E2E: quét thư mục → phát nhạc → tua thanh thời gian → bật Equalizer → tạo playlist & thêm bài → kiểm tra Console/Network không có lỗi.
- [ ] Kiểm tra hiệu năng render danh sách lớn và đảm bảo không rò rỉ bộ nhớ (`AudioContext`, event listeners, object URLs).

---

## Giai đoạn 6: Tài liệu & Đóng gói
- [ ] Viết `README.md` hướng dẫn cài đặt, cấu hình thư mục nhạc và chạy hoàn toàn offline (chỉnh văn phong tự nhiên bằng `humanizer`).
- [ ] Tạo Pull Request / merge hoàn chỉnh vào nhánh `main`.
