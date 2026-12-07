'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshIcon } from '@/components/Icons';
import { NoticeState, StatusBanner, TableSkeleton } from '@/components/ui/Feedback';
import { useDashboard } from '@/context/DashboardContext';
import { AdminWaSession } from '@/types/dashboard';

export function AdminSessionsPanel() {
  const { currentUser } = useDashboard();
  const isAdmin = currentUser?.role === 'admin';

  const [sessions, setSessions] = useState<AdminWaSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const fetchSessions = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await fetch('/api/wa/sessions', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.sessions)) {
        setSessions(data.sessions);
      } else {
        setNotice({ type: 'error', text: data.error || 'Unable to load WhatsApp sessions.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while loading WhatsApp sessions.' });
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      fetchSessions();
    }
  }, [isAdmin, fetchSessions]);

  if (!isAdmin) return null;

  async function handleAction(sessionId: string, action: 'logout' | 'reconnect') {
    if (actionId) return;
    setActionId(sessionId);
    setNotice(null);
    try {
      const res = await fetch(`/api/wa/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice({
          type: 'success',
          text:
            action === 'logout'
              ? 'WhatsApp session disconnected.'
              : 'Reconnect triggered for session.',
        });
        await fetchSessions();
      } else {
        setNotice({ type: 'error', text: data.error || `Failed to ${action} session.` });
      }
    } catch {
      setNotice({ type: 'error', text: `Network error during ${action}.` });
    } finally {
      setActionId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            All User WhatsApp Sessions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Admin view of every user&apos;s paired WhatsApp device and live status
          </p>
        </div>
        <button
          type="button"
          onClick={fetchSessions}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <RefreshIcon
            className={`h-3.5 w-3.5 ${
              loading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''
            }`}
          />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <StatusBanner
        notice={notice}
        onDismiss={() => setNotice(null)}
        actionLabel={notice?.type === 'error' ? 'Retry' : undefined}
        onAction={notice?.type === 'error' ? fetchSessions : undefined}
      />

      <div className="overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800">
        {loading && sessions.length === 0 ? (
          <TableSkeleton rows={3} columns={5} />
        ) : sessions.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No active WhatsApp sessions on the worker yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">WhatsApp Number</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Queue</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sessions.map((s) => {
                  const isBusy = actionId === s.sessionId;
                  const badgeStyle =
                    s.status === 'CONNECTED'
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70'
                      : s.status === 'WAITING_QR' || s.status === 'INITIALIZING'
                      ? 'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70'
                      : 'bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70';

                  return (
                    <tr
                      key={s.sessionId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.ownerName}
                          {s.sessionId === currentUser?.id && (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              You
                            </span>
                          )}
                        </p>
                        {s.ownerEmail && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {s.ownerEmail}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {s.user?.phone ? (
                          <div className="flex items-center gap-2.5">
                            {s.user.avatarDataUrl || s.user.avatarUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={s.user.avatarDataUrl || s.user.avatarUrl || ''}
                                alt={s.user.name || `+${s.user.phone}`}
                                referrerPolicy="no-referrer"
                                className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-emerald-500/60"
                              />
                            ) : (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                {(s.user.name || s.ownerName || 'W').charAt(0).toUpperCase()}
                              </span>
                            )}
                            <div>
                              <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                +{s.user.phone}
                              </p>
                              {s.user.name && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {s.user.name}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-slate-400 dark:text-slate-500">
                            Not paired
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ring-1 ${badgeStyle}`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                        {s.queueLength ?? 0} pending
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(s.sessionId, 'reconnect')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            Reconnect
                          </button>
                          {s.connected && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAction(s.sessionId, 'logout')}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                            >
                              Disconnect
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
