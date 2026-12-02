# Drop-In Integration SDKs

Zero-dependency client files ready to drop into any web or mobile project:

- `whatsapp-otp.js` — Next.js, Node.js (18+), Express, React, Vue
- `whatsapp_otp.py` — Python (3.8+), Django, FastAPI, Flask
- `whatsapp_otp.php` — Core PHP, Laravel, CodeIgniter, WordPress
- `whatsapp_otp.dart` — Flutter / Dart

## Quick Integration (3 Steps)

1. Sign in to your dashboard and open the **API Keys** tab.
2. Create an API key (`otp_live_...`) for your application with your preferred sender name, code length, and expiry.
3. Store the key in your backend `.env` file and call `/api/v1/otp/send` and `/api/v1/otp/verify` using one of the SDK files above.

## Response Codes

| Code | Description |
| :--- | :--- |
| `OTP_SENT` | Verification code delivered via WhatsApp |
| `OTP_VERIFIED` | Code verified and invalidated; signed `verificationToken` returned |
| `INVALID_API_KEY` | Missing, invalid, or paused API key |
| `INVALID_PHONE` | Phone number format is invalid |
| `RATE_LIMITED` | Cooldown (60s) or daily limit reached (check `retryAfterSeconds`) |
| `OTP_EXPIRED` | Verification code has expired |
| `OTP_INVALID` | Incorrect code entered (check `remainingAttempts`) |
| `MAX_ATTEMPTS_EXCEEDED` | Maximum attempts reached; user must request a new code |
| `WHATSAPP_NOT_CONNECTED` | No active WhatsApp device linked in the dashboard |
| `NOT_ON_WHATSAPP` | Target phone number is not registered on WhatsApp |
| `ORIGIN_NOT_ALLOWED` | Request origin is not listed in the project's `allowedOrigins` |
