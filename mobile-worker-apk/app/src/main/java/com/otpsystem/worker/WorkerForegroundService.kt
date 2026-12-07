package com.otpsystem.worker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.Process
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class WorkerForegroundService : Service() {

    companion object {
        const val ACTION_START = "com.otpsystem.worker.START"
        const val ACTION_STOP = "com.otpsystem.worker.STOP"
        private const val CHANNEL_ID = "otp_worker_channel"
        private const val NOTIFICATION_ID = 1001
    }

    private val nodeStarted = AtomicBoolean(false)
    private val stopping = AtomicBoolean(false)
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var monitorExecutor: ScheduledExecutorService? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            initiateGracefulStop()
            return START_NOT_STICKY
        }

        val notif = buildNotification("Starting OTP Worker...", "Connecting to cluster")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIFICATION_ID, notif)
        }

        acquireLocks()
        startNodeRuntimeIfNeeded()
        startStatusMonitor()

        return START_STICKY
    }

    private fun acquireLocks() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "OtpWorker::CpuWakeLock").apply {
                    setReferenceCounted(false)
                    acquire()
                }
            }
            if (wifiLock == null) {
                val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                } else {
                    @Suppress("DEPRECATION")
                    WifiManager.WIFI_MODE_FULL_HIGH_PERF
                }
                wifiLock = wm.createWifiLock(mode, "OtpWorker::WifiLock").apply {
                    setReferenceCounted(false)
                    acquire()
                }
            }
        } catch (_: Exception) {
            // ignore lock errors on restricted devices
        }
    }

    private fun releaseLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
        wakeLock = null

        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: Exception) {}
        wifiLock = null
    }

    private fun startNodeRuntimeIfNeeded() {
        if (!nodeStarted.compareAndSet(false, true)) return

        val thread = Thread({
            try {
                val cfg = WorkerConfig.load(applicationContext)
                WorkerConfig.save(applicationContext, cfg)
                val scriptFile = WorkerConfig.ensureWorkerBundleExtracted(applicationContext)
                val envFile = WorkerConfig.envFile(applicationContext)
                val logFile = WorkerConfig.logFile(applicationContext)

                appendLog(logFile, "[ANDROID] Starting Node.js 24 worker (node=${cfg.deviceName})...\n")

                val args = arrayOf(
                    "node",
                    scriptFile.absolutePath,
                    "--env-file=${envFile.absolutePath}"
                )

                val exitCode = NodeBridge.startNodeWithArguments(args, logFile.absolutePath)
                appendLog(logFile, "[ANDROID] Node.js worker exited with code $exitCode\n")
            } catch (t: Throwable) {
                appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] Fatal worker error: ${t.message}\n")
            } finally {
                if (!stopping.get()) {
                    // Service will be restarted by Android START_STICKY in a fresh :worker process
                    releaseLocks()
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                    Process.killProcess(Process.myPid())
                }
            }
        }, "OtpWorkerNodeThread")
        thread.isDaemon = false
        thread.start()
    }

    private fun startStatusMonitor() {
        if (monitorExecutor != null) return
        monitorExecutor = Executors.newSingleThreadScheduledExecutor().apply {
            scheduleWithFixedDelay({
                if (stopping.get()) return@scheduleWithFixedDelay
                try {
                    val conn = (URL("http://127.0.0.1:4000/node-status").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 2000
                        readTimeout = 2000
                    }
                    if (conn.responseCode == 200) {
                        val text = conn.inputStream.bufferedReader().use { it.readText() }
                        val json = JSONObject(text)
                        val role = json.optString("role", "STARTING")
                        val leaderName = json.optString("leaderName", "")
                        val sent = json.optInt("otpSentCount", 0)
                        val sessions = json.optJSONArray("sessions")
                        var connectedPhone: String? = null
                        if (sessions != null) {
                            for (i in 0 until sessions.length()) {
                                val s = sessions.optJSONObject(i) ?: continue
                                if (s.optBoolean("connected", false)) {
                                    connectedPhone = s.optString("phone", "")
                                    break
                                }
                            }
                        }

                        val (title, body) = when (role) {
                            "ACTIVE" -> {
                                val waStr = if (!connectedPhone.isNullOrBlank()) "+$connectedPhone" else "WhatsApp connecting"
                                "ACTIVE LEADER • $waStr" to "OTPs sent: $sent • 24/7 fail-safe running"
                            }
                            "STANDBY" -> {
                                "HOT STANDBY • Ready" to "Watching leader: ${leaderName.ifBlank { "Active Node" }}"
                            }
                            else -> "OTP Worker • Starting" to "Joining PostgreSQL failover cluster..."
                        }
                        updateNotification(title, body)
                    }
                    conn.disconnect()
                } catch (_: Exception) {
                    // Node still booting
                }
            }, 3, 5, TimeUnit.SECONDS)
        }
    }

    private fun initiateGracefulStop() {
        if (!stopping.compareAndSet(false, true)) return
        monitorExecutor?.shutdownNow()
        monitorExecutor = null
        updateNotification("Stopping OTP Worker...", "Releasing leader lease cleanly")

        Thread {
            try {
                val conn = (URL("http://127.0.0.1:4000/shutdown").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 2000
                    readTimeout = 3000
                }
                conn.responseCode
                conn.disconnect()
                Thread.sleep(1200)
            } catch (_: Exception) {
                // ignore if already down
            } finally {
                appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] Worker stopped by user.\n")
                releaseLocks()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                Process.killProcess(Process.myPid())
            }
        }.start()
    }

    private fun appendLog(file: File, line: String) {
        try {
            file.appendText(line)
        } catch (_: Exception) {}
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "WhatsApp OTP Worker",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps the 24/7 WhatsApp OTP failover node running"
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, text: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingOpen = PendingIntent.getActivity(this, 0, openIntent, piFlags)

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_worker)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pendingOpen)
            .build()
    }

    private fun updateNotification(title: String, text: String) {
        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(NOTIFICATION_ID, buildNotification(title, text))
    }

    override fun onDestroy() {
        monitorExecutor?.shutdownNow()
        releaseLocks()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
