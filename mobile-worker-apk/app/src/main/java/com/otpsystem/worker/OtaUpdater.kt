package com.otpsystem.worker

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

data class OtaManifest(
    val workerVersion: String,
    val workerSha256: String,
    val workerUrl: String,
    val apkVersionCode: Int,
    val apkVersionName: String,
    val apkUrl: String?,
    val releaseNotes: String
)

data class OtaCheckResult(
    val manifest: OtaManifest?,
    val workerUpdated: Boolean,
    val apkUpdateAvailable: Boolean,
    val message: String
)

object OtaUpdater {

    fun fetchManifest(context: Context): OtaManifest? {
        val base = WorkerConfig.load(context).updateServerUrl.trimEnd('/')
        if (base.isBlank()) return null

        val conn = (URL("$base/api/worker-update").openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 10000
            setRequestProperty("Cache-Control", "no-cache")
        }
        return try {
            if (conn.responseCode != 200) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            if (!json.optBoolean("ok", false)) return null
            val apkUrlRaw = json.optString("apkUrl", "").trim()
            OtaManifest(
                workerVersion = json.optString("workerVersion", ""),
                workerSha256 = json.optString("workerSha256", "").lowercase(),
                workerUrl = json.optString("workerUrl", ""),
                apkVersionCode = json.optInt("apkVersionCode", BuildConfig.VERSION_CODE),
                apkVersionName = json.optString("apkVersionName", BuildConfig.VERSION_NAME),
                apkUrl = apkUrlRaw.ifBlank { null },
                releaseNotes = json.optString("releaseNotes", "")
            )
        } catch (_: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    /**
     * Checks server manifest, silently downloads and verifies a newer worker.cjs if available.
     * Returns OtaCheckResult with workerUpdated=true when the caller should restart the worker process.
     */
    fun checkAndApplyWorkerOta(context: Context): OtaCheckResult {
        val manifest = fetchManifest(context)
            ?: return OtaCheckResult(null, workerUpdated = false, apkUpdateAvailable = false, message = "Could not reach update server.")

        val apkUpdateAvailable =
            manifest.apkVersionCode > BuildConfig.VERSION_CODE && !manifest.apkUrl.isNullOrBlank()

        val target = WorkerConfig.ensureWorkerBundleExtracted(context)
        val localSha = WorkerConfig.sha256OfFile(target).lowercase()

        if (manifest.workerSha256.length == 64 &&
            manifest.workerUrl.isNotBlank() &&
            manifest.workerSha256 != localSha
        ) {
            val tmpFile = File(context.filesDir, "worker.cjs.tmp")
            val downloaded = downloadFile(manifest.workerUrl, tmpFile, null)
            if (!downloaded) {
                tmpFile.delete()
                return OtaCheckResult(manifest, false, apkUpdateAvailable, "Worker OTA download failed.")
            }

            val downloadedSha = WorkerConfig.sha256OfFile(tmpFile).lowercase()
            if (downloadedSha != manifest.workerSha256) {
                tmpFile.delete()
                return OtaCheckResult(manifest, false, apkUpdateAvailable, "Worker OTA checksum mismatch.")
            }

            // Atomic backup + swap
            val backup = WorkerConfig.backupScriptFile(context)
            if (target.exists()) {
                target.copyTo(backup, overwrite = true)
            }
            if (!tmpFile.renameTo(target)) {
                tmpFile.copyTo(target, overwrite = true)
                tmpFile.delete()
            }
            WorkerConfig.setWorkerVersion(context, manifest.workerVersion)
            appendLog(context, "[OTA] Updated worker bundle to ${manifest.workerVersion} (SHA verified)!\n")
            return OtaCheckResult(
                manifest = manifest,
                workerUpdated = true,
                apkUpdateAvailable = apkUpdateAvailable,
                message = "Updated worker to ${manifest.workerVersion}! Restarting..."
            )
        }

        // Sync label if hash already matches server
        if (manifest.workerVersion.isNotBlank() && manifest.workerSha256 == localSha) {
            WorkerConfig.setWorkerVersion(context, manifest.workerVersion)
        }

        val msg = if (apkUpdateAvailable) {
            "New App v${manifest.apkVersionName} available!"
        } else {
            "Up to date (${manifest.workerVersion.ifBlank { BuildConfig.VERSION_NAME }})"
        }
        return OtaCheckResult(manifest, workerUpdated = false, apkUpdateAvailable = apkUpdateAvailable, message = msg)
    }

    fun downloadAndPromptApkInstall(
        context: Context,
        apkUrl: String,
        onProgress: (Int) -> Unit
    ): Boolean {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        val apkFile = File(dir, "otp-worker-update.apk")
        val ok = downloadFile(apkUrl, apkFile, onProgress)
        if (!ok || !apkFile.exists() || apkFile.length() < 1024 * 100) {
            return false
        }

        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(installIntent)
        return true
    }

    private fun downloadFile(urlStr: String, destination: File, onProgress: ((Int) -> Unit)?): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 60000
                instanceFollowRedirects = true
            }
            if (conn.responseCode !in 200..299) return false
            val total = conn.contentLengthLong
            var readSoFar = 0L
            conn.inputStream.use { input ->
                destination.outputStream().use { output ->
                    val buf = ByteArray(32 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        output.write(buf, 0, n)
                        readSoFar += n
                        if (total > 0 && onProgress != null) {
                            onProgress(((readSoFar * 100) / total).toInt().coerceIn(0, 100))
                        }
                    }
                }
            }
            true
        } catch (_: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun appendLog(context: Context, line: String) {
        try {
            WorkerConfig.logFile(context).appendText(line)
        } catch (_: Exception) {}
    }
}
