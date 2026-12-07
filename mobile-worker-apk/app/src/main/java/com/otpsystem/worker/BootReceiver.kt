package com.otpsystem.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON"
        ) {
            val cfg = WorkerConfig.load(context)
            if ((cfg.autoStart || cfg.shouldRun) && cfg.databaseUrl.isNotBlank()) {
                WorkerConfig.setShouldRun(context, true)
                val svcIntent = Intent(context, WorkerForegroundService::class.java).apply {
                    this.action = WorkerForegroundService.ACTION_START
                }
                try {
                    ContextCompat.startForegroundService(context, svcIntent)
                } catch (_: Exception) {}
            }
        }
    }
}
