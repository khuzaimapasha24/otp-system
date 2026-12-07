'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ActivityIcon,
  CloseIcon,
  CodeIcon,
  DownloadIcon,
  KeyIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  QrIcon,
  SmartphoneIcon,
  UsersIcon,
} from '@/components/Icons';
import { useDashboard } from '@/context/DashboardContext';

export const NAV_ITEMS = [
  { href: '/', label: 'Overview', description: 'WhatsApp & OTP Console', icon: QrIcon, adminOnly: false },
  { href: '/keys', label: 'API Keys', description: 'Manage project keys', icon: KeyIcon, adminOnly: false },
  { href: '/integrate', label: 'Integrate', description: 'SDKs & REST snippets', icon: CodeIcon, adminOnly: false },
  { href: '/logs', label: 'Activity Logs', description: 'Audit & OTP history', icon: ActivityIcon, adminOnly: true },
  { href: '/users', label: 'User Management', description: 'Manage users & roles', icon: UsersIcon, adminOnly: true },
] as const;

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();
  const { currentUser } = useDashboard();
  const isAdmin = currentUser?.role === 'admin';
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const [apkMeta, setApkMeta] = useState<{ version: string; url: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/worker-update', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !data?.apkUrl) return;
        setApkMeta({
          version: String(data.apkVersionName || 'latest'),
          url: String(data.apkUrl),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const apkDownloadHref = apkMeta?.url || '/api/worker-update/download';
  const apkFileName = apkMeta?.version
    ? `whatsapp-otp-worker-v${apkMeta.version}.apk`
    : 'whatsapp-otp-worker.apk';

  const renderContent = (isCollapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900">
      {/* Brand Header */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-slate-200/80 dark:border-slate-800/80 ${
          isCollapsed ? 'justify-center px-3' : 'justify-between px-4'
        }`}
      >
        <Link
          href="/"
          onClick={onCloseMobile}
          title="WhatsApp OTP"
          className="flex items-center gap-2.5 transition hover:opacity-90"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="WhatsApp OTP Logo"
            className="h-9 w-9 shrink-0 rounded-xl shadow-sm ring-1 ring-emerald-600/15"
          />
          {!isCollapsed && (
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
                WhatsApp <span className="text-emerald-600 dark:text-emerald-400">OTP</span>
              </span>
              <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Verification Gateway
              </span>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        ) : (
          !isCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelLeftCloseIcon className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-5">
        {!isCollapsed && (
          <p className="mb-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Navigation
          </p>
        )}
        <nav aria-label="Sidebar navigation" className="space-y-1">
          {visibleNavItems.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={onCloseMobile}
                title={isCollapsed ? label : undefined}
                aria-label={label}
                className={`group flex items-center rounded-xl py-2.5 text-sm font-medium transition ${
                  isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
                } ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200'
                  }`}
                />
                {!isCollapsed && <span className="truncate">{label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Android Worker APK Download Card */}
      <div className={isCollapsed ? 'px-2 pb-3' : 'px-3 pb-3'}>
        {isCollapsed ? (
          <a
            href={apkDownloadHref}
            download={apkFileName}
            title={`Download Android Worker APK${apkMeta?.version ? ` (v${apkMeta.version})` : ''}`}
            aria-label="Download Android Worker APK"
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-700 shadow-sm transition hover:bg-emerald-100 hover:text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/70"
          >
            <DownloadIcon className="h-4 w-4" />
          </a>
        ) : (
          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/40 p-3.5 shadow-sm dark:border-emerald-800/60 dark:from-emerald-950/60 dark:via-slate-900 dark:to-emerald-950/30">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-600 ring-1 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-400 dark:ring-emerald-400/20">
                  <SmartphoneIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    Android Worker
                  </p>
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    24/7 Mobile Gateway
                  </p>
                </div>
              </div>
              {apkMeta?.version && (
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-900/70 dark:text-emerald-300 dark:ring-emerald-700/60">
                  v{apkMeta.version}
                </span>
              )}
            </div>

            <a
              href={apkDownloadHref}
              download={apkFileName}
              onClick={onCloseMobile}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              <span>Download APK</span>
            </a>
          </div>
        )}
      </div>

      {/* Footer / Expand Button when collapsed */}
      <div
        className={`border-t border-slate-200/80 py-3.5 dark:border-slate-800/80 ${
          isCollapsed ? 'flex justify-center px-2' : 'px-5'
        }`}
      >
        {!isMobile && isCollapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <PanelLeftOpenIcon className="h-4 w-4" />
          </button>
        ) : (
          <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            WhatsApp OTP Gateway · v1
          </p>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden transition-all duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:border-r lg:border-slate-200/80 dark:lg:border-slate-800/80 ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        {renderContent(collapsed, false)}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] dark:bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[82vw] border-r border-slate-200/80 shadow-xl dark:border-slate-800/80">
            {renderContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
