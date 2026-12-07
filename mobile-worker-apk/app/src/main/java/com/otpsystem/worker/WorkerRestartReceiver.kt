package com.otpsystem.worker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL

/**
 * Self-chaining 60-second Exact Alarm Watchdog & Swipe-Revival Receiver.
 * Probes local worker health on a background thread using goAsync(), revives if dead,
 * and ALWAYS chains the next 60s check while shouldRun == true.
 */
class WorkerRestartReceiver : BroadcastReceiver() {

    companion object {
        const val EXTRA_REASON = "revive_reason"
    }

    override fun onReceive(context: Context, intent: Intent?) {
        val cfg = WorkerConfig.load(context)
        if (!cfg.shouldRun || cfg.databaseUrl.isBlank()) return

        val reason = intent?.getStringExtra(EXTRA_REASON) ?: "Watchdog"
        val pendingResult = goAsync()

        Thread {
            try {
                val alive = isLocalWorkerAlive()
                if (!alive) {
                    val svcIntent = Intent(context, WorkerForegroundService::class.java).apply {
                        action = WorkerForegroundService.ACTION_START
                    }
                    try {
                        ContextCompat.startForegroundService(context, svcIntent)
                        WorkerConfig.recordRevival(context, reason)
                        WorkerConfig.logFile(context)
                            .appendText("[WATCHDOG] Revived 24/7 server ($reason).\n")
                    } catch (e: Exception) {
                        try {
                            WorkerConfig.logFile(context)
                                .appendText("[WATCHDOG] Background revive blocked ($reason): ${e.message}\n")
                        } catch (_: Exception) {}
                    }
                }
                // Always chain the next 60-second exact watchdog alarm so it never goes silent
                WorkerForegroundService.scheduleNextWatchdogAlarm(context, 60_000L)
            } finally {
                pendingResult.finish()
            }
        }.start()
    }

    private fun isLocalWorkerAlive(): Boolean {
        return try {
            val conn = (URL("http://127.0.0.1:4000/node-status").openConnection() as HttpURLConnection).apply {
                connectTimeout = 1200
                readTimeout = 1200
            }
            val ok = conn.responseCode == 200
            conn.disconnect()
            ok
        } catch (_: Exception) {
            false
        }
    }
}
