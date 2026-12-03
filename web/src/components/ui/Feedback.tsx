'use client';

import { AlertCircleIcon, CheckCircleIcon, CloseIcon } from '@/components/Icons';

export interface NoticeState {
  type: 'success' | 'error' | 'info';
  text: string;
}

interface StatusBannerProps {
  notice: NoticeState | null;
  onDismiss?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}

export function StatusBanner({
  notice,
  onDismiss,
  actionLabel,
  onAction,
}: StatusBannerProps) {
  if (!notice) return null;

  const styles =
    notice.type === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
      : notice.type === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300'
      : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/70 dark:bg-sky-950/60 dark:text-sky-300';

  return (
    <div
      role={notice.type === 'error' ? 'alert' : 'status'}
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${styles}`}
    >
      <div className="flex items-center gap-2.5">
        {notice.type === 'success' ? (
          <CheckCircleIcon className="h-4 w-4 shrink-0" />
        ) : (
          <AlertCircleIcon className="h-4 w-4 shrink-0" />
        )}
        <span>{notice.text}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="rounded-lg bg-white/80 px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-white dark:bg-slate-900/80 dark:text-slate-100 dark:hover:bg-slate-900"
          >
            {actionLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="rounded-md p-1 opacity-70 transition hover:opacity-100"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="overflow-x-auto" aria-busy="true" aria-label="Loading table data">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60">
            {Array.from({ length: columns }).map((_, idx) => (
              <th key={idx} className="px-5 py-3.5">
                <div className="h-3 w-20 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <tr key={rowIdx}>
              {Array.from({ length: columns }).map((__, colIdx) => (
                <td key={colIdx} className="px-5 py-4">
                  <div
                    className={`h-4 animate-pulse rounded-md bg-slate-200/80 dark:bg-slate-800 ${
                      colIdx === 0 ? 'w-32' : colIdx === columns - 1 ? 'ml-auto w-24' : 'w-24'
                    }`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DeviceCardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading WhatsApp device status">
      <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 p-6 dark:border-slate-800 dark:bg-slate-800/50">
        <div className="mb-3 h-12 w-12 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
        <div className="h-3 w-24 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
        <div className="mt-2 h-5 w-40 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="h-10 w-full animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800" />
    </div>
  );
}
