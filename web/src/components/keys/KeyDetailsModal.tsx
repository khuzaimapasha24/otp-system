'use client';

import { useState } from 'react';
import { CloseIcon, CopyIcon, KeyIcon } from '@/components/Icons';
import { ProjectKey } from '@/types/dashboard';

interface KeyDetailsModalProps {
  project: ProjectKey;
  rawKey?: string;
  showOwner?: boolean;
  onClose: () => void;
}

export function KeyDetailsModal({
  project,
  rawKey,
  showOwner = false,
  onClose,
}: KeyDetailsModalProps) {
  const [copied, setCopied] = useState(false);

  function copyKey(value: string) {
    navigator.clipboard.writeText(value);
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
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <KeyIcon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {project.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                API Key Configuration &amp; Details
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6 text-xs">
          {/* API Key Row */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {rawKey ? 'Full API Key (Current Session)' : 'Key Prefix'}
            </p>
            <div className="flex items-center justify-between gap-2">
              <code className="break-all font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {rawKey || project.keyPrefix}
              </code>
              {rawKey && (
                <button
                  type="button"
                  onClick={() => copyKey(rawKey)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CopyIcon className="h-3 w-3" />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>

          {/* Grid Metadata */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Sender Name</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {project.brandName}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Status</p>
              <p className="mt-0.5 font-semibold">
                <span
                  className={
                    project.active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {project.active ? 'Active' : 'Paused'}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">OTP Length</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {project.otpLength} digits
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Expiry Window</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {project.expiryMinutes} {project.expiryMinutes === 1 ? 'minute' : 'minutes'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Total Sent</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {project.usageCount} OTPs
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Last Used</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {project.lastUsedAt
                  ? new Date(project.lastUsedAt).toLocaleString()
                  : 'Never'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-400 dark:text-slate-500">Created</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {new Date(project.createdAt).toLocaleString()}
              </p>
            </div>
            {showOwner && (
              <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
                <p className="text-[11px] text-slate-400 dark:text-slate-500">Owner</p>
                <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-slate-100">
                  {project.ownerName || 'Legacy / Unassigned'}
                </p>
                {project.ownerEmail && (
                  <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                    {project.ownerEmail}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Allowed Origins */}
          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <p className="text-[11px] text-slate-400 dark:text-slate-500">Allowed Origins</p>
            {project.allowedOrigins.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {project.allowedOrigins.map((orig) => (
                  <code
                    key={orig}
                    className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {orig}
                  </code>
                ))}
              </div>
            ) : (
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                All origins allowed (`*`)
              </p>
            )}
          </div>

          {/* Message Template */}
          <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Custom Message Template
            </p>
            <p className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-slate-700 dark:text-slate-300">
              {project.messageTemplate || 'Default WhatsApp OTP message template'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-100 px-6 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
