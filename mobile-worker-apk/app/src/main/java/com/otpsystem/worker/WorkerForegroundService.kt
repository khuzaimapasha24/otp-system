package com.otpsystem.worker

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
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
        const val ACTION_RESTORE_NOTIFICATION = "com.otpsystem.worker.RESTORE_NOTIF"
        const val EXTRA_OPEN_TAB = "open_tab"
        private const val CHANNEL_ID = "otp_worker_channel"
        private const val CHANNEL_ACTIVITY_ID = "otp_activity_alerts"
        private const val CHANNEL_UPDATES_ID = "otp_app_updates"
        private const val NOTIFICATION_ID = 1001
        private const val UPDATE_NOTIFICATION_ID = 3001
        private const val WORKER_OTA_NOTIFICATION_ID = 3002
        private const val ACTIVITY_NOTIF_BASE_ID = 4000
        private const val WATCHDOG_REQ_CODE = 2001
        private const val REVIVE_REQ_CODE = 2002
        private const val DELETE_NOTIF_REQ_CODE = 2003

        /**
         * Self-chaining exact alarm watchdog (60s). Survives Android Doze mode when
         * "Alarms & reminders" permission is granted, and falls back gracefully otherwise.
         */
        fun scheduleNextWatchdogAlarm(context: Context, delayMs: Long = 60_000L) {
            try {
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                val intent = Intent(context.applicationContext, WorkerRestartReceiver::class.java).apply {
                    putExtra(WorkerRestartReceiver.EXTRA_REASON, "60s-Guard")
                }
                val pi = PendingIntent.getBroadcast(
                    context.applicationContext,
                    WATCHDOG_REQ_CODE,
                    intent,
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

        fun cancelAllWatchdogs(context: Context) {
            try {
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                val pi = PendingIntent.getBroadcast(
                    context.applicationContext,
                    WATCHDOG_REQ_CODE,
                    Intent(context.applicationContext, WorkerRestartReceiver::class.java),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                am.cancel(pi)
            } catch (_: Exception) {}
            WorkerWatchdogJobService.cancel(context.applicationContext)
            WorkerWatchdogWorker.cancel(context.applicationContext)
        }
    }

    private val nodeStarted = AtomicBoolean(false)
    private val stopping = AtomicBoolean(false)
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var monitorExecutor: ScheduledExecutorService? = null
    private var otaExecutor: ScheduledExecutorService? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var screenUnlockReceiver: BroadcastReceiver? = null
    private var monitorTickCount = 0
    private var consecutiveNodeMisses = 0
    private var lastNotifTitle = "OTP Server • Running 24/7"
    private var lastNotifBody = "Connecting to failover cluster..."
    private var activityNotifSeq = 0

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                WorkerConfig.recordServerStop(applicationContext)
                cancelAllWatchdogs(applicationContext)
                initiateGracefulShutdown(scheduleRevive = false)
                return START_NOT_STICKY
            }
            ACTION_RESTART_FOR_OTA -> {
                WorkerConfig.recordServerStart(applicationContext)
                initiateGracefulShutdown(scheduleRevive = true)
                return START_NOT_STICKY
            }
            ACTION_RESTORE_NOTIFICATION -> {
                if (WorkerConfig.load(applicationContext).shouldRun && !stopping.get()) {
                    val restored = buildNotification(lastNotifTitle, lastNotifBody)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        startForeground(NOTIFICATION_ID, restored, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
                    } else {
                        startForeground(NOTIFICATION_ID, restored)
                    }
                    return START_STICKY
                }
            }
        }

        WorkerConfig.recordServerStart(applicationContext)

        val notif = buildNotification(lastNotifTitle, lastNotifBody)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notif)
        }

        acquireLocks()
        registerNetworkKeepaliveCallback()
        registerScreenUnlockKeepalive()
        scheduleNextWatchdogAlarm(applicationContext, 60_000L)
        WorkerWatchdogJobService.schedule(applicationContext)
        WorkerWatchdogWorker.schedule(applicationContext)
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
            appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] App cleared from Recents — keeping 24/7 server alive!\n")
            scheduleImmediateRevive(1200L, "Recents-Clear")
            scheduleNextWatchdogAlarm(applicationContext, 60_000L)
        }
        super.onTaskRemoved(rootIntent)
    }

    private fun scheduleImmediateRevive(delayMs: Long, reason: String = "Auto-Revive") {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(applicationContext, WorkerRestartReceiver::class.java).apply {
                putExtra(WorkerRestartReceiver.EXTRA_REASON, reason)
            }
            val pi = PendingIntent.getBroadcast(
                applicationContext,
                REVIVE_REQ_CODE,
                intent,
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

    private fun registerScreenUnlockKeepalive() {
        if (screenUnlockReceiver != null) return
        try {
            val rx = object : BroadcastReceiver() {
                override fun onReceive(context: Context?, intent: Intent?) {
                    if (!stopping.get()) {
                        Thread { pingLocalKeepalive() }.start()
                    }
                }
            }
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_USER_PRESENT)
                addAction(Intent.ACTION_POWER_CONNECTED)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(rx, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(rx, filter)
            }
            screenUnlockReceiver = rx
        } catch (_: Exception) {}
    }

    private fun unregisterScreenUnlockKeepalive() {
        val rx = screenUnlockReceiver ?: return
        screenUnlockReceiver = null
        try {
            unregisterReceiver(rx)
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
                    val cfg = WorkerConfig.load(applicationContext)

                    if (res.apkUpdateAvailable && res.manifest != null && cfg.notifyAppUpdates) {
                        if (res.manifest.apkVersionCode > cfg.lastNotifiedApkCode) {
                            WorkerConfig.setLastNotifiedApkCode(applicationContext, res.manifest.apkVersionCode)
                            postUpdateNotification(
                                id = UPDATE_NOTIFICATION_ID,
                                title = "App Update v${res.manifest.apkVersionName} Available",
                                body = res.manifest.releaseNotes.ifBlank {
                                    "Tap to open OTP Worker and update in 1 tap."
                                }
                            )
                        }
                    }

                    if (res.workerUpdated && !stopping.get()) {
                        appendLog(
                            WorkerConfig.logFile(applicationContext),
                            "[OTA] Applying new worker ${res.manifest?.workerVersion} — hot-restarting...\n"
                        )
                        if (cfg.notifyAppUpdates) {
                            postUpdateNotification(
                                id = WORKER_OTA_NOTIFICATION_ID,
                                title = "Worker Auto-Updated (${res.manifest?.workerVersion ?: "latest"})",
                                body = "New WhatsApp worker engine installed silently in background."
                            )
                        }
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
                    // Every 10s (2 ticks), check for brand-new Activity Logs and fire real-time notifications
                    if (monitorTickCount % 2 == 0) {
                        checkAndNotifyNewActivityLogs()
                    }
                    val conn = (URL("http://127.0.0.1:4000/node-status").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 2000
                        readTimeout = 2000
                    }
                    if (conn.responseCode == 200) {
                        consecutiveNodeMisses = 0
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
                                "ACTIVE SERVER • $waStr" to "OTPs sent: $sent • 24/7 running (safe to clear app)"
                            }
                            "STANDBY" -> {
                                "HOT STANDBY • Ready" to "Watching leader: ${leaderName.ifBlank { "Active Node" }}"
                            }
                            else -> "OTP Server • Starting" to "Joining 24/7 failover cluster..."
                        }
                        updateNotification(title, body)
                    } else {
                        handleNodeUnresponsiveTick()
                    }
                    conn.disconnect()
                } catch (_: Exception) {
                    handleNodeUnresponsiveTick()
                }
            }, 3, 5, TimeUnit.SECONDS)
        }
    }

    /**
     * 3-Strike Frozen-Node Self-Healer:
     * After initial 25s boot grace (5 ticks), if local Node loopback fails 4 consecutive times (20s),
     * cleanly recycle the :worker process so the 24/7 mobile server self-heals automatically.
     */
    private fun handleNodeUnresponsiveTick() {
        if (stopping.get() || monitorTickCount <= 5) return
        consecutiveNodeMisses += 1
        if (consecutiveNodeMisses >= 4) {
            consecutiveNodeMisses = 0
            appendLog(
                WorkerConfig.logFile(applicationContext),
                "[SELF-HEAL] Embedded Node unresponsive for 20s — auto-recycling 24/7 server...\n"
            )
            WorkerConfig.recordRevival(applicationContext, "Self-Heal")
            initiateGracefulShutdown(scheduleRevive = true)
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
                    scheduleImmediateRevive(1500L, "OTA-or-Heal")
                } else {
                    appendLog(WorkerConfig.logFile(applicationContext), "[ANDROID] Worker stopped by user.\n")
                }
                releaseLocks()
                unregisterNetworkKeepaliveCallback()
                unregisterScreenUnlockKeepalive()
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

    private fun checkAndNotifyNewActivityLogs() {
        val cfg = WorkerConfig.load(applicationContext)
        if (!cfg.notifyActivityLogs) return
        var conn: HttpURLConnection? = null
        try {
            conn = (URL("http://127.0.0.1:4000/activity-logs?category=ALL&limit=10").openConnection() as HttpURLConnection).apply {
                connectTimeout = 2000
                readTimeout = 3000
            }
            if (conn.responseCode != 200) return
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val logs = json.optJSONArray("logs") ?: return
            if (logs.length() == 0) return

            val newestId = logs.optJSONObject(0)?.optString("id", "").orEmpty()
            if (newestId.isBlank()) return

            // First boot seed: mark newest existing log so we don't spam historical events
            if (cfg.lastNotifiedLogId.isBlank()) {
                WorkerConfig.setLastNotifiedLogId(applicationContext, newestId)
                return
            }
            if (cfg.lastNotifiedLogId == newestId) return

            val newItems = mutableListOf<JSONObject>()
            for (i in 0 until logs.length()) {
                val item = logs.optJSONObject(i) ?: continue
                val id = item.optString("id", "")
                if (id == cfg.lastNotifiedLogId) break
                newItems.add(item)
            }

            WorkerConfig.setLastNotifiedLogId(applicationContext, newestId)

            // Post up to 3 newest alerts in chronological order
            newItems.take(3).asReversed().forEach { item ->
                val status = item.optString("status", "SUCCESS")
                if (cfg.notifyFailedOnly && status == "SUCCESS") return@forEach

                val category = item.optString("category", "OTP")
                val action = item.optString("action", "EVENT")
                val actor = item.optString("actor", "")
                val target = item.optString("target", "")
                val detail = item.optString("detail", "")

                val prefix = if (status == "SUCCESS") "✓" else "⚠"
                val niceAction = when (action) {
                    "OTP_SEND" -> if (status == "SUCCESS") "OTP Sent" else "OTP Send Failed"
                    "OTP_VERIFY" -> if (status == "SUCCESS") "OTP Verified" else "OTP Verify Failed"
                    "WA_CONNECT" -> "WhatsApp Connected"
                    "WA_DISCONNECT" -> "WhatsApp Disconnected"
                    "LOGIN" -> "Dashboard Login"
                    else -> "$category · $action"
                }
                val title = if (actor.isNotBlank()) "$prefix $niceAction • $actor" else "$prefix $niceAction"
                val text = listOf(target, detail).filter { it.isNotBlank() }.joinToString(" — ")
                    .ifBlank { "Tap to view full Activity Logs." }

                postActivityLogNotification(title, text)
            }
        } catch (_: Exception) {
        } finally {
            conn?.disconnect()
        }
    }

    private fun postActivityLogNotification(title: String, body: String) {
        try {
            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_OPEN_TAB, 1) // Jump straight to Activity Logs tab
            }
            val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            activityNotifSeq = (activityNotifSeq + 1) % 30
            val notifId = ACTIVITY_NOTIF_BASE_ID + activityNotifSeq
            val pendingOpen = PendingIntent.getActivity(this, notifId, openIntent, piFlags)

            val notif = NotificationCompat.Builder(this, CHANNEL_ACTIVITY_ID)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setSmallIcon(R.drawable.ic_stat_worker)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingOpen)
                .build()

            val nm = getSystemService(NotificationManager::class.java)
            nm.notify(notifId, notif)
        } catch (_: Exception) {}
    }

    private fun postUpdateNotification(id: Int, title: String, body: String) {
        try {
            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_OPEN_TAB, 0) // Open Home tab with Update Banner
            }
            val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pendingOpen = PendingIntent.getActivity(this, id, openIntent, piFlags)

            val notif = NotificationCompat.Builder(this, CHANNEL_UPDATES_ID)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setSmallIcon(R.drawable.ic_stat_worker)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingOpen)
                .build()

            val nm = getSystemService(NotificationManager::class.java)
            nm.notify(id, notif)
        } catch (_: Exception) {}
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)

            val workerChannel = NotificationChannel(
                CHANNEL_ID,
                "24/7 Worker Status",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Persistent status notification keeping the 24/7 WhatsApp OTP node alive"
                setShowBadge(false)
            }

            val activityChannel = NotificationChannel(
                CHANNEL_ACTIVITY_ID,
                "Activity Log Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Real-time notifications whenever OTPs are sent, verified, failed, or WhatsApp events happen"
                enableVibration(true)
            }

            val updatesChannel = NotificationChannel(
                CHANNEL_UPDATES_ID,
                "App & Worker Updates",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifies when a new APK version or silent OTA worker update is available"
                enableVibration(true)
            }

            nm.createNotificationChannel(workerChannel)
            nm.createNotificationChannel(activityChannel)
            nm.createNotificationChannel(updatesChannel)
        }
    }

    private fun buildNotification(title: String, text: String): Notification {
        lastNotifTitle = title
        lastNotifBody = text
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_OPEN_TAB, 0)
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingOpen = PendingIntent.getActivity(this, 0, openIntent, piFlags)

        val deleteIntent = Intent(this, NotificationDeleteReceiver::class.java)
        val pendingDelete = PendingIntent.getBroadcast(this, DELETE_NOTIF_REQ_CODE, deleteIntent, piFlags)

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_worker)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(pendingOpen)
            .setDeleteIntent(pendingDelete)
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
            scheduleImmediateRevive(1200L, "Service-Destroy")
            scheduleNextWatchdogAlarm(applicationContext, 60_000L)
        }
        releaseLocks()
        unregisterNetworkKeepaliveCallback()
        unregisterScreenUnlockKeepalive()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
