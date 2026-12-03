'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { CheckCircleIcon, CloseIcon, CodeIcon, CopyIcon, KeyIcon } from '@/components/Icons';

interface CreateKeyModalProps {
  onClose: () => void;
  onCreated: (created: { id: string; name: string; rawKey: string }) => Promise<void> | void;
}

export function CreateKeyModal({ onClose, onCreated }: CreateKeyModalProps) {
  const [projName, setProjName] = useState('');
  const [projBrand, setProjBrand] = useState('');
  const [projOtpLen, setProjOtpLen] = useState(6);
  const [projExpiry, setProjExpiry] = useState(5);
  const [projOrigins, setProjOrigins] = useState('');
  const [projTemplate, setProjTemplate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newlyCreated, setNewlyCreated] = useState<{ id: string; name: string; rawKey: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: projName,
          brandName: projBrand || projName,
          otpLength: projOtpLen,
          expiryMinutes: projExpiry,
          allowedOrigins: projOrigins,
          messageTemplate: projTemplate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not create API key.');
      } else {
        const created = { id: data.project.id, name: data.project.name, rawKey: data.rawKey };
        setNewlyCreated(created);
        await onCreated(created);
      }
    } catch {
      setError('Network error while creating API key.');
    } finally {
      setLoading(false);
    }
  }

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] dark:bg-black/70"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {!newlyCreated ? (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <KeyIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Create API key
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Generate a key for an external project
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <CloseIcon />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Name your key *
                </label>
                <input
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="e.g., Online Store"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  WhatsApp Sender Name
                </label>
                <input
                  type="text"
                  value={projBrand}
                  onChange={(e) => setProjBrand(e.target.value)}
                  placeholder="Shown at the top of WhatsApp OTP messages"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  {showAdvanced
                    ? '− Hide advanced options'
                    : '+ Advanced options (code length, expiry, template)'}
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Code Length
                        </label>
                        <select
                          value={projOtpLen}
                          onChange={(e) => setProjOtpLen(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <option value={6}>6 digits</option>
                          <option value={4}>4 digits</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Expiry (minutes)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={projExpiry}
                          onChange={(e) => setProjExpiry(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Allowed Origins (Optional)
                      </label>
                      <input
                        type="text"
                        value={projOrigins}
                        onChange={(e) => setProjOrigins(e.target.value)}
                        placeholder="https://example.com, http://localhost:3001"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Custom Message Template (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={projTemplate}
                        onChange={(e) => setProjTemplate(e.target.value)}
                        placeholder="*{{APP}}*: Your code is *{{OTP}}*. Valid for {{EXPIRY}} mins."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Variables: <code>{'{{OTP}}'}</code>, <code>{'{{APP}}'}</code>,{' '}
                        <code>{'{{EXPIRY}}'}</code>
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {loading && (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  )}
                  {loading ? 'Creating...' : 'Create key'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-800/70">
                  <CheckCircleIcon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    API key created
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Project: {newlyCreated.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Your new API key
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 p-1.5 pl-3 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800">
                  <input
                    type="text"
                    readOnly
                    value={newlyCreated.rawKey}
                    onFocus={(e) => e.target.select()}
                    className="w-full min-w-0 bg-transparent font-mono text-xs font-medium text-slate-900 outline-none dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(newlyCreated.rawKey)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <CopyIcon />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                Save this key now — for security, the full key will not be shown again once you close this dialog.
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Link
                  href="/integrate"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 transition hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  <CodeIcon className="h-3.5 w-3.5" />
                  View integration code →
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                >
                  Done
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
