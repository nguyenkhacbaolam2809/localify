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

### Slice 4 — Tính năng nâng cao kiểu VLC *(Hoàn thành)*
- [x] **Backend:** API `GET /api/tracks/:id/lyrics` đọc và parse file `.lrc` (hỗ trợ `[offset:]` và nhiều timestamp).
- [x] **Frontend:** Equalizer 10-band (`useWebAudioEq.ts`), Lyrics Panel đồng bộ & click-to-seek (`RightPanel.tsx`), Playback Speed (`0.5x–2.0x`), Play Queue và Sleep Timer.

### Slice 5 — Yêu thích & Smart Playlists *(Hoàn thành)*
- [x] **Backend:** Cột `is_favorite`, `favorited_at`, API `POST /api/tracks/:id/favorite`, bộ lọc `?favorite=1` và `GET /api/smart-playlists/:kind` (`favorites`, `most-played`, `recently-added`).
- [x] **Frontend:** Nút tim đồng bộ trên danh sách & Player Bar, cùng `SmartPlaylistView.tsx`.
- [x] **Test:** Integration tests cho Favorites và Smart Playlists.

### Slice 6 — Tìm kiếm YouTube & Tải MP3 Offline (`yt-dlp` + `ffmpeg`) *(Hoàn thành)*
- [x] **Backend:** `GET /api/yt/health`, `GET /api/yt/search` (`spawn` an toàn, timeout 15s), `POST /api/yt/download`, SSE `GET /api/yt/progress/:jobId` (`reply.hijack()`), `DELETE /api/yt/download/:jobId` (hủy & dọn `.part`), và tự động gọi `indexAudioFile` lưu metadata/cover vào SQLite.
- [x] **Frontend:** `YouTubeDownloader.tsx` (cảnh báo thiếu `yt-dlp`/`ffmpeg`, skeleton tìm kiếm, thanh tiến độ SSE, nút Hủy & Phát ngay).
- [x] **Test:** Unit test `parseYtSearchOutput`, `parseYtProgressLine`, `validateYouTubeUrl` và kiểm thử Playwright trên `localhost`.

---

## Giai đoạn 5: Kiểm thử thực tế (E2E) & Tối ưu hiệu năng *(Hoàn thành)*
- [x] Chuẩn bị thư mục nhạc mẫu (WAV + file `.lrc`).
- [x] Dùng `playwright` chạy test E2E: quét thư mục → phát nhạc → tua thanh thời gian → bật/tắt Equalizer → tạo playlist → kiểm tra Favorites & Smart Playlists (0 Console errors).
- [x] Tối ưu render danh sách lớn (`React.memo`, `useMemo`, `useCallback`) và đảm bảo an toàn bộ nhớ Web Audio API.

---

## Giai đoạn 6: Tài liệu & Đóng gói *(Hoàn thành)*
- [x] Chuyển sang bản Production 1 cổng duy nhất (`@fastify/static` + SPA fallback, `npm start`, `.env.example`, PWA `manifest.json`, `localify.service.example`).
- [x] Kiểm thử Production trên `http://localhost:3000` và chụp 3 ảnh màn hình vào `docs/screenshots/` bằng Playwright.
- [x] Viết lại `README.md` chuẩn Portfolio (biên tập bằng `humanizer`) và đóng gói phiên bản `v1.0.0`.
