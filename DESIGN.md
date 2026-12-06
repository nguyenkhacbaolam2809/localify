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

## 2. Typography, Mật độ & Chuyển động
- **Font Stack Local (Zero CDN):** System UI sans-serif cho văn bản và `ui-monospace` (`font-variant-numeric: tabular-nums`) cho mọi thời lượng bài hát, bộ đếm thời gian, số thứ tự, tần số Equalizer (`32Hz–16kHz`) và giá trị dB.
- **Mật độ Desktop:** Khoảng cách gọn gàng (`p-3`, `gap-2`, hàng danh sách `52px`), ưu tiên viền `1px solid var(--border-subtle)` thay cho `box-shadow`.
- **Motion:** Phản hồi sắc nét `120ms – 150ms ease-out` (`transition-colors duration-150 ease-out`), tôn trọng `prefers-reduced-motion`.
