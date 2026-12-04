import { AdminSessionsPanel } from '@/components/overview/AdminSessionsPanel';
import { OtpConsoleCard } from '@/components/overview/OtpConsoleCard';
import { WhatsAppDeviceCard } from '@/components/overview/WhatsAppDeviceCard';

export default function OverviewPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
          Overview
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your paired WhatsApp device and test live OTP delivery &amp; verification.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <WhatsAppDeviceCard />
        <OtpConsoleCard />
      </div>

      <AdminSessionsPanel />
    </div>
  );
}
