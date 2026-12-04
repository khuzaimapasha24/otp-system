'use client';

import { useEffect, useState } from 'react';
import { CopyIcon } from '@/components/Icons';
import { useDashboard } from '@/context/DashboardContext';
import { SdkLang } from '@/types/dashboard';

export function IntegrationGuide() {
  const { latestRawKey } = useDashboard();
  const [sdkLang, setSdkLang] = useState<SdkLang>('node');
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('https://your-app.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const sampleKey = latestRawKey || 'YOUR_API_KEY';

  const integrationSnippets: Record<SdkLang, { label: string; code: string }> = {
    node: {
      label: 'JavaScript / Next.js',
      code: `// Send OTP (call from your server / API route)
const sendRes = await fetch("${origin}/api/v1/otp/send", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": process.env.WHATSAPP_OTP_API_KEY, // "${sampleKey}"
  },
  body: JSON.stringify({
    phone: "YOUR_PHONE_NUMBER", // e.g., country code + number
    purpose: "login",
  }),
});
const sent = await sendRes.json();

// Verify OTP
const verifyRes = await fetch("${origin}/api/v1/otp/verify", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": process.env.WHATSAPP_OTP_API_KEY,
  },
  body: JSON.stringify({
    phone: "YOUR_PHONE_NUMBER",
    purpose: "login",
    otp: "USER_ENTERED_OTP",
  }),
});
const result = await verifyRes.json();
if (result.verified) {
  // User verified — issue your application session or JWT
}`,
    },
    php: {
      label: 'PHP / Laravel',
      code: `<?php
require_once 'sdk/whatsapp_otp.php';

$otp = new WhatsAppOtpClient('${origin}', '${sampleKey}');

// Send OTP
$sent = $otp->send('YOUR_PHONE_NUMBER', 'login');

// Verify OTP
$check = $otp->verify('YOUR_PHONE_NUMBER', 'USER_ENTERED_OTP', 'login');
if (!empty($check['verified'])) {
    // Verification succeeded
}`,
    },
    python: {
      label: 'Python',
      code: `from sdk.whatsapp_otp import WhatsAppOtpClient

otp = WhatsAppOtpClient(
    base_url="${origin}",
    api_key="${sampleKey}",
)

# Send OTP
sent = otp.send("YOUR_PHONE_NUMBER", purpose="login")

# Verify OTP
result = otp.verify("YOUR_PHONE_NUMBER", "USER_ENTERED_OTP", purpose="login")
if result.get("verified"):
    print("Verification succeeded")`,
    },
    flutter: {
      label: 'Flutter / Dart',
      code: `import 'whatsapp_otp.dart';

// Recommended: proxy requests through your backend so API keys stay server-side.
final otp = WhatsAppOtpClient(
  baseUrl: '${origin}',
  apiKey: '${sampleKey}',
);

final sent = await otp.send('YOUR_PHONE_NUMBER', purpose: 'login');
final check = await otp.verify('YOUR_PHONE_NUMBER', 'USER_ENTERED_OTP', purpose: 'login');

if (check['verified'] == true) {
  // Verification succeeded
}`,
    },
    curl: {
      label: 'cURL',
      code: `# Check service status
curl "${origin}/api/v1/status" \\
  -H "x-api-key: ${sampleKey}"

# Send OTP
curl -X POST "${origin}/api/v1/otp/send" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${sampleKey}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login"}'

# Verify OTP
curl -X POST "${origin}/api/v1/otp/verify" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${sampleKey}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login", "otp": "USER_ENTERED_OTP"}'`,
    },
  };

  function copySnippet() {
    navigator.clipboard.writeText(integrationSnippets[sdkLang].code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
          Integrate
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Connect any web or mobile backend to your WhatsApp OTP gateway in minutes.
        </p>
      </div>

      <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* 3-Step Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
              1
            </span>
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create an API Key
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Open the API Keys page and generate a dedicated key for your project.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
              2
            </span>
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Send OTP via API
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Call <code className="font-mono text-emerald-700 dark:text-emerald-400">POST /api/v1/otp/send</code> from your backend.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
              3
            </span>
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Verify User Code
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Call <code className="font-mono text-emerald-700 dark:text-emerald-400">POST /api/v1/otp/verify</code> and check <code className="font-mono">verified: true</code>.
            </p>
          </div>
        </div>

        {/* Language Selector + Code Block */}
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(integrationSnippets) as SdkLang[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setSdkLang(lang);
                    setCopied(false);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    sdkLang === lang
                      ? 'bg-slate-900 text-white dark:bg-emerald-600 dark:text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                  }`}
                >
                  {integrationSnippets[lang].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={copySnippet}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <CopyIcon />
              {copied ? 'Copied' : 'Copy Snippet'}
            </button>
          </div>

          <div className="overflow-hidden rounded-xl bg-slate-900 p-5 shadow-inner dark:border dark:border-slate-800 dark:bg-slate-950">
            <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-100">
              {integrationSnippets[sdkLang].code}
            </pre>
          </div>
        </div>

        {/* Endpoint Reference */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <span className="inline-block rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              GET /api/v1/status
            </span>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Validate your API key and check whether WhatsApp is connected and ready.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <span className="inline-block rounded bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
              POST /api/v1/otp/send
            </span>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Dispatch a time-limited OTP. Accepts <code className="font-mono">phone</code>, <code className="font-mono">purpose</code>, and optional <code className="font-mono">appName</code>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <span className="inline-block rounded bg-violet-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
              POST /api/v1/otp/verify
            </span>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Verify the code once and receive a signed <code className="font-mono">verificationToken</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
