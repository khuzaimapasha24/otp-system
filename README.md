<div align="center">

# WhatsApp OTP Gateway

**Enterprise Multi-Tenant WhatsApp OTP Delivery & Verification Platform — Powered by Next.js 15, Supabase PostgreSQL, Baileys v7 & a 24/7 Zero-Secret Standalone Android Server APK**

[![Next.js 15](https://img.shields.io/badge/Next.js-15.5-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Node.js 24 Embedded](https://img.shields.io/badge/Node.js-24_Embedded_(arm64)-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Baileys v7](https://img.shields.io/badge/WhatsApp-Baileys_v7-25D366?logo=whatsapp&logoColor=white)](https://github.com/WhiskeySockets/Baileys)
[![Supabase Postgres](https://img.shields.io/badge/PostgreSQL-Supabase_Pooler_(6543)-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Android APK v2.0.3](https://img.shields.io/badge/Android_Server_APK-v2.0.3-3DDC84?logo=android&logoColor=white)](https://github.com/shopverseweb/otp-system/releases/latest)
[![GitHub Release](https://img.shields.io/github/v/release/shopverseweb/otp-system?label=Release&color=10B981)](https://github.com/shopverseweb/otp-system/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Vercel Production](https://img.shields.io/badge/Deploy-Vercel_Zero--Cost-000000?logo=vercel&logoColor=white)](https://whatsapp-otp-system.vercel.app)

[Live Portal](https://whatsapp-otp-system.vercel.app) · [Download APK v2.0.3](#download-android-worker-apk-v203) · [GitHub Releases](https://github.com/shopverseweb/otp-system/releases) · [Architecture](#system-architecture) · [24/7 Mobile Server](#6-layer-247-mobile-server-engine) · [REST API (`/api/v1`)](#rest-api-reference-apiv1) · [SDKs](./sdk/README.md)

</div>

---

## Overview

**WhatsApp OTP Gateway** is a production-ready, globally scalable, **multi-tenant WhatsApp OTP SaaS platform** that lets any user or organization send and verify live WhatsApp one-time passcodes (OTPs) without paying per-message SMS/BSP fees and without renting an always-on VPS.

Instead of running a single shared WhatsApp session, **every tenant signs into the universal Zero-Secret Android Worker APK with their own portal account** (email or phone number + password). Their Android device acts as a dedicated **24/7 personal WhatsApp gateway** communicating strictly over authenticated HTTPS with Vercel and Supabase PostgreSQL — with automatic multi-phone failover, silent SHA-256 Over-The-Air (OTA) engine updates, dual WhatsApp pairing (**QR Code** + **8-Character Phone Number Code**), and complete tenant isolation.

---

## Download Android Worker APK (`v2.0.3`)

Every user signs in with their own portal account (**Email or Phone Number + Password**) — this universal APK contains **zero embedded secrets** and turns any Android (`arm64-v8a`) phone into a 24/7 WhatsApp OTP server.

| Channel | Link | Notes |
| :--- | :--- | :--- |
| **GitHub Release (Direct APK)** | [**Download `otp-worker-v2.0.3.apk`**](https://github.com/shopverseweb/otp-system/releases/download/v2.0.3/otp-worker-v2.0.3.apk) | Permanent versioned release asset (`29.61 MB`) |
| **GitHub Releases Page** | [**All Releases & Changelogs**](https://github.com/shopverseweb/otp-system/releases) | Full release history & checksums |
| **Vercel CDN (Always Latest)** | [**Auto-Latest APK Download**](https://whatsapp-otp-system.vercel.app/api/worker-update/download) | Redirects automatically to the latest build |

- **Version:** `v2.0.3` (`versionCode: 12`) · **Embedded Engine:** Node.js 24 (`arm64-v8a`) + Baileys v7 (`1.0.0-76d3be71` Silent OTA)
- **SHA-256 (`otp-worker-v2.0.3.apk`):** `774e29063cee7b101fa8b8c8156a0a078c67a5baae36bb26e9cfc988508c7cc6`

---

## Key Capabilities

### Multi-Tenant SaaS & Security Isolation
- **Universal Zero-Secret APK (`v2.0.3`):** The Android binary contains **zero database credentials, zero master secrets, and zero environment files** (enforced at Gradle build time via `ignoreAssetsPattern = "default_config.json"`). Anyone worldwide can safely download and install the exact same APK from the dashboard sidebar.
- **Role-Based Access Control (`admin` / `user`):**
  - Every tenant's WhatsApp session (`wa_auth`), live connection status (`wa_worker_state`), failover lease (`wa_worker_lease`), connected phones (`wa_worker_nodes`), API keys (`api_keys`), and audit logs (`activity_logs`) are strictly scoped by `owner_id` / `session_id` on the server.
  - Regular users can only view and manage their own WhatsApp session, API keys, and logs; admins get a global overview panel (`All User WhatsApp Sessions`) and full User Management controls.
- **Signed 90-Day Mobile Tokens (`mob.<payload>.<sig>`):** Mobile workers authenticate exclusively against `/api/mobile/*` using HMAC-SHA256 tokens verified on every request.
- **Email OR Phone Number Sign-In:** Users can log into both the Web Dashboard and the Android App using either their **Email** or **Phone Number** (with automatic format normalization for local & international formats like `03XXXXXXXXX`, `+923XXXXXXXXX`, and `923XXXXXXXXX`, plus automatic matching against already-paired WhatsApp numbers).

### Dual WhatsApp Pairing & Live Session Intelligence
- **QR Code Pairing:** Auto-refreshing high-contrast QR codes synced live across both the Web Dashboard and the Android App.
- **Link with Phone Number Instead (8-Character Pairing Code):** Generate an official WhatsApp 8-character alphanumeric pairing code (e.g., `K7P2-M9X4`) directly from the **Web Dashboard** or **inside the Android App** — ideal for single-phone onboarding where scanning your own screen is impossible. Codes sync live between the app and portal with 1-tap clipboard copy.
- **515 Pairing-Restart Safety:** Serialized credential persistence (`credsSaveChain` + `flushCredsSave()`) combined with an in-memory session cache guarantees newly paired credentials are never lost during WhatsApp's mandatory post-pairing `515 restartRequired` handshake.
- **Live WhatsApp Profile Photo (DP) Sync:** Connected accounts automatically fetch, cache (base64 JPEG), and refresh their WhatsApp profile picture, display name, and phone number across the Dashboard Device Card, Topbar, Admin Sessions table, and Android App Hero Card.

### 24/7 Standalone Android Server & High-Availability Failover
- **Embedded Node.js 24 (`libnode.so`, `arm64-v8a`):** Runs the bundled Baileys v7 engine natively inside an isolated Android `:worker` process via C++ JNI — zero PC or cloud VPS needed.
- **Per-User Multi-Phone Failover:** Sign into the same account on 2+ Android phones. Atomic PostgreSQL lease election (`wa_worker_lease`, 30s TTL) ensures **exactly one `ACTIVE` leader** connects to WhatsApp while secondary devices stay in **`HOT STANDBY`** and take over automatically within seconds if the primary phone loses power or network.
- **Pro 3-Tab Mobile Interface (`Home` · `Activity` · `Settings`):**
  - Gradient status hero card with live DP, KPI counters (`OTPs Sent`, `Events`, `Online Nodes`), and in-app QR / 8-Character Phone Code pairing.
  - Real-time searchable Activity Log timeline with `All | Success | Failed` segmented filters, category pills with live counts, and `IMPORTANCE_HIGH` push notifications for OTPs, WhatsApp events, and app updates.
  - 4-step **24/7 Server Readiness Checklist** (Battery Exemption, Exact Alarms, Notifications, OEM Auto-Start) and master **Run 24/7 Background Server** toggle.

### Over-The-Air (OTA) Update Engine
- **Silent JS Engine OTA (`worker.cjs`):** Phones poll `GET /api/worker-update` every 15 minutes (or on-demand via **Check Updates**), download cache-busted `worker.cjs?v=<sha12>`, verify the full **SHA-256 checksum**, atomically swap the bundle, and hot-restart with an **8-second fast-crash auto-rollback**.
- **In-App APK Self-Updater:** Native Android upgrades surface an interactive update banner and push notification with in-app download progress and `FileProvider` package installation.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Client Apps & Websites"]
        WebApps["Web / Mobile / Backend Apps<br/>(JS, Python, PHP, Flutter, cURL)"]
        Browser["Dashboard Users<br/>(Web Portal)"]
    end

    subgraph Cloud["Vercel Production (Next.js 15 Serverless)"]
        APIv1["/api/v1/*<br/>Public OTP Gateway"]
        DashAPI["/api/auth/* · /api/wa/*<br/>/api/projects/* · /api/logs/*"]
        MobileAPI["/api/mobile/*<br/>Zero-Secret Tenant Cloud API"]
        OTA["/api/worker-update<br/>SHA-256 OTA & APK CDN"]
    end

    subgraph DB["Supabase PostgreSQL (Transaction Pooler :6543)"]
        CoreTables["users · api_keys · otps<br/>otp_rate_limits · activity_logs"]
        BridgeTables["wa_auth · wa_worker_state<br/>wa_jobs · wa_worker_lease · wa_worker_nodes"]
    end

    subgraph Phones["Tenant Android Devices (Zero-Secret APK v2.0.3)"]
        P1["Phone 1 — ACTIVE LEADER<br/>:worker process (Node 24 + Baileys v7)"]
        P2["Phone 2 — HOT STANDBY<br/>Auto-failover if Leader drops"]
    end

    WA["WhatsApp Multi-Device Servers"]

    WebApps -->|"x-api-key"| APIv1
    Browser -->|"HttpOnly Cookie"| DashAPI
    APIv1 --> CoreTables
    APIv1 --> BridgeTables
    DashAPI --> CoreTables
    DashAPI --> BridgeTables
    MobileAPI --> CoreTables
    MobileAPI --> BridgeTables
    P1 <-->|"Bearer mob.* HTTPS"| MobileAPI
    P2 <-->|"Bearer mob.* HTTPS"| MobileAPI
    P1 -.->|"Silent OTA Check"| OTA
    P1 <-->|"Noise / WebSocket"| WA
```

### OTP Delivery Flow (Cloud Bridge)

```mermaid
sequenceDiagram
    participant App as Client App
    participant Vercel as Vercel (/api/v1/otp/send)
    participant PG as Supabase (:6543)
    participant Phone as User's Android APK
    participant WA as WhatsApp

    App->>Vercel: POST /api/v1/otp/send (x-api-key, phone, purpose)
    Vercel->>PG: Validate API key, CORS, rate limit & store salted SHA-256 OTP
    Vercel->>PG: Verify owner's wa_worker_state is online & connected
    Vercel->>PG: INSERT wa_jobs (type='SEND', sessionId=ownerId, status='PENDING')
    Phone->>Vercel: POST /api/mobile/jobs (action='poll', Bearer mob.*)
    Vercel->>PG: Claim PENDING job (FOR UPDATE SKIP LOCKED)
    Vercel-->>Phone: Return SEND job payload
    Phone->>WA: Verify onWhatsApp(jid) & send formatted OTP message
    WA-->>Phone: Message ACK (messageId)
    Phone->>Vercel: POST /api/mobile/jobs (action='complete', status='DONE')
    Vercel->>PG: UPDATE wa_jobs SET status='DONE', result=...
    Vercel-->>App: 200 OK { ok: true, requestId, expiresInSeconds }
```

---

## 6-Layer 24/7 Mobile Server Engine

Modern Android OEM ROMs (Infinix XOS, Xiaomi MIUI/HyperOS, Samsung One UI, Vivo Funtouch, OPPO ColorOS) aggressively terminate background processes on Recents Clear-All or Doze mode. The Android APK (`mobile-worker-apk/`) implements a hardened **6-layer survival architecture**:

| Layer | Component | Protection Provided |
| :--- | :--- | :--- |
| **1. Isolated Process & Special-Use FGS** | `WorkerForegroundService` (`android:process=":worker"`, `foregroundServiceType="specialUse"`, `stopWithTask="false"`) | Exempt from Android 15/16's 6-hour `dataSync` foreground service timeout; UI crashes never affect the Node runtime. |
| **2. Permanent Clear-All Shield** | Static `android:excludeFromRecents="true"` + `launchMode="singleTask"` + `taskAffinity=""` + Back-to-background interception | Prevents OEM Recents "Clear All" buttons (e.g., Infinix XOS `forceStopPackage`) from targeting or killing the running server. |
| **3. Hardware Keep-Alive Locks** | `PARTIAL_WAKE_LOCK` + `WIFI_MODE_FULL_LOW_LATENCY` + `ConnectivityManager.NetworkCallback` + `ACTION_USER_PRESENT` / `ACTION_POWER_CONNECTED` | Keeps CPU & Wi-Fi active through Doze and immediately flushes heartbeats on network handoff or screen unlock. |
| **4. Triple Independent Watchdogs** | 60s self-chaining `AlarmManager.setExactAndAllowWhileIdle` (`WorkerRestartReceiver`) + `JobScheduler` (`WorkerWatchdogJobService`) + AndroidX `WorkManager` (`WorkerWatchdogWorker`) + `BootReceiver` | Automatically revives the worker after OS memory trims, crashes, OTA updates, or full phone reboots. |
| **5. Android 14–16 Notification Guard & QS Tile** | `NotificationDeleteReceiver` + `WorkerTileService` (`OTP Server` Quick Settings tile) | Instantly restores the persistent status notification if swiped away on Android 14–16 and provides 1-tap start/stop from Quick Settings. |
| **6. 4-Strike Frozen-Node Self-Healer & Crash Shield** | Loopback health monitor (`127.0.0.1:4000/node-status` every 5s) + Node 24 `unhandledRejection` / `uncaughtException` guards | Prevents transient WebSocket/fetch exceptions from exiting Node, and cleanly recycles the `:worker` process if loopback freezes for 20s. |

---

## High-Concurrency Database Scaling (Supabase Pooler)

Vercel serverless functions can burst to dozens of concurrent invocations across `/api/mobile/jobs`, `/api/mobile/heartbeat`, `/api/mobile/auth-state`, `/api/wa/*`, and `/api/v1/*`.

- **Automatic Transaction Pooler Upgrade (`5432` -> `6543`):** `web/src/lib/db.ts` automatically rewrites any `*.pooler.supabase.com:5432` URI (Session Mode, capped at 15 total clients on Free Tier) to **Transaction Mode (`:6543`)**, supporting **200+ concurrent serverless clients** with zero `EMAXCONNSESSION` errors.
- **Serverless Pool Tuning:** Configured with `max: 3`, `idleTimeoutMillis: 5000`, `allowExitOnIdle: true`, idle error listeners, and automatic transient-error retry in `workerClient.ts`.

---

## Repository Structure

```text
otp-system/
├── web/                                       # Next.js 15 Dashboard, Public /api/v1 & Cloud /api/mobile APIs
│   ├── public/updates/                        # OTA manifest.json, bundled worker.cjs & versioned release APKs
│   └── src/
│       ├── app/
│       │   ├── page.tsx                       # Overview (WhatsApp Device Card, OTP Console, Admin Sessions)
│       │   ├── keys/ · integrate/ · logs/ · users/
│       │   └── api/
│       │       ├── auth/                      # login (email/phone), signup, logout, me
│       │       ├── v1/                        # Public OTP Gateway: otp/send, otp/verify, status
│       │       ├── wa/                        # status, pair-code, reconnect, logout, sessions
│       │       ├── mobile/                    # Tenant-isolated: login, me, auth-state, heartbeat, jobs, activity-logs
│       │       ├── projects/ · logs/ · users/ · otp/
│       │       └── worker-update/             # OTA manifest JSON + /download 302 APK redirect
│       ├── components/                        # AuthGate, Sidebar (APK download card), WhatsAppDeviceCard, etc.
│       ├── context/DashboardContext.tsx       # Auth state, live WA polling, theme persistence
│       └── lib/                               # db.ts, auth.ts, mobileAuth.ts, users.ts, workerClient.ts, otp.ts, logs.ts
│
├── whatsapp-worker/                           # Node.js Baileys v7 Multi-Session WhatsApp Worker
│   ├── src/
│   │   ├── index.js                           # Express loopback/HTTP API, /pair-code, /keepalive, crash guards
│   │   ├── whatsapp.js                        # Baileys v7 pool, QR + 8-char pairing code, 515 flush, DP sync, queue
│   │   ├── cloudBridge.js                     # Zero-secret HTTPS Cloud SaaS bridge (/api/mobile/*)
│   │   ├── cloudAuthState.js                  # Tenant HTTPS auth store + 515 in-memory survival cache
│   │   ├── neonBridge.js                      # Direct PostgreSQL bridge mode (for PC/VPS workers)
│   │   ├── postgresAuthState.js               # Direct PostgreSQL Baileys auth store (TCP keepAlive)
│   │   └── leaderElection.js                  # Atomic PostgreSQL leader lease for direct-PG clusters
│   └── scripts/publish-ota.mjs                # esbuild bundler + SHA-256 manifest publisher
│
├── mobile-worker-apk/                         # Standalone Android Server APK (Kotlin + C++ JNI + libnode.so)
│   └── app/
│       ├── build.gradle.kts                   # versionCode=12, versionName="2.0.3", ignoreAssetsPattern="default_config.json"
│       └── src/main/
│           ├── AndroidManifest.xml            # specialUse FGS, excludeFromRecents=true, QS Tile, Receivers
│           ├── cpp/                           # Native C++ JNI bridge launching embedded Node.js 24 (arm64-v8a)
│           └── java/com/otpsystem/worker/
│               ├── MainActivity.kt            # Login (Email/Phone + Show Password), 3-Tab Pro UI, QR & Phone Pairing
│               ├── WorkerForegroundService.kt # Isolated :worker FGS, locks, OTA checker, real-time push alerts
│               ├── OtaUpdater.kt              # SHA-256 silent worker.cjs updater & FileProvider APK installer
│               ├── WorkerConfig.kt            # Atomic config & zero-secret runtime env writer
│               ├── WorkerRestartReceiver.kt   # 60s self-chaining exact alarm watchdog
│               ├── WorkerWatchdogJobService.kt# Persistent JobScheduler watchdog
│               ├── WorkerWatchdogWorker.kt    # AndroidX WorkManager periodic watchdog
│               ├── NotificationDeleteReceiver.kt # Android 14-16 notification restoration receiver
│               ├── WorkerTileService.kt       # Android Quick Settings "OTP Server" tile
│               ├── BootReceiver.kt            # Boot & package-replace auto-start
│               └── NodeBridge.kt              # JNI native declarations
│
└── sdk/                                       # Zero-dependency Drop-In Client SDKs
    ├── whatsapp-otp.js                        # JavaScript / TypeScript / Node.js
    ├── whatsapp_otp.py                        # Python 3
    ├── whatsapp_otp.php                       # PHP 7.4+ / 8+
    ├── whatsapp_otp.dart                      # Flutter / Dart
    └── README.md                              # Complete SDK & error code reference
```

---

## Database Schema (Auto-Migrated)

All PostgreSQL tables and indexes are created automatically on first boot by `web/src/lib/db.ts`:

| Table | Purpose |
| :--- | :--- |
| `users` | Accounts (`id`, `name`, `email`, `phone`, salted `scrypt` hash, `role`: `admin` \| `user`) |
| `api_keys` | Per-project API keys (`owner_id`, SHA-256 `key_hash`, `brand_name`, `otp_length`, `expiry_minutes`, `message_template`, `allowed_origins`) |
| `otps` | Active OTP challenges (`request_id`, `phone`, `purpose`, salted SHA-256 `otp_hash`, `attempts`, `expires_at`) |
| `otp_rate_limits` | Sliding-window resend cooldown & daily cap tracker per phone number |
| `activity_logs` | Tenant-scoped audit trail (`owner_id`, `category`, `actor`, `target`, `action`, `status`, `code`, `detail`, `ip`, `device`) |
| `wa_auth` | Baileys multi-device credentials & Signal keys strictly keyed by `(session_id, id)` |
| `wa_worker_state` | Live per-user WhatsApp status, QR data URL, 8-char `pairing_code`, `pairing_phone`, profile `user_json` (with DP), `heartbeat_at` |
| `wa_jobs` | Reliable bridge command queue (`SEND`, `PAIR_CODE`, `RECONNECT`, `LOGOUT`, `STATUS`) with `FOR UPDATE SKIP LOCKED` |
| `wa_worker_lease` | Atomic per-user leader election leases (`lease_key = userId`, 30s TTL) |
| `wa_worker_nodes` | Registered Android/PC worker nodes (`owner_id`, `node_name`, `role`, `platform`, `otp_sent_count`, `last_seen_at`) |

---

## API Surface

### Public OTP Gateway (`/api/v1`)
Authenticate every request with a project API key via `x-api-key: otp_live_...` (or `Authorization: Bearer otp_live_...`).

| Method & Path | Description |
| :--- | :--- |
| `GET /api/v1/status` | Returns whether the key owner's WhatsApp worker & paired device are online and ready to send. |
| `POST /api/v1/otp/send` | Validates number, enforces cooldown/limits, generates a cryptographically random 4- or 6-digit OTP, stores salted SHA-256 hash, and delivers via WhatsApp. |
| `POST /api/v1/otp/verify` | Constant-time verifies the submitted OTP against `(phone, purpose)`, enforces max attempts, and burns the OTP on success. |

#### Quickstart (`cURL`)
```bash
# 1. Check gateway & WhatsApp readiness
curl "https://whatsapp-otp-system.vercel.app/api/v1/status" \
  -H "x-api-key: otp_live_YOUR_KEY"

# 2. Send an OTP
curl -X POST "https://whatsapp-otp-system.vercel.app/api/v1/otp/send" \
  -H "Content-Type: application/json" \
  -H "x-api-key: otp_live_YOUR_KEY" \
  -d '{"phone": "+923001234567", "purpose": "login"}'

# 3. Verify the OTP
curl -X POST "https://whatsapp-otp-system.vercel.app/api/v1/otp/verify" \
  -H "Content-Type: application/json" \
  -H "x-api-key: otp_live_YOUR_KEY" \
  -d '{"phone": "+923001234567", "purpose": "login", "otp": "123456"}'
```

> See [sdk/README.md](./sdk/README.md) for copy-paste examples in **JavaScript/TypeScript**, **Python**, **PHP**, and **Flutter/Dart**, plus full error code tables.

### Dashboard & WhatsApp Control APIs
| Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `POST /api/auth/login` · `signup` · `logout` · `GET /api/auth/me` | Public / Cookie | Sign in with **Email OR Phone Number**, create accounts, inspect active session. |
| `GET /api/wa/status` · `POST /api/wa/pair-code` · `reconnect` · `logout` | Cookie | Fetch live WA status/QR/pairing code, request an 8-char phone pairing code, reconnect, or unlink. |
| `GET /api/wa/sessions` | Admin Cookie | View all tenants' paired WhatsApp numbers, DPs, queue depths, and live status. |
| `GET/POST /api/projects` · `PATCH/DELETE /api/projects/[id]` | Cookie | Manage scoped project API keys, templates, OTP length, expiry, and CORS origins. |
| `GET/DELETE /api/logs` · `DELETE /api/logs/[id]` | Cookie | Paginated, filterable activity audit logs with single & bulk cleanup. |
| `GET /api/worker-update` · `GET /api/worker-update/download` | Public | Serve OTA manifest (`workerSha256`, `apkVersionName`) and 302 redirect to the latest APK. |

### Zero-Secret Mobile SaaS APIs (`/api/mobile/*`)
All endpoints enforce `Authorization: Bearer mob.<payload>.<sig>` and strictly isolate rows to `auth.user.id`:
- `POST /api/mobile/login` — Email or Phone Number login returning a 90-day signed mobile token.
- `GET /api/mobile/me` — Verify active token & fetch user profile/role.
- `GET/POST/DELETE /api/mobile/auth-state` — Encrypted/serialized Baileys credentials & Signal keys store.
- `POST /api/mobile/heartbeat` — Atomic per-user leader election, node stats, and `wa_worker_state` sync (including QR, DP, and 8-char `pairingCode`).
- `POST /api/mobile/jobs` — Claim and complete tenant-scoped `wa_jobs` (`SEND`, `PAIR_CODE`, `RECONNECT`, `LOGOUT`, `STATUS`).
- `GET /api/mobile/activity-logs` — Tenant-scoped live audit logs powering the Android App Activity tab & push notifications.

---

## Local Development

### Prerequisites
- **Node.js 20+** (24 recommended)
- A free **Supabase** (or Neon) PostgreSQL `DATABASE_URL`

### 1. Run the Next.js Dashboard & API (`web/`)
```bash
cd web
cp .env.example .env.local
# Set DATABASE_URL, SESSION_SECRET, WORKER_SECRET, OTP_API_KEY, APP_NAME
npm install
npm run dev
```
Open `http://localhost:3000`, create your first account via **Sign Up** (the first registered user is automatically promoted to `admin`).

### 2. Run the WhatsApp Worker Locally (Optional)
*(Not required if your Android Worker APK is already running as the active leader.)*
```bash
cd whatsapp-worker
cp .env.example .env
# Set DATABASE_URL and matching WORKER_SECRET (or CLOUD_API_URL + MOBILE_TOKEN for Cloud SaaS mode)
npm install
npm start
```

---

## Production Deployment ($0 Free Stack)

### Step 1 — Supabase PostgreSQL
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **Connect → Pooler** and copy the PostgreSQL URI (`aws-0-<region>.pooler.supabase.com:6543` — Transaction Mode; if you paste `:5432`, `db.ts` automatically upgrades it to `:6543`).

### Step 2 — Deploy Web Dashboard & APIs on Vercel
1. Import the repository in [vercel.com](https://vercel.com) with **Root Directory** set to `web`.
2. Configure Environment Variables in **Project Settings → Environment Variables**:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Yes | Supabase PostgreSQL Pooler URI (auto-routed to Transaction Mode `:6543`). |
| `SESSION_SECRET` | Yes | Strong random secret used to sign Web cookies & 90-day Mobile `mob.*` tokens. |
| `WORKER_SECRET` | Yes | Shared secret for optional Direct-HTTP/Direct-PG worker deployments. |
| `WORKER_TRANSPORT` | Yes | Set to `bridge` for Mobile APK SaaS workers (or `auto` for hybrid HTTP + Bridge). |
| `OTP_API_KEY` | Optional | Fallback master API key (project keys created in the Dashboard are preferred). |
| `APP_NAME` | Optional | Default sender brand name shown in OTP messages (e.g., `WhatsApp OTP`). |

3. Deploy to Production.

### Step 3 — Build & Release the Standalone Android APK (`mobile-worker-apk/`)
> **Prerequisites:** JDK 17, Android SDK (API 34–36), NDK r27, CMake 3.22.1, Gradle 8.9.

```bash
# 1. Bundle the latest worker engine (worker.cjs) and copy into Android assets
cd whatsapp-worker
node -e "
const esbuild = require('esbuild'), fs = require('fs'), crypto = require('crypto');
esbuild.build({
  entryPoints: ['src/index.js'], bundle: true, platform: 'node', target: 'node20',
  format: 'cjs', outfile: '../web/public/updates/worker.cjs', minify: true,
  define: { 'import.meta.url': JSON.stringify('file:///worker.cjs') }
}).then(() => {
  const buf = fs.readFileSync('../web/public/updates/worker.cjs');
  fs.writeFileSync('../mobile-worker-apk/app/src/main/assets/worker.cjs', buf);
  console.log('SHA-256:', crypto.createHash('sha256').update(buf).digest('hex'));
});
"

# 2. Build the universal zero-secret release APK
cd ../mobile-worker-apk
./gradlew assembleRelease --no-daemon

# 3. Publish APK & updated manifest.json to Vercel CDN (APKs are git-ignored)
cp app/build/outputs/apk/release/app-release.apk ../web/public/updates/otp-worker-v2.0.3.apk
cd ..
vercel --prod --archive=tgz --yes
```

### Step 4 — Publish Silent Worker OTA Updates (Zero APK Reinstall)
Whenever you update `whatsapp-worker/src/*`:
1. Re-bundle `web/public/updates/worker.cjs` and update `workerVersion` + `workerSha256` in `web/public/updates/manifest.json`.
2. Deploy to Vercel (`vercel --prod` or push to `main`).
3. Every running Android phone automatically downloads, SHA-256 verifies, swaps, and hot-restarts the new worker engine within 15 minutes (or in 5 seconds via **Settings → Check Updates**).

---

## Android 24/7 Setup Guide (Recommended 1-Time Checklist)

After installing **OTP Worker (`v2.0.3+`)** from the Dashboard Sidebar:
1. Sign in with your **Portal Email or Phone Number** and password.
2. Open **Settings → 24/7 Server Readiness Checklist** and turn all 4 items green:
   - **Unrestricted Battery** — exempts `OTP Worker` from Android Doze throttling.
   - **Exact Alarms & Reminders** — enables the 60-second self-chaining watchdog guard.
   - **Notifications Allowed** — keeps the foreground service active and enables real-time OTP/update alerts.
   - **OEM Auto-Start / Background** — on **Infinix XOS** (*Phone Master → Auto-start management*), **Xiaomi MIUI/HyperOS**, **Samsung**, **Vivo**, and **OPPO**, toggle **OTP Worker ON**.
3. Pair WhatsApp via **Phone Number Code** (recommended on the same phone — tap **Get 8-Character Code → Copy Code**, then open **WhatsApp → Linked Devices → Link a Device → Link with phone number instead** and paste) or **Scan QR Code**.
4. Leave **Run 24/7 Background Server** ON — you can safely close or background the app and your phone will serve OTPs 24/7.

---

## Troubleshooting

| Symptom | Root Cause & Resolution |
| :--- | :--- |
| **`EMAXCONNSESSION: max clients reached`** | Supabase Session Pooler (`:5432`) caps at 15 clients. `web/src/lib/db.ts` automatically routes `*.pooler.supabase.com` to Transaction Mode (`:6543`). Ensure your deployment is up to date. |
| **Worker goes offline when closing the app on Infinix / Xiaomi / Vivo** | Update to APK **`v2.0.1+`** (static `excludeFromRecents="true"` Clear-All Shield) and enable **Unrestricted Battery** + **OEM Auto-Start** inside **Settings → 24/7 Server Readiness**. |
| **Pairing disconnects right after scanning QR / entering code (`Device was logged out`)** | Tap **Settings → Check Updates** on the phone to pull worker OTA `1.0.0-76d3be71+`, which flushes `creds.update` and caches credentials across WhatsApp's `515 restartRequired` handshake. |
| **Pairing code times out on Web Portal** | Ensure your Android worker is online (`ACTIVE`) and updated to OTA `1.0.0-76d3be71+`. Codes now generate in ~2–5 seconds and sync automatically between the Android App and Web Portal. |

---

## Security Practices

- **Zero Secrets in APK or Git:** `.gitignore` blocks `.env*`, `default_config.json`, keystores, and compiled `.apk` binaries; Gradle strips `default_config.json` from assets even if present locally.
- **Cryptographic Storage:** Passwords use per-user salted `crypto.scryptSync` with `crypto.timingSafeEqual`; OTPs and API keys are stored strictly as SHA-256 hashes (never plaintext).
- **Least-Privilege Tenant Queries:** Every `/api/mobile/*` SQL query binds `auth.user.id` directly from the verified HMAC token rather than trusting client-supplied IDs.

---

## License

Released under the [MIT License](./LICENSE) — © 2026 Shop Verse (`shopverseweb`).
