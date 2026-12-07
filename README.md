# WhatsApp OTP System

A self-hosted, 24/7 **WhatsApp QR-based OTP delivery and verification platform** powered by **Next.js 15 (Vercel)**, **Supabase PostgreSQL**, a **Baileys v7 WhatsApp Worker**, and a **Standalone Multi-Phone Android Worker APK** with automatic leader election failover and silent Over-The-Air (OTA) updates.

---

## Architecture Overview

```text
  Your Websites / Apps  ──▶  Vercel (Next.js 15 Dashboard & /api/v1 REST API)
                                       │
                                       ▼
                        Supabase PostgreSQL (24/7 Shared DB)
                     • Users, API Keys, OTPs & Audit Logs
                     • Encrypted WhatsApp Auth Sessions (wa_auth)
                     • Live Session Status & Profile Photos (wa_worker_state)
                     • Job Queue (wa_jobs) & Leader Lease (wa_worker_lease)
                                       ▲
                    ┌──────────────────┴──────────────────┐
                    │                                     │
         Phone 1 (ACTIVE LEADER)              Phone 2+ (HOT STANDBY)
       Standalone Android APK               Standalone Android APK
      (Embedded Node.js + Baileys)         (Takes over in <25s on failover)
```

---

## Key Features

- **Multi-User WhatsApp QR Pairing & Live Profile Picture (DP):**
  - Each dashboard account pairs its own WhatsApp device once via QR code.
  - Connected sessions automatically fetch and display the account's real **WhatsApp Profile Picture (DP)** alongside phone number and display name across the Device Card, Topbar, and Admin Sessions view.
  - Auth credentials persist safely in PostgreSQL (`wa_auth`) across worker restarts and device failovers.
- **24/7 Standalone Android Worker APK (`mobile-worker-apk/`):**
  - Embeds Node.js (`libnode.so`, `arm64-v8a`) and the bundled Baileys worker directly inside an Android app — no always-on PC or paid VPS required.
  - Survives Recents swipe-close (`stopWithTask="false"`, `onTaskRemoved()` auto-revival, 3-minute `AlarmManager` watchdog, boot auto-start, and persisted stats).
- **Multi-Phone High-Availability Failover:**
  - Install the APK on 2 or more Android phones pointing to the same PostgreSQL database.
  - Atomic PostgreSQL lease election (`wa_worker_lease`, 25s TTL) guarantees **only one phone connects to WhatsApp at a time** (zero session conflicts) while standby phones automatically take over if the active phone loses power or internet.
- **Over-The-Air (OTA) Auto-Updates:**
  - **Silent JS Worker Updates:** Phones poll `GET /api/worker-update`, verify exact SHA-256 checksums, atomically swap `worker.cjs`, and hot-restart with automatic 8-second crash rollback.
  - **In-App APK Self-Updater:** Native Android updates trigger a 1-tap download & install banner directly inside the app.
- **Multi-Project API Keys & Standard `/api/v1` Gateway:**
  - Issue scoped API keys (`otp_live_...`) per app with custom brand names, 4- or 6-digit OTPs, expiry windows, CORS origins, and message templates.
  - Built-in security: salted SHA-256 OTP hashing, resend cooldowns, per-number daily limits, `onWhatsApp` validation, and paced send queuing.
- **Modern Dashboard & Audit Logs:**
  - Persistent Light / Dark theme toggle, role-based user management (`admin` / `user`), live OTP test console, and full searchable audit logs with single & bulk delete.
  - Zero-dependency drop-in SDKs in `sdk/` for **JavaScript/TypeScript, Python, PHP, and Flutter**.

---

## Project Structure

```text
otp-system/
├── web/                        # Next.js 15 Admin Dashboard, /api/v1 OTP API & /api/worker-update OTA server
│   ├── public/updates/         # OTA manifest.json + bundled worker.cjs served by Vercel
│   └── src/
│       ├── app/                # App Router pages & API endpoints
│       ├── components/         # Dashboard UI (WhatsAppDeviceCard, OtpConsoleCard, AdminSessionsPanel, etc.)
│       ├── context/            # DashboardContext (auth, live WA status, theme)
│       └── lib/                # PostgreSQL pool, worker HTTP/DB bridge, OTP & auth logic
├── whatsapp-worker/            # Node.js Baileys v7 WhatsApp Worker
│   ├── src/
│   │   ├── index.js            # Express API + Leader Election lifecycle
│   │   ├── whatsapp.js         # Multi-session Baileys pool, QR, DP sync & send queue
│   │   ├── neonBridge.js       # PostgreSQL state sync & wa_jobs polling bridge
│   │   ├── leaderElection.js   # Atomic PostgreSQL lease & node registry
│   │   └── postgresAuthState.js# Persistent PostgreSQL Baileys auth store
│   └── scripts/publish-ota.mjs # Bundles worker.cjs + updates SHA-256 OTA manifest
├── mobile-worker-apk/          # Standalone Android APK (Kotlin + C++ JNI + Node.js arm64-v8a)
│   └── app/src/main/
│       ├── cpp/                # JNI bridge launching embedded libnode.so
│       └── java/com/otpsystem/worker/
│           ├── MainActivity.kt
│           ├── WorkerForegroundService.kt
│           ├── OtaUpdater.kt
│           ├── WorkerConfig.kt
│           ├── WorkerRestartReceiver.kt
│           └── BootReceiver.kt
└── sdk/                        # Drop-in client SDKs (JavaScript, Python, PHP, Flutter)
```

---

## 1. Local Development Setup

### Prerequisites
- **Node.js 20+**
- A free **Supabase** (or Neon) PostgreSQL database connection string (`DATABASE_URL`).
  > **Tip (Supabase):** Use the **Session Pooler** URI (`aws-0-<region>.pooler.supabase.com:5432`) so both IPv4 and IPv6 networks connect reliably.

### Start the Dashboard & API (`web/`)
```bash
cd web
cp .env.example .env.local
# Fill in DATABASE_URL, WORKER_SECRET, OTP_API_KEY, and APP_NAME
npm install
npm run dev
```
Open `http://localhost:3000`, create your admin account via **Sign Up**, and manage your paired WhatsApp devices and API keys.

### Start the WhatsApp Worker Locally (`whatsapp-worker/`)
*(Skip this if your Android Worker APK is already running as the active leader.)*
```bash
cd whatsapp-worker
cp .env.example .env
# Fill in DATABASE_URL and matching WORKER_SECRET
npm install
npm start
```
The local worker listens on `http://localhost:4000` and syncs automatically through PostgreSQL (`ENABLE_NEON_BRIDGE=true`).

---

## 2. Production Deployment ($0 Free Stack)

### Step 1: PostgreSQL Database (Supabase Free Tier)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **Connect → Session Pooler** and copy the PostgreSQL URI (`DATABASE_URL`).
3. All required tables (`users`, `projects`, `otps`, `activity_logs`, `wa_auth`, `wa_worker_state`, `wa_jobs`, `wa_worker_lease`, `wa_worker_nodes`) are created automatically on startup.

### Step 2: Deploy Dashboard & API on Vercel
1. Import this repository in [vercel.com](https://vercel.com) and set **Root Directory** to `web`.
2. Add Environment Variables:
   - `DATABASE_URL` — your Supabase Session Pooler PostgreSQL URI
   - `WORKER_SECRET` — shared secret matching your worker/APK
   - `OTP_API_KEY` — fallback master API key
   - `APP_NAME` — default sender brand name
   - `WORKER_TRANSPORT` — `bridge` (recommended for Mobile APK workers) or `auto`
3. Deploy to production.

### Step 3: Build & Run the Standalone Android Worker APK
1. Ensure JDK 17 and Android SDK (API 34, NDK r27, CMake 3.22.1) are installed.
2. Bundle the latest worker JS:
   ```bash
   cd whatsapp-worker
   node scripts/publish-ota.mjs
   ```
3. *(Optional)* Place your private pre-filled defaults in `mobile-worker-apk/app/src/main/assets/default_config.json` (git-ignored).
4. Build the release APK:
   ```bash
   cd mobile-worker-apk
   ./gradlew assembleRelease
   ```
5. Install `app-release.apk` on one or more Android phones, tap **Allow 24/7 Battery**, lock the app in Recents (recommended on Infinix/Xiaomi/Samsung), and tap **Start Worker**.

---

## 3. Publishing Silent OTA Updates (No APK Reinstall)

Whenever you modify code inside `whatsapp-worker/`:

```bash
# 1. Rebuild worker.cjs + update web/public/updates/manifest.json with new SHA-256
cd whatsapp-worker
node scripts/publish-ota.mjs

# 2. Deploy web/ to Vercel (or push to GitHub main)
```

Every running Android worker phone checks `https://<your-vercel-domain>/api/worker-update` every 15 minutes (or immediately via **Check Updates**), verifies the SHA-256 hash, swaps `worker.cjs`, and restarts cleanly without reinstalling the APK.

---

## 4. REST API Quickstart (`/api/v1`)

Create a project key from the dashboard **API Keys** tab, then call the versioned endpoints:

```bash
# Check WhatsApp connection status
curl "https://your-app.vercel.app/api/v1/status" \
  -H "x-api-key: YOUR_API_KEY"

# Send an OTP
curl -X POST "https://your-app.vercel.app/api/v1/otp/send" \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{"phone": "923001234567", "purpose": "login"}'

# Verify an OTP
curl -X POST "https://your-app.vercel.app/api/v1/otp/verify" \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{"phone": "923001234567", "purpose": "login", "otp": "123456"}'
```

See [sdk/README.md](sdk/README.md) for full response schemas, error codes, and drop-in SDK usage.
