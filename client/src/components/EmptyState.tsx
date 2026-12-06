import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actions?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, actions }: EmptyStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--accent-tint)]">
        <Icon className="h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
    </div>
  );
}

export function TrackListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div
      aria-label="Đang tải danh sách bài hát"
      className="flex min-h-0 flex-1 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
    >
      <div className="flex items-center gap-4 border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        <span className="w-9 text-center">#</span>
        <span className="min-w-0 flex-1">Tiêu đề</span>
        <span className="hidden w-52 lg:block">Album</span>
        <span className="w-16 text-right">Thời lượng</span>
        <span className="w-24 text-right">Thao tác</span>
      </div>

      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex h-[60px] animate-pulse items-center gap-4 px-4">
            <div className="h-4 w-5 rounded bg-[var(--bg-hover)]" />
            <div className="h-11 w-11 shrink-0 rounded bg-[var(--bg-hover)]" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-48 rounded bg-[var(--bg-hover)]" />
              <div className="h-3 w-32 rounded bg-[var(--bg-hover)]" />
            </div>
            <div className="hidden h-3.5 w-36 rounded bg-[var(--bg-hover)] lg:block" />
            <div className="h-3.5 w-12 rounded bg-[var(--bg-hover)]" />
            <div className="h-7 w-16 rounded bg-[var(--bg-hover)]" />
          </div>
        ))}
      </div>
    </div>
  );
}
