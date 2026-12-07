'use client';

import { useEffect, useState } from 'react';
import { CheckCircleIcon, RefreshIcon } from '@/components/Icons';
import { DeviceCardSkeleton, NoticeState, StatusBanner } from '@/components/ui/Feedback';
import { useDashboard } from '@/context/DashboardContext';

export function WhatsAppDeviceCard() {
  const {
    wa,
    waRefreshing,
    waActionLoading,
    refreshWaStatus,
    disconnectWa,
    reconnectWa,
  } = useDashboard();
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const avatarSrc = wa?.user?.avatarDataUrl || wa?.user?.avatarUrl || null;

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  async function handleDisconnect() {
    setConfirmDisconnect(false);
    setNotice(null);
    try {
      await disconnectWa();
      setNotice({ type: 'success', text: 'WhatsApp device disconnected. Generating a new QR code...' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to disconnect WhatsApp device.' });
    }
  }

  async function handleReconnect() {
    setNotice(null);
    try {
      await reconnectWa();
      setNotice({ type: 'info', text: 'Reconnecting WhatsApp session...' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to trigger WhatsApp reconnect.' });
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            WhatsApp Device
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Link once to enable automated OTP delivery
          </p>
        </div>
        <button
          type="button"
          onClick={refreshWaStatus}
          disabled={waRefreshing}
          title="Refresh status"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <RefreshIcon
            className={`h-3.5 w-3.5 ${
              waRefreshing ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''
            }`}
          />
          {waRefreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {notice && (
        <div className="mb-4">
          <StatusBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {!wa ? (
        <DeviceCardSkeleton />
      ) : wa.connected && wa.user ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-800/70 dark:bg-emerald-950/40">
            <div className="relative mx-auto mb-3.5 h-20 w-20">
              {avatarSrc && !avatarFailed ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatarSrc}
                    alt={`${wa.user.name || `+${wa.user.phone}`} WhatsApp profile photo`}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-20 w-20 rounded-full object-cover shadow-md ring-2 ring-emerald-500/90 ring-offset-2 ring-offset-emerald-50 dark:ring-emerald-400/90 dark:ring-offset-emerald-950"
                  />
                  <span
                    title="WhatsApp Connected"
                    className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow ring-2 ring-emerald-50 dark:ring-emerald-950"
                  >
                    <CheckCircleIcon className="h-4 w-4" />
                  </span>
                </>
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md ring-2 ring-emerald-400/50 ring-offset-2 ring-offset-emerald-50 dark:ring-offset-emerald-950">
                  <CheckCircleIcon className="h-9 w-9" />
                </div>
              )}
            </div>
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Active Session
            </p>
            <p className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              +{wa.user.phone}
            </p>
            {wa.user.name && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {wa.user.name}
              </p>
            )}
          </div>

          {!confirmDisconnect ? (
            <button
              type="button"
              onClick={() => setConfirmDisconnect(true)}
              disabled={waActionLoading}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-800/70 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
            >
              Disconnect Device
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 dark:border-rose-900/70 dark:bg-rose-950/50">
              <span className="flex-1 pl-1 text-xs font-medium text-rose-800 dark:text-rose-300">
                Unlink this WhatsApp?
              </span>
              <button
                type="button"
                onClick={() => setConfirmDisconnect(false)}
                className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={waActionLoading}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                {waActionLoading ? 'Unlinking...' : 'Confirm'}
              </button>
            </div>
          )}
        </div>
      ) : wa?.status === 'WAITING_QR' && wa.qrDataUrl ? (
        <div className="space-y-4">
          <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={wa.qrDataUrl}
              alt="WhatsApp pairing QR code"
              className="h-56 w-56 rounded-xl bg-white p-2 shadow-sm"
            />
          </div>
          <ol className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            <li className="flex gap-2">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">1.</span>
              <span>
                Open <strong>WhatsApp</strong> on your phone.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">2.</span>
              <span>
                Go to <strong>Linked Devices → Link a Device</strong>.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">3.</span>
              <span>Scan this code. It refreshes automatically.</span>
            </li>
          </ol>
        </div>
      ) : (
        <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-800/50">
          <div className="mb-3 h-8 w-8 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {wa?.status === 'WORKER_OFFLINE'
              ? 'WhatsApp Worker Offline'
              : 'Preparing QR Code...'}
          </p>
          {wa?.lastError && (
            <p className="mt-2 max-w-xs text-xs text-rose-600 dark:text-rose-400">
              {wa.lastError}
            </p>
          )}
          <button
            type="button"
            onClick={handleReconnect}
            disabled={waActionLoading}
            className="mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {waActionLoading ? 'Reconnecting...' : 'Retry Connection'}
          </button>
        </div>
      )}
    </section>
  );
}
