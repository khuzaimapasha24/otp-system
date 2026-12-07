package com.otpsystem.worker

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.UUID

data class WorkerConfigData(
    val nodeId: String,
    val deviceName: String,
    val databaseUrl: String,
    val workerSecret: String,
    val autoStart: Boolean,
    val shouldRun: Boolean,
    val updateServerUrl: String,
    val workerVersion: String,
    val lastPhone: String,
    val lastOtpCount: Int,
    val lastOnlineNodes: Int,
    val notifyActivityLogs: Boolean = true,
    val notifyAppUpdates: Boolean = true,
    val notifyFailedOnly: Boolean = false,
    val lastNotifiedLogId: String = "",
    val lastNotifiedApkCode: Int = 0,
    val hideFromRecents: Boolean = true,
    val serverStartedAt: Long = 0L,
    val revivalCount: Int = 0,
    val lastRevivedReason: String = ""
)

object WorkerConfig {
    private const val CONFIG_FILE = "worker_config.json"
    private const val ENV_FILE = "worker.env"
    private const val LOG_FILE = "worker.log"
    private const val SCRIPT_FILE = "worker.cjs"
    private const val DEFAULT_UPDATE_URL = "https://whatsapp-otp-system.vercel.app"

    fun envFile(context: Context): File = File(context.filesDir, ENV_FILE)
    fun logFile(context: Context): File = File(context.filesDir, LOG_FILE)
    fun scriptFile(context: Context): File = File(context.filesDir, SCRIPT_FILE)
    fun backupScriptFile(context: Context): File = File(context.filesDir, "$SCRIPT_FILE.bak")

    private fun defaultDeviceName(): String {
        val m = Build.MANUFACTURER.orEmpty().trim()
        val model = Build.MODEL.orEmpty().trim()
        val combined = if (model.startsWith(m, ignoreCase = true)) model else "$m $model".trim()
        return combined.ifEmpty { "Android Phone" }
    }

    private fun generateNodeId(): String {
        val clean = Build.MODEL.orEmpty().replace(Regex("[^a-zA-Z0-9_-]"), "_").take(16).ifEmpty { "phone" }
        val suffix = UUID.randomUUID().toString().take(6)
        return "android-$clean-$suffix"
    }

    private fun loadBundledDefaults(context: Context): Pair<String, String> {
        return try {
            val raw = context.assets.open("default_config.json").bufferedReader().use { it.readText() }
            val json = JSONObject(raw)
            Pair(
                json.optString("databaseUrl", "").trim(),
                json.optString("workerSecret", "").trim()
            )
        } catch (_: Exception) {
            Pair("", "")
        }
    }

    @Synchronized
    fun load(context: Context): WorkerConfigData {
        val file = File(context.filesDir, CONFIG_FILE)
        val (defDbUrl, defSecret) = loadBundledDefaults(context)
        if (!file.exists()) {
            val fresh = WorkerConfigData(
                nodeId = generateNodeId(),
                deviceName = defaultDeviceName(),
                databaseUrl = defDbUrl,
                workerSecret = defSecret,
                autoStart = true,
                shouldRun = false,
                updateServerUrl = DEFAULT_UPDATE_URL,
                workerVersion = "bundled-${BuildConfig.VERSION_NAME}",
                lastPhone = "",
                lastOtpCount = 0,
                lastOnlineNodes = 0
            )
            save(context, fresh)
            return fresh
        }
        return try {
            val json = JSONObject(file.readText())
            WorkerConfigData(
                nodeId = json.optString("nodeId").ifBlank { generateNodeId() },
                deviceName = json.optString("deviceName").ifBlank { defaultDeviceName() },
                databaseUrl = json.optString("databaseUrl").trim().ifBlank { defDbUrl },
                workerSecret = json.optString("workerSecret").trim().ifBlank { defSecret },
                autoStart = json.optBoolean("autoStart", true),
                shouldRun = json.optBoolean("shouldRun", false),
                updateServerUrl = json.optString("updateServerUrl").trim().ifBlank { DEFAULT_UPDATE_URL },
                workerVersion = json.optString("workerVersion").ifBlank { "bundled-${BuildConfig.VERSION_NAME}" },
                lastPhone = json.optString("lastPhone", ""),
                lastOtpCount = json.optInt("lastOtpCount", 0),
                lastOnlineNodes = json.optInt("lastOnlineNodes", 0),
                notifyActivityLogs = json.optBoolean("notifyActivityLogs", true),
                notifyAppUpdates = json.optBoolean("notifyAppUpdates", true),
                notifyFailedOnly = json.optBoolean("notifyFailedOnly", false),
                lastNotifiedLogId = json.optString("lastNotifiedLogId", ""),
                lastNotifiedApkCode = json.optInt("lastNotifiedApkCode", 0),
                hideFromRecents = json.optBoolean("hideFromRecents", true),
                serverStartedAt = json.optLong("serverStartedAt", 0L),
                revivalCount = json.optInt("revivalCount", 0),
                lastRevivedReason = json.optString("lastRevivedReason", "")
            )
        } catch (_: Exception) {
            WorkerConfigData(
                nodeId = generateNodeId(),
                deviceName = defaultDeviceName(),
                databaseUrl = defDbUrl,
                workerSecret = defSecret,
                autoStart = true,
                shouldRun = false,
                updateServerUrl = DEFAULT_UPDATE_URL,
                workerVersion = "bundled-${BuildConfig.VERSION_NAME}",
                lastPhone = "",
                lastOtpCount = 0,
                lastOnlineNodes = 0
            )
        }
    }

    @Synchronized
    fun save(context: Context, data: WorkerConfigData) {
        val json = JSONObject().apply {
            put("nodeId", data.nodeId)
            put("deviceName", data.deviceName)
            put("databaseUrl", data.databaseUrl)
            put("workerSecret", data.workerSecret)
            put("autoStart", data.autoStart)
            put("shouldRun", data.shouldRun)
            put("updateServerUrl", data.updateServerUrl)
            put("workerVersion", data.workerVersion)
            put("lastPhone", data.lastPhone)
            put("lastOtpCount", data.lastOtpCount)
            put("lastOnlineNodes", data.lastOnlineNodes)
            put("notifyActivityLogs", data.notifyActivityLogs)
            put("notifyAppUpdates", data.notifyAppUpdates)
            put("notifyFailedOnly", data.notifyFailedOnly)
            put("lastNotifiedLogId", data.lastNotifiedLogId)
            put("lastNotifiedApkCode", data.lastNotifiedApkCode)
            put("hideFromRecents", data.hideFromRecents)
            put("serverStartedAt", data.serverStartedAt)
            put("revivalCount", data.revivalCount)
            put("lastRevivedReason", data.lastRevivedReason)
        }
        val tmp = File(context.filesDir, "$CONFIG_FILE.tmp")
        val dst = File(context.filesDir, CONFIG_FILE)
        tmp.writeText(json.toString(2))
        tmp.renameTo(dst)

        val envText = buildString {
            appendLine("PORT=4000")
            appendLine("NODE_ENV=production")
            appendLine("ALLOWED_ORIGIN=*")
            appendLine("ENABLE_NEON_BRIDGE=true")
            appendLine("ENABLE_LEADER_ELECTION=true")
            appendLine("WORKER_NODE_ID=${data.nodeId}")
            appendLine("WORKER_NODE_NAME=${data.deviceName}")
            appendLine("WORKER_PLATFORM=android/${Build.SUPPORTED_ABIS.firstOrNull() ?: "arm64"} (API ${Build.VERSION.SDK_INT})")
            appendLine("WORKER_SECRET=${data.workerSecret}")
            appendLine("DATABASE_URL=${data.databaseUrl}")
        }
        envFile(context).writeText(envText)
    }

    @Synchronized
    fun setShouldRun(context: Context, shouldRun: Boolean) {
        val cur = load(context)
        if (cur.shouldRun != shouldRun) {
            save(context, cur.copy(shouldRun = shouldRun))
        }
    }

    @Synchronized
    fun updateLastStats(context: Context, phone: String, otpCount: Int, onlineNodes: Int) {
        val cur = load(context)
        val mergedOtp = maxOf(cur.lastOtpCount, otpCount)
        val mergedPhone = phone.ifBlank { cur.lastPhone }
        if (cur.lastPhone != mergedPhone || cur.lastOtpCount != mergedOtp || cur.lastOnlineNodes != onlineNodes) {
            save(context, cur.copy(lastPhone = mergedPhone, lastOtpCount = mergedOtp, lastOnlineNodes = onlineNodes))
        }
    }

    @Synchronized
    fun setWorkerVersion(context: Context, version: String) {
        val cur = load(context)
        save(context, cur.copy(workerVersion = version))
    }

    @Synchronized
    fun setLastNotifiedLogId(context: Context, logId: String) {
        val cur = load(context)
        if (cur.lastNotifiedLogId != logId) {
            save(context, cur.copy(lastNotifiedLogId = logId))
        }
    }

    @Synchronized
    fun setLastNotifiedApkCode(context: Context, apkCode: Int) {
        val cur = load(context)
        if (cur.lastNotifiedApkCode != apkCode) {
            save(context, cur.copy(lastNotifiedApkCode = apkCode))
        }
    }

    @Synchronized
    fun recordServerStart(context: Context) {
        val cur = load(context)
        val startedAt = if (cur.serverStartedAt > 0L) cur.serverStartedAt else System.currentTimeMillis()
        save(context, cur.copy(shouldRun = true, serverStartedAt = startedAt))
    }

    @Synchronized
    fun recordServerStop(context: Context) {
        val cur = load(context)
        save(context, cur.copy(shouldRun = false, serverStartedAt = 0L, revivalCount = 0, lastRevivedReason = ""))
    }

    @Synchronized
    fun recordRevival(context: Context, reason: String) {
        val cur = load(context)
        save(
            context,
            cur.copy(
                revivalCount = cur.revivalCount + 1,
                lastRevivedReason = reason
            )
        )
    }

    fun sha256OfFile(file: File): String {
        if (!file.exists()) return ""
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(16 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    fun ensureWorkerBundleExtracted(context: Context): File {
        val target = scriptFile(context)
        val apkVersionMarker = File(context.filesDir, "apk_version_code.txt")
        val currentApkCode = BuildConfig.VERSION_CODE.toString()
        val lastExtractedCode = if (apkVersionMarker.exists()) apkVersionMarker.readText().trim() else ""

        // Extract bundled asset only on first install or when a newer APK itself was installed
        if (!target.exists() || target.length() < 1000 || lastExtractedCode != currentApkCode) {
            context.assets.open(SCRIPT_FILE).use { input ->
                target.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
            apkVersionMarker.writeText(currentApkCode)
        }
        return target
    }
}
