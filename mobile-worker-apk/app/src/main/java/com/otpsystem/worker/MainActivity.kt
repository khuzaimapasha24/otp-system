package com.otpsystem.worker

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : AppCompatActivity() {

    private lateinit var tvVersionSubtitle: TextView
    private lateinit var tvRoleBadge: TextView
    private lateinit var cardApkUpdate: LinearLayout
    private lateinit var tvApkUpdateTitle: TextView
    private lateinit var tvApkUpdateNotes: TextView
    private lateinit var btnInstallApkUpdate: Button
    private lateinit var tvStatusHeadline: TextView
    private lateinit var tvStatusDetail: TextView
    private lateinit var tvWaPhone: TextView
    private lateinit var tvOtpCount: TextView
    private lateinit var tvOnlineNodes: TextView
    private lateinit var btnToggleWorker: Button
    private lateinit var btnBatteryFix: Button
    private lateinit var btnCheckUpdates: Button
    private lateinit var btnOemAutoStart: Button
    private lateinit var tvOtaStatus: TextView
    private lateinit var swAutoStart: SwitchCompat
    private lateinit var etDeviceName: EditText
    private lateinit var etDatabaseUrl: EditText
    private lateinit var etWorkerSecret: EditText
    private lateinit var btnPasteEnv: Button
    private lateinit var btnSaveConfig: Button
    private lateinit var tvLogs: TextView
    private lateinit var tvClearLogs: TextView

    private val uiScope = CoroutineScope(Dispatchers.Main + Job())
    private var pollJob: Job? = null
    private var workerOnline = false
    private var currentConfig: WorkerConfigData? = null
    private var pendingApkUrl: String? = null
    private var autoRevivedThisResume = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        applySystemBarInsets()

        bindViews()
        loadConfigIntoUi()
        setupListeners()
        requestNotificationPermissionIfNeeded()
        updateBatteryButtonState()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
        setupBackToBackgroundHandler()
        checkUpdatesInBackground(silent = true)
    }

    override fun onResume() {
        super.onResume()
        autoRevivedThisResume = false
        updateBatteryButtonState()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
        startPollingStatus()
    }

    override fun onPause() {
        super.onPause()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
        pollJob?.cancel()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
    }

    /**
     * Hides OTP Worker from Android's Recents switcher while running 24/7 so tapping
     * "Clear All" or swiping recent apps on Infinix XOS / Xiaomi / Samsung CANNOT kill the worker!
     * Reopen anytime from the persistent notification or app icon.
     */
    private fun syncRecentsShield(protect: Boolean) {
        try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            am.appTasks.forEach { task ->
                task.setExcludeFromRecents(protect)
            }
        } catch (_: Exception) {}
    }

    private fun applySystemBarInsets() {
        val root = findViewById<View>(R.id.rootScrollView) ?: return
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun setupBackToBackgroundHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (WorkerConfig.load(this@MainActivity).shouldRun) {
                    syncRecentsShield(true)
                    moveTaskToBack(true)
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun bindViews() {
        tvVersionSubtitle = findViewById(R.id.tvVersionSubtitle)
        tvRoleBadge = findViewById(R.id.tvRoleBadge)
        cardApkUpdate = findViewById(R.id.cardApkUpdate)
        tvApkUpdateTitle = findViewById(R.id.tvApkUpdateTitle)
        tvApkUpdateNotes = findViewById(R.id.tvApkUpdateNotes)
        btnInstallApkUpdate = findViewById(R.id.btnInstallApkUpdate)
        tvStatusHeadline = findViewById(R.id.tvStatusHeadline)
        tvStatusDetail = findViewById(R.id.tvStatusDetail)
        tvWaPhone = findViewById(R.id.tvWaPhone)
        tvOtpCount = findViewById(R.id.tvOtpCount)
        tvOnlineNodes = findViewById(R.id.tvOnlineNodes)
        btnToggleWorker = findViewById(R.id.btnToggleWorker)
        btnBatteryFix = findViewById(R.id.btnBatteryFix)
        btnCheckUpdates = findViewById(R.id.btnCheckUpdates)
        btnOemAutoStart = findViewById(R.id.btnOemAutoStart)
        tvOtaStatus = findViewById(R.id.tvOtaStatus)
        swAutoStart = findViewById(R.id.swAutoStart)
        etDeviceName = findViewById(R.id.etDeviceName)
        etDatabaseUrl = findViewById(R.id.etDatabaseUrl)
        etWorkerSecret = findViewById(R.id.etWorkerSecret)
        btnPasteEnv = findViewById(R.id.btnPasteEnv)
        btnSaveConfig = findViewById(R.id.btnSaveConfig)
        tvLogs = findViewById(R.id.tvLogs)
        tvClearLogs = findViewById(R.id.tvClearLogs)
    }

    private fun loadConfigIntoUi() {
        val cfg = WorkerConfig.load(this)
        currentConfig = cfg
        tvVersionSubtitle.text = "v${BuildConfig.VERSION_NAME} • Worker: ${cfg.workerVersion}"
        etDeviceName.setText(cfg.deviceName)
        etDatabaseUrl.setText(cfg.databaseUrl)
        etWorkerSecret.setText(cfg.workerSecret)
        swAutoStart.isChecked = cfg.autoStart

        // Show saved stats immediately so reopening app never flashes zeroes
        if (cfg.lastPhone.isNotBlank()) tvWaPhone.text = "+${cfg.lastPhone}"
        tvOtpCount.text = cfg.lastOtpCount.toString()
        tvOnlineNodes.text = cfg.lastOnlineNodes.toString()
    }

    private fun saveConfigFromUi(): WorkerConfigData {
        val base = WorkerConfig.load(this)
        val updated = base.copy(
            deviceName = etDeviceName.text.toString().trim().ifEmpty { base.deviceName },
            databaseUrl = etDatabaseUrl.text.toString().trim(),
            workerSecret = etWorkerSecret.text.toString().trim(),
            autoStart = swAutoStart.isChecked
        )
        WorkerConfig.save(this, updated)
        currentConfig = updated
        return updated
    }

    private fun setupListeners() {
        btnSaveConfig.setOnClickListener {
            saveConfigFromUi()
            Toast.makeText(this, "Config saved!", Toast.LENGTH_SHORT).show()
        }

        swAutoStart.setOnCheckedChangeListener { _, _ ->
            saveConfigFromUi()
        }

        btnPasteEnv.setOnClickListener {
            val cb = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val text = cb.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString().orEmpty()
            if (text.isBlank()) {
                Toast.makeText(this, "Clipboard is empty", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            var parsed = false
            for (rawLine in text.lines()) {
                val line = rawLine.trim()
                if (line.startsWith("DATABASE_URL=")) {
                    etDatabaseUrl.setText(line.removePrefix("DATABASE_URL=").trim().trim('"'))
                    parsed = true
                } else if (line.startsWith("WORKER_SECRET=")) {
                    etWorkerSecret.setText(line.removePrefix("WORKER_SECRET=").trim().trim('"'))
                    parsed = true
                }
            }
            if (!parsed && text.startsWith("postgres")) {
                etDatabaseUrl.setText(text.trim())
                parsed = true
            }
            if (parsed) {
                saveConfigFromUi()
                Toast.makeText(this, "Pasted and saved config!", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(this, "No DATABASE_URL or WORKER_SECRET found in clipboard", Toast.LENGTH_SHORT).show()
            }
        }

        btnToggleWorker.setOnClickListener {
            val cfg = WorkerConfig.load(this)
            if (workerOnline || cfg.shouldRun) {
                WorkerConfig.setShouldRun(this, false)
                syncRecentsShield(false)
                val stopIntent = Intent(this, WorkerForegroundService::class.java).apply {
                    action = WorkerForegroundService.ACTION_STOP
                }
                startService(stopIntent)
                Toast.makeText(this, "Stopping worker & releasing leader lease...", Toast.LENGTH_SHORT).show()
            } else {
                val saved = saveConfigFromUi()
                if (saved.databaseUrl.isBlank()) {
                    Toast.makeText(this, "Please enter DATABASE_URL first!", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                WorkerConfig.setShouldRun(this, true)
                syncRecentsShield(true)
                val startIntent = Intent(this, WorkerForegroundService::class.java).apply {
                    action = WorkerForegroundService.ACTION_START
                }
                ContextCompat.startForegroundService(this, startIntent)
                Toast.makeText(this, "Starting 24/7 OTP Worker (Recents-Shield ON)...", Toast.LENGTH_SHORT).show()
            }
        }

        btnBatteryFix.setOnClickListener {
            requestIgnoreBatteryOptimizations()
        }

        btnCheckUpdates.setOnClickListener {
            checkUpdatesInBackground(silent = false)
        }

        btnOemAutoStart.setOnClickListener {
            openOemAutoStartSettings()
        }

        btnInstallApkUpdate.setOnClickListener {
            val url = pendingApkUrl ?: return@setOnClickListener
            downloadAndInstallApk(url)
        }

        tvClearLogs.setOnClickListener {
            try {
                WorkerConfig.logFile(this).writeText("")
                tvLogs.text = "Logs cleared."
            } catch (_: Exception) {}
        }
    }

    private fun checkUpdatesInBackground(silent: Boolean) {
        if (!silent) {
            btnCheckUpdates.isEnabled = false
            btnCheckUpdates.text = "Checking..."
            tvOtaStatus.text = "Checking Vercel OTA server..."
        }
        uiScope.launch {
            val result = withContext(Dispatchers.IO) {
                OtaUpdater.checkAndApplyWorkerOta(applicationContext)
            }
            btnCheckUpdates.isEnabled = true
            btnCheckUpdates.text = "Check Updates"
            tvOtaStatus.text = result.message

            val updatedCfg = WorkerConfig.load(this@MainActivity)
            tvVersionSubtitle.text = "v${BuildConfig.VERSION_NAME} • Worker: ${updatedCfg.workerVersion}"

            if (result.workerUpdated) {
                Toast.makeText(this@MainActivity, result.message, Toast.LENGTH_LONG).show()
                if (workerOnline || updatedCfg.shouldRun) {
                    val restartIntent = Intent(this@MainActivity, WorkerForegroundService::class.java).apply {
                        action = WorkerForegroundService.ACTION_RESTART_FOR_OTA
                    }
                    startService(restartIntent)
                }
            } else if (!silent) {
                Toast.makeText(this@MainActivity, result.message, Toast.LENGTH_SHORT).show()
            }

            if (result.apkUpdateAvailable && result.manifest != null) {
                pendingApkUrl = result.manifest.apkUrl
                tvApkUpdateTitle.text = "App Update v${result.manifest.apkVersionName} Available"
                tvApkUpdateNotes.text = result.manifest.releaseNotes.ifBlank {
                    "Tap below to download and install the latest APK update."
                }
                cardApkUpdate.visibility = View.VISIBLE
            } else {
                cardApkUpdate.visibility = View.GONE
            }
        }
    }

    private fun downloadAndInstallApk(apkUrl: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            Toast.makeText(this, "Please allow 'Install unknown apps' for OTP Worker, then tap Update again.", Toast.LENGTH_LONG).show()
            try {
                val permIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(permIntent)
            } catch (_: Exception) {}
            return
        }

        btnInstallApkUpdate.isEnabled = false
        btnInstallApkUpdate.text = "Downloading 0%..."
        uiScope.launch {
            val (ok, reason) = withContext(Dispatchers.IO) {
                OtaUpdater.downloadAndPromptApkInstall(applicationContext, apkUrl) { pct ->
                    runOnUiThread {
                        btnInstallApkUpdate.text = "Downloading $pct%..."
                    }
                }
            }
            btnInstallApkUpdate.isEnabled = true
            btnInstallApkUpdate.text = if (ok) "Install Update" else "Retry Download"
            if (!ok) {
                Toast.makeText(this@MainActivity, "APK download failed: $reason", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun openOemAutoStartSettings() {
        val oemIntents = listOf(
            // Infinix / Tecno / Itel (Transsion XOS / HiOS) Phone Master Auto-Start
            Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")),
            Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.transsion.phonemaster.autostart.AutoStartActivity")),
            Intent().setComponent(ComponentName("com.transsion.phoenix", "com.transsion.phoenix.autostart.AutoStartActivity")),
            // Xiaomi / Redmi / Poco
            Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
            // OPPO / Realme / OnePlus
            Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
            Intent().setComponent(ComponentName("com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity")),
            // Vivo / iQOO
            Intent().setComponent(ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")),
            // Samsung Device Care / App Battery
            Intent().setComponent(ComponentName("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity")),
            Intent().setComponent(ComponentName("com.samsung.android.sm", "com.samsung.android.sm.ui.battery.BatteryActivity"))
        )

        for (intent in oemIntents) {
            try {
                if (packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null) {
                    startActivity(intent)
                    Toast.makeText(this, "Enable Auto-Start & Unrestricted Background for OTP Worker!", Toast.LENGTH_LONG).show()
                    return
                }
            } catch (_: Exception) {}
        }

        // Universal fallback: App Info -> Battery -> Unrestricted
        try {
            val appSettings = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:$packageName")
            }
            startActivity(appSettings)
            Toast.makeText(this, "Go to Battery / App Battery Usage -> select Unrestricted!", Toast.LENGTH_LONG).show()
        } catch (_: Exception) {}
    }

    @SuppressLint("BatteryLife")
    private fun requestIgnoreBatteryOptimizations() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            } else {
                Toast.makeText(this, "24/7 Unrestricted Battery is already enabled!", Toast.LENGTH_SHORT).show()
            }
        } catch (_: Exception) {
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {}
        }
    }

    private fun updateBatteryButtonState() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val exempt = pm.isIgnoringBatteryOptimizations(packageName)
        if (exempt) {
            btnBatteryFix.text = "24/7 Battery: ON ✓"
            btnBatteryFix.setTextColor(Color.parseColor("#34D399"))
        } else {
            btnBatteryFix.text = "Allow 24/7 Battery"
            btnBatteryFix.setTextColor(Color.parseColor("#FBBF24"))
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }
    }

    private fun startPollingStatus() {
        pollJob?.cancel()
        pollJob = uiScope.launch {
            while (isActive) {
                val statusJson = withContext(Dispatchers.IO) { fetchLocalNodeStatus() }
                val logsTail = withContext(Dispatchers.IO) { readLogTail() }
                val cfg = withContext(Dispatchers.IO) { WorkerConfig.load(this@MainActivity) }
                renderState(statusJson, logsTail, cfg)
                delay(2000)
            }
        }
    }

    private fun fetchLocalNodeStatus(): JSONObject? {
        return try {
            val conn = (URL("http://127.0.0.1:4000/node-status").openConnection() as HttpURLConnection).apply {
                connectTimeout = 1500
                readTimeout = 1500
            }
            if (conn.responseCode == 200) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()
                JSONObject(body)
            } else {
                conn.disconnect()
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun readLogTail(): String {
        return try {
            val file = WorkerConfig.logFile(this)
            if (!file.exists()) return "No logs yet."
            val lines = file.readLines()
            if (lines.isEmpty()) "No logs yet." else lines.takeLast(28).joinToString("\n")
        } catch (_: Exception) {
            "Unable to read logs."
        }
    }

    private fun renderState(json: JSONObject?, logsTail: String, cfg: WorkerConfigData) {
        tvLogs.text = logsTail
        tvVersionSubtitle.text = "v${BuildConfig.VERSION_NAME} • Worker: ${cfg.workerVersion}"

        if (json == null) {
            workerOnline = false

            // If user wanted worker running, auto-revive immediately instead of resetting to STOPPED!
            if (cfg.shouldRun && cfg.databaseUrl.isNotBlank()) {
                if (!autoRevivedThisResume) {
                    autoRevivedThisResume = true
                    val startIntent = Intent(this, WorkerForegroundService::class.java).apply {
                        action = WorkerForegroundService.ACTION_START
                    }
                    try {
                        ContextCompat.startForegroundService(this, startIntent)
                    } catch (_: Exception) {}
                }
                tvRoleBadge.text = "STARTING"
                tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_standby)
                tvRoleBadge.setTextColor(Color.parseColor("#FDE68A"))
                tvStatusHeadline.text = "Starting 24/7 Worker..."
                tvStatusDetail.text = "Booting embedded Node.js runtime & reconnecting to Supabase..."
                tvWaPhone.text = if (cfg.lastPhone.isNotBlank()) "+${cfg.lastPhone}" else "Connecting..."
                tvOtpCount.text = cfg.lastOtpCount.toString()
                tvOnlineNodes.text = cfg.lastOnlineNodes.toString()
                btnToggleWorker.text = "Stop Worker"
                btnToggleWorker.setBackgroundColor(Color.parseColor("#E11D48"))
                btnToggleWorker.setTextColor(Color.parseColor("#FFFFFF"))
                return
            }

            tvRoleBadge.text = "STOPPED"
            tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_stopped)
            tvRoleBadge.setTextColor(Color.parseColor("#CBD5E1"))
            tvStatusHeadline.text = "Worker Offline"
            tvStatusDetail.text = "Tap Start 24/7 Worker below. Once started, it keeps running even if you close this app."
            tvWaPhone.text = if (cfg.lastPhone.isNotBlank()) "+${cfg.lastPhone}" else "—"
            tvOtpCount.text = cfg.lastOtpCount.toString()
            tvOnlineNodes.text = "0"
            btnToggleWorker.text = "Start 24/7 Worker"
            btnToggleWorker.setBackgroundColor(Color.parseColor("#10B981"))
            btnToggleWorker.setTextColor(Color.parseColor("#022C22"))
            return
        }

        workerOnline = true
        val role = json.optString("role", "STARTING")
        val leaderName = json.optString("leaderName", "Unknown")
        val otpSent = maxOf(cfg.lastOtpCount, json.optInt("otpSentCount", 0))
        val onlineNodesArr = json.optJSONArray("onlineNodes")
        val onlineCount = onlineNodesArr?.length() ?: 1
        val uptimeSec = json.optInt("uptimeSeconds", 0)
        val lastErr = json.optString("lastError", "")

        var waLabel = if (cfg.lastPhone.isNotBlank()) "+${cfg.lastPhone}" else "Waiting QR"
        val sessions = json.optJSONArray("sessions")
        if (sessions != null && sessions.length() > 0) {
            for (i in 0 until sessions.length()) {
                val s = sessions.optJSONObject(i) ?: continue
                if (s.optBoolean("connected", false)) {
                    val p = s.optString("phone", "")
                    waLabel = if (p.isNotBlank()) "+$p" else "Connected"
                    break
                }
            }
        } else if (role == "STANDBY") {
            waLabel = "Standby"
        }

        when (role) {
            "ACTIVE" -> {
                tvRoleBadge.text = "ACTIVE LEADER"
                tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_active)
                tvRoleBadge.setTextColor(Color.parseColor("#6EE7B7"))
                tvStatusHeadline.text = "Delivering Live OTPs (${formatUptime(uptimeSec)})"
                val standby = (onlineCount - 1).coerceAtLeast(0)
                tvStatusDetail.text = if (standby > 0) {
                    "Active Leader • $standby standby phone(s) ready. Safe to close app — runs 24/7."
                } else {
                    "Active Leader • Safe to close app — keeps running 24/7 in background."
                }
            }
            "STANDBY" -> {
                tvRoleBadge.text = "HOT STANDBY"
                tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_standby)
                tvRoleBadge.setTextColor(Color.parseColor("#7DD3FC"))
                tvStatusHeadline.text = "Hot Standby Ready (${formatUptime(uptimeSec)})"
                tvStatusDetail.text = "Watching leader \"$leaderName\". Auto-takeover in ~25s if leader goes offline."
            }
            else -> {
                tvRoleBadge.text = "STARTING"
                tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_stopped)
                tvRoleBadge.setTextColor(Color.parseColor("#FDE68A"))
                tvStatusHeadline.text = "Connecting to Cluster..."
                tvStatusDetail.text = if (lastErr.isNotBlank()) lastErr else "Checking PostgreSQL leader lease..."
            }
        }

        tvWaPhone.text = waLabel
        tvOtpCount.text = otpSent.toString()
        tvOnlineNodes.text = onlineCount.toString()

        btnToggleWorker.text = "Stop Worker"
        btnToggleWorker.setBackgroundColor(Color.parseColor("#E11D48"))
        btnToggleWorker.setTextColor(Color.parseColor("#FFFFFF"))
    }

    private fun formatUptime(sec: Int): String {
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return when {
            h > 0 -> "${h}h ${m}m"
            m > 0 -> "${m}m ${s}s"
            else -> "${s}s"
        }
    }
}
