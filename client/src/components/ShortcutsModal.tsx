import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_ITEMS = [
  { keys: ['Space'], description: 'Phát / Tạm dừng bài hát đang chọn' },
  { keys: ['←', '→'], description: 'Tua lùi / Tua tới 5 giây' },
  { keys: ['↑', '↓'], description: 'Tăng / Giảm âm lượng 5%' },
  { keys: ['Ctrl', 'K'], description: 'Nhảy nhanh vào thanh tìm kiếm (Cmd+K trên macOS)' },
  { keys: ['?'], description: 'Mở / Đóng bảng phím tắt này' },
];

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Phím tắt bàn phím"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-enter w-full max-w-md rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Phím tắt bàn phím
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng phím tắt"
            className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
          {SHORTCUT_ITEMS.map((item) => (
            <li key={item.description} className="flex items-center justify-between gap-4 py-3">
              <span className="text-sm text-[var(--text-secondary)]">{item.description}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
