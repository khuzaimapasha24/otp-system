/**
 * WhatsApp OTP Service — Zero-Dependency JS/TS Client SDK
 * Works in: Next.js, Node.js (18+), Express, Remix, React, Vue, Vite
 *
 * Usage:
 *   import { createWhatsAppOtpClient } from './whatsapp-otp.js';
 *
 *   const otp = createWhatsAppOtpClient({
 *     baseUrl: 'https://your-otp-system.vercel.app',
 *     apiKey: process.env.WHATSAPP_OTP_API_KEY,
 *   });
 *
 *   await otp.send('YOUR_PHONE_NUMBER', { purpose: 'login' });
 *   const res = await otp.verify('YOUR_PHONE_NUMBER', 'USER_ENTERED_OTP', { purpose: 'login' });
 *   if (res.verified) { ... }
 */

export function createWhatsAppOtpClient({ baseUrl, apiKey, timeoutMs = 20000 }) {
  if (!baseUrl) throw new Error('baseUrl is required (e.g. https://your-app.vercel.app)');
  if (!apiKey) throw new Error('apiKey is required (generate one from Dashboard -> Connected Projects)');

  const cleanBase = baseUrl.replace(/\/+$/, '');

  async function request(path, method = 'GET', body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${cleanBase}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      return { httpStatus: res.status, ...data };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** Check if API key is valid and WhatsApp is currently online */
    status() {
      return request('/api/v1/status', 'GET');
    },

    /** Send OTP to any WhatsApp number */
    send(phone, options = {}) {
      return request('/api/v1/otp/send', 'POST', {
        phone,
        purpose: options.purpose || 'verification',
        appName: options.appName,
        customMessage: options.customMessage,
        otpLength: options.otpLength,
        expiryMinutes: options.expiryMinutes,
      });
    },

    /** Verify OTP entered by user */
    verify(phone, otp, options = {}) {
      return request('/api/v1/otp/verify', 'POST', {
        phone,
        otp,
        purpose: options.purpose || 'verification',
        requestId: options.requestId,
      });
    },
  };
}
