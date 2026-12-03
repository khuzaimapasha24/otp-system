'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

interface WaStatus {
  status: 'INITIALIZING' | 'WAITING_QR' | 'CONNECTED' | 'DISCONNECTED' | 'WORKER_OFFLINE';
  connected: boolean;
  qrDataUrl: string | null;
  user: { id: string; phone: string; name: string } | null;
  storageMode?: string;
  lastError?: string | null;
  queueLength?: number;
}

interface ProjectKey {
  id: string;
  name: string;
  brandName: string;
  keyPrefix: string;
  active: boolean;
  otpLength: number;
  expiryMinutes: number;
  messageTemplate: string;
  allowedOrigins: string[];
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

type LogFilter = 'ALL' | 'AUTH' | 'OTP' | 'API_KEY' | 'WHATSAPP';

interface ActivityLog {
  id: string;
  category: 'AUTH' | 'OTP' | 'API_KEY' | 'WHATSAPP';
  actor: string;
  target: string;
  action: string;
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  ip?: string;
  device?: string;
  createdAt: string;
}

interface CurrentUser {
  id: string;
  name: string;
  email: string;
}

type ActiveTab = 'overview' | 'keys' | 'integrate' | 'logs';
type ConsoleMode = 'send' | 'verify';
type AuthMode = 'signin' | 'signup';
type SdkLang = 'node' | 'php' | 'python' | 'flutter' | 'curl';

function KeyIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="m21 2-9.6 9.6" />
      <path d="m15.5 7.5 3 3L22 7l-3-3" />
    </svg>
  );
}

function CodeIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}

function ActivityIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function QrIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="5" height="5" x="3" y="3" rx="1" />
      <rect width="5" height="5" x="16" y="3" rx="1" />
      <rect width="5" height="5" x="3" y="16" rx="1" />
      <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
      <path d="M21 21v.01" />
      <path d="M12 7v3a2 2 0 0 1-2 2H7" />
      <path d="M3 12h.01" />
      <path d="M12 3h.01" />
      <path d="M12 16v.01" />
      <path d="M16 12h1" />
      <path d="M21 12v.01" />
      <path d="M12 21v-1" />
    </svg>
  );
}

function CheckCircleIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function RefreshIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function CopyIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function SunIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function ThemeToggleButton({
  theme,
  onToggle,
}: {
  theme: 'light' | 'dark';
  onToggle: () => void;
}) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700 dark:hover:text-white"
    >
      {isDark ? (
        <SunIcon className="h-3.5 w-3.5 text-amber-400" />
      ) : (
        <MoonIcon className="h-3.5 w-3.5 text-slate-600" />
      )}
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}

export default function DashboardPage() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [defaultAppName, setDefaultAppName] = useState('Verification');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [consoleMode, setConsoleMode] = useState<ConsoleMode>('send');

  // Sign-in / Sign-up state
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  // WhatsApp connection state
  const [wa, setWa] = useState<WaStatus | null>(null);
  const [waActionLoading, setWaActionLoading] = useState(false);
  const [waRefreshing, setWaRefreshing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  // Send OTP state
  const [phone, setPhone] = useState('');
  const [appName, setAppName] = useState('');
  const [purpose, setPurpose] = useState('login');
  const [sendLoading, setSendLoading] = useState(false);
  const [sendNotice, setSendNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  // Verify OTP state
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifyPurpose, setVerifyPurpose] = useState('login');
  const [otpInput, setOtpInput] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // API Keys state
  const [projects, setProjects] = useState<ProjectKey[]>([]);
  const [projName, setProjName] = useState('');
  const [projBrand, setProjBrand] = useState('');
  const [projOtpLen, setProjOtpLen] = useState(6);
  const [projExpiry, setProjExpiry] = useState(5);
  const [projOrigins, setProjOrigins] = useState('');
  const [projTemplate, setProjTemplate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [projLoading, setProjLoading] = useState(false);
  const [projError, setProjError] = useState<string | null>(null);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<{ id: string; name: string; rawKey: string } | null>(null);
  const [sessionKeys, setSessionKeys] = useState<Record<string, string>>({});
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [quickstartProject, setQuickstartProject] = useState<ProjectKey | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Logs state
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>('ALL');
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(10);
  const [logPagination, setLogPagination] = useState({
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

  // Integration Hub state
  const [sdkLang, setSdkLang] = useState<SdkLang>('node');
  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState('https://your-app.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
      const isDark = document.documentElement.classList.contains('dark');
      setTheme(isDark ? 'dark' : 'light');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
        document.documentElement.style.colorScheme = next;
      }
      try {
        localStorage.setItem('otp-theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const r = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await r.json();
      setAuthenticated(Boolean(data.authenticated));
      setCurrentUser(data.authenticated && data.user ? data.user : null);
      if (data.authenticated) {
        if (data.appName) setDefaultAppName(data.appName);
      }
    } catch {
      // ignore
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const fetchWaStatus = useCallback(async () => {
    if (!authenticated) return;
    try {
      const res = await fetch('/api/wa/status', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = (await res.json()) as WaStatus;
      setWa(data);
    } catch {
      setWa({
        status: 'WORKER_OFFLINE',
        connected: false,
        qrDataUrl: null,
        user: null,
        lastError: 'Unable to retrieve WhatsApp status.',
      });
    }
  }, [authenticated]);

  async function handleManualWaRefresh() {
    if (waRefreshing) return;
    setWaRefreshing(true);
    try {
      await Promise.all([
        fetchWaStatus(),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    } finally {
      setWaRefreshing(false);
    }
  }

  const fetchProjects = useCallback(async () => {
    if (!authenticated) return;
    setProjectsLoading(true);
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
    } catch {
      // ignore
    } finally {
      setProjectsLoading(false);
    }
  }, [authenticated]);

  const fetchLogs = useCallback(
    async (opts?: { category?: LogFilter; page?: number; pageSize?: number }) => {
      if (!authenticated) return;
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
        }
      } finally {
        setLogsLoading(false);
      }
    },
    [authenticated, logFilter, logPage, logPageSize]
  );

  async function handleDeleteLog(id: string) {
    if (deletingLogId || clearingLogs) return;
    setDeletingLogId(id);
    try {
      const res = await fetch(`/api/logs/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchLogs({ category: logFilter, page: logPage, pageSize: logPageSize });
      }
    } finally {
      setDeletingLogId(null);
    }
  }

  async function handleClearAllLogs() {
    if (clearingLogs) return;
    setClearingLogs(true);
    try {
      const res = await fetch(`/api/logs?category=${encodeURIComponent(logFilter)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setLogs([]);
        setLogPage(1);
      }
      await fetchLogs({ category: logFilter, page: 1, pageSize: logPageSize });
    } finally {
      setClearingLogs(false);
      setConfirmClearLogs(false);
    }
  }

  useEffect(() => {
    if (!authenticated) return;
    fetchWaStatus();
    const intervalMs = wa?.connected ? 10000 : 3500;
    const id = setInterval(fetchWaStatus, intervalMs);
    return () => clearInterval(id);
  }, [authenticated, wa?.connected, fetchWaStatus]);

  useEffect(() => {
    if (!authenticated) return;
    if (activeTab === 'keys') fetchProjects();
    if (activeTab === 'logs') fetchLogs();
  }, [authenticated, activeTab, fetchProjects, fetchLogs]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const endpoint = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        authMode === 'signup'
          ? { name: fullName, email, password }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
      } else {
        setFullName('');
        setEmail('');
        setPassword('');
        await loadSession();
      }
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleAdminLogout() {
    if (logoutLoading) return;
    setLogoutLoading(true);
    try {
      await Promise.all([
        fetch('/api/auth/logout', { method: 'POST' }),
        new Promise((resolve) => setTimeout(resolve, 350)),
      ]);
      setAuthenticated(false);
      setCurrentUser(null);
      setWa(null);
      setConfirmDisconnect(false);
      setAuthMode('signin');
    } finally {
      setLogoutLoading(false);
    }
  }

  async function handleWaLogout() {
    setWaActionLoading(true);
    setConfirmDisconnect(false);
    try {
      await fetch('/api/wa/logout', { method: 'POST' });
      await fetchWaStatus();
    } finally {
      setWaActionLoading(false);
    }
  }

  async function handleWaReconnect() {
    setWaActionLoading(true);
    try {
      await fetch('/api/wa/reconnect', { method: 'POST' });
      setTimeout(fetchWaStatus, 1500);
    } finally {
      setWaActionLoading(false);
    }
  }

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

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    setProjError(null);
    setNewlyCreatedKey(null);
    setProjLoading(true);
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
        setProjError(data.error || 'Could not create API key.');
      } else {
        setNewlyCreatedKey({ id: data.project.id, name: data.project.name, rawKey: data.rawKey });
        setSessionKeys((prev) => ({ ...prev, [data.project.id]: data.rawKey }));
        setProjName('');
        setProjBrand('');
        setProjOrigins('');
        setProjTemplate('');
        setShowAdvanced(false);
        await fetchProjects();
      }
    } catch {
      setProjError('Network error while creating API key.');
    } finally {
      setProjLoading(false);
    }
  }

  async function handleToggleProject(p: ProjectKey) {
    if (togglingId || deletingId) return;
    setTogglingId(p.id);
    try {
      await fetch(`/api/projects/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !p.active }),
      });
      await fetchProjects();
    } finally {
      setTogglingId(null);
    }
  }

  function openCreateKeyModal() {
    setProjError(null);
    setNewlyCreatedKey(null);
    setShowAdvanced(false);
    setCreateKeyModalOpen(true);
  }

  function closeCreateKeyModal() {
    setCreateKeyModalOpen(false);
    setProjError(null);
    setNewlyCreatedKey(null);
  }

  async function handleDeleteProject(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setSessionKeys((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setProjects((prev) => prev.filter((item) => item.id !== id));
      }
      await fetchProjects();
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  }

  if (!authChecked) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="relative flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 px-4 py-10 dark:from-slate-950 dark:to-slate-900">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} />
        </div>
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex flex-col items-center text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="WhatsApp OTP Logo"
              className="mb-3 h-14 w-14 rounded-2xl shadow-md shadow-emerald-600/20 ring-1 ring-emerald-600/15"
            />
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              WhatsApp <span className="text-emerald-600 dark:text-emerald-400">OTP</span>
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {authMode === 'signin'
                ? 'Sign in to your account to continue'
                : 'Create your account to get started'}
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setAuthMode('signin');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                authMode === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                authMode === 'signup'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoFocus={authMode === 'signin'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  minLength={authMode === 'signup' ? 6 : undefined}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-16 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {authLoading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              {authLoading
                ? authMode === 'signup'
                  ? 'Creating account...'
                  : 'Signing in...'
                : authMode === 'signup'
                ? 'Create Account'
                : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
            {authMode === 'signin' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setAuthError(null);
                  }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    );
  }

  const sampleKey = newlyCreatedKey?.rawKey || 'YOUR_API_KEY';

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

  const statusMeta = (() => {
    switch (wa?.status) {
      case 'CONNECTED':
        return {
          label: 'Connected',
          pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
          dot: 'bg-emerald-500',
        };
      case 'WAITING_QR':
        return {
          label: 'Scan QR Code',
          pill: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
          dot: 'bg-amber-500 animate-pulse',
        };
      case 'INITIALIZING':
        return {
          label: 'Connecting',
          pill: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
          dot: 'bg-sky-500 animate-pulse',
        };
      default:
        return {
          label: wa?.status === 'WORKER_OFFLINE' ? 'Worker Offline' : 'Disconnected',
          pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
          dot: 'bg-rose-500',
        };
    }
  })();

  return (
    <div className="min-h-screen bg-slate-50 transition-colors dark:bg-slate-950">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-90"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="WhatsApp OTP Logo"
              className="h-9 w-9 rounded-xl shadow-sm ring-1 ring-emerald-600/15"
            />
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
                WhatsApp <span className="text-emerald-600 dark:text-emerald-400">OTP</span>
              </span>
              <span className="hidden text-[11px] font-medium text-slate-400 sm:block dark:text-slate-500">
                Verification Gateway
              </span>
            </div>
          </button>

          {/* Desktop Center Navigation Pills */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-xl bg-slate-100/90 p-1 ring-1 ring-slate-200/70 lg:flex dark:bg-slate-800/90 dark:ring-slate-700/70"
          >
            {(
              [
                { id: 'overview', label: 'Overview', icon: QrIcon },
                { id: 'keys', label: 'API Keys', icon: KeyIcon },
                { id: 'integrate', label: 'Integrate', icon: CodeIcon },
                { id: 'logs', label: 'Activity Logs', icon: ActivityIcon },
              ] as { id: ActiveTab; label: string; icon: typeof QrIcon }[]
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/60 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`} />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Right: Live Status + Theme Toggle + User Chip + Sign Out */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${statusMeta.pill}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
              <span>{statusMeta.label}</span>
            </span>

            <ThemeToggleButton theme={theme} onToggle={toggleTheme} />

            <span className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-700" />

            {currentUser?.name && (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800/70">
                  {currentUser.name.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[110px] truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {currentUser.name}
                </span>
              </div>
            )}

            <button
              onClick={handleAdminLogout}
              disabled={logoutLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {logoutLoading && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
              )}
              {logoutLoading ? 'Signing out...' : 'Sign out'}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Bar */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 sm:px-6 lg:hidden dark:border-slate-800 dark:bg-slate-900/70">
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto">
            {(
              [
                { id: 'overview', label: 'Overview', icon: QrIcon },
                { id: 'keys', label: 'API Keys', icon: KeyIcon },
                { id: 'integrate', label: 'Integrate', icon: CodeIcon },
                { id: 'logs', label: 'Activity Logs', icon: ActivityIcon },
              ] as { id: ActiveTab; label: string; icon: typeof QrIcon }[]
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`} />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* TAB 1: OVERVIEW (WHATSAPP + OTP CONSOLE) */}
        {activeTab === 'overview' && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: WhatsApp Device Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">WhatsApp Device</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Link once to enable automated OTP delivery</p>
                </div>
                <button
                  type="button"
                  onClick={handleManualWaRefresh}
                  disabled={waRefreshing}
                  title="Refresh status"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <RefreshIcon className={`h-3.5 w-3.5 ${waRefreshing ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`} />
                  {waRefreshing ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>

              {wa?.connected && wa.user ? (
                <div className="space-y-5">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-800/70 dark:bg-emerald-950/40">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <CheckCircleIcon className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Active Session
                    </p>
                    <p className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      +{wa.user.phone}
                    </p>
                    {wa.user.name && (
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{wa.user.name}</p>
                    )}
                  </div>

                  {!confirmDisconnect ? (
                    <button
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
                        onClick={() => setConfirmDisconnect(false)}
                        className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleWaLogout}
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
                      <span>Open <strong>WhatsApp</strong> on your phone.</span>
                    </li>
                    <li className="flex gap-2">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">2.</span>
                      <span>Go to <strong>Linked Devices → Link a Device</strong>.</span>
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
                    <p className="mt-2 max-w-xs text-xs text-rose-600 dark:text-rose-400">{wa.lastError}</p>
                  )}
                  <button
                    onClick={handleWaReconnect}
                    disabled={waActionLoading}
                    className="mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {waActionLoading ? 'Reconnecting...' : 'Retry Connection'}
                  </button>
                </div>
              )}
            </section>

            {/* Right: Unified Send & Verify OTP Console */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">OTP Console</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Send and verify live WhatsApp verification codes</p>
                </div>

                {/* Segmented Toggle */}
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

              {/* Quick Info Strip */}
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
          </div>
        )}

        {/* TAB 2: API KEYS (Google AI Studio Style) */}
        {activeTab === 'keys' && (
          <div className="space-y-6">
            {/* Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">API Keys</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Create and manage API keys to authenticate your applications with WhatsApp OTP.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={fetchProjects}
                  disabled={projectsLoading}
                  title="Refresh keys"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <RefreshIcon className={`h-3.5 w-3.5 ${projectsLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`} />
                  {projectsLoading ? 'Refreshing...' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={openCreateKeyModal}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  Create API key
                </button>
              </div>
            </div>

            {/* Full-Width Keys Table Card */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              {projects.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-800/70">
                    <KeyIcon className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">No API keys yet</h3>
                  <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                    Create your first API key to start sending and verifying WhatsApp OTPs from any website or mobile app.
                  </p>
                  <button
                    type="button"
                    onClick={openCreateKeyModal}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 5v14" />
                      <path d="M5 12h14" />
                    </svg>
                    Create API key
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                        <th className="px-5 py-3.5">Key</th>
                        <th className="px-5 py-3.5">Project</th>
                        <th className="px-5 py-3.5">Configuration</th>
                        <th className="px-5 py-3.5">Created</th>
                        <th className="px-5 py-3.5">Status &amp; Usage</th>
                        <th className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {projects.map((p) => {
                        const rawSessionKey = sessionKeys[p.id];
                        const isDeleting = deletingId === p.id;
                        const isToggling = togglingId === p.id;
                        return (
                          <tr
                            key={p.id}
                            className={`transition ${
                              isDeleting
                                ? 'bg-rose-50/40 opacity-60 dark:bg-rose-950/30'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="whitespace-nowrap px-5 py-4">
                              <div className="flex items-center gap-2">
                                <code className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                  {p.keyPrefix}
                                </code>
                                {rawSessionKey && (
                                  <button
                                    type="button"
                                    onClick={() => copyText(`row-${p.id}`, rawSessionKey)}
                                    title="Copy full API key"
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-600 dark:hover:text-emerald-400"
                                  >
                                    <CopyIcon className="h-3 w-3" />
                                    {copied === `row-${p.id}` ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <p className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">Sender: {p.brandName}</p>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                                  {p.otpLength} digits
                                </span>
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                                  {p.expiryMinutes}m expiry
                                </span>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                              {new Date(p.createdAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    p.active
                                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70'
                                      : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      p.active ? 'bg-emerald-500' : 'bg-slate-400'
                                    }`}
                                  />
                                  {p.active ? 'Active' : 'Paused'}
                                </span>
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  {p.usageCount} sent
                                </span>
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-5 py-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setQuickstartProject(p)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700"
                                >
                                  <CodeIcon className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                  Quickstart
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProject(p)}
                                  disabled={isToggling || isDeleting}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                >
                                  {isToggling && (
                                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
                                  )}
                                  {isToggling ? 'Updating...' : p.active ? 'Pause' : 'Resume'}
                                </button>
                                {isDeleting ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white opacity-80"
                                  >
                                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                    Deleting...
                                  </button>
                                ) : confirmDeleteId === p.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteProject(p.id)}
                                      className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                                    >
                                      Confirm
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isToggling}
                                    onClick={() => setConfirmDeleteId(p.id)}
                                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                                  >
                                    Delete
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

            {/* Subtle Security Footer Note */}
            <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <KeyIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p>
                Keep your API keys secure. Store them in server-side environment variables and never expose them in browser code or public Git repositories.
              </p>
            </div>

            {/* CREATE API KEY MODAL (Google AI Studio 2-Step Experience) */}
            {createKeyModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] dark:bg-black/70"
                onClick={(e) => {
                  if (e.target === e.currentTarget) closeCreateKeyModal();
                }}
              >
                <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  {!newlyCreatedKey ? (
                    <>
                      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                            <KeyIcon className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Create API key</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Generate a key for an external project
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={closeCreateKeyModal}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                          </svg>
                        </button>
                      </div>

                      <form onSubmit={handleCreateProject} className="space-y-4 p-6">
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

                        {projError && (
                          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                            {projError}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={closeCreateKeyModal}
                            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={projLoading}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {projLoading && (
                              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                            )}
                            {projLoading ? 'Creating...' : 'Create key'}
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
                            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">API key created</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Project: {newlyCreatedKey.name}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={closeCreateKeyModal}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                          </svg>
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
                              value={newlyCreatedKey.rawKey}
                              onFocus={(e) => e.target.select()}
                              className="w-full min-w-0 bg-transparent font-mono text-xs font-medium text-slate-900 outline-none dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => copyText('modal-newkey', newlyCreatedKey.rawKey)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                            >
                              <CopyIcon />
                              {copied === 'modal-newkey' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                          Save this key now — for security, the full key will not be shown again once you close this dialog.
                        </div>

                        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              setCreateKeyModalOpen(false);
                              setActiveTab('integrate');
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 transition hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                          >
                            <CodeIcon className="h-3.5 w-3.5" />
                            View integration code →
                          </button>
                          <button
                            type="button"
                            onClick={closeCreateKeyModal}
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
            )}

            {/* QUICKSTART MODAL FOR EXISTING KEYS */}
            {quickstartProject && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] dark:bg-black/70"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setQuickstartProject(null);
                }}
              >
                <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Quickstart — {quickstartProject.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Send and verify WhatsApp OTPs using this project&apos;s API key
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuickstartProject(null)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </div>

                  {(() => {
                    const keyVal = sessionKeys[quickstartProject.id] || 'YOUR_API_KEY';
                    const snippet = `curl -X POST "${origin}/api/v1/otp/send" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyVal}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login"}'

# Then verify the code:
curl -X POST "${origin}/api/v1/otp/verify" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${keyVal}" \\
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login", "otp": "USER_ENTERED_OTP"}'`;
                    return (
                      <div className="space-y-4 p-6">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">cURL Example</span>
                          <button
                            type="button"
                            onClick={() => copyText('qs-curl', snippet)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <CopyIcon />
                            {copied === 'qs-curl' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border dark:border-slate-800 dark:bg-slate-950">
                          {snippet}
                        </pre>
                        <div className="flex justify-end border-t border-slate-100 pt-3 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setQuickstartProject(null)}
                            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: INTEGRATE */}
        {activeTab === 'integrate' && (
          <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {/* Simple 3-Step Strip */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                  1
                </span>
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Create an API Key</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Open the API Keys tab and generate a dedicated key for your project.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                  2
                </span>
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Send OTP via API</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Call <code className="font-mono text-emerald-700 dark:text-emerald-400">POST /api/v1/otp/send</code> from your backend.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                  3
                </span>
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">Verify User Code</p>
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
                      onClick={() => setSdkLang(lang)}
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
                  onClick={() => copyText(sdkLang, integrationSnippets[sdkLang].code)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <CopyIcon />
                  {copied === sdkLang ? 'Copied' : 'Copy Snippet'}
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
        )}

        {/* TAB 4: ACTIVITY LOGS */}
        {activeTab === 'logs' && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Activity Logs</h2>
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
                  <RefreshIcon className={`h-3.5 w-3.5 ${logsLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`} />
                  {logsLoading ? 'Refreshing...' : 'Refresh'}
                </button>

                {logs.length > 0 && (
                  clearingLogs ? (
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
                      <span className="text-xs font-medium text-rose-800 dark:text-rose-300">Clear logs?</span>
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
                  )
                )}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'ALL', label: 'All Events' },
                  { id: 'AUTH', label: 'Auth & Sessions' },
                  { id: 'OTP', label: 'OTP Traffic' },
                  { id: 'API_KEY', label: 'API Keys' },
                  { id: 'WHATSAPP', label: 'WhatsApp' },
                ] as { id: LogFilter; label: string }[]
              ).map((cat) => (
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

            {/* Logs Table Card */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              {logs.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">No activity recorded yet</p>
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
                                <p className="font-semibold text-slate-900 dark:text-slate-100">{log.actor}</p>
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
                                  <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">{log.target}</p>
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
                  {(() => {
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

                    return (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                          <span>
                            Showing{' '}
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {startItem}–{endItem}
                            </span>{' '}
                            of <span className="font-semibold text-slate-900 dark:text-slate-100">{totalCount}</span>{' '}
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
                    );
                  })()}
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
