# WhatsApp OTP Service

A lightweight, self-hosted **WhatsApp QR-based OTP delivery and verification platform** built to run on a 100% free cloud stack (**Vercel + Render / Hugging Face Spaces + MongoDB Atlas**).

## Key Features

- **One-Time QR Pairing:** Link a WhatsApp device once from the dashboard; auth credentials automatically persist in MongoDB Atlas across restarts.
- **Multi-Project API Keys:** Generate separate API keys (`otp_live_...`) for each website or app with custom sender names, 4- or 6-digit codes, expiry windows, CORS origins, and custom message templates.
- **Standard Versioned REST API (`/api/v1`):** Clean JSON responses with purpose scoping (`login`, `signup`, `reset_password`), signed `verificationToken`, and machine-readable error codes.
- **Built-in Security & Anti-Abuse:** Salted SHA-256 OTP hashing, 5-minute TTL auto-expiry, 60-second resend cooldown, daily per-number rate limits, WhatsApp registration check (`onWhatsApp`), and a paced send queue.
- **Live Activity Logs & Drop-In SDKs:** Monitor recent delivery/verification events in real time and integrate quickly using zero-dependency SDKs (`sdk/`).

---

## Project Structure

```text
otp-system/
├── web/                # Next.js Admin Dashboard & OTP REST API (Deploy on Vercel)
├── whatsapp-worker/    # Lightweight Baileys v7 WhatsApp Worker (Deploy on Render / HF Spaces)
├── sdk/                # Drop-in SDKs (JavaScript, Python, PHP, Flutter)
└── render.yaml         # Render Blueprint for one-click worker setup
```

---

## 1. Local Setup

### Terminal 1 — Start the WhatsApp Worker
```powershell
cd whatsapp-worker
copy .env.example .env
npm install
npm start
```
The worker runs on `http://localhost:4000`.

### Terminal 2 — Start the Dashboard & API
```powershell
cd web
copy .env.example .env.local
npm install
npm run dev
```
Open `http://localhost:3000`, sign in with your `ADMIN_PASSWORD` from `web/.env.local`, scan the WhatsApp QR code, and start sending OTPs.

---

## 2. Free Production Deployment (Rs. 0 / \$0 Stack)

### Step 1: MongoDB Atlas (Free M0 — 512 MB)
1. Create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Create a database user and allow network access (`0.0.0.0/0`).
3. Copy your `MONGODB_URI` connection string.

### Step 2: Deploy `whatsapp-worker` on Render (Free)
1. Push this repository to GitHub.
2. On [render.com](https://render.com), create a **New Web Service** connected to your repository:
   - **Root Directory:** `whatsapp-worker`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Plan:** `Free`
3. Add environment variables:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = *(your MongoDB Atlas URI)*
   - `MONGODB_DB_NAME` = `otp_system`
   - `WORKER_SECRET` = *(a long random secret)*
4. Copy your deployed worker URL (e.g., `https://whatsapp-otp-worker.onrender.com`).

*(Alternative: Deploy `whatsapp-worker/Dockerfile` to a free Docker Space on Hugging Face Spaces.)*

### Step 3: Keep Worker Awake 24/7 (Free)
1. Create a free account on [cron-job.org](https://cron-job.org).
2. Add a cron job that pings `https://whatsapp-otp-worker.onrender.com/health` every **10 minutes**.

### Step 4: Deploy `web` on Vercel (Free)
1. Import your GitHub repository on [vercel.com](https://vercel.com).
2. Set **Root Directory** to `web`.
3. Add environment variables:
   - `WORKER_URL` = *(your Render worker URL)*
   - `WORKER_SECRET` = *(same secret configured on Render)*
   - `MONGODB_URI` = *(your MongoDB Atlas URI)*
   - `MONGODB_DB_NAME` = `otp_system`
   - `ADMIN_PASSWORD` = *(your strong dashboard password)*
   - `OTP_API_KEY` = *(fallback master API key)*
   - `APP_NAME` = *(your default sender name)*
4. Deploy and open your live Vercel URL!

---

## 3. Integrating External Projects

1. Open the **API Keys** tab in your dashboard and create a key for your project.
2. Copy the matching SDK file from `sdk/` (or use standard HTTP `fetch`/`curl`):

```bash
# Check status
curl "https://your-app.vercel.app/api/v1/status" \
  -H "x-api-key: YOUR_API_KEY"

# Send OTP
curl -X POST "https://your-app.vercel.app/api/v1/otp/send" \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login"}'

# Verify OTP
curl -X POST "https://your-app.vercel.app/api/v1/otp/verify" \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{"phone": "YOUR_PHONE_NUMBER", "purpose": "login", "otp": "USER_ENTERED_OTP"}'
```

See [sdk/README.md](sdk/README.md) for full response codes and SDK documentation.
