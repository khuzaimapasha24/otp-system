package com.otpsystem.worker

import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat

/**
 * Android Quick Settings Tile ("OTP Server") for 1-tap server toggle / revival from any screen.
 */
class WorkerTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        val cfg = WorkerConfig.load(applicationContext)
        if (cfg.shouldRun) {
            WorkerConfig.recordServerStop(applicationContext)
            val stopIntent = Intent(applicationContext, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_STOP
            }
            try {
                startService(stopIntent)
            } catch (_: Exception) {}
        } else if (cfg.databaseUrl.isNotBlank()) {
            WorkerConfig.recordServerStart(applicationContext)
            val startIntent = Intent(applicationContext, WorkerForegroundService::class.java).apply {
                action = WorkerForegroundService.ACTION_START
            }
            try {
                ContextCompat.startForegroundService(applicationContext, startIntent)
            } catch (_: Exception) {}
        }
        refreshTile()
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        val cfg = WorkerConfig.load(applicationContext)
        tile.state = if (cfg.shouldRun) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = "OTP Server"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = if (cfg.shouldRun) "24/7 Active" else "Stopped"
        }
        tile.updateTile()
    }
}
