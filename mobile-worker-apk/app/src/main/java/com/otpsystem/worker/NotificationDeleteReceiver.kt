package com.otpsystem.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

/**
 * Android 14/15/16 allows users to swipe away Foreground Service notifications.
 * If dismissed while 24/7 Server Mode is active, immediately restore the ongoing notification
 * so the OS keeps the worker process at highest foreground priority.
 */
class NotificationDeleteReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val cfg = WorkerConfig.load(context)
        if (cfg.shouldRun && cfg.databaseUrl.isNotBlank()) {
            val restoreIntent = Intent(context, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_RESTORE_NOTIFICATION
            }
            try {
                ContextCompat.startForegroundService(context, restoreIntent)
            } catch (_: Exception) {}
        }
    }
}
