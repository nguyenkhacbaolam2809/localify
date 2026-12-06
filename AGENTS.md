# AGENTS.md — Offline Spotify-like Full-Stack Music Player

> **Mục đích:** Xây dựng ứng dụng web nghe nhạc hoạt động **100% Offline** (chạy trên localhost/LAN như một Local Media Server kết hợp giao diện giống Spotify), hỗ trợ quét thư mục nhạc trên máy, phát đa định dạng (MP3, FLAC, WAV, OGG) và tích hợp các tính năng nâng cao như VLC.

---

## 1. Thông tin dự án & Tech Stack đề xuất
- **Tên dự án:** `Localify` *(có thể đổi tên tùy ý)*
- **Mô hình hoạt động:** Full-Stack Local-First (Backend đọc trực tiếp ổ cứng & stream nhạc qua HTTP Range Requests; Frontend chạy trên trình duyệt không cần Internet).
- **Tech Stack:**
  - **Frontend:** React + TypeScript + Vite + Tailwind CSS + Lucide Icons (đóng gói local, **không dùng CDN online**).
  - **Backend:** Node.js + Fastify (hoặc Express) + TypeScript.
  - **Database (Offline):** SQLite + Drizzle ORM (hoặc Prisma) để lưu metadata bài hát, playlist, lịch sử nghe, lượt phát.
  - **Xử lý Audio:**
    - Backend: `music-metadata` (đọc ID3 tags, ảnh bìa album, thời lượng) + Node `fs.createReadStream` (hỗ trợ HTTP `206 Partial Content` để tua nhạc mượt).
    - Frontend: HTML5 Audio API + **Web Audio API** (làm Equalizer 10-band, Audio Visualizer, chỉnh tốc độ phát).

---

## 2. Nguyên tắc kỹ thuật bắt buộc (Offline-First)
1. **Không phụ thuộc Internet:** Tuyệt đối không nhúng Google Fonts, CDN ảnh hay API bên ngoài. Mọi font chữ, icon, ảnh bìa mặc định phải lưu cục bộ.
2. **Streaming chuẩn:** API phát nhạc (`/api/stream/:id`) bắt buộc hỗ trợ `Range` headers (`206 Partial Content`) để người dùng tua bài hát dài hoặc file FLAC dung lượng lớn không bị đứng.
3. **Hiệu năng danh sách lớn:** Thư viện nhạc có thể lên tới hàng nghìn bài; Frontend cần dùng virtualized list (như `@tanstack/react-virtual`) và lưu cache ảnh bìa (thumbnail) dưới ổ cứng thay vì trả về base64 nặng nề.

---

## 3. Phân công Skills & MCP cho `agy`

| Công cụ | Vai trò trong dự án này |
| :--- | :--- |
| **`superpowers`** | Xương sống quy trình: Brainstorm → Lập kế hoạch → Code cuốn chiếu kèm test. |
| **`context7` (MCP)** | **Bắt buộc** tra cứu docs mới nhất của Vite, Tailwind, Drizzle/SQLite, `music-metadata` trước khi code. |
| **`ui-ux-pro-max`** | Thiết kế giao diện chuẩn Spotify (Dark mode, 3 cột: Sidebar - Main View - Queue/Lyrics, thanh Player cố định ở đáy). |
| **`mattpocock/skills`** | Chuẩn hóa TypeScript giữa Frontend và Backend (dùng chung kiểu dữ liệu cho Track, Playlist, Queue). |
| **`addyosmani/agent-skills`** | Tối ưu hiệu năng render danh sách nhạc dài, tránh rò rỉ bộ nhớ (memory leak) khi chuyển bài/chạy Web Audio API. |
| **`playwright` (MCP)** | Test tự động trên trình duyệt: kiểm tra play/pause, tua nhạc, tạo playlist, tìm kiếm và responsive. |
| **`supermemory` (MCP)** | Lưu cấu trúc Database, API endpoints và quyết định kiến trúc qua các phiên chat. |
| **`github` (MCP)** | Quản lý repo, commit, tạo PR. |
| **`blader/humanizer`** | Viết `README.md` hướng dẫn cài đặt và chạy offline cho tự nhiên. |

---

## 4. Quy trình 6 giai đoạn thực thi

### Giai đoạn 1: Brainstorm & Chốt Spec
> **Prompt:**
> "Đọc `AGENTS.md`. Dùng quy trình brainstorm của `superpowers` để thiết kế đặc tả cho ứng dụng nghe nhạc offline này. Chốt Database Schema (bảng `folders`, `tracks`, `playlists`, `playlist_tracks`, `play_history`), danh sách API Endpoints (quét thư mục, stream audio, lấy cover art, CRUD playlist, tìm kiếm) và các tính năng nâng cao (Equalizer, đọc file lời nhạc `.lrc`, chỉnh tốc độ phát, Sleep Timer). Xuất ra `SPEC.md` và `PLAN.md`."

- [ ] Hoàn thiện `SPEC.md` và `PLAN.md`.
- [ ] Dùng `github` MCP khởi tạo repo và push bản thiết kế.

### Giai đoạn 2: Thiết kế UI giống Spotify & Lưu ngữ cảnh
> **Prompt:**
> "Dùng skill `ui-ux-pro-max` thiết kế hệ thống giao diện Dark Mode lấy cảm hứng từ Spotify (bảng màu, typography local, bố cục 3 cột, thanh Player Bar có waveform/progress bar, giao diện Equalizer và màn hình Lyrics) dựa trên `SPEC.md`, lưu vào `DESIGN.md`. Sau đó dùng `supermemory` lưu lại Tech Stack và kiến trúc dự án."

- [ ] Hoàn thiện `DESIGN.md`.
- [ ] Đã đồng bộ ngữ cảnh vào `supermemory`.

### Giai đoạn 3: Dựng khung Monorepo (Frontend + Backend)
> **Prompt:**
> "Dùng `context7` tra cứu tài liệu mới nhất của Vite (React + TS), Tailwind CSS, Fastify và Drizzle ORM (SQLite). Khởi tạo cấu trúc thư mục gồm `client/` và `server/`, cấu hình chạy đồng thời cả 2 ở môi trường dev và đảm bảo kết nối SQLite thành công."

*(Chạy thêm `/setup-matt-pocock-skills` để thiết lập chuẩn TypeScript).*

- [ ] `server/` và `client/` chạy mượt ở `localhost`.
- [ ] Database SQLite tự tạo bảng thành công.

### Giai đoạn 4: Code cuốn chiếu theo từng Vertical Slice
*Làm trọn vẹn từng phần (DB → API → UI → Test) rồi mới sang phần tiếp theo:*

- [ ] **Slice 1 — Quét thư mục & Đọc Metadata:** Cho phép người dùng chọn/nhập đường dẫn thư mục nhạc trên máy; Backend quét đệ quy file `.mp3/.flac/.wav`, trích xuất ID3 tag + tách ảnh bìa lưu vào thư mục cache local và ghi vào SQLite.
- [ ] **Slice 2 — Audio Streaming Engine & Player Bar:** Viết API `/api/stream/:id` hỗ trợ HTTP Range Requests (`206`). Dựng thanh Player Bar (Play/Pause, Next/Prev, Tua, Volume, Shuffle, Repeat) hoạt động trơn tru.
- [ ] **Slice 3 — Thư viện, Tìm kiếm & Playlist:** Hiển thị danh sách bài hát (có virtual scroll), lọc theo Nghệ sĩ/Album, tìm kiếm tức thì (offline search) và CRUD Playlist (tạo, sửa, kéo thả/thêm bài vào playlist).
- [ ] **Slice 4 — Tính năng nâng cao kiểu VLC:** Tích hợp Web Audio API làm **Equalizer 10-band** (có preset: Bass Boost, Rock, Pop, Flat), chỉnh tốc độ phát (0.5x – 2.0x), hàng đợi phát (Play Queue), đồng bộ lời bài hát từ file `.lrc` cùng tên, và Sleep Timer.

> **Prompt mẫu cho mỗi Slice:**
> "Đọc `PLAN.md` và thực hiện **Slice [số]**. Dùng `context7` kiểm tra cú pháp mới nhất nếu cần, áp dụng `superpowers` để lập kế hoạch nhỏ, viết code và unit test. Không sửa các phần không liên quan."

### Giai đoạn 5: Kiểm thử thực tế & Tối ưu hiệu năng
> **Prompt:**
> "Chạy cả Backend và Frontend. Dùng `playwright` mở trình duyệt test luồng: quét một thư mục nhạc mẫu, phát nhạc, tua thanh thời gian, bật Equalizer và tạo playlist mới. Kiểm tra lỗi Console/Network và tự sửa. Sau đó dùng `addyosmani/agent-skills` review lại hiệu năng render danh sách lớn và quản lý bộ nhớ của AudioContext."

- [ ] Pass toàn bộ test E2E bằng `playwright`.
- [ ] Không có lỗi memory leak hay lag khi cuộn danh sách nhạc.

### Giai đoạn 6: Tài liệu & Đóng gói
> **Prompt:**
> "Viết file `README.md` hướng dẫn cách cài đặt, cấu hình đường dẫn thư mục nhạc và chạy ứng dụng hoàn toàn offline, sau đó dùng `humanizer` chỉnh lại văn phong cho tự nhiên. Cuối cùng dùng `github` MCP tạo Pull Request kèm changelog."

- [ ] Hoàn thiện `README.md`.
- [ ] Merge vào nhánh `main`.

---

## 5. Quy tắc giữ Context sạch
Sau khi hoàn thành mỗi **Slice** ở Giai đoạn 4:
1. Commit code lên Git.
2. Bảo `agy`: *"Cập nhật tiến độ vào `PLAN.md` và lưu các API/schema vừa tạo vào `supermemory`."*
3. Mở phiên chat `agy` mới cho Slice tiếp theo.