'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { CurrentUser, ThemeMode, WaStatus } from '@/types/dashboard';

interface DashboardContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  authChecked: boolean;
  authenticated: boolean;
  currentUser: CurrentUser | null;
  defaultAppName: string;
  loadSession: () => Promise<void>;
  logout: () => Promise<void>;
  logoutLoading: boolean;
  wa: WaStatus | null;
  waRefreshing: boolean;
  waActionLoading: boolean;
  fetchWaStatus: () => Promise<void>;
  refreshWaStatus: () => Promise<void>;
  disconnectWa: () => Promise<void>;
  reconnectWa: () => Promise<void>;
  sessionKeys: Record<string, string>;
  rememberSessionKey: (id: string, rawKey: string) => void;
  forgetSessionKey: (id: string) => void;
  latestRawKey: string | null;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [defaultAppName, setDefaultAppName] = useState('Verification');
  const [logoutLoading, setLogoutLoading] = useState(false);

  const [wa, setWa] = useState<WaStatus | null>(null);
  const [waRefreshing, setWaRefreshing] = useState(false);
  const [waActionLoading, setWaActionLoading] = useState(false);

  const [sessionKeys, setSessionKeys] = useState<Record<string, string>>({});
  const [latestRawKey, setLatestRawKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const isDark = document.documentElement.classList.contains('dark');
      setTheme(isDark ? 'dark' : 'light');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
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
      if (data.authenticated && data.appName) {
        setDefaultAppName(data.appName);
      }
    } catch {
      // ignore network error on session probe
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

  useEffect(() => {
    if (!authenticated) return;
    fetchWaStatus();
    const intervalMs = wa?.connected ? 10000 : 3500;
    const id = setInterval(fetchWaStatus, intervalMs);
    return () => clearInterval(id);
  }, [authenticated, wa?.connected, fetchWaStatus]);

  const refreshWaStatus = useCallback(async () => {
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
  }, [waRefreshing, fetchWaStatus]);

  const disconnectWa = useCallback(async () => {
    setWaActionLoading(true);
    try {
      await fetch('/api/wa/logout', { method: 'POST' });
      await fetchWaStatus();
    } finally {
      setWaActionLoading(false);
    }
  }, [fetchWaStatus]);

  const reconnectWa = useCallback(async () => {
    setWaActionLoading(true);
    try {
      await fetch('/api/wa/reconnect', { method: 'POST' });
      setTimeout(fetchWaStatus, 1500);
    } finally {
      setWaActionLoading(false);
    }
  }, [fetchWaStatus]);

  const logout = useCallback(async () => {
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
      setSessionKeys({});
      setLatestRawKey(null);
    } finally {
      setLogoutLoading(false);
    }
  }, [logoutLoading]);

  const rememberSessionKey = useCallback((id: string, rawKey: string) => {
    setSessionKeys((prev) => ({ ...prev, [id]: rawKey }));
    setLatestRawKey(rawKey);
  }, []);

  const forgetSessionKey = useCallback((id: string) => {
    setSessionKeys((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  return (
    <DashboardContext.Provider
      value={{
        theme,
        toggleTheme,
        authChecked,
        authenticated,
        currentUser,
        defaultAppName,
        loadSession,
        logout,
        logoutLoading,
        wa,
        waRefreshing,
        waActionLoading,
        fetchWaStatus,
        refreshWaStatus,
        disconnectWa,
        reconnectWa,
        sessionKeys,
        rememberSessionKey,
        forgetSessionKey,
        latestRawKey,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error('useDashboard must be used inside DashboardProvider');
  }
  return ctx;
}
