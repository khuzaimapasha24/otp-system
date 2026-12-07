package com.otpsystem.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class WorkerRestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val cfg = WorkerConfig.load(context)
        if (cfg.shouldRun && cfg.databaseUrl.isNotBlank()) {
            val svcIntent = Intent(context, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_START
            }
            try {
                ContextCompat.startForegroundService(context, svcIntent)
            } catch (e: Exception) {
                try {
                    WorkerConfig.logFile(context)
                        .appendText("[ANDROID] Watchdog revive blocked by OS: ${e.message}\n")
                } catch (_: Exception) {}
            }
        }
    }
}
