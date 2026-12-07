package com.otpsystem.worker

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.Constraints
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * AndroidX WorkManager periodic watchdog (every 15 minutes).
 * Independent backup layer alongside AlarmManager (60s) and JobScheduler (15m).
 */
class WorkerWatchdogWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        private const val UNIQUE_WORK_NAME = "otp_worker_24_7_watchdog"

        fun schedule(context: Context) {
            try {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
                val req = PeriodicWorkRequestBuilder<WorkerWatchdogWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(constraints)
                    .build()
                WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                    UNIQUE_WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    req
                )
            } catch (_: Exception) {}
        }

        fun cancel(context: Context) {
            try {
                WorkManager.getInstance(context.applicationContext).cancelUniqueWork(UNIQUE_WORK_NAME)
            } catch (_: Exception) {}
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val cfg = WorkerConfig.load(applicationContext)
        if (!cfg.shouldRun || cfg.databaseUrl.isBlank()) {
            return@withContext Result.success()
        }

        if (!isWorkerLoopbackAlive()) {
            val intent = Intent(applicationContext, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_START
            }
            try {
                ContextCompat.startForegroundService(applicationContext, intent)
                WorkerConfig.recordRevival(applicationContext, "WorkManager")
                WorkerConfig.logFile(applicationContext)
                    .appendText("[WATCHDOG] WorkManager revived 24/7 OTP Server.\n")
            } catch (e: Exception) {
                try {
                    WorkerConfig.logFile(applicationContext)
                        .appendText("[WATCHDOG] WorkManager revive deferred by OS: ${e.message}\n")
                } catch (_: Exception) {}
            }
        } else {
            // Re-ensure 60s exact alarm guard stays armed
            WorkerForegroundService.scheduleNextWatchdogAlarm(applicationContext, 60_000L)
        }
        Result.success()
    }

    private fun isWorkerLoopbackAlive(): Boolean {
        return try {
            val conn = (URL("http://127.0.0.1:4000/node-status").openConnection() as HttpURLConnection).apply {
                connectTimeout = 1500
                readTimeout = 1500
            }
            val ok = conn.responseCode == 200
            conn.disconnect()
            ok
        } catch (_: Exception) {
            false
        }
    }
}
