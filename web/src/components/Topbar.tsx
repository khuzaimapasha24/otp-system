'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LogOutIcon, MenuIcon, MoonIcon, SunIcon } from '@/components/Icons';
import { NAV_ITEMS } from '@/components/Sidebar';
import { useDashboard } from '@/context/DashboardContext';

interface TopbarProps {
  onOpenMobileSidebar: () => void;
}

export function Topbar({ onOpenMobileSidebar }: TopbarProps) {
  const pathname = usePathname();
  const { currentUser, wa, theme, toggleTheme, logout, logoutLoading } = useDashboard();
  const [menuOpen, setMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const waAvatarSrc =
    wa?.connected ? (wa.user?.avatarDataUrl || wa.user?.avatarUrl || null) : null;

  useEffect(() => {
    setAvatarFailed(false);
  }, [waAvatarSrc]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const currentNav =
    NAV_ITEMS.find((item) => (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href))) ||
    NAV_ITEMS[0];

  const statusMeta = (() => {
    switch (wa?.status) {
      case 'CONNECTED':
        return {
          label: 'Connected',
          dotClass: 'bg-emerald-500',
          textClass: 'text-emerald-700 dark:text-emerald-400',
        };
      case 'WAITING_QR':
        return {
          label: 'Scan QR to connect',
          dotClass: 'bg-amber-400 animate-pulse',
          textClass: 'text-amber-700 dark:text-amber-400',
        };
      case 'INITIALIZING':
        return {
          label: 'Connecting...',
          dotClass: 'bg-amber-400 animate-pulse',
          textClass: 'text-amber-700 dark:text-amber-400',
        };
      default:
        return {
          label: wa?.status === 'WORKER_OFFLINE' ? 'Worker Offline' : 'Disconnected',
          dotClass: 'bg-rose-500',
          textClass: 'text-rose-700 dark:text-rose-400',
        };
    }
  })();

  const initials = (currentUser?.name || currentUser?.email || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-slate-800/80 dark:bg-slate-900/90">
      {/* Left: Mobile menu button + Current Page Title */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          <MenuIcon className="h-5 w-5" />
        </button>

        <div>
          <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
            {currentNav.label}
          </h1>
        </div>
      </div>

      {/* Right: Avatar ONLY with live WhatsApp status dot + Dropdown */}
      <div ref={dropdownRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`Account menu (${statusMeta.label})`}
          title={`${currentUser?.name || 'Account'} · ${statusMeta.label}`}
          className="relative flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-sm font-bold text-emerald-700 ring-2 ring-emerald-200/80 transition hover:ring-emerald-400 focus:outline-none focus:ring-emerald-500 dark:bg-emerald-950/80 dark:text-emerald-300 dark:ring-emerald-800/80 dark:hover:ring-emerald-500"
        >
          {waAvatarSrc && !avatarFailed ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={waAvatarSrc}
              alt={wa?.user?.name || currentUser?.name || 'WhatsApp profile'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-full w-full rounded-full object-cover"
            />
          ) : (
            <span>{initials}</span>
          )}
          {/* Status Dot: Green = Connected, Yellow = Scan to connect / Connecting, Red = Disconnected */}
          <span
            aria-label={statusMeta.label}
            className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${statusMeta.dotClass}`}
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-2.5 w-64 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl ring-1 ring-black/5 dark:border-slate-800 dark:bg-slate-900"
          >
            {/* User Info + WhatsApp Connection Status */}
            <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {currentUser?.name || 'Dashboard User'}
                </p>
                {currentUser?.role === 'admin' && (
                  <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                    Admin
                  </span>
                )}
              </div>
              {currentUser?.email && (
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {currentUser.email}
                </p>
              )}
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-semibold dark:bg-slate-800">
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                <span className={statusMeta.textClass}>{statusMeta.label}</span>
              </div>
            </div>

            {/* Menu Actions */}
            <div className="p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={toggleTheme}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  {isDark ? (
                    <SunIcon className="h-4 w-4 text-amber-400" />
                  ) : (
                    <MoonIcon className="h-4 w-4 text-slate-500" />
                  )}
                  <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {isDark ? 'Dark' : 'Light'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={logoutLoading}
                onClick={async () => {
                  await logout();
                  setMenuOpen(false);
                }}
                className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                {logoutLoading ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
                ) : (
                  <LogOutIcon className="h-4 w-4" />
                )}
                <span>{logoutLoading ? 'Signing out...' : 'Sign out'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
