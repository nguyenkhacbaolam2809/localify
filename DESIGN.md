# DESIGN.md — Localify Design System (Offline Spotify-Inspired Dark Mode)

> **Nguyên tắc cốt lõi:** 100% tài nguyên giao diện (**font chữ, icon, ảnh bìa mặc định, CSS**) được đóng gói cục bộ trong `client/`. Tuyệt đối **không** gọi Google Fonts, CDN ảnh hay bất kỳ tài nguyên ngoài Internet nào.

---

## 1. Hệ thống màu sắc (Color Tokens — OLED Dark Mode)

Lấy cảm hứng từ giao diện tối đặc trưng của Spotify kết hợp chuẩn tương phản **Dark Mode (OLED)** (tương phản văn bản thường $\ge 4.5:1$, focus ring rõ ràng):

| Token (CSS Variable) | Giá trị Hex | Vai trò |
| :--- | :--- | :--- |
| `--bg-shell` | `#000000` | Nền khung ngoài cùng (OLED Black) |
| `--bg-surface` | `#121212` | Nền chính của Sidebar, Main View, Right Panel |
| `--bg-elevated` | `#181818` | Nền Card, Popover, Modal |
| `--bg-hover` | `#282828` | Trạng thái hover hàng bài hát / item |
| `--bg-active` | `#333333` | Trạng thái đang chọn / active item |
| `--bg-player` | `#09090B` | Nền thanh Player Bar cố định ở đáy |
| `--text-primary` | `#FFFFFF` | Tiêu đề, tên bài hát đang phát, văn bản chính |
| `--text-secondary` | `#B3B3B3` | Tên nghệ sĩ, album, nhãn phụ (contrast $> 7:1$ trên `#121212`) |
| `--text-muted` | `#737373` | Placeholder, chỉ số phụ không tương tác |
| `--accent` | `#1DB954` | Nút Play chính, thanh tiến độ active, EQ active, badge đang phát |
| `--accent-hover` | `#1ED760` | Hover trên nút/thanh accent |
| `--on-accent` | `#000000` | Chữ/icon nằm trên nền `--accent` |
| `--border-subtle` | `#282828` | Đường chia cột, viền Player Bar, divider |
| `--destructive` | `#EF4444` | Cảnh báo lỗi, nút xóa thư mục/playlist |
| `--focus-ring` | `#FFFFFF` | Viền focus bàn phím (`2px solid #FFFFFF`, `offset: 2px`) |

---

## 2. Typography & Iconography (100% Local)

### 2.1. Font Stack Cục Bộ (Zero CDN)
Không dùng `@import` Google Fonts. Sử dụng System UI Font Stack chất lượng cao sẵn có trên Linux/macOS/Windows:
```css
--font-sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
--font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
```
- **Tiêu đề trang / Playlist:** `24px–32px`, `font-weight: 700`, `letter-spacing: -0.02em`.
- **Tên bài hát / Section header:** `14px–16px`, `font-weight: 600`.
- **Metadata phụ (Artist, Album):** `13px`, `font-weight: 400`, `--text-secondary`.
- **Thời lượng, Bitrate, Tần số EQ (Hz / dB):** `--font-mono`, `12px`, `font-variant-numeric: tabular-nums` (tránh nhảy số khi thời gian chạy).

### 2.2. Icons & Ảnh bìa mặc định
- **Icon Library:** `lucide-react` (cài qua npm, bundle thành SVG cục bộ). Kích thước chuẩn: `16px` (`sm`), `20px` (`md`), `24px` (`lg`), `strokeWidth={2}`. Không dùng emoji thay cho icon điều hướng/chức năng.
- **Ảnh bìa mặc định (`default-cover.svg`):** Lưu cục bộ tại `client/src/assets/default-cover.svg` (biểu tượng nốt nhạc tối giản trên nền `#282828`) dùng làm fallback khi bài hát không có ảnh bìa nhúng hoặc đang tải.

---

## 3. Bố cục 3 cột & Responsive Layout

```text
+-----------------------------------------------------------------------------------+
| [SIDEBAR: 240px]      | [MAIN VIEW: flex-1]               | [RIGHT PANEL: 320px]  |
|                       |                                   |  (Queue / Lyrics / EQ)|
|  Localify             |  [Search Bar]   [Sort / Filter]   |                       |
|  -------------------  |  -------------------------------  |  [Tab: Queue|Lyrics|EQ|
|  > Thư viện (Tracks)  |  # | Title / Artist | Album | Time|                       |
|  > Nghệ sĩ (Artists)  |  1 | ...            | ...   | 3:45|  (Nội dung tab đang   |
|  > Album (Albums)     |  2 | ...            | ...   | 4:12|   chọn: hàng đợi, lời |
|  > Nghe gần đây       |  3 | ...            | ...   | 2:58|   .lrc hoặc EQ 10-band|
|  > Thư mục nhạc       |  ... (Virtualized List)           |                       |
|                       |                                   |                       |
|  PLAYLISTS      [+]   |                                   |                       |
|  - Chill Offline      |                                   |                       |
|  - FLAC Lossless      |                                   |                       |
+-----------------------+-----------------------------------+-----------------------+
| [PLAYER BAR: 88px fixed bottom]                                                   |
|  [Cover 56x56] Title / Artist   |  [Shuffle][Prev][Play][Next][Repeat]   | [1.0x] |
|                                 |  01:24 ========o-------------- 04:12   | [Timer]|
|                                 |                                        | [EQ][Q]|
|                                 |                                        | [Vol]  |
+-----------------------------------------------------------------------------------+
```

### Quy tắc Breakpoints & Cuộn
- **Desktop (`>= 1280px`):** Hiển thị đầy đủ 3 cột (`Sidebar 240px` + `Main View flex-1` + `Right Panel 320px` có thể đóng/mở).
- **Tablet / Laptop nhỏ (`768px – 1279px`):** `Sidebar` thu gọn còn `200px` (hoặc icon-only `72px`); `Right Panel` mở dạng drawer trượt đè bên phải (`overlay`) để không bóp nghẹt bảng danh sách bài hát.
- **Mobile (`< 768px`, truy cập qua LAN):** `Sidebar` chuyển thành Bottom Tab Bar hoặc Hamburger Drawer; `Right Panel` mở dạng Full-screen Sheet; `Player Bar` gọn còn Cover + Title + Play/Pause + Progress mảnh phía trên.
- **Independent Scrolling:** `Sidebar`, `Main View`, và `Right Panel` có vùng cuộn độc lập (`overflow-y: auto`), không bao giờ cuộn cả trang web. `Main View` chừa padding đáy đủ thoáng để danh sách không bị che bởi `Player Bar`.

---

## 4. Đặc tả chi tiết các Component

### 4.1. Left Sidebar
- Logo chữ **Localify** + icon sóng âm cục bộ ở trên cùng.
- Nhóm điều hướng chính: `Tất cả bài hát`, `Nghệ sĩ`, `Album`, `Nghe gần đây`, `Quản lý thư mục`.
- Nhóm **Playlists**: nút `+ Tạo Playlist` mở modal tạo nhanh; danh sách playlist có hỗ trợ click chuột phải/nút menu để đổi tên hoặc xóa.

### 4.2. Main View (Thư viện & Virtualized Track List)
- **Top Sticky Header:** Thanh tìm kiếm offline tức thì (debounce 150ms), bộ lọc nhanh (All / Has Lyrics `.lrc`), dropdown sắp xếp (`Tên`, `Nghệ sĩ`, `Album`, `Lượt nghe`, `Mới thêm`).
- **Danh sách bài hát (`@tanstack/react-virtual`):**
  - Chiều cao hàng cố định `56px` để virtualizer tính toán chính xác, cuộn mượt 60fps với hàng nghìn bài.
  - Cột: `#` (khi hover hoặc đang phát đổi thành icon Play/Pause hoặc sóng âm xanh `--accent`), `Cover (40x40) + Title + Artist`, `Album`, `Badge LRC` (nếu `has_lrc === 1`), `Duration` (`tabular-nums`), và nút `...` (Thêm vào Playlist / Phát tiếp theo / Thêm vào Queue).

### 4.3. Right Panel (3 chế độ: Queue / Lyrics / Equalizer)
Người dùng chuyển đổi nhanh qua 3 tab ở đỉnh Right Panel hoặc các nút tương ứng trên Player Bar:

1. **Tab Play Queue:**
   - Mục *Đang phát* (1 bài).
   - Mục *Tiếp theo trong hàng đợi* (Manual Queue — có nút xóa từng bài hoặc `Xóa hàng đợi`).
   - Mục *Tiếp theo từ danh sách* (Context Queue).
2. **Tab Lyrics (`.lrc`):**
   - Hiển thị từng dòng lời bài hát căn giữa hoặc căn trái thoáng (`line-height: 1.8`).
   - Dòng đang hát: `--text-primary` (`#FFFFFF`), `font-size: 18px`, `font-weight: 700`, tự động cuộn mượt (`scrollIntoView({ behavior: 'smooth', block: 'center' })`).
   - Dòng đã qua / sắp tới: `--text-secondary` / `--text-muted`, hover sáng lên, bấm vào dòng bất kỳ sẽ tua bài hát tới đúng timestamp đó.
   - Nếu bài hát chưa có file `.lrc`: hiển thị thông báo gọn kèm hướng dẫn đặt file `<ten_bai_hat>.lrc` cùng thư mục.
3. **Tab Equalizer 10-band (VLC-style):**
   - Header gồm: Công tắc **Bật/Tắt EQ** (`--accent` khi bật), Dropdown chọn **Preset** (`Flat`, `Bass Boost`, `Rock`, `Pop`, `Vocal`, `Jazz`, `Classical`, `Custom`), và nút **Reset (0dB)**.
   - **10 thanh trượt dọc (Vertical Sliders):** `32Hz`, `64Hz`, `125Hz`, `250Hz`, `500Hz`, `1kHz`, `2kHz`, `4kHz`, `8kHz`, `16kHz`.
   - Dải giá trị: `+12dB` (trên) đến `-12dB` (dưới), có vạch chuẩn `0dB` ở giữa và nhãn dB hiện tại phía trên mỗi cột.
   - Đường cong nối hoặc thanh fill màu `--accent` giúp nhận diện nhanh cấu hình âm thanh đang bật.

### 4.4. Fixed Bottom Player Bar (`88px`)
- **Cụm trái (30%):** Thumbnail `56x56px` (`rounded`), Tên bài hát (click để cuộn tới bài), Tên nghệ sĩ.
- **Cụm giữa (40%):**
  - Hàng trên: `Shuffle`, `Previous`, `Play/Pause` (nút tròn `36x36px` nền `#FFFFFF` icon `#000000`, hover scale nhẹ `1.05`), `Next`, `Repeat` (`off` / `all` / `one` có dấu chấm xanh `--accent` khi active).
  - Hàng dưới: Thời gian hiện tại (`01:24`) + Thanh Seek bar (mảnh `4px`, hover phình `6px` hiện thumb tròn trắng, kéo tua mượt) + Tổng thời lượng (`04:12`).
- **Cụm phải (30%):**
  - **Playback Speed:** Nút pill hiển thị `1.0x` (đổi màu `--accent` khi khác `1.0x`), bấm mở popover chọn `0.5x`, `0.75x`, `1.0x`, `1.25x`, `1.5x`, `2.0x` hoặc thanh trượt bước `0.05x`.
  - **Sleep Timer:** Icon đồng hồ, khi đang đếm ngược hiển thị badge thời gian còn lại (VD `14:52`).
  - **Panel Toggles:** Icon `Lyrics` (Mic), `Equalizer` (Sliders), `Queue` (ListMusic) — sáng màu `--accent` khi panel tương ứng đang mở.
  - **Volume:** Icon loa (bấm để Mute/Unmute) + thanh trượt âm lượng `0–100%`.

---

## 5. Trợ năng & Phím tắt (Accessibility & Shortcuts)
- **Visible Focus:** Mọi nút, slider, hàng bài hát đều giữ `focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2`.
- **ARIA Labels:** Mọi nút chỉ có icon (Play, Pause, Shuffle, Repeat, Mute, EQ, Timer) bắt buộc có `aria-label` rõ ràng và `aria-pressed` / `aria-expanded` khi mang trạng thái bật/tắt.
- **Reduced Motion:** Tôn trọng `@media (prefers-reduced-motion: reduce)` — tắt hiệu ứng cuộn mượt hoặc scale animation khi người dùng bật chế độ giảm chuyển động.
- **Phím tắt toàn cục (khi không gõ trong ô input):**
  - `Space`: Play / Pause
  - `ArrowLeft` / `ArrowRight`: Tua lùi / tới `5 giây`
  - `M`: Mute / Unmute
  - `L`: Mở/đóng tab Lyrics
  - `E`: Mở/đóng tab Equalizer
