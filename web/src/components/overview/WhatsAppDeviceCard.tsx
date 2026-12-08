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

  // "Link with phone number instead" (8-character pairing code) state
  const [pairMode, setPairMode] = useState<'qr' | 'phone'>('qr');
  const [pairPhone, setPairPhone] = useState('');
  const [pairLoading, setPairLoading] = useState(false);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [pairFormattedCode, setPairFormattedCode] = useState<string | null>(null);
  const [pairPhoneIssued, setPairPhoneIssued] = useState<string | null>(null);
  const [pairCopied, setPairCopied] = useState(false);

  const avatarSrc = wa?.user?.avatarDataUrl || wa?.user?.avatarUrl || null;

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  useEffect(() => {
    if (wa?.connected) {
      setPairCode(null);
      setPairFormattedCode(null);
      setPairPhoneIssued(null);
      setPairMode('qr');
    } else if (wa?.pairingCode) {
      const clean = String(wa.pairingCode).replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const formatted = clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : wa.pairingCode;
      setPairCode((prev) => {
        if (prev !== clean) {
          setPairMode('phone');
        }
        return clean;
      });
      setPairFormattedCode(formatted);
      if (wa.pairingPhone) setPairPhoneIssued(String(wa.pairingPhone));
    }
  }, [wa?.connected, wa?.pairingCode, wa?.pairingPhone]);

  async function handleRequestPairingCode(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleaned = pairPhone.trim();
    if (!cleaned) {
      setNotice({ type: 'error', text: 'Enter your WhatsApp phone number (e.g. +923001234567 or 03001234567).' });
      return;
    }
    setPairLoading(true);
    setNotice(null);
    setPairCopied(false);
    try {
      const res = await fetch('/api/wa/pair-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.code) {
        setNotice({
          type: 'error',
          text: data.error || 'Could not generate pairing code. Please retry.',
        });
        return;
      }
      setPairCode(String(data.code));
      setPairFormattedCode(String(data.formattedCode || data.code));
      setPairPhoneIssued(String(data.phone || cleaned));
      setNotice({
        type: 'success',
        text: '8-character code ready! Enter it in WhatsApp → Linked Devices → Link with phone number instead.',
      });
    } catch {
      setNotice({ type: 'error', text: 'Network error while requesting pairing code.' });
    } finally {
      setPairLoading(false);
    }
  }

  async function handleCopyPairCode() {
    const value = pairCode || pairFormattedCode;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setPairCopied(true);
      setTimeout(() => setPairCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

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
      ) : (wa?.status === 'WAITING_QR' && wa.qrDataUrl) || (wa?.status !== 'WORKER_OFFLINE' && (pairMode === 'phone' || Boolean(wa?.pairingCode))) ? (
        <div className="space-y-4">
          {/* Mode Switcher: Scan QR Code vs Link with Phone Number */}
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => {
                setPairMode('qr');
                setNotice(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                pairMode === 'qr'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Scan QR Code
            </button>
            <button
              type="button"
              onClick={() => {
                setPairMode('phone');
                setNotice(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                pairMode === 'phone'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Phone Number Code
            </button>
          </div>

          {pairMode === 'qr' && wa?.qrDataUrl ? (
            <>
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
              <button
                type="button"
                onClick={() => {
                  setPairMode('phone');
                  setNotice(null);
                }}
                className="w-full rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-900/50"
              >
                Link with phone number instead →
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleRequestPairingCode} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Your WhatsApp Phone Number
                  </label>
                  <input
                    type="tel"
                    value={pairPhone}
                    onChange={(e) => setPairPhone(e.target.value)}
                    placeholder="e.g. +92 300 1234567 or 03001234567"
                    disabled={pairLoading}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Include country code (Pakistani 03XX numbers auto-convert to 92).
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={pairLoading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pairLoading ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Generating 8-character code...
                    </>
                  ) : pairCode ? (
                    'Generate New Pairing Code'
                  ) : (
                    'Get Pairing Code'
                  )}
                </button>
              </form>

              {pairFormattedCode && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-800/70 dark:bg-emerald-950/40">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Enter Code on WhatsApp{pairPhoneIssued ? ` (+${pairPhoneIssued})` : ''}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                    {pairFormattedCode.split('').map((ch, idx) =>
                      ch === '-' ? (
                        <span
                          key={idx}
                          className="px-1 text-lg font-bold text-emerald-600 dark:text-emerald-400"
                        >
                          –
                        </span>
                      ) : (
                        <span
                          key={idx}
                          className="flex h-10 w-8 items-center justify-center rounded-lg border border-emerald-300 bg-white font-mono text-lg font-bold text-slate-900 shadow-sm dark:border-emerald-700/80 dark:bg-slate-900 dark:text-emerald-300"
                        >
                          {ch}
                        </span>
                      )
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPairCode}
                    className="mt-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-slate-800"
                  >
                    {pairCopied ? '✓ Copied to Clipboard!' : 'Copy 8-Character Code'}
                  </button>
                </div>
              )}

              <ol className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <li className="flex gap-2">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">1.</span>
                  <span>
                    Open <strong>WhatsApp</strong> on your phone and tap <strong>Linked Devices</strong>.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">2.</span>
                  <span>
                    Tap <strong>Link a Device</strong> → <strong>Link with phone number instead</strong>.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">3.</span>
                  <span>Type the 8-character code shown above to connect instantly.</span>
                </li>
              </ol>
            </div>
          )}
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
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleReconnect}
              disabled={waActionLoading}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {waActionLoading ? 'Reconnecting...' : 'Retry Connection'}
            </button>
            {wa?.status !== 'WORKER_OFFLINE' && (
              <button
                type="button"
                onClick={() => {
                  setPairMode('phone');
                  setNotice(null);
                }}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
              >
                Link with Phone Number
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
