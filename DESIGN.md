# DESIGN.md — Localify Design System (Warm Obsidian / Hi-Fi Audio Deck)

> **Nguyên tắc cốt lõi:** 100% tài nguyên giao diện (**font chữ, icon, ảnh bìa mặc định, CSS**) đóng gói cục bộ trong `client/`. Thiết kế theo chuẩn **No AI Slop**: không gradient tím/xanh, không neon glow, không blur mờ đục nặng nề, không animation nảy lò xo.

---

## 1. Hệ thống màu sắc (Warm Obsidian Surface & Hi-Fi Accent)

| Token (CSS Variable) | Giá trị | Vai trò |
| :--- | :--- | :--- |
| `--bg-shell` | `#0B0B0C` | Nền khung ngoài cùng (Warm Obsidian) |
| `--bg-surface` | `#121214` | Nền chính của Sidebar, Main View, Right Panel |
| `--bg-elevated` | `#161619` | Nền bảng danh sách, card, modal, EQ rack |
| `--bg-hover` | `#1A1A1E` | Trạng thái hover hàng bài hát / item |
| `--bg-active` | `#232328` | Trạng thái đang chọn / active item |
| `--bg-player` | `#0E0E10` | Nền thanh Player Bar cố định ở đáy |
| `--border-subtle` | `rgba(255, 255, 255, 0.07)` | Viền siêu mảnh `1px` phân tách panel, card, dòng bảng |
| `--border-strong` | `rgba(255, 255, 255, 0.14)` | Viền ô nhập liệu, nút bấm, select |
| `--text-primary` | `#F4F4F5` | Tiêu đề, tên bài hát đang phát, văn bản chính |
| `--text-secondary` | `#A1A1AA` | Tên nghệ sĩ, album, nhãn phụ (contrast $> 6.5:1$ trên `#121214`) |
| `--text-muted` | `#71717A` | Chỉ số phụ, đơn vị Hz/dB |
| `--accent` | `#F97316` | **Màu nhấn duy nhất (Hi-Fi Orange):** nút Play, thanh tiến độ, trạng thái đang phát, EQ active |
| `--accent-hover` | `#FB923C` | Trạng thái hover trên nút accent |
| `--accent-tint` | `rgba(249, 115, 22, 0.12)` | Nền nhấn nhẹ cho badge/alert active |
| `--on-accent` | `#09090B` | Chữ/icon nằm trên nền `--accent` |
| `--destructive` | `#EF4444` | Cảnh báo lỗi, nút hủy/xóa |

---

## 2. Typography, Bố cục & Chuyển động
- **Font Stack Local (Zero CDN) & Scale Chữ Desktop:** System UI sans-serif và `ui-monospace` (`font-variant-numeric: tabular-nums` cho mọi bộ đếm thời gian, số thứ tự, tần số Equalizer).
  - Tiêu đề trang chính: `28px–32px` (`text-3xl`), `font-bold`, `tracking-tight`.
  - Tiêu đề section: `22px–24px` (`text-2xl`), `font-bold`, `tracking-tight`.
  - Tên bài hát / Nội dung chính: `15px–16px` (`text-[15px]` / `text-base`), `font-medium`.
  - Chữ phụ (Nghệ sĩ, Album, mô tả): `13px–14px` (`text-sm`), độ tương phản rõ (`#C2C2C8`).
- **Bố cục 3 vùng & Đóng/Mở Right Panel:**
  - Sidebar trái cố định `256px` (`w-64`), Main Content ở giữa cuộn độc lập (`p-6 lg:p-8`, `max-w-6xl mx-auto`), Player Bar cố định đáy `88px` (`84px–92px`).
  - Right Panel (Queue / Lyrics / Equalizer) có thể đóng/mở gọn gàng bằng trượt + fade (`250ms cubic-bezier(0.16, 1, 0.3, 1)`).
  - Hàng danh sách bài hát cao `60px` (`56px–64px`), hệ lưới 8px (`gap-6`, `p-6`, `mb-8`).
- **Motion:** Chuyển tab/section fade + trượt `translateY(8px) -> 0` (`220ms cubic-bezier(0.16, 1, 0.3, 1)`), icon sóng nhạc động bên cạnh bài đang phát, thanh tiến trình mở rộng khi hover (`4px -> 8px`), nhấn nút `active:scale-95`, tôn trọng `prefers-reduced-motion`.
