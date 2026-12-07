package com.otpsystem.worker

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.util.UUID

data class WorkerConfigData(
    val nodeId: String,
    val deviceName: String,
    val databaseUrl: String,
    val workerSecret: String,
    val autoStart: Boolean
)

object WorkerConfig {
    private const val CONFIG_FILE = "worker_config.json"
    private const val ENV_FILE = "worker.env"
    private const val LOG_FILE = "worker.log"
    private const val SCRIPT_FILE = "worker.cjs"

    fun envFile(context: Context): File = File(context.filesDir, ENV_FILE)
    fun logFile(context: Context): File = File(context.filesDir, LOG_FILE)
    fun scriptFile(context: Context): File = File(context.filesDir, SCRIPT_FILE)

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

    fun load(context: Context): WorkerConfigData {
        val file = File(context.filesDir, CONFIG_FILE)
        val (defDbUrl, defSecret) = loadBundledDefaults(context)
        if (!file.exists()) {
            val fresh = WorkerConfigData(
                nodeId = generateNodeId(),
                deviceName = defaultDeviceName(),
                databaseUrl = defDbUrl,
                workerSecret = defSecret,
                autoStart = true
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
                autoStart = json.optBoolean("autoStart", true)
            )
        } catch (_: Exception) {
            WorkerConfigData(
                nodeId = generateNodeId(),
                deviceName = defaultDeviceName(),
                databaseUrl = defDbUrl,
                workerSecret = defSecret,
                autoStart = true
            )
        }
    }

    fun save(context: Context, data: WorkerConfigData) {
        val json = JSONObject().apply {
            put("nodeId", data.nodeId)
            put("deviceName", data.deviceName)
            put("databaseUrl", data.databaseUrl)
            put("workerSecret", data.workerSecret)
            put("autoStart", data.autoStart)
        }
        File(context.filesDir, CONFIG_FILE).writeText(json.toString(2))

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

    fun ensureWorkerBundleExtracted(context: Context): File {
        val target = scriptFile(context)
        val versionMarker = File(context.filesDir, "worker_bundle_version.txt")
        val appVersion = "${Build.TIME}-${context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime}"
        if (!target.exists() || !versionMarker.exists() || versionMarker.readText() != appVersion) {
            context.assets.open(SCRIPT_FILE).use { input ->
                target.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
            versionMarker.writeText(appVersion)
        }
        return target
    }
}
