package com.otpsystem.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            val cfg = WorkerConfig.load(context)
            if ((cfg.autoStart || cfg.shouldRun) && cfg.databaseUrl.isNotBlank()) {
                WorkerConfig.recordServerStart(context)
                WorkerWatchdogJobService.schedule(context)
                WorkerWatchdogWorker.schedule(context)
                WorkerForegroundService.scheduleNextWatchdogAlarm(context, 60_000L)

                val svcIntent = Intent(context, WorkerForegroundService::class.java).apply {
                    this.action = WorkerForegroundService.ACTION_START
                }
                try {
                    ContextCompat.startForegroundService(context, svcIntent)
                    WorkerConfig.logFile(context)
                        .appendText("[BOOT] Auto-started 24/7 OTP Server on $action.\n")
                } catch (e: Exception) {
                    try {
                        WorkerConfig.logFile(context)
                            .appendText("[BOOT] Start deferred on $action: ${e.message}\n")
                    } catch (_: Exception) {}
                }
            }
        }
    }
}
