'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshIcon, ShieldIcon } from '@/components/Icons';
import { NoticeState, StatusBanner, TableSkeleton } from '@/components/ui/Feedback';
import { useDashboard } from '@/context/DashboardContext';
import { ActivityLog, LogFilter, LogPagination } from '@/types/dashboard';

const FILTER_OPTIONS: { id: LogFilter; label: string }[] = [
  { id: 'ALL', label: 'All Events' },
  { id: 'AUTH', label: 'Auth & Sessions' },
  { id: 'OTP', label: 'OTP Traffic' },
  { id: 'API_KEY', label: 'API Keys' },
  { id: 'WHATSAPP', label: 'WhatsApp' },
];

export function ActivityLogsView() {
  const { currentUser } = useDashboard();
  const isAdmin = currentUser?.role === 'admin';

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [logFilter, setLogFilter] = useState<LogFilter>('ALL');
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(10);
  const [logPagination, setLogPagination] = useState<LogPagination>({
    page: 1,
    pageSize: 10,
    totalCount: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false,
  });
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  const fetchLogs = useCallback(
    async (opts?: { category?: LogFilter; page?: number; pageSize?: number }) => {
      if (!isAdmin) {
        setLogsLoading(false);
        return;
      }
      const activeCategory = opts?.category ?? logFilter;
      const activePage = opts?.page ?? logPage;
      const activePageSize = opts?.pageSize ?? logPageSize;
      setLogsLoading(true);
      try {
        const res = await fetch(
          `/api/logs?category=${encodeURIComponent(activeCategory)}&page=${activePage}&pageSize=${activePageSize}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (res.ok && Array.isArray(data.logs)) {
          setLogs(data.logs);
          if (data.pagination) {
            setLogPagination(data.pagination);
            if (data.pagination.page !== activePage) {
              setLogPage(data.pagination.page);
            }
          }
        } else {
          setNotice({ type: 'error', text: data.error || 'Failed to load activity logs.' });
        }
      } catch {
        setNotice({ type: 'error', text: 'Network error while loading activity logs.' });
      } finally {
        setLogsLoading(false);
      }
    },
    [isAdmin, logFilter, logPage, logPageSize]
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  async function handleDeleteLog(id: string) {
    if (deletingLogId || clearingLogs) return;
    setDeletingLogId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/logs/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setNotice({ type: 'success', text: 'Log entry deleted.' });
        await fetchLogs({ category: logFilter, page: logPage, pageSize: logPageSize });
      } else {
        const data = await res.json().catch(() => ({}));
        setNotice({ type: 'error', text: data.error || 'Failed to delete log entry.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while deleting log entry.' });
    } finally {
      setDeletingLogId(null);
    }
  }

  async function handleClearAllLogs() {
    if (clearingLogs) return;
    setClearingLogs(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/logs?category=${encodeURIComponent(logFilter)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setLogs([]);
        setLogPage(1);
        setNotice({
          type: 'success',
          text: `Cleared ${Number(data.deletedCount ?? 0)} log ${Number(data.deletedCount ?? 0) === 1 ? 'entry' : 'entries'}.`,
        });
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to clear logs.' });
      }
      await fetchLogs({ category: logFilter, page: 1, pageSize: logPageSize });
    } catch {
      setNotice({ type: 'error', text: 'Network error while clearing logs.' });
    } finally {
      setClearingLogs(false);
      setConfirmClearLogs(false);
    }
  }

  const { page, pageSize, totalCount, totalPages, hasPrev, hasNext } = logPagination;
  const startItem = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, totalCount);

  const pageItems: (number | 'ellipsis-left' | 'ellipsis-right')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pageItems.push(i);
  } else {
    pageItems.push(1);
    if (page > 3) pageItems.push('ellipsis-left');
    const start = Math.max(2, page - 1);
    const end = Math.min(totalPages - 1, page + 1);
    for (let i = start; i <= end; i++) pageItems.push(i);
    if (page < totalPages - 2) pageItems.push('ellipsis-right');
    pageItems.push(totalPages);
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-400 dark:ring-rose-800/70">
            <ShieldIcon className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Admin Access Required
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Activity Logs are restricted to administrator accounts.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Activity Logs
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Full audit history of sign-ins, session durations, failed attempts, API keys, WhatsApp events, and OTP traffic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchLogs()}
            disabled={logsLoading || clearingLogs}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <RefreshIcon
              className={`h-3.5 w-3.5 ${
                logsLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''
              }`}
            />
            {logsLoading ? 'Refreshing...' : 'Refresh'}
          </button>

          {logs.length > 0 &&
            (clearingLogs ? (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white opacity-80"
              >
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Clearing...
              </button>
            ) : confirmClearLogs ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 p-1 pl-2.5 dark:border-rose-900/70 dark:bg-rose-950/50">
                <span className="text-xs font-medium text-rose-800 dark:text-rose-300">
                  Clear logs?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmClearLogs(false)}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClearAllLogs}
                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Confirm
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearLogs(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
              >
                Clear {logFilter === 'ALL' ? 'All' : logFilter.replace('_', ' ')}
              </button>
            ))}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_OPTIONS.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setLogFilter(cat.id);
              setLogPage(1);
              setConfirmClearLogs(false);
            }}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              logFilter === cat.id
                ? 'bg-slate-900 text-white shadow-sm dark:bg-emerald-600 dark:text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <StatusBanner
        notice={notice}
        onDismiss={() => setNotice(null)}
        actionLabel={notice?.type === 'error' ? 'Retry' : undefined}
        onAction={notice?.type === 'error' ? () => fetchLogs() : undefined}
      />

      {/* Logs Table Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {logsLoading && logs.length === 0 ? (
          <TableSkeleton rows={6} columns={7} />
        ) : logs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No activity recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Sign-ins, sign-outs, failed attempts, API key changes, and OTP events will appear here automatically.
            </p>
          </div>
        ) : (
          <>
            <div className={`overflow-x-auto transition-opacity ${logsLoading ? 'opacity-60' : ''}`}>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                    <th className="px-4 py-3 font-semibold">Time</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">User / Actor</th>
                    <th className="px-4 py-3 font-semibold">Action &amp; Target</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Details</th>
                    <th className="px-4 py-3 text-right font-semibold">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map((log) => {
                    const isRowDeleting = deletingLogId === log.id;
                    const catBadge =
                      log.category === 'AUTH'
                        ? 'bg-violet-50 text-violet-700 ring-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800/70'
                        : log.category === 'API_KEY'
                        ? 'bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/70'
                        : log.category === 'WHATSAPP'
                        ? 'bg-teal-50 text-teal-700 ring-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-800/70'
                        : 'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70';

                    if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-400 dark:ring-rose-800/70">
            <ShieldIcon className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Admin Access Required
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Activity Logs are restricted to administrator accounts.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  return (
                      <tr
                        key={log.id}
                        className={`transition ${
                          isRowDeleting
                            ? 'bg-rose-50/40 opacity-60 dark:bg-rose-950/30'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 dark:text-slate-400">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ring-1 ${catBadge}`}
                          >
                            {log.category.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {log.actor}
                          </p>
                          {(log.device || log.ip) && (
                            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                              {[log.device, log.ip].filter((v) => v && v !== '—').join(' · ') || '—'}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {log.action}
                          </span>
                          {log.target && log.target !== '—' && (
                            <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {log.target}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              log.status === 'SUCCESS'
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70'
                                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70'
                            }`}
                          >
                            {log.code}
                          </span>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 text-slate-600 dark:text-slate-300">
                          {log.detail || '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(log.id)}
                            disabled={isRowDeleting || clearingLogs}
                            title="Delete log entry"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-800/70 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                          >
                            {isRowDeleting ? (
                              <>
                                <span className="h-3 w-3 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
                                Deleting...
                              </>
                            ) : (
                              'Delete'
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                <span>
                  Showing{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {startItem}–{endItem}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {totalCount}
                  </span>{' '}
                  {totalCount === 1 ? 'event' : 'events'}
                </span>
                <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-700" />
                <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>Per page</span>
                  <select
                    value={logPageSize}
                    disabled={logsLoading}
                    onChange={(e) => {
                      setLogPageSize(Number(e.target.value));
                      setLogPage(1);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                  disabled={!hasPrev || logsLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  ← Previous
                </button>

                <div className="hidden items-center gap-1 sm:flex">
                  {pageItems.map((item) =>
                    typeof item === 'number' ? (
                      <button
                        key={item}
                        type="button"
                        disabled={logsLoading}
                        onClick={() => setLogPage(item)}
                        className={`min-w-[30px] rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition ${
                          item === page
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        {item}
                      </button>
                    ) : (
                      <span key={item} className="px-1.5 text-slate-400 dark:text-slate-500">
                        …
                      </span>
                    )
                  )}
                </div>

                <span className="px-2 text-xs font-medium text-slate-500 sm:hidden dark:text-slate-400">
                  Page {page} / {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => setLogPage((p) => Math.min(totalPages, p + 1))}
                  disabled={!hasNext || logsLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  Next →
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
