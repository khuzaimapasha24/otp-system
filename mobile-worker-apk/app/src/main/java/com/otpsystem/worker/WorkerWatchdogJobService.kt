package com.otpsystem.worker

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL

/**
 * OS-managed persistent periodic JobScheduler watchdog (every 15 minutes).
 * Survives OEM memory trims and reboots, ensuring WorkerForegroundService stays alive 24/7.
 */
class WorkerWatchdogJobService : JobService() {

    companion object {
        private const val JOB_ID = 7001

        fun schedule(context: Context) {
            try {
                val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
                val component = ComponentName(context, WorkerWatchdogJobService::class.java)
                val info = JobInfo.Builder(JOB_ID, component)
                    .setPersisted(true)
                    .setPeriodic(15 * 60 * 1000L)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build()
                scheduler.schedule(info)
            } catch (_: Exception) {}
        }

        fun cancel(context: Context) {
            try {
                val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
                scheduler.cancel(JOB_ID)
            } catch (_: Exception) {}
        }
    }

    override fun onStartJob(params: JobParameters?): Boolean {
        Thread {
            try {
                val cfg = WorkerConfig.load(applicationContext)
                if (cfg.shouldRun && cfg.databaseUrl.isNotBlank() && !isLocalWorkerAlive()) {
                    val intent = Intent(applicationContext, WorkerForegroundService::class.java).apply {
                        action = WorkerForegroundService.ACTION_START
                    }
                    try {
                        ContextCompat.startForegroundService(applicationContext, intent)
                        WorkerConfig.recordRevival(applicationContext, "JobScheduler")
                        WorkerConfig.logFile(applicationContext)
                            .appendText("[WATCHDOG] Revived 24/7 worker via JobScheduler.\n")
                    } catch (e: Exception) {
                        WorkerConfig.logFile(applicationContext)
                            .appendText("[WATCHDOG] Background revive deferred: ${e.message}\n")
                    }
                }
            } finally {
                jobFinished(params, false)
            }
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean = true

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
