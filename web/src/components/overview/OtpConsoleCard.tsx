'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useDashboard } from '@/context/DashboardContext';

type ConsoleMode = 'send' | 'verify';

export function OtpConsoleCard() {
  const { wa, defaultAppName } = useDashboard();
  const [consoleMode, setConsoleMode] = useState<ConsoleMode>('send');

  const [phone, setPhone] = useState('');
  const [appName, setAppName] = useState('');
  const [purpose, setPurpose] = useState('login');
  const [sendLoading, setSendLoading] = useState(false);
  const [sendNotice, setSendNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifyPurpose, setVerifyPurpose] = useState('login');
  const [otpInput, setOtpInput] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setSendNotice(null);
    setSendLoading(true);
    try {
      const res = await fetch('/api/v1/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          purpose,
          appName: appName.trim() || defaultAppName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSendNotice({ type: 'error', text: data.error || 'Failed to send OTP.' });
        if (data.retryAfterSeconds) setCooldown(Number(data.retryAfterSeconds));
      } else {
        setSendNotice({
          type: 'success',
          text: `OTP sent to +${data.phone}. Expires in ${Math.round(Number(data.expiresInSeconds || 300) / 60)} minutes.`,
        });
        setVerifyPhone(data.phone);
        setVerifyPurpose(purpose);
        setCooldown(Number(data.cooldownSeconds || 60));
      }
    } catch {
      setSendNotice({ type: 'error', text: 'Request failed. Check your connection and try again.' });
    } finally {
      setSendLoading(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setVerifyNotice(null);
    setVerifyLoading(true);
    try {
      const res = await fetch('/api/v1/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: verifyPhone || phone,
          purpose: verifyPurpose,
          otp: otpInput,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        setVerifyNotice({ type: 'error', text: data.error || 'OTP verification failed.' });
      } else {
        setVerifyNotice({
          type: 'success',
          text: `Code verified for +${data.phone}.`,
        });
        setOtpInput('');
      }
    } catch {
      setVerifyNotice({ type: 'error', text: 'Verification request failed.' });
    } finally {
      setVerifyLoading(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            OTP Console
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Send and verify live WhatsApp verification codes
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setConsoleMode('send')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              consoleMode === 'send'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Send OTP
          </button>
          <button
            type="button"
            onClick={() => setConsoleMode('verify')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              consoleMode === 'verify'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Verify OTP
          </button>
        </div>
      </div>

      {consoleMode === 'send' ? (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Recipient WhatsApp Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Enter phone number (with country code)"
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purpose
              </label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500"
              >
                <option value="login">Login</option>
                <option value="signup">Sign Up</option>
                <option value="reset_password">Password Reset</option>
                <option value="verification">General Verification</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Sender Name (Optional)
              </label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder={defaultAppName}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
              />
            </div>
          </div>

          {sendNotice && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs font-medium ${
                sendNotice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              <span>{sendNotice.text}</span>
              {sendNotice.type === 'success' && (
                <button
                  type="button"
                  onClick={() => setConsoleMode('verify')}
                  className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Verify Now →
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={sendLoading || cooldown > 0 || !wa?.connected}
            className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
          >
            {sendLoading
              ? 'Sending OTP...'
              : cooldown > 0
              ? `Resend available in ${cooldown}s`
              : !wa?.connected
              ? 'Connect WhatsApp Device First'
              : 'Send Verification Code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Phone Number
              </label>
              <input
                type="text"
                value={verifyPhone}
                onChange={(e) => setVerifyPhone(e.target.value)}
                placeholder="Enter phone number"
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purpose
              </label>
              <select
                value={verifyPurpose}
                onChange={(e) => setVerifyPurpose(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500"
              >
                <option value="login">Login</option>
                <option value="signup">Sign Up</option>
                <option value="reset_password">Password Reset</option>
                <option value="verification">General Verification</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Verification Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit code"
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-center font-mono text-lg font-semibold tracking-[0.35em] text-slate-900 outline-none placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
            />
          </div>

          {verifyNotice && (
            <div
              className={`rounded-xl border px-3.5 py-3 text-xs font-medium ${
                verifyNotice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {verifyNotice.text}
            </div>
          )}

          <button
            type="submit"
            disabled={verifyLoading}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {verifyLoading ? 'Verifying...' : 'Verify Code'}
          </button>
        </form>
      )}

      <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5 text-center dark:border-slate-800">
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Code Expiry</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">5 mins</p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Resend Cooldown</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">60 sec</p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Security</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">SHA-256</p>
        </div>
      </div>
    </section>
  );
}
