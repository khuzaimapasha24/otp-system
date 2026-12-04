'use client';

import { useEffect, useState } from 'react';
import { CloseIcon, CopyIcon } from '@/components/Icons';
import { ProjectKey } from '@/types/dashboard';

interface QuickstartModalProps {
  project: ProjectKey;
  rawKey?: string;
  onClose: () => void;
}

export function QuickstartModal({ project, rawKey, onClose }: QuickstartModalProps) {
  const [origin, setOrigin] = useState('https://your-app.vercel.app');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const keyVal = rawKey || 'YOUR_API_KEY';
  const snippet = `curl -X POST "${origin}/api/v1/otp/send" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyVal}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login"}'

# Then verify the code:
curl -X POST "${origin}/api/v1/otp/verify" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyVal}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login", "otp": "USER_ENTERED_OTP"}'`;

  function handleCopy() {
    navigator.clipboard.writeText(snippet);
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
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quickstart — {project.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Send and verify WhatsApp OTPs using this project&apos;s API key
            </p>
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
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              cURL Example
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <CopyIcon />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border dark:border-slate-800 dark:bg-slate-950">
            {snippet}
          </pre>
          <div className="flex justify-end border-t border-slate-100 pt-3 dark:border-slate-800">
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
    </div>
  );
}
