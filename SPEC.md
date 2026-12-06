# SPEC.md — Localify (Offline Spotify-like Music Player)

## 1. Tổng quan & Mục tiêu
**Localify** là ứng dụng web nghe nhạc hoạt động **100% Offline** (Local-First), chạy trên `localhost` hoặc mạng LAN gia đình. Ứng dụng kết hợp **Local Media Server** (đọc trực tiếp thư mục nhạc trên ổ cứng và stream qua HTTP Range Requests) với **Giao diện Web** lấy cảm hứng từ Spotify, tích hợp các tính năng xử lý âm thanh nâng cao kiểu VLC.

### Nguyên tắc bắt buộc (Offline-First & Safety)
1. **Không phụ thuộc Internet:** Không dùng Google Fonts, CDN ngoài hay API bên thứ ba. Mọi font chữ, icon (`lucide-react`), ảnh bìa mặc định đều đóng gói cục bộ.
2. **Read-Only trên file nhạc gốc:** Localify chỉ đọc metadata và stream file từ ổ cứng, **tuyệt đối không sửa, đổi tên hay xóa file nhạc** trên đĩa. Xóa thư mục/bài hát trong app chỉ xóa dữ liệu index trong SQLite.
3. **Streaming chuẩn HTTP `206 Partial Content`:** Bắt buộc hỗ trợ `Range` headers để tua mượt các file dung lượng lớn (FLAC, WAV, MP3 dài).
4. **Hiệu năng thư viện lớn:** Danh sách bài hát dùng virtualization (`@tanstack/react-virtual`). Ảnh bìa được trích xuất một lần khi quét, lưu thành file cache trên ổ cứng (theo SHA-256 hash) thay vì lưu/trả về Base64.
5. **Môi trường truy cập:** Mặc định bind `127.0.0.1` (single-user, không cần đăng nhập). Hỗ trợ tùy chọn `HOST=0.0.0.0` để các thiết bị khác trong mạng LAN cùng truy cập thư viện chung; trạng thái phát nhạc (Play Queue, Equalizer, tốc độ phát, Sleep Timer) lưu cục bộ theo từng trình duyệt (`localStorage`) để các thiết bị không đè trạng thái của nhau.

---

## 2. Kiến trúc & Lựa chọn kỹ thuật (Approaches)

| Thành phần | Lựa chọn chốt | Lý do & Đánh đổi |
| :--- | :--- | :--- |
| **Backend** | Node.js + Fastify + TypeScript | Nhẹ, hiệu năng I/O cao, hỗ trợ streaming và plugin sinh thái gọn hơn Express. |
| **Database** | SQLite (`better-sqlite3`) + Drizzle ORM | Zero-config, chạy 1 file `.db` cục bộ, type-safe hoàn toàn với TypeScript; nhẹ hơn Prisma khi chạy offline. |
| **Audio Metadata** | `music-metadata` | Hỗ trợ đọc tag ID3v1/v2, Vorbis (FLAC/OGG), RIFF (WAV) và trích xuất ảnh bìa nhúng không cần binary ngoài (FFmpeg). |
| **Frontend** | React + Vite + TypeScript + Tailwind CSS | Build tĩnh nhanh, đóng gói toàn bộ asset local, tích hợp tốt `@tanstack/react-virtual` và `lucide-react`. |
| **Audio Engine** | HTML5 `<audio>` + Web Audio API | `<audio>` tận dụng browser buffering cho HTTP 206; nối qua `MediaElementAudioSourceNode` để xử lý Equalizer 10-band bằng `BiquadFilterNode`. |
| **Shared Types** | Monorepo (`shared/`, `client/`, `server/`) | Dùng chung DTO/interface cho Track, Playlist, ScanStatus, Lyrics giữa Frontend và Backend. |

---

## 3. Database Schema (SQLite + Drizzle ORM)

Bật `PRAGMA foreign_keys = ON;` và `PRAGMA journal_mode = WAL;` khi khởi tạo kết nối SQLite.

### 3.1. Bảng `folders`
Lưu danh sách thư mục nhạc người dùng đã thêm để quét.
| Cột | Kiểu SQLite | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | ID thư mục |
| `path` | `TEXT` | `NOT NULL UNIQUE` | Đường dẫn tuyệt đối trên ổ cứng |
| `name` | `TEXT` | `NOT NULL` | Tên hiển thị (mặc định là basename của `path`) |
| `track_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Số lượng bài hát đã index |
| `last_scanned_at` | `INTEGER` | `NULL` | Unix timestamp (ms) lần quét gần nhất |
| `created_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |

### 3.2. Bảng `tracks`
Lưu metadata bài hát đã quét.
| Cột | Kiểu SQLite | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | ID bài hát |
| `folder_id` | `INTEGER` | `NOT NULL REFERENCES folders(id) ON DELETE CASCADE` | Thuộc thư mục nào |
| `file_path` | `TEXT` | `NOT NULL UNIQUE` | Đường dẫn tuyệt đối tới file audio |
| `file_name` | `TEXT` | `NOT NULL` | Tên file gốc |
| `file_size` | `INTEGER` | `NOT NULL` | Kích thước file (bytes) |
| `file_mtime` | `INTEGER` | `NOT NULL` | Thời gian sửa file (ms) để hỗ trợ quét tăng dần (incremental scan) |
| `mime_type` | `TEXT` | `NOT NULL` | VD: `audio/mpeg`, `audio/flac`, `audio/wav`, `audio/ogg` |
| `title` | `TEXT` | `NOT NULL` | Tên bài hát (fallback về `file_name` nếu thiếu tag) |
| `artist` | `TEXT` | `NOT NULL DEFAULT 'Unknown Artist'` | Nghệ sĩ |
| `album` | `TEXT` | `NOT NULL DEFAULT 'Unknown Album'` | Tên album |
| `album_artist` | `TEXT` | `NULL` | Nghệ sĩ của album |
| `genre` | `TEXT` | `NULL` | Thể loại |
| `year` | `INTEGER` | `NULL` | Năm phát hành |
| `track_number` | `INTEGER` | `NULL` | Số thứ tự trong album |
| `duration` | `REAL` | `NOT NULL DEFAULT 0` | Thời lượng (giây) |
| `bitrate` | `INTEGER` | `NULL` | Bitrate (bps) |
| `sample_rate` | `INTEGER` | `NULL` | Tần số lấy mẫu (Hz) |
| `cover_hash` | `TEXT` | `NULL` | Hash ảnh bìa (tên file trong thư mục cache) |
| `has_lrc` | `INTEGER` | `NOT NULL DEFAULT 0` | `1` nếu có file `.lrc` cùng tên |
| `lrc_path` | `TEXT` | `NULL` | Đường dẫn tuyệt đối tới file `.lrc` |
| `play_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Tổng số lượt nghe |
| `last_played_at` | `INTEGER` | `NULL` | Unix timestamp (ms) lần nghe gần nhất |
| `created_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |
| `updated_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |

**Indexes:** `idx_tracks_folder_id (folder_id)`, `idx_tracks_title (title)`, `idx_tracks_artist (artist)`, `idx_tracks_album (album)`.

### 3.3. Bảng `playlists`
| Cột | Kiểu SQLite | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | ID playlist |
| `name` | `TEXT` | `NOT NULL` | Tên playlist |
| `description` | `TEXT` | `NULL` | Mô tả ngắn |
| `cover_hash` | `TEXT` | `NULL` | Ảnh bìa đại diện (lấy từ bài đầu tiên hoặc tùy chọn) |
| `created_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |
| `updated_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |

### 3.4. Bảng `playlist_tracks`
| Cột | Kiểu SQLite | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | ID dòng |
| `playlist_id` | `INTEGER` | `NOT NULL REFERENCES playlists(id) ON DELETE CASCADE` | ID playlist |
| `track_id` | `INTEGER` | `NOT NULL REFERENCES tracks(id) ON DELETE CASCADE` | ID bài hát |
| `position` | `INTEGER` | `NOT NULL` | Thứ tự bài hát trong playlist (0, 1, 2...) |
| `added_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |

**Index:** `idx_playlist_tracks_order (playlist_id, position)`.

### 3.5. Bảng `play_history`
| Cột | Kiểu SQLite | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | ID lịch sử |
| `track_id` | `INTEGER` | `NOT NULL REFERENCES tracks(id) ON DELETE CASCADE` | ID bài hát |
| `played_at` | `INTEGER` | `NOT NULL` | Unix timestamp (ms) |
| `duration_listened` | `REAL` | `NOT NULL DEFAULT 0` | Thời gian thực tế đã nghe (giây) |

**Index:** `idx_play_history_played_at (played_at DESC)`.

---

## 4. Danh sách REST API Endpoints

Tất cả endpoint nằm dưới prefix `/api`. Lỗi trả về định dạng thống nhất `{ error: string, code?: string }`.

### 4.1. Thư mục & Quét nhạc (`Folders & Scanner`)
| Method | Endpoint | Mô tả | Request / Response chính |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/folders` | Lấy danh sách thư mục đã thêm | `200`: `{ folders: Folder[] }` |
| `POST` | `/api/folders` | Thêm đường dẫn thư mục & quét ngay | Body: `{ path: string, name?: string }` → `201`: `{ folder: Folder, scanResult }` |
| `POST` | `/api/folders/:id/scan` | Quét lại (rescan) một thư mục | `200`: `{ added: number, updated: number, removed: number }` |
| `DELETE` | `/api/folders/:id` | Xóa thư mục khỏi thư viện (giữ nguyên file đĩa) | `200`: `{ success: true }` |
| `GET` | `/api/scan/status` | Kiểm tra tiến độ quét hiện tại | `200`: `{ status: 'idle' \| 'scanning', totalFiles, processedFiles, currentFile? }` |

**Quy tắc quét:** Hỗ trợ đệ quy các định dạng `.mp3`, `.flac`, `.wav`, `.ogg`, `.m4a`. Nếu `file_mtime` không đổi so với DB thì bỏ qua đọc lại tag; nếu file không còn trên đĩa thì xóa record tương ứng trong `tracks`.

### 4.2. Thư viện & Tìm kiếm (`Tracks, Artists, Albums, Lyrics`)
| Method | Endpoint | Mô tả | Query / Response chính |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/tracks` | Lấy danh sách bài hát + lọc + tìm kiếm offline | Query: `q`, `artist`, `album`, `folderId`, `sort` (`title\|artist\|album\|recent\|plays`), `order` (`asc\|desc`), `limit`, `offset` → `{ tracks: Track[], total: number }` |
| `GET` | `/api/tracks/:id` | Chi tiết một bài hát | `200`: `{ track: Track }` |
| `GET` | `/api/artists` | Danh sách nghệ sĩ kèm số bài & ảnh đại diện | `200`: `{ artists: ArtistSummary[] }` |
| `GET` | `/api/albums` | Danh sách album kèm nghệ sĩ, năm, ảnh bìa | `200`: `{ albums: AlbumSummary[] }` |
| `GET` | `/api/tracks/:id/lyrics` | Đọc & parse file `.lrc` cùng tên | `200`: `{ synced: boolean, offsetMs: number, lines: { time: number, text: string }[] }` (`404` nếu không có `.lrc`) |

### 4.3. Audio Streaming & Ảnh bìa (`Media`)
| Method | Endpoint | Mô tả | Chi tiết kỹ thuật |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/stream/:id` | Stream file audio | Đọc header `Range: bytes=start-end`. Nếu có `Range`: trả `206 Partial Content`, `Content-Range: bytes start-end/total`, `Accept-Ranges: bytes`, `Content-Length`, `Content-Type` chuẩn theo `mime_type`, stream bằng `fs.createReadStream(path, { start, end })`. Nếu không có `Range`: trả `200` toàn bộ stream. |
| `GET` | `/api/covers/:hash` | Lấy ảnh bìa từ cache local | Đọc file từ thư mục `cache/covers/<hash>`. Gửi kèm `Cache-Control: public, max-age=31536000, immutable`. Nếu không có hoặc hash rỗng, trả về ảnh fallback local mặc định. |

### 4.4. Playlist (`Playlists`)
| Method | Endpoint | Mô tả | Request / Response chính |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/playlists` | Lấy tất cả playlist kèm số lượng bài | `200`: `{ playlists: PlaylistSummary[] }` |
| `POST` | `/api/playlists` | Tạo playlist mới | Body: `{ name: string, description?: string }` → `201`: `{ playlist }` |
| `GET` | `/api/playlists/:id` | Chi tiết playlist & danh sách bài theo `position` | `200`: `{ playlist, tracks: PlaylistTrackItem[] }` |
| `PATCH` | `/api/playlists/:id` | Đổi tên / sửa mô tả playlist | Body: `{ name?: string, description?: string }` → `200`: `{ playlist }` |
| `DELETE` | `/api/playlists/:id` | Xóa playlist | `200`: `{ success: true }` |
| `POST` | `/api/playlists/:id/tracks` | Thêm 1 hoặc nhiều bài vào cuối playlist | Body: `{ trackIds: number[] }` → `201`: `{ added: number }` |
| `DELETE` | `/api/playlists/:id/tracks/:itemId` | Xóa bài khỏi playlist (theo `playlist_tracks.id`) | `200`: `{ success: true }` |
| `PATCH` | `/api/playlists/:id/reorder` | Cập nhật thứ tự bài trong playlist | Body: `{ itemIds: number[] }` → `200`: `{ success: true }` |

### 4.5. Lịch sử nghe (`History`)
| Method | Endpoint | Mô tả | Request / Response chính |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/history` | Ghi nhận lượt nghe & tăng `tracks.play_count` | Body: `{ trackId: number, durationListened: number }` → `201`: `{ success: true }` |
| `GET` | `/api/history` | Lấy danh sách bài vừa nghe gần đây | Query: `limit` → `200`: `{ history: HistoryItem[] }` |

---

## 5. Luồng hoạt động các tính năng nâng cao (VLC-style)

### 5.1. Equalizer 10-band (Web Audio API)
- **Đồ thị Audio (Audio Graph):**
  ```
  <audio crossOrigin="anonymous">
      │
      ▼
  MediaElementAudioSourceNode (tạo 1 lần duy nhất cho mỗi thẻ <audio>)
      │
      ▼
  10x BiquadFilterNode nối tiếp:
    [32Hz lowshelf] → [64Hz] → [125Hz] → [250Hz] → [500Hz] → [1kHz] → [2kHz] → [4kHz] → [8kHz] → [16kHz highshelf]
    (8 band giữa dùng type = "peaking", Q = 1.4, gain trong khoảng -12dB đến +12dB)
      │
      ▼
  GainNode (Master Preamp / Volume) ──▶ AnalyserNode (tuỳ chọn vẽ Visualizer) ──▶ AudioContext.destination
  ```
- **Presets tích hợp:** `Flat`, `Bass Boost`, `Rock`, `Pop`, `Vocal`, `Jazz`, `Classical`, `Custom`.
- **Quản lý vòng đời & Bộ nhớ:** `AudioContext` chỉ khởi tạo/resume khi có tương tác người dùng đầu tiên. Nút bật/tắt EQ chuyển toàn bộ gain về `0dB` (bypass mượt, không ngắt luồng audio) và giữ nguyên một `AudioContext` xuyên suốt vòng đời app để tránh rò rỉ bộ nhớ.

### 5.2. Đọc & Đồng bộ lời bài hát (`.lrc`)
1. **Phát hiện khi quét:** Khi quét `song.flac` tại `/music/album/song.flac`, scanner kiểm tra file `/music/album/song.lrc`. Nếu tồn tại, lưu `has_lrc = 1` và `lrc_path`.
2. **Parse ở Backend (`GET /api/tracks/:id/lyrics`):**
   - Đọc file UTF-8, tách thẻ metadata (`[ar:]`, `[ti:]`, `[offset:ms]`).
   - Parse các dòng có timestamp dạng `[mm:ss.xx]` hoặc `[mm:ss.xxx]` (hỗ trợ 1 dòng có nhiều mốc thời gian như `[00:12.00][01:05.00]Điệp khúc`), sắp xếp tăng dần theo `time` (giây).
   - Nếu file có nội dung nhưng không có timestamp, trả về `synced: false` để UI hiển thị dạng văn bản thường.
3. **Đồng bộ ở Frontend:**
   - Lắng nghe `timeupdate` (hoặc `requestAnimationFrame` khi tab Lyrics đang mở) để tìm câu hát có `line.time <= currentTime + offsetSec` lớn nhất.
   - Highlight câu hiện tại và tự động cuộn mượt vào giữa khung nhìn; bấm vào một câu hát bất kỳ sẽ tua `audio.currentTime = line.time`.

### 5.3. Chỉnh tốc độ phát (Playback Speed)
- Hỗ trợ dải `0.5x` – `2.0x` (các mức nhanh: `0.5x`, `0.75x`, `1.0x`, `1.25x`, `1.5x`, `2.0x`, kèm thanh trượt tinh chỉnh bước `0.05x`).
- Gán trực tiếp `audio.playbackRate = speed` và luôn giữ `audio.preservesPitch = true` để không bị méo cao độ giọng hát. Lưu giá trị vào `localStorage`.

### 5.4. Play Queue (Hàng đợi phát)
- Quản lý tại Frontend Store:
  - `manualQueue`: các bài người dùng chủ động chọn "Add to Queue" / "Play Next" (ưu tiên phát trước).
  - `contextQueue`: danh sách bài từ ngữ cảnh đang phát (Album, Playlist, hoặc All Tracks).
- Hỗ trợ **Shuffle** (xáo trộn danh sách bằng Fisher-Yates trên bản sao chỉ mục, đảm bảo không lặp lại bài đã phát cho đến khi hết vòng) và **Repeat** (`off`, `all`, `one`).

### 5.5. Sleep Timer
- Người dùng chọn mốc đếm ngược (`15 phút`, `30 phút`, `45 phút`, `60 phút`, tùy chỉnh số phút, hoặc `Hết bài hiện tại`).
- Frontend chạy bộ đếm lùi (hiển thị thời gian còn lại trên Player Bar).
- Khi hết giờ (hoặc khi nhận sự kiện `ended` nếu chọn `Hết bài hiện tại`): thực hiện **fade-out âm lượng** mượt trong 2–3 giây về `0`, gọi `audio.pause()`, khôi phục mức âm lượng ban đầu cho lần phát sau và tắt Sleep Timer.
