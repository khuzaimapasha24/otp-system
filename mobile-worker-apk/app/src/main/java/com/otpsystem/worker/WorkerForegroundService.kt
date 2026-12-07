package com.otpsystem.worker

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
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
        const val ACTION_RESTART_FOR_OTA = "com.otpsystem.worker.RESTART_OTA"
        private const val CHANNEL_ID = "otp_worker_channel"
        private const val NOTIFICATION_ID = 1001
        private const val WATCHDOG_REQ_CODE = 2001
        private const val REVIVE_REQ_CODE = 2002
    }

    private val nodeStarted = AtomicBoolean(false)
    private val stopping = AtomicBoolean(false)
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var monitorExecutor: ScheduledExecutorService? = null
    private var otaExecutor: ScheduledExecutorService? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var monitorTickCount = 0

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                WorkerConfig.setShouldRun(applicationContext, false)
                cancelWatchdogAlarm()
                WorkerWatchdogJobService.cancel(applicationContext)
                initiateGracefulShutdown(scheduleRevive = false)
                return START_NOT_STICKY
            }
            ACTION_RESTART_FOR_OTA -> {
                WorkerConfig.setShouldRun(applicationContext, true)
                initiateGracefulShutdown(scheduleRevive = true)
                return START_NOT_STICKY
            }
        }

        WorkerConfig.setShouldRun(applicationContext, true)

        val notif = buildNotification("OTP Worker • Running 24/7", "Connecting to failover cluster...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notif)
        }

        acquireLocks()
        registerNetworkKeepaliveCallback()
        scheduleWatchdogAlarm()
        WorkerWatchdogJobService.schedule(applicationContext)
        startNodeRuntimeIfNeeded()
        startStatusMonitor()
        startSilentOtaChecker()

        return START_STICKY
    }

    /**
     * Called when the user swipes the app away from Recents!
     * Keep running AND schedule a 1.5s revival alarm in case the OEM ROM kills the process anyway.
     */
    override fun onTaskRemoved(rootIntent: Intent?) {
        val cfg = WorkerConfig.load(applicationContext)
        if (cfg.shouldRun && !stopping.get()) {
            appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] App swiped away — keeping 24/7 worker alive!\n")
            scheduleImmediateRevive(1500L)
        }
        super.onTaskRemoved(rootIntent)
    }

    private fun scheduleWatchdogAlarm() {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = PendingIntent.getBroadcast(
                applicationContext,
                WATCHDOG_REQ_CODE,
                Intent(applicationContext, WorkerRestartReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.setInexactRepeating(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + 3 * 60 * 1000L,
                3 * 60 * 1000L,
                pi
            )
        } catch (_: Exception) {}
    }

    private fun cancelWatchdogAlarm() {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = PendingIntent.getBroadcast(
                applicationContext,
                WATCHDOG_REQ_CODE,
                Intent(applicationContext, WorkerRestartReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
        } catch (_: Exception) {}
    }

    private fun scheduleImmediateRevive(delayMs: Long) {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pi = PendingIntent.getBroadcast(
                applicationContext,
                REVIVE_REQ_CODE,
                Intent(applicationContext, WorkerRestartReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val triggerAt = SystemClock.elapsedRealtime() + delayMs
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
            }
        } catch (_: Exception) {}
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
        } catch (_: Exception) {}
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
            val startTime = SystemClock.elapsedRealtime()
            try {
                val cfg = WorkerConfig.load(applicationContext)
                WorkerConfig.save(applicationContext, cfg)
                val scriptFile = WorkerConfig.ensureWorkerBundleExtracted(applicationContext)
                val envFile = WorkerConfig.envFile(applicationContext)
                val logFile = WorkerConfig.logFile(applicationContext)

                appendLog(logFile, "[ANDROID] Starting Node.js 24 worker (node=${cfg.deviceName}, ver=${cfg.workerVersion})...\n")

                val args = arrayOf(
                    "node",
                    scriptFile.absolutePath,
                    "--env-file=${envFile.absolutePath}"
                )

                val exitCode = NodeBridge.startNodeWithArguments(args, logFile.absolutePath)
                appendLog(logFile, "[ANDROID] Node.js worker exited with code $exitCode\n")

                // Rollback OTA bundle if the newly downloaded worker crashed within 8 seconds
                val elapsed = SystemClock.elapsedRealtime() - startTime
                val backup = WorkerConfig.backupScriptFile(applicationContext)
                if (!stopping.get() && elapsed < 8000 && backup.exists()) {
                    appendLog(logFile, "[OTA] Fast crash detected — rolling back to previous worker bundle!\n")
                    backup.copyTo(scriptFile, overwrite = true)
                    backup.delete()
                }
            } catch (t: Throwable) {
                appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] Fatal worker error: ${t.message}\n")
            } finally {
                if (!stopping.get() && WorkerConfig.load(applicationContext).shouldRun) {
                    scheduleImmediateRevive(3000L)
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

    private fun startSilentOtaChecker() {
        if (otaExecutor != null) return
        otaExecutor = Executors.newSingleThreadScheduledExecutor().apply {
            // Check 20s after boot, then every 15 minutes silently in background
            scheduleWithFixedDelay({
                if (stopping.get()) return@scheduleWithFixedDelay
                try {
                    val res = OtaUpdater.checkAndApplyWorkerOta(applicationContext)
                    if (res.workerUpdated && !stopping.get()) {
                        appendLog(
                            WorkerConfig.logFile(applicationContext),
                            "[OTA] Applying new worker ${res.manifest?.workerVersion} — hot-restarting...\n"
                        )
                        initiateGracefulShutdown(scheduleRevive = true)
                    }
                } catch (_: Exception) {}
            }, 20, 15 * 60, TimeUnit.SECONDS)
        }
    }

    private fun registerNetworkKeepaliveCallback() {
        if (networkCallback != null) return
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (!stopping.get()) {
                        Thread { pingLocalKeepalive() }.start()
                    }
                }
            }
            cm.registerDefaultNetworkCallback(cb)
            networkCallback = cb
        } catch (_: Exception) {}
    }

    private fun unregisterNetworkKeepaliveCallback() {
        val cb = networkCallback ?: return
        networkCallback = null
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            cm.unregisterNetworkCallback(cb)
        } catch (_: Exception) {}
    }

    private fun pingLocalKeepalive() {
        try {
            val conn = (URL("http://127.0.0.1:4000/keepalive").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 2000
                readTimeout = 3000
            }
            conn.responseCode
            conn.disconnect()
        } catch (_: Exception) {}
    }

    private fun startStatusMonitor() {
        if (monitorExecutor != null) return
        monitorExecutor = Executors.newSingleThreadScheduledExecutor().apply {
            scheduleWithFixedDelay({
                if (stopping.get()) return@scheduleWithFixedDelay
                try {
                    monitorTickCount += 1
                    // Every 20s (4 ticks), nudge Node.js to flush Supabase heartbeat & verify WA socket
                    if (monitorTickCount % 4 == 0) {
                        pingLocalKeepalive()
                    }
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
                        val onlineNodes = json.optJSONArray("onlineNodes")?.length() ?: 1
                        val sessions = json.optJSONArray("sessions")
                        var connectedPhone = ""
                        if (sessions != null) {
                            for (i in 0 until sessions.length()) {
                                val s = sessions.optJSONObject(i) ?: continue
                                if (s.optBoolean("connected", false)) {
                                    connectedPhone = s.optString("phone", "")
                                    break
                                }
                            }
                        }

                        WorkerConfig.updateLastStats(applicationContext, connectedPhone, sent, onlineNodes)

                        val (title, body) = when (role) {
                            "ACTIVE" -> {
                                val waStr = if (connectedPhone.isNotBlank()) "+$connectedPhone" else "WhatsApp connecting"
                                "ACTIVE LEADER • $waStr" to "OTPs sent: $sent • 24/7 running (safe to close app)"
                            }
                            "STANDBY" -> {
                                "HOT STANDBY • Ready" to "Watching leader: ${leaderName.ifBlank { "Active Node" }}"
                            }
                            else -> "OTP Worker • Starting" to "Joining 24/7 failover cluster..."
                        }
                        updateNotification(title, body)
                    }
                    conn.disconnect()
                } catch (_: Exception) {}
            }, 3, 5, TimeUnit.SECONDS)
        }
    }

    private fun initiateGracefulShutdown(scheduleRevive: Boolean) {
        if (!stopping.compareAndSet(false, true)) return
        monitorExecutor?.shutdownNow()
        monitorExecutor = null
        otaExecutor?.shutdownNow()
        otaExecutor = null

        updateNotification(
            if (scheduleRevive) "Updating OTP Worker..." else "Stopping OTP Worker...",
            if (scheduleRevive) "Applying OTA update & restarting" else "Releasing leader lease cleanly"
        )

        Thread {
            try {
                val conn = (URL("http://127.0.0.1:4000/shutdown").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 2000
                    readTimeout = 3000
                }
                conn.responseCode
                conn.disconnect()
                Thread.sleep(1000)
            } catch (_: Exception) {
            } finally {
                if (scheduleRevive) {
                    scheduleImmediateRevive(1500L)
                } else {
                    appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] Worker stopped by user.\n")
                }
                releaseLocks()
                unregisterNetworkKeepaliveCallback()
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
                description = "Keeps the 24/7 WhatsApp OTP failover node running even when app is closed"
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
        otaExecutor?.shutdownNow()
        if (!stopping.get() && WorkerConfig.load(applicationContext).shouldRun) {
            scheduleImmediateRevive(1500L)
        }
        releaseLocks()
        unregisterNetworkKeepaliveCallback()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
