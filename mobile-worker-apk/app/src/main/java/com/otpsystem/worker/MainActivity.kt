package com.otpsystem.worker

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.AlarmManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.Base64
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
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
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class MainActivity : AppCompatActivity() {

    // Login Gate & Root Switcher
    private lateinit var loginGateContainer: View
    private lateinit var mainAppContainer: View
    private lateinit var tvLoginError: TextView
    private lateinit var etLoginEmail: EditText
    private lateinit var etLoginPassword: EditText
    private lateinit var tvToggleLoginPassword: TextView
    private lateinit var btnLoginSubmit: Button
    private lateinit var btnOpenPortalSignup: Button
    private var loginPasswordVisible = false

    // Header
    private lateinit var tvVersionSubtitle: TextView
    private lateinit var tvRoleBadge: TextView

    // Sections & Pro Bottom Nav
    private lateinit var sectionHome: View
    private lateinit var sectionLogs: View
    private lateinit var sectionSettings: View
    private lateinit var tabHome: LinearLayout
    private lateinit var tabLogs: LinearLayout
    private lateinit var tabSettings: LinearLayout
    private lateinit var ivTabHomeIcon: ImageView
    private lateinit var ivTabLogsIcon: ImageView
    private lateinit var ivTabSettingsIcon: ImageView
    private lateinit var tvTabHomeLabel: TextView
    private lateinit var tvTabLogsLabel: TextView
    private lateinit var tvTabSettingsLabel: TextView

    // Tab 1: Home
    private lateinit var cardApkUpdate: LinearLayout
    private lateinit var tvApkUpdateTitle: TextView
    private lateinit var tvApkUpdateNotes: TextView
    private lateinit var btnInstallApkUpdate: Button
    private lateinit var ivWaAvatar: ImageView
    private lateinit var tvWaPhone: TextView
    private lateinit var tvWaName: TextView
    private lateinit var tvStatusHeadline: TextView
    private lateinit var tvStatusDetail: TextView
    private lateinit var tvOtpCount: TextView
    private lateinit var tvHomeEventCount: TextView
    private lateinit var tvOnlineNodes: TextView
    private lateinit var btnToggleWorker: Button
    private lateinit var cardQrPairing: LinearLayout
    private lateinit var tabPairPhone: TextView
    private lateinit var tabPairQr: TextView
    private lateinit var panelPairPhone: LinearLayout
    private lateinit var panelPairQr: LinearLayout
    private lateinit var etPairPhone: EditText
    private lateinit var btnGetPairCode: Button
    private lateinit var tvPairError: TextView
    private lateinit var boxPairCodeResult: LinearLayout
    private lateinit var tvPairCodeValue: TextView
    private lateinit var btnCopyPairCode: Button
    private lateinit var ivQrCode: ImageView
    private lateinit var btnOpenPortalQr: Button
    private var lastRawPairCode: String = ""
    private lateinit var tvHomeHealthSummary: TextView
    private lateinit var btnHomeOpenLogs: Button
    private lateinit var btnHomeOpenSettings: Button

    // Tab 2: Activity Logs (Pro Filter + Search)
    private lateinit var tvLogsSubtitle: TextView
    private lateinit var btnRefreshActivityLogs: Button
    private lateinit var searchBarContainer: LinearLayout
    private lateinit var etSearchLogs: EditText
    private lateinit var tvClearSearch: TextView
    private lateinit var statusSegmentContainer: LinearLayout
    private lateinit var segStatusAll: TextView
    private lateinit var segStatusSuccess: TextView
    private lateinit var segStatusFailed: TextView
    private lateinit var chipAll: TextView
    private lateinit var chipOtp: TextView
    private lateinit var chipWhatsApp: TextView
    private lateinit var chipAuth: TextView
    private lateinit var chipApiKey: TextView
    private lateinit var chipSystem: TextView
    private lateinit var tvActivityLogsEmpty: TextView
    private lateinit var logsListContainer: LinearLayout
    private lateinit var systemConsoleCard: LinearLayout
    private lateinit var tvLogs: TextView
    private lateinit var tvClearLogs: TextView

    // Tab 3: Settings & Notifications
    private lateinit var swNotifyLogs: SwitchCompat
    private lateinit var swNotifyFailedOnly: SwitchCompat
    private lateinit var swNotifyUpdates: SwitchCompat
    private lateinit var tvReadinessScore: TextView
    private lateinit var btnBatteryFix: Button
    private lateinit var btnExactAlarmFix: Button
    private lateinit var btnNotifFix: Button
    private lateinit var btnCheckUpdates: Button
    private lateinit var btnOemAutoStart: Button
    private lateinit var swBackgroundServer: SwitchCompat
    private lateinit var tvOtaStatus: TextView
    private lateinit var swAutoStart: SwitchCompat
    private lateinit var tvAccountName: TextView
    private lateinit var tvAccountEmail: TextView
    private lateinit var tvAccountRoleBadge: TextView
    private lateinit var etDeviceName: EditText
    private lateinit var btnSaveConfig: Button
    private lateinit var btnSignOut: Button

    private val uiScope = CoroutineScope(Dispatchers.Main + Job())
    private var pollJob: Job? = null
    private var workerOnline = false
    private var pendingApkUrl: String? = null
    private var autoRevivedThisResume = false
    private var currentTab = 0 // 0=Home, 1=Activity Logs, 2=Settings
    private var selectedCategory = "ALL" // ALL | OTP | WHATSAPP | AUTH | API_KEY | SYSTEM
    private var selectedStatusFilter = "ALL" // ALL | SUCCESS | FAILED
    private var searchQuery = ""
    private var cachedLogs: List<JSONObject> = emptyList()
    private var lastAvatarDataUrl: String? = null
    private var lastQrDataUrl: String? = null
    private var lastLogsFetchMs = 0L
    private var bindingConfigUi = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        applySystemBarInsets()

        bindViews()
        loadConfigIntoUi()
        setupListeners()
        requestNotificationPermissionIfNeeded()
        updateBatteryButtonState()
        syncAuthGateUi()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
        setupBackToBackgroundHandler()

        val startTab = intent?.getIntExtra(WorkerForegroundService.EXTRA_OPEN_TAB, 0) ?: 0
        switchTab(startTab.coerceIn(0, 2))
        checkUpdatesInBackground(silent = true)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val openTab = intent.getIntExtra(WorkerForegroundService.EXTRA_OPEN_TAB, -1)
        if (openTab in 0..2) {
            switchTab(openTab)
            if (openTab == 0) {
                (sectionHome as? ScrollView)?.smoothScrollTo(0, 0)
                checkUpdatesInBackground(silent = true)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        autoRevivedThisResume = false
        syncAuthGateUi()
        updateBatteryButtonState()
        syncRecentsShield(WorkerConfig.load(this).shouldRun)
        if (WorkerConfig.load(this).isLoggedIn()) {
            verifySessionWithServer()
            startPollingStatus()
            refreshActivityLogs(force = true)
        }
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

    private fun applySystemBarInsets() {
        val root = findViewById<View>(R.id.rootContainer) ?: return
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    private fun syncRecentsShield(protect: Boolean) {
        // Manifest android:excludeFromRecents="true" permanently protects the app from OEM Recents Clear-All;
        // enforce it on appTasks as well for belt-and-suspenders safety.
        try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            am.appTasks.forEach { task ->
                task.setExcludeFromRecents(true)
            }
        } catch (_: Exception) {}
    }

    private fun setupBackToBackgroundHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (currentTab != 0) {
                    switchTab(0)
                    return
                }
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
        loginGateContainer = findViewById(R.id.loginGateContainer)
        mainAppContainer = findViewById(R.id.mainAppContainer)
        tvLoginError = findViewById(R.id.tvLoginError)
        etLoginEmail = findViewById(R.id.etLoginEmail)
        etLoginPassword = findViewById(R.id.etLoginPassword)
        tvToggleLoginPassword = findViewById(R.id.tvToggleLoginPassword)
        btnLoginSubmit = findViewById(R.id.btnLoginSubmit)
        btnOpenPortalSignup = findViewById(R.id.btnOpenPortalSignup)

        tvVersionSubtitle = findViewById(R.id.tvVersionSubtitle)
        tvRoleBadge = findViewById(R.id.tvRoleBadge)

        sectionHome = findViewById(R.id.sectionHome)
        sectionLogs = findViewById(R.id.sectionLogs)
        sectionSettings = findViewById(R.id.sectionSettings)
        tabHome = findViewById(R.id.tabHome)
        tabLogs = findViewById(R.id.tabLogs)
        tabSettings = findViewById(R.id.tabSettings)
        ivTabHomeIcon = findViewById(R.id.ivTabHomeIcon)
        ivTabLogsIcon = findViewById(R.id.ivTabLogsIcon)
        ivTabSettingsIcon = findViewById(R.id.ivTabSettingsIcon)
        tvTabHomeLabel = findViewById(R.id.tvTabHomeLabel)
        tvTabLogsLabel = findViewById(R.id.tvTabLogsLabel)
        tvTabSettingsLabel = findViewById(R.id.tvTabSettingsLabel)

        cardApkUpdate = findViewById(R.id.cardApkUpdate)
        tvApkUpdateTitle = findViewById(R.id.tvApkUpdateTitle)
        tvApkUpdateNotes = findViewById(R.id.tvApkUpdateNotes)
        btnInstallApkUpdate = findViewById(R.id.btnInstallApkUpdate)
        ivWaAvatar = findViewById(R.id.ivWaAvatar)
        tvWaPhone = findViewById(R.id.tvWaPhone)
        tvWaName = findViewById(R.id.tvWaName)
        tvStatusHeadline = findViewById(R.id.tvStatusHeadline)
        tvStatusDetail = findViewById(R.id.tvStatusDetail)
        tvOtpCount = findViewById(R.id.tvOtpCount)
        tvHomeEventCount = findViewById(R.id.tvHomeEventCount)
        tvOnlineNodes = findViewById(R.id.tvOnlineNodes)
        btnToggleWorker = findViewById(R.id.btnToggleWorker)
        cardQrPairing = findViewById(R.id.cardQrPairing)
        tabPairPhone = findViewById(R.id.tabPairPhone)
        tabPairQr = findViewById(R.id.tabPairQr)
        panelPairPhone = findViewById(R.id.panelPairPhone)
        panelPairQr = findViewById(R.id.panelPairQr)
        etPairPhone = findViewById(R.id.etPairPhone)
        btnGetPairCode = findViewById(R.id.btnGetPairCode)
        tvPairError = findViewById(R.id.tvPairError)
        boxPairCodeResult = findViewById(R.id.boxPairCodeResult)
        tvPairCodeValue = findViewById(R.id.tvPairCodeValue)
        btnCopyPairCode = findViewById(R.id.btnCopyPairCode)
        ivQrCode = findViewById(R.id.ivQrCode)
        btnOpenPortalQr = findViewById(R.id.btnOpenPortalQr)
        tvHomeHealthSummary = findViewById(R.id.tvHomeHealthSummary)
        btnHomeOpenLogs = findViewById(R.id.btnHomeOpenLogs)
        btnHomeOpenSettings = findViewById(R.id.btnHomeOpenSettings)

        tvLogsSubtitle = findViewById(R.id.tvLogsSubtitle)
        btnRefreshActivityLogs = findViewById(R.id.btnRefreshActivityLogs)
        searchBarContainer = findViewById(R.id.searchBarContainer)
        etSearchLogs = findViewById(R.id.etSearchLogs)
        tvClearSearch = findViewById(R.id.tvClearSearch)
        statusSegmentContainer = findViewById(R.id.statusSegmentContainer)
        segStatusAll = findViewById(R.id.segStatusAll)
        segStatusSuccess = findViewById(R.id.segStatusSuccess)
        segStatusFailed = findViewById(R.id.segStatusFailed)
        chipAll = findViewById(R.id.chipAll)
        chipOtp = findViewById(R.id.chipOtp)
        chipWhatsApp = findViewById(R.id.chipWhatsApp)
        chipAuth = findViewById(R.id.chipAuth)
        chipApiKey = findViewById(R.id.chipApiKey)
        chipSystem = findViewById(R.id.chipSystem)
        tvActivityLogsEmpty = findViewById(R.id.tvActivityLogsEmpty)
        logsListContainer = findViewById(R.id.logsListContainer)
        systemConsoleCard = findViewById(R.id.systemConsoleCard)
        tvLogs = findViewById(R.id.tvLogs)
        tvClearLogs = findViewById(R.id.tvClearLogs)

        swNotifyLogs = findViewById(R.id.swNotifyLogs)
        swNotifyFailedOnly = findViewById(R.id.swNotifyFailedOnly)
        swNotifyUpdates = findViewById(R.id.swNotifyUpdates)
        tvReadinessScore = findViewById(R.id.tvReadinessScore)
        btnBatteryFix = findViewById(R.id.btnBatteryFix)
        btnExactAlarmFix = findViewById(R.id.btnExactAlarmFix)
        btnNotifFix = findViewById(R.id.btnNotifFix)
        btnCheckUpdates = findViewById(R.id.btnCheckUpdates)
        btnOemAutoStart = findViewById(R.id.btnOemAutoStart)
        swBackgroundServer = findViewById(R.id.swBackgroundServer)
        tvOtaStatus = findViewById(R.id.tvOtaStatus)
        swAutoStart = findViewById(R.id.swAutoStart)
        tvAccountName = findViewById(R.id.tvAccountName)
        tvAccountEmail = findViewById(R.id.tvAccountEmail)
        tvAccountRoleBadge = findViewById(R.id.tvAccountRoleBadge)
        etDeviceName = findViewById(R.id.etDeviceName)
        btnSaveConfig = findViewById(R.id.btnSaveConfig)
        btnSignOut = findViewById(R.id.btnSignOut)
    }

    private fun syncAuthGateUi() {
        val cfg = WorkerConfig.load(this)
        val loggedIn = cfg.isLoggedIn()
        loginGateContainer.visibility = if (loggedIn) View.GONE else View.VISIBLE
        mainAppContainer.visibility = if (loggedIn) View.VISIBLE else View.GONE

        if (loggedIn) {
            tvAccountName.text = cfg.userName.ifBlank { "Portal User" }
            tvAccountEmail.text = cfg.userEmail
            val isAdmin = cfg.userRole.equals("admin", ignoreCase = true)
            tvAccountRoleBadge.text = if (isAdmin) "ADMIN" else "USER"
            if (isAdmin) {
                tvAccountRoleBadge.setBackgroundResource(R.drawable.bg_badge_active)
                tvAccountRoleBadge.setTextColor(Color.parseColor("#6EE7B7"))
            } else {
                tvAccountRoleBadge.setBackgroundResource(R.drawable.bg_badge_standby)
                tvAccountRoleBadge.setTextColor(Color.parseColor("#7DD3FC"))
            }
        }
    }

    private fun performPortalLogin() {
        val identifier = etLoginEmail.text.toString().trim()
        val password = etLoginPassword.text.toString()
        if (identifier.isBlank() || password.isBlank()) {
            tvLoginError.text = "Please enter your email or phone number and password."
            tvLoginError.visibility = View.VISIBLE
            return
        }

        tvLoginError.visibility = View.GONE
        btnLoginSubmit.isEnabled = false
        btnLoginSubmit.text = "Signing in..."

        uiScope.launch {
            val result = withContext(Dispatchers.IO) {
                callPortalLoginApi(identifier, password)
            }
            btnLoginSubmit.isEnabled = true
            btnLoginSubmit.text = "Sign In"

            val ok = result.optBoolean("ok", false)
            val token = result.optString("token", "")
            val userObj = result.optJSONObject("user")
            if (ok && token.isNotBlank() && userObj != null) {
                WorkerConfig.saveLoginSession(
                    context = applicationContext,
                    token = token,
                    userId = userObj.optString("id", ""),
                    userName = userObj.optString("name", ""),
                    userEmail = userObj.optString("email", identifier),
                    userRole = userObj.optString("role", "user")
                )
                etLoginPassword.setText("")
                loadConfigIntoUi()
                syncAuthGateUi()
                switchTab(0)
                startPollingStatus()
                Toast.makeText(this@MainActivity, "Signed in as ${userObj.optString("name", identifier)}!", Toast.LENGTH_SHORT).show()
            } else {
                tvLoginError.text = result.optString("error", "Sign in failed. Check your email/phone & password.")
                tvLoginError.visibility = View.VISIBLE
            }
        }
    }

    private fun callPortalLoginApi(identifier: String, password: String): JSONObject {
        var conn: HttpURLConnection? = null
        return try {
            val cfg = WorkerConfig.load(applicationContext)
            val base = cfg.updateServerUrl.trimEnd('/')
            conn = (URL("$base/api/mobile/login").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12000
                readTimeout = 15000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
            val payload = JSONObject().apply {
                put("identifier", identifier)
                put("email", identifier)
                put("password", password)
                put("deviceName", cfg.deviceName)
            }
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (body.isNotBlank()) JSONObject(body) else JSONObject().put("error", "HTTP ${conn.responseCode}")
        } catch (e: Exception) {
            JSONObject().put("error", "Network error: ${e.message ?: "Unable to reach server"}")
        } finally {
            conn?.disconnect()
        }
    }

    private fun verifySessionWithServer() {
        val cfg = WorkerConfig.load(this)
        if (!cfg.isLoggedIn()) return
        uiScope.launch {
            val statusAndUser = withContext(Dispatchers.IO) {
                var conn: HttpURLConnection? = null
                try {
                    val base = cfg.updateServerUrl.trimEnd('/')
                    conn = (URL("$base/api/mobile/me").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 8000
                        readTimeout = 8000
                        setRequestProperty("Authorization", "Bearer ${cfg.mobileToken}")
                    }
                    val code = conn.responseCode
                    if (code == 401) return@withContext 401 to null
                    if (code == 200) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        return@withContext 200 to JSONObject(body).optJSONObject("user")
                    }
                    code to null
                } catch (_: Exception) {
                    0 to null
                } finally {
                    conn?.disconnect()
                }
            }
            if (statusAndUser.first == 401) {
                performSignOut("Session expired or account removed. Please sign in again.")
            } else if (statusAndUser.first == 200 && statusAndUser.second != null) {
                val u = statusAndUser.second!!
                val fresh = WorkerConfig.load(this@MainActivity)
                if (fresh.isLoggedIn()) {
                    WorkerConfig.save(
                        this@MainActivity,
                        fresh.copy(
                            userName = u.optString("name", fresh.userName),
                            userEmail = u.optString("email", fresh.userEmail),
                            userRole = u.optString("role", fresh.userRole)
                        )
                    )
                    syncAuthGateUi()
                }
            }
        }
    }

    private fun performSignOut(notice: String? = null) {
        pollJob?.cancel()
        syncRecentsShield(false)
        WorkerForegroundService.cancelAllWatchdogs(applicationContext)
        val stopIntent = Intent(this, WorkerForegroundService::class.java).apply {
            action = WorkerForegroundService.ACTION_STOP
        }
        try {
            startService(stopIntent)
        } catch (_: Exception) {}
        WorkerConfig.clearLoginSession(applicationContext)
        workerOnline = false
        cachedLogs = emptyList()
        lastAvatarDataUrl = null
        lastQrDataUrl = null
        ivWaAvatar.setImageResource(R.drawable.ic_stat_worker)
        cardQrPairing.visibility = View.GONE
        syncAuthGateUi()
        if (!notice.isNullOrBlank()) {
            tvLoginError.text = notice
            tvLoginError.visibility = View.VISIBLE
        } else {
            tvLoginError.visibility = View.GONE
            Toast.makeText(this, "Signed out cleanly.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun switchTab(index: Int) {
        currentTab = index
        sectionHome.visibility = if (index == 0) View.VISIBLE else View.GONE
        sectionLogs.visibility = if (index == 1) View.VISIBLE else View.GONE
        sectionSettings.visibility = if (index == 2) View.VISIBLE else View.GONE

        val activeColor = Color.parseColor("#6EE7B7")
        val idleColor = Color.parseColor("#94A3B8")

        val tabs = listOf(
            Triple(tabHome, ivTabHomeIcon, tvTabHomeLabel),
            Triple(tabLogs, ivTabLogsIcon, tvTabLogsLabel),
            Triple(tabSettings, ivTabSettingsIcon, tvTabSettingsLabel)
        )
        tabs.forEachIndexed { idx, (container, icon, label) ->
            if (idx == index) {
                container.setBackgroundResource(R.drawable.bg_tab_active)
                icon.setColorFilter(activeColor)
                label.setTextColor(activeColor)
            } else {
                container.setBackgroundColor(Color.TRANSPARENT)
                icon.setColorFilter(idleColor)
                label.setTextColor(idleColor)
            }
        }

        if (index == 1 && selectedCategory != "SYSTEM") {
            refreshActivityLogs(force = true)
        }
    }

    private fun selectCategory(category: String) {
        selectedCategory = category
        val chips = listOf(
            "ALL" to chipAll,
            "OTP" to chipOtp,
            "WHATSAPP" to chipWhatsApp,
            "AUTH" to chipAuth,
            "API_KEY" to chipApiKey,
            "SYSTEM" to chipSystem
        )
        for ((key, view) in chips) {
            if (key == category) {
                view.setBackgroundResource(R.drawable.bg_chip_active)
                view.setTextColor(Color.parseColor("#ECFDF5"))
            } else {
                view.setBackgroundResource(R.drawable.bg_chip_idle)
                view.setTextColor(Color.parseColor("#CBD5E1"))
            }
        }

        val isSystem = category == "SYSTEM"
        searchBarContainer.visibility = if (isSystem) View.GONE else View.VISIBLE
        statusSegmentContainer.visibility = if (isSystem) View.GONE else View.VISIBLE
        systemConsoleCard.visibility = if (isSystem) View.VISIBLE else View.GONE
        logsListContainer.visibility = if (isSystem) View.GONE else View.VISIBLE
        if (isSystem) {
            tvActivityLogsEmpty.visibility = View.GONE
            tvLogsSubtitle.text = "Live embedded Node.js & OTA console output"
        } else {
            renderFilteredLogs()
        }
    }

    private fun selectStatusFilter(status: String) {
        selectedStatusFilter = status
        segStatusAll.setBackgroundColor(Color.TRANSPARENT)
        segStatusSuccess.setBackgroundColor(Color.TRANSPARENT)
        segStatusFailed.setBackgroundColor(Color.TRANSPARENT)
        segStatusAll.setTextColor(Color.parseColor("#94A3B8"))
        segStatusSuccess.setTextColor(Color.parseColor("#94A3B8"))
        segStatusFailed.setTextColor(Color.parseColor("#94A3B8"))

        when (status) {
            "SUCCESS" -> {
                segStatusSuccess.setBackgroundResource(R.drawable.bg_segment_active)
                segStatusSuccess.setTextColor(Color.parseColor("#ECFDF5"))
            }
            "FAILED" -> {
                segStatusFailed.setBackgroundResource(R.drawable.bg_segment_danger)
                segStatusFailed.setTextColor(Color.parseColor("#FFE4E6"))
            }
            else -> {
                segStatusAll.setBackgroundResource(R.drawable.bg_segment_active)
                segStatusAll.setTextColor(Color.parseColor("#ECFDF5"))
            }
        }
        renderFilteredLogs()
    }

    private fun loadConfigIntoUi() {
        bindingConfigUi = true
        val cfg = WorkerConfig.load(this)
        tvVersionSubtitle.text = "v${BuildConfig.VERSION_NAME} • Worker: ${cfg.workerVersion}"
        etDeviceName.setText(cfg.deviceName)
        swAutoStart.isChecked = cfg.autoStart
        swBackgroundServer.isChecked = cfg.shouldRun
        swNotifyLogs.isChecked = cfg.notifyActivityLogs
        swNotifyFailedOnly.isChecked = cfg.notifyFailedOnly
        swNotifyFailedOnly.isEnabled = cfg.notifyActivityLogs
        swNotifyUpdates.isChecked = cfg.notifyAppUpdates

        if (cfg.lastPhone.isNotBlank()) tvWaPhone.text = "+${cfg.lastPhone}"
        tvOtpCount.text = cfg.lastOtpCount.toString()
        tvOnlineNodes.text = cfg.lastOnlineNodes.toString()
        bindingConfigUi = false
    }

    private fun saveConfigFromUi(): WorkerConfigData {
        val base = WorkerConfig.load(this)
        val updated = base.copy(
            deviceName = etDeviceName.text.toString().trim().ifEmpty { base.deviceName },
            autoStart = swAutoStart.isChecked,
            hideFromRecents = true,
            notifyActivityLogs = swNotifyLogs.isChecked,
            notifyFailedOnly = swNotifyFailedOnly.isChecked,
            notifyAppUpdates = swNotifyUpdates.isChecked
        )
        WorkerConfig.save(this, updated)
        swNotifyFailedOnly.isEnabled = updated.notifyActivityLogs
        syncRecentsShield(updated.shouldRun)
        updateBatteryButtonState()
        return updated
    }

    private fun setupListeners() {
        btnLoginSubmit.setOnClickListener { performPortalLogin() }
        tvToggleLoginPassword.setOnClickListener {
            loginPasswordVisible = !loginPasswordVisible
            val sel = etLoginPassword.selectionEnd.coerceAtLeast(0)
            etLoginPassword.inputType = if (loginPasswordVisible) {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
            } else {
                InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
            etLoginPassword.setSelection(sel.coerceAtMost(etLoginPassword.text?.length ?: 0))
            tvToggleLoginPassword.text = if (loginPasswordVisible) "Hide" else "Show"
        }
        val openPortal = {
            try {
                val url = WorkerConfig.load(this).updateServerUrl.ifBlank { WorkerConfig.DEFAULT_CLOUD_URL }
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {}
        }
        btnOpenPortalSignup.setOnClickListener { openPortal() }
        btnOpenPortalQr.setOnClickListener { openPortal() }
        btnSignOut.setOnClickListener { performSignOut() }

        tabPairPhone.setOnClickListener { setPairTabMode(phoneMode = true) }
        tabPairQr.setOnClickListener { setPairTabMode(phoneMode = false) }
        btnGetPairCode.setOnClickListener { requestLocalPairingCode() }
        btnCopyPairCode.setOnClickListener {
            if (lastRawPairCode.isNotBlank()) {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("WhatsApp Pairing Code", lastRawPairCode))
                Toast.makeText(this, "Copied $lastRawPairCode — paste in WhatsApp!", Toast.LENGTH_LONG).show()
            }
        }

        tabHome.setOnClickListener { switchTab(0) }
        tabLogs.setOnClickListener { switchTab(1) }
        tabSettings.setOnClickListener { switchTab(2) }
        btnHomeOpenLogs.setOnClickListener { switchTab(1) }
        btnHomeOpenSettings.setOnClickListener { switchTab(2) }

        chipAll.setOnClickListener { selectCategory("ALL") }
        chipOtp.setOnClickListener { selectCategory("OTP") }
        chipWhatsApp.setOnClickListener { selectCategory("WHATSAPP") }
        chipAuth.setOnClickListener { selectCategory("AUTH") }
        chipApiKey.setOnClickListener { selectCategory("API_KEY") }
        chipSystem.setOnClickListener { selectCategory("SYSTEM") }

        segStatusAll.setOnClickListener { selectStatusFilter("ALL") }
        segStatusSuccess.setOnClickListener { selectStatusFilter("SUCCESS") }
        segStatusFailed.setOnClickListener { selectStatusFilter("FAILED") }

        etSearchLogs.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchQuery = s?.toString()?.trim().orEmpty()
                tvClearSearch.visibility = if (searchQuery.isNotEmpty()) View.VISIBLE else View.GONE
                if (selectedCategory != "SYSTEM") renderFilteredLogs()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        tvClearSearch.setOnClickListener {
            etSearchLogs.setText("")
        }

        btnRefreshActivityLogs.setOnClickListener {
            if (selectedCategory == "SYSTEM") {
                tvLogs.text = readLogTail()
            } else {
                refreshActivityLogs(force = true)
            }
        }

        btnSaveConfig.setOnClickListener {
            saveConfigFromUi()
            Toast.makeText(this, "Device name saved!", Toast.LENGTH_SHORT).show()
        }

        val prefListener = { _: Any, _: Boolean ->
            if (!bindingConfigUi) {
                saveConfigFromUi()
            }
        }
        swAutoStart.setOnCheckedChangeListener(prefListener)
        swNotifyLogs.setOnCheckedChangeListener(prefListener)
        swNotifyFailedOnly.setOnCheckedChangeListener(prefListener)
        swNotifyUpdates.setOnCheckedChangeListener(prefListener)

        swBackgroundServer.setOnCheckedChangeListener { _, isChecked ->
            if (bindingConfigUi) return@setOnCheckedChangeListener
            setBackgroundServerRunning(isChecked)
        }

        btnToggleWorker.setOnClickListener {
            val cfg = WorkerConfig.load(this)
            val currentlyOn = workerOnline || cfg.shouldRun
            setBackgroundServerRunning(!currentlyOn)
        }

        btnBatteryFix.setOnClickListener { requestIgnoreBatteryOptimizations() }
        btnExactAlarmFix.setOnClickListener { requestExactAlarmPermission() }
        btnNotifFix.setOnClickListener { openNotificationSettings() }
        btnCheckUpdates.setOnClickListener { checkUpdatesInBackground(silent = false) }
        btnOemAutoStart.setOnClickListener { openOemAutoStartSettings() }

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

    private fun setBackgroundServerRunning(enable: Boolean) {
        if (!enable) {
            WorkerConfig.recordServerStop(this)
            bindingConfigUi = true
            swBackgroundServer.isChecked = false
            bindingConfigUi = false
            val stopIntent = Intent(this, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_STOP
            }
            try {
                startService(stopIntent)
            } catch (_: Exception) {}
            Toast.makeText(this, "24/7 Background Server stopped.", Toast.LENGTH_SHORT).show()
        } else {
            val saved = saveConfigFromUi()
            if (!saved.isLoggedIn()) {
                bindingConfigUi = true
                swBackgroundServer.isChecked = false
                bindingConfigUi = false
                syncAuthGateUi()
                return
            }
            WorkerConfig.recordServerStart(this)
            bindingConfigUi = true
            swBackgroundServer.isChecked = true
            bindingConfigUi = false
            val startIntent = Intent(this, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_START
            }
            ContextCompat.startForegroundService(this, startIntent)
            Toast.makeText(this, "24/7 Background Server ON — safe to close app!", Toast.LENGTH_SHORT).show()
        }
        updateBatteryButtonState()
    }

    private fun refreshActivityLogs(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - lastLogsFetchMs < 8000L) return
        lastLogsFetchMs = now

        if (currentTab == 1) {
            btnRefreshActivityLogs.isEnabled = false
            btnRefreshActivityLogs.text = "..."
        }

        uiScope.launch {
            val logsArray = withContext(Dispatchers.IO) {
                fetchLocalActivityLogs()
            }
            btnRefreshActivityLogs.isEnabled = true
            btnRefreshActivityLogs.text = "Refresh"

            if (logsArray == null) {
                cachedLogs = emptyList()
                tvHomeEventCount.text = "—"
                if (selectedCategory != "SYSTEM") {
                    logsListContainer.removeAllViews()
                    tvLogsSubtitle.text = "Start worker to view live Activity Logs"
                    tvActivityLogsEmpty.text = "Worker is offline. Start the 24/7 worker on Home tab to load live Activity Logs."
                    tvActivityLogsEmpty.visibility = View.VISIBLE
                }
                return@launch
            }

            val list = mutableListOf<JSONObject>()
            for (i in 0 until logsArray.length()) {
                logsArray.optJSONObject(i)?.let { list.add(it) }
            }
            cachedLogs = list
            tvHomeEventCount.text = list.size.toString()

            // Update category pill labels with live counts
            val otpCnt = list.count { it.optString("category") == "OTP" }
            val waCnt = list.count { it.optString("category") == "WHATSAPP" }
            val authCnt = list.count { it.optString("category") == "AUTH" }
            val keyCnt = list.count { it.optString("category") == "API_KEY" }
            chipAll.text = "All (${list.size})"
            chipOtp.text = "OTP ($otpCnt)"
            chipWhatsApp.text = "WhatsApp ($waCnt)"
            chipAuth.text = "Auth ($authCnt)"
            chipApiKey.text = "API Key ($keyCnt)"

            if (selectedCategory != "SYSTEM") {
                renderFilteredLogs()
            }
        }
    }

    private fun renderFilteredLogs() {
        val q = searchQuery.lowercase(Locale.ROOT)
        val filtered = cachedLogs.filter { item ->
            val catOk = selectedCategory == "ALL" || item.optString("category") == selectedCategory
            val statusOk = selectedStatusFilter == "ALL" || item.optString("status") == selectedStatusFilter
            val queryOk = if (q.isEmpty()) true else {
                item.optString("action").lowercase(Locale.ROOT).contains(q) ||
                    item.optString("target").lowercase(Locale.ROOT).contains(q) ||
                    item.optString("actor").lowercase(Locale.ROOT).contains(q) ||
                    item.optString("code").lowercase(Locale.ROOT).contains(q) ||
                    item.optString("detail").lowercase(Locale.ROOT).contains(q)
            }
            catOk && statusOk && queryOk
        }

        val okCount = filtered.count { it.optString("status") == "SUCCESS" }
        val failCount = filtered.size - okCount
        tvLogsSubtitle.text = "Showing ${filtered.size} • ✓ $okCount Success • ✕ $failCount Failed"

        logsListContainer.removeAllViews()
        if (filtered.isEmpty()) {
            tvActivityLogsEmpty.text = if (cachedLogs.isEmpty()) {
                "No activity logs recorded yet."
            } else {
                "No logs match your current search / filter."
            }
            tvActivityLogsEmpty.visibility = View.VISIBLE
            return
        }

        tvActivityLogsEmpty.visibility = View.GONE
        val inflater = LayoutInflater.from(this)

        for (item in filtered) {
            val card = inflater.inflate(R.layout.item_activity_log, logsListContainer, false)
            val viewAccent = card.findViewById<View>(R.id.viewLogAccent)
            val tvCategory = card.findViewById<TextView>(R.id.tvLogCategory)
            val tvStatus = card.findViewById<TextView>(R.id.tvLogStatus)
            val tvTime = card.findViewById<TextView>(R.id.tvLogTime)
            val tvTitle = card.findViewById<TextView>(R.id.tvLogTitle)
            val tvActor = card.findViewById<TextView>(R.id.tvLogActor)
            val tvDetail = card.findViewById<TextView>(R.id.tvLogDetail)

            val category = item.optString("category", "OTP")
            val status = item.optString("status", "SUCCESS")
            val action = item.optString("action", "EVENT")
            val target = item.optString("target", "")
            val actor = item.optString("actor", "")
            val code = item.optString("code", "")
            val detail = item.optString("detail", "")
            val createdAt = item.optString("createdAt", "")

            tvCategory.text = category
            tvCategory.setTextColor(
                when (category) {
                    "OTP" -> Color.parseColor("#38BDF8")
                    "WHATSAPP" -> Color.parseColor("#34D399")
                    "AUTH" -> Color.parseColor("#C084FC")
                    "API_KEY" -> Color.parseColor("#FBBF24")
                    else -> Color.parseColor("#CBD5E1")
                }
            )

            tvStatus.text = status
            if (status == "SUCCESS") {
                viewAccent.setBackgroundColor(Color.parseColor("#10B981"))
                tvStatus.setBackgroundResource(R.drawable.bg_badge_active)
                tvStatus.setTextColor(Color.parseColor("#6EE7B7"))
            } else {
                viewAccent.setBackgroundColor(Color.parseColor("#E11D48"))
                tvStatus.setBackgroundResource(R.drawable.bg_status_failed)
                tvStatus.setTextColor(Color.parseColor("#FDA4AF"))
            }

            tvTime.text = formatIsoTime(createdAt)
            tvTitle.text = if (target.isNotBlank()) "$action • $target" else action
            tvActor.text = listOf(actor, code).filter { it.isNotBlank() }.joinToString(" • ")

            if (detail.isNotBlank()) {
                tvDetail.text = detail
                tvDetail.visibility = View.VISIBLE
            } else {
                tvDetail.visibility = View.GONE
            }

            logsListContainer.addView(card)
        }
    }

    private fun fetchLocalActivityLogs(): JSONArray? {
        return try {
            val urlStr = "http://127.0.0.1:4000/activity-logs?category=ALL&limit=80"
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                connectTimeout = 2500
                readTimeout = 4000
            }
            if (conn.responseCode == 200) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                conn.disconnect()
                val json = JSONObject(body)
                if (json.optBoolean("ok", false)) json.optJSONArray("logs") ?: JSONArray() else null
            } else {
                conn.disconnect()
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun formatIsoTime(iso: String): String {
        if (iso.isBlank()) return ""
        return try {
            val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }
            val date: Date = parser.parse(iso) ?: return iso.take(16)
            val formatter = SimpleDateFormat("MMM d, h:mm a", Locale.getDefault())
            formatter.format(date)
        } catch (_: Exception) {
            iso.replace("T", " ").take(16)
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
                if (!silent) {
                    switchTab(0)
                    sectionHome.post {
                        (sectionHome as? ScrollView)?.smoothScrollTo(0, 0)
                    }
                }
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
            Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")),
            Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.transsion.phonemaster.autostart.AutoStartActivity")),
            Intent().setComponent(ComponentName("com.transsion.phoenix", "com.transsion.phoenix.autostart.AutoStartActivity")),
            Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
            Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
            Intent().setComponent(ComponentName("com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity")),
            Intent().setComponent(ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")),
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

    private fun requestExactAlarmPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            if (!am.canScheduleExactAlarms()) {
                try {
                    val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                        data = Uri.parse("package:$packageName")
                    }
                    startActivity(intent)
                    Toast.makeText(this, "Enable 'Allow setting alarms and reminders' for 60s Doze Watchdog!", Toast.LENGTH_LONG).show()
                    return
                } catch (_: Exception) {}
            } else {
                Toast.makeText(this, "Exact 60s Watchdog Alarms are already enabled ✓", Toast.LENGTH_SHORT).show()
                return
            }
        }
        Toast.makeText(this, "Exact Alarms are enabled on this Android version ✓", Toast.LENGTH_SHORT).show()
    }

    private fun openNotificationSettings() {
        val enabled = NotificationManagerCompat.from(this).areNotificationsEnabled()
        if (enabled) {
            Toast.makeText(this, "Server & Activity notifications are already ON ✓", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            }
            startActivity(intent)
        } catch (_: Exception) {
            requestNotificationPermissionIfNeeded()
        }
    }

    private fun updateBatteryButtonState() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryOk = pm.isIgnoringBatteryOptimizations(packageName)
        val exactAlarmOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.ALARM_SERVICE) as AlarmManager).canScheduleExactAlarms()
        } else {
            true
        }
        val notifOk = NotificationManagerCompat.from(this).areNotificationsEnabled()
        val cfg = WorkerConfig.load(this)

        // Update Settings 4-Step Checklist Buttons
        if (batteryOk) {
            btnBatteryFix.text = "1. Battery: ON ✓"
            btnBatteryFix.setTextColor(Color.parseColor("#34D399"))
        } else {
            btnBatteryFix.text = "1. Battery: Fix !"
            btnBatteryFix.setTextColor(Color.parseColor("#FBBF24"))
        }

        if (exactAlarmOk) {
            btnExactAlarmFix.text = "2. Alarms: ON ✓"
            btnExactAlarmFix.setTextColor(Color.parseColor("#34D399"))
        } else {
            btnExactAlarmFix.text = "2. Alarms: Fix !"
            btnExactAlarmFix.setTextColor(Color.parseColor("#FBBF24"))
        }

        if (notifOk) {
            btnNotifFix.text = "3. Alerts: ON ✓"
            btnNotifFix.setTextColor(Color.parseColor("#34D399"))
        } else {
            btnNotifFix.text = "3. Alerts: Fix !"
            btnNotifFix.setTextColor(Color.parseColor("#FBBF24"))
        }

        val readyCount = (if (batteryOk) 1 else 0) + (if (exactAlarmOk) 1 else 0) + (if (notifOk) 1 else 0)
        tvReadinessScore.text = if (readyCount == 3) "3/3 Core Ready ✓" else "$readyCount/3 Core Ready"
        if (readyCount == 3) {
            tvReadinessScore.setBackgroundResource(R.drawable.bg_badge_active)
            tvReadinessScore.setTextColor(Color.parseColor("#6EE7B7"))
        } else {
            tvReadinessScore.setBackgroundResource(R.drawable.bg_badge_standby)
            tvReadinessScore.setTextColor(Color.parseColor("#FDE68A"))
        }

        val totalUptimeStr = if (cfg.shouldRun && cfg.serverStartedAt > 0L) {
            val sec = ((System.currentTimeMillis() - cfg.serverStartedAt) / 1000L).coerceAtLeast(0L).toInt()
            formatUptime(sec)
        } else {
            "—"
        }
        val revivalLine = if (cfg.revivalCount > 0) {
            "Auto-Revivals: ${cfg.revivalCount} (Last: ${cfg.lastRevivedReason.ifBlank { "Watchdog" }})"
        } else {
            "Triple Watchdog: 60s Alarm + WorkManager + JobScheduler"
        }
        val coreLine = "Server Readiness: $readyCount/3" +
            (if (!exactAlarmOk) " • Tap Settings to allow Exact Alarms!" else " • All Core Shields ON ✓")
        val shieldLine = if (cfg.shouldRun) {
            "Server Uptime: $totalUptimeStr • Clear-All Shield: PERMANENT ✓"
        } else {
            "Clear-All Shield: PERMANENT ✓ • Turn ON 24/7 Server to start"
        }
        tvHomeHealthSummary.text = "• $coreLine\n• $shieldLine\n• $revivalLine"
        bindingConfigUi = true
        swBackgroundServer.isChecked = cfg.shouldRun
        bindingConfigUi = false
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
                if (statusJson != null) {
                    refreshActivityLogs(force = false)
                }
                delay(2500)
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
            if (lines.isEmpty()) "No logs yet." else lines.takeLast(35).joinToString("\n")
        } catch (_: Exception) {
            "Unable to read logs."
        }
    }

    private fun updateWaAvatar(avatarDataUrl: String?) {
        if (avatarDataUrl.isNullOrBlank()) {
            if (lastAvatarDataUrl != null) {
                lastAvatarDataUrl = null
                ivWaAvatar.setImageResource(R.drawable.ic_stat_worker)
            }
            return
        }
        if (avatarDataUrl == lastAvatarDataUrl) return
        lastAvatarDataUrl = avatarDataUrl

        uiScope.launch {
            val circular = withContext(Dispatchers.Default) {
                decodeCircularDataUrl(avatarDataUrl)
            }
            if (circular != null) {
                ivWaAvatar.setImageBitmap(circular)
            }
        }
    }

    private fun decodeCircularDataUrl(dataUrl: String): Bitmap? {
        return try {
            val comma = dataUrl.indexOf(',')
            val b64 = if (comma >= 0) dataUrl.substring(comma + 1) else dataUrl
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            val src = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            val size = minOf(src.width, src.height)
            val xOff = (src.width - size) / 2
            val yOff = (src.height - size) / 2
            val squared = Bitmap.createBitmap(src, xOff, yOff, size, size)
            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(out)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val r = size / 2f
            canvas.drawCircle(r, r, r, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(squared, 0f, 0f, paint)
            out
        } catch (_: Exception) {
            null
        }
    }

    private fun renderState(json: JSONObject?, logsTail: String, cfg: WorkerConfigData) {
        tvLogs.text = logsTail
        tvVersionSubtitle.text = "v${BuildConfig.VERSION_NAME} • Worker: ${cfg.workerVersion}"
        updateBatteryButtonState()

        if (json == null) {
            workerOnline = false
            cardQrPairing.visibility = View.GONE

            if (cfg.shouldRun && cfg.isLoggedIn()) {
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
                tvStatusDetail.text = "Booting embedded Node.js runtime & connecting to Supabase..."
                tvWaPhone.text = if (cfg.lastPhone.isNotBlank()) "+${cfg.lastPhone}" else "Connecting..."
                tvWaName.text = "Reconnecting WhatsApp session"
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
            tvStatusDetail.text = "Tap Start 24/7 Worker below. Once started, it stays live even if you close this app."
            tvWaPhone.text = if (cfg.lastPhone.isNotBlank()) "+${cfg.lastPhone}" else "Not Connected"
            tvWaName.text = "WhatsApp Device"
            tvOtpCount.text = cfg.lastOtpCount.toString()
            tvOnlineNodes.text = "0"
            btnToggleWorker.text = "Start 24/7 Worker"
            btnToggleWorker.setBackgroundColor(Color.parseColor("#10B981"))
            btnToggleWorker.setTextColor(Color.parseColor("#022C22"))
            return
        }

        if (json.optBoolean("authRevoked", false)) {
            performSignOut("Your session expired or was revoked. Please sign in again.")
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
        var waName = "WhatsApp Device"
        var waAvatar: String? = null
        var waQrDataUrl: String? = null
        val sessions = json.optJSONArray("sessions")
        if (sessions != null && sessions.length() > 0) {
            for (i in 0 until sessions.length()) {
                val s = sessions.optJSONObject(i) ?: continue
                if (s.optBoolean("connected", false)) {
                    val p = s.optString("phone", "")
                    val n = if (s.isNull("name")) "" else s.optString("name", "")
                    val av = if (s.isNull("avatarDataUrl")) "" else s.optString("avatarDataUrl", "")
                    waLabel = if (p.isNotBlank()) "+$p" else "Connected"
                    if (n.isNotBlank()) waName = n
                    if (av.isNotBlank()) waAvatar = av
                    waQrDataUrl = null
                    break
                } else if (s.optString("status") == "WAITING_QR") {
                    val qr = if (s.isNull("qrDataUrl")) "" else s.optString("qrDataUrl", "")
                    if (qr.isNotBlank()) waQrDataUrl = qr
                    waLabel = "Scan QR to Pair"
                    waName = "Open WhatsApp → Linked Devices"
                }
            }
        } else if (role == "STANDBY") {
            waLabel = "Hot Standby"
            waName = "Watching active leader"
        }

        updateWaAvatar(waAvatar)
        updateQrPairingCard(waQrDataUrl)

        when (role) {
            "ACTIVE" -> {
                tvRoleBadge.text = "ACTIVE LEADER"
                tvRoleBadge.setBackgroundResource(R.drawable.bg_badge_active)
                tvRoleBadge.setTextColor(Color.parseColor("#6EE7B7"))
                tvStatusHeadline.text = "Delivering Live OTPs (${formatUptime(uptimeSec)})"
                val standby = (onlineCount - 1).coerceAtLeast(0)
                tvStatusDetail.text = if (standby > 0) {
                    "Active Leader • $standby standby phone(s) ready • 24/7 KeepAlive active."
                } else {
                    "Active Leader • Safe to minimize or clear Recents — runs 24/7."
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
        tvWaName.text = waName
        tvOtpCount.text = otpSent.toString()
        tvOnlineNodes.text = onlineCount.toString()

        btnToggleWorker.text = "Stop Worker"
        btnToggleWorker.setBackgroundColor(Color.parseColor("#E11D48"))
        btnToggleWorker.setTextColor(Color.parseColor("#FFFFFF"))
    }

    private fun setPairTabMode(phoneMode: Boolean) {
        panelPairPhone.visibility = if (phoneMode) View.VISIBLE else View.GONE
        panelPairQr.visibility = if (phoneMode) View.GONE else View.VISIBLE
        if (phoneMode) {
            tabPairPhone.setBackgroundResource(R.drawable.bg_chip_active)
            tabPairPhone.setTextColor(Color.parseColor("#022C22"))
            tabPairQr.setBackgroundResource(R.drawable.bg_chip_idle)
            tabPairQr.setTextColor(Color.parseColor("#CBD5E1"))
        } else {
            tabPairQr.setBackgroundResource(R.drawable.bg_chip_active)
            tabPairQr.setTextColor(Color.parseColor("#022C22"))
            tabPairPhone.setBackgroundResource(R.drawable.bg_chip_idle)
            tabPairPhone.setTextColor(Color.parseColor("#CBD5E1"))
        }
    }

    private fun requestLocalPairingCode() {
        val phone = etPairPhone.text?.toString()?.trim().orEmpty()
        if (phone.length < 10) {
            tvPairError.text = "Enter your WhatsApp number (e.g. +923001234567 or 03001234567)."
            tvPairError.visibility = View.VISIBLE
            return
        }
        tvPairError.visibility = View.GONE
        btnGetPairCode.isEnabled = false
        btnGetPairCode.text = "Generating code..."

        uiScope.launch {
            val result = withContext(Dispatchers.IO) {
                var conn: HttpURLConnection? = null
                try {
                    val payload = JSONObject().apply { put("phone", phone) }
                    conn = (URL("http://127.0.0.1:4000/pair-code").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        connectTimeout = 5000
                        readTimeout = 25000
                    }
                    conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    val json = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                    Triple(code in 200..299 && json.optBoolean("ok", false), json, body)
                } catch (e: Exception) {
                    Triple(false, JSONObject().put("error", e.message ?: "Worker not ready."), "")
                } finally {
                    conn?.disconnect()
                }
            }

            btnGetPairCode.isEnabled = true
            btnGetPairCode.text = "Generate New Code"

            val (ok, json, _) = result
            if (ok) {
                val raw = json.optString("code", "").trim()
                val formatted = json.optString("formattedCode", raw).trim()
                lastRawPairCode = raw.ifBlank { formatted.replace("-", "") }
                tvPairCodeValue.text = formatted.ifBlank { raw }
                boxPairCodeResult.visibility = View.VISIBLE
                tvPairError.visibility = View.GONE
                Toast.makeText(this@MainActivity, "8-character code ready! Tap Copy Code.", Toast.LENGTH_SHORT).show()
            } else {
                tvPairError.text = json.optString("error", "Could not generate pairing code. Try again.")
                tvPairError.visibility = View.VISIBLE
            }
        }
    }

    private fun updateQrPairingCard(qrDataUrl: String?) {
        if (qrDataUrl.isNullOrBlank()) {
            lastQrDataUrl = null
            lastRawPairCode = ""
            boxPairCodeResult.visibility = View.GONE
            tvPairError.visibility = View.GONE
            cardQrPairing.visibility = View.GONE
            return
        }
        cardQrPairing.visibility = View.VISIBLE
        if (qrDataUrl == lastQrDataUrl) return
        lastQrDataUrl = qrDataUrl
        uiScope.launch {
            val bmp = withContext(Dispatchers.Default) {
                try {
                    val comma = qrDataUrl.indexOf(',')
                    val b64 = if (comma >= 0) qrDataUrl.substring(comma + 1) else qrDataUrl
                    val bytes = Base64.decode(b64, Base64.DEFAULT)
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                } catch (_: Exception) {
                    null
                }
            }
            if (bmp != null) {
                ivQrCode.setImageBitmap(bmp)
            }
        }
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
