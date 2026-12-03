'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckIcon,
  CloseIcon,
  CodeIcon,
  CopyIcon,
  EyeIcon,
  KeyIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '@/components/Icons';
import { CreateKeyModal } from '@/components/keys/CreateKeyModal';
import { KeyDetailsModal } from '@/components/keys/KeyDetailsModal';
import { QuickstartModal } from '@/components/keys/QuickstartModal';
import { NoticeState, StatusBanner, TableSkeleton } from '@/components/ui/Feedback';
import { useDashboard } from '@/context/DashboardContext';
import { ProjectKey } from '@/types/dashboard';

export function ApiKeysManager() {
  const { currentUser, sessionKeys, rememberSessionKey, forgetSessionKey } = useDashboard();
  const isAdmin = currentUser?.role === 'admin';

  const [projects, setProjects] = useState<ProjectKey[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [detailsProject, setDetailsProject] = useState<ProjectKey | null>(null);
  const [quickstartProject, setQuickstartProject] = useState<ProjectKey | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.projects)) {
        setProjects(data.projects);
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to load API keys.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while loading API keys.' });
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  async function handleToggleProject(p: ProjectKey) {
    if (togglingId || deletingId) return;
    setTogglingId(p.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !p.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Failed to update API key status.' });
      } else {
        setNotice({
          type: 'success',
          text: `API key "${p.name}" ${p.active ? 'paused' : 'resumed'}.`,
        });
        await fetchProjects();
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while updating API key.' });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDeleteProject(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setNotice(null);
    try {
      const target = projects.find((item) => item.id === id);
      const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        forgetSessionKey(id);
        setProjects((prev) => prev.filter((item) => item.id !== id));
        setNotice({
          type: 'success',
          text: `API key "${target?.name || 'Project'}" deleted.`,
        });
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to delete API key.' });
      }
      await fetchProjects();
    } catch {
      setNotice({ type: 'error', text: 'Network error while deleting API key.' });
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  function copyKey(id: string, rawKey: string) {
    navigator.clipboard.writeText(rawKey);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  const iconBtnClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            API Keys
          </h2>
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
            <RefreshIcon
              className={`h-3.5 w-3.5 ${
                projectsLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''
              }`}
            />
            {projectsLoading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={() => setCreateKeyModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <PlusIcon className="h-4 w-4" />
            Create API key
          </button>
        </div>
      </div>

      <StatusBanner
        notice={notice}
        onDismiss={() => setNotice(null)}
        actionLabel={notice?.type === 'error' ? 'Retry' : undefined}
        onAction={notice?.type === 'error' ? fetchProjects : undefined}
      />

      {/* Full-Width Compact Keys Table Card (No X-Scroll) */}
      <div className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {projectsLoading && projects.length === 0 ? (
          <TableSkeleton rows={4} columns={isAdmin ? 4 : 3} />
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-800/70">
              <KeyIcon className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No API keys yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Create your first API key to start sending and verifying WhatsApp OTPs from any website or mobile app.
            </p>
            <button
              type="button"
              onClick={() => setCreateKeyModalOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <PlusIcon className="h-4 w-4" />
              Create API key
            </button>
          </div>
        ) : (
          <table className="w-full table-auto text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-4 py-3.5 sm:px-5">Project &amp; Key</th>
                {isAdmin && <th className="hidden px-4 py-3.5 md:table-cell">Owner</th>}
                <th className="px-4 py-3.5 sm:px-5">Status</th>
                <th className="px-4 py-3.5 text-right sm:px-5">Actions</th>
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
                    {/* Project Name + Key Prefix */}
                    <td className="px-4 py-3.5 sm:px-5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <code className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {p.keyPrefix}
                        </code>
                        {rawSessionKey && (
                          <button
                            type="button"
                            onClick={() => copyKey(p.id, rawSessionKey)}
                            title={copiedId === p.id ? 'Copied!' : 'Copy full API key'}
                            aria-label="Copy full API key"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-600 dark:hover:text-emerald-400"
                          >
                            {copiedId === p.id ? (
                              <CheckIcon className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <CopyIcon className="h-3 w-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Owner (Admin only) */}
                    {isAdmin && (
                      <td className="hidden px-4 py-3.5 md:table-cell">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {p.ownerName || 'Legacy / Unassigned'}
                        </p>
                        {p.ownerEmail && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            {p.ownerEmail}
                          </p>
                        )}
                      </td>
                    )}

                    {/* Status + Usage */}
                    <td className="px-4 py-3.5 sm:px-5">
                      <div className="flex flex-wrap items-center gap-2">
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
                        <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                          {p.usageCount} sent
                        </span>
                      </div>
                    </td>

                    {/* Icon-only Actions with title tooltips */}
                    <td className="px-4 py-3.5 text-right sm:px-5">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailsProject(p)}
                          disabled={isDeleting}
                          title="View full details"
                          aria-label="View full details"
                          className={iconBtnClass}
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setQuickstartProject(p)}
                          disabled={isDeleting}
                          title="Quickstart snippet"
                          aria-label="Quickstart snippet"
                          className={iconBtnClass}
                        >
                          <CodeIcon className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleProject(p)}
                          disabled={isToggling || isDeleting}
                          title={p.active ? 'Pause API key' : 'Resume API key'}
                          aria-label={p.active ? 'Pause API key' : 'Resume API key'}
                          className={iconBtnClass}
                        >
                          {isToggling ? (
                            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
                          ) : p.active ? (
                            <PauseIcon className="h-4 w-4" />
                          ) : (
                            <PlayIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          )}
                        </button>

                        {isDeleting ? (
                          <button
                            type="button"
                            disabled
                            title="Deleting API key..."
                            aria-label="Deleting API key"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white opacity-80"
                          >
                            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          </button>
                        ) : confirmDeleteId === p.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              title="Cancel delete"
                              aria-label="Cancel delete"
                              className={iconBtnClass}
                            >
                              <CloseIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProject(p.id)}
                              title="Confirm delete"
                              aria-label="Confirm delete"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white transition hover:bg-rose-700"
                            >
                              <CheckIcon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => setConfirmDeleteId(p.id)}
                            title="Delete API key"
                            aria-label="Delete API key"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Security Footer Note */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <KeyIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p>
          Keep your API keys secure. Store them in server-side environment variables and never expose them in browser code or public Git repositories.
        </p>
      </div>

      {createKeyModalOpen && (
        <CreateKeyModal
          onClose={() => setCreateKeyModalOpen(false)}
          onCreated={async (created) => {
            rememberSessionKey(created.id, created.rawKey);
            await fetchProjects();
          }}
        />
      )}

      {detailsProject && (
        <KeyDetailsModal
          project={detailsProject}
          rawKey={sessionKeys[detailsProject.id]}
          showOwner={isAdmin}
          onClose={() => setDetailsProject(null)}
        />
      )}

      {quickstartProject && (
        <QuickstartModal
          project={quickstartProject}
          rawKey={sessionKeys[quickstartProject.id]}
          onClose={() => setQuickstartProject(null)}
        />
      )}
    </div>
  );
}
