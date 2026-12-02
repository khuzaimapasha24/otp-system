import { NextRequest } from 'next/server';
import { isAdminAuthenticated } from './auth';
import { isOriginAllowed, jsonWithCors } from './cors';
import { addOtpLog } from './logs';
import {
  checkRateLimit,
  createVerificationToken,
  generateOtpCode,
  isValidPhone,
  normalizePhone,
  normalizePurpose,
  OTP_COOLDOWN_SECONDS,
  OTP_EXPIRY_MINUTES,
  rollbackOtp,
  saveOtp,
  verifyOtpCode,
} from './otpStore';
import {
  extractApiKey,
  PublicProjectApiKey,
  recordProjectUsage,
  resolveProjectByApiKey,
} from './projects';
import { callWorker } from './workerClient';

export interface OtpCallerContext {
  authorized: boolean;
  isAdmin: boolean;
  project: PublicProjectApiKey | null;
}

export async function resolveOtpCaller(req: NextRequest): Promise<OtpCallerContext> {
  const rawKey = extractApiKey(req);
  if (rawKey) {
    const project = await resolveProjectByApiKey(rawKey);
    if (project) {
      return { authorized: true, isAdmin: false, project };
    }
    return { authorized: false, isAdmin: false, project: null };
  }

  if (await isAdminAuthenticated()) {
    return {
      authorized: true,
      isAdmin: true,
      project: {
        id: 'admin-dashboard',
        name: 'Admin Console',
        brandName: process.env.APP_NAME || 'Verification',
        keyPrefix: 'admin',
        active: true,
        otpLength: 6,
        expiryMinutes: OTP_EXPIRY_MINUTES,
        messageTemplate: '',
        allowedOrigins: [],
        usageCount: 0,
        lastUsedAt: null,
        createdAt: new Date(0),
      },
    };
  }

  return { authorized: false, isAdmin: false, project: null };
}

export async function handleSendOtp(req: NextRequest) {
  const caller = await resolveOtpCaller(req);
  if (!caller.authorized || !caller.project) {
    return jsonWithCors(
      req,
      {
        ok: false,
        code: 'INVALID_API_KEY',
        error: 'Unauthorized. Provide a valid x-api-key header or sign in as admin.',
      },
      401
    );
  }

  const project = caller.project;
  if (!caller.isAdmin && !isOriginAllowed(req, project.allowedOrigins)) {
    return jsonWithCors(
      req,
      {
        ok: false,
        code: 'ORIGIN_NOT_ALLOWED',
        error: 'This origin is not permitted for the provided API key.',
      },
      403,
      project.allowedOrigins
    );
  }

  let body: {
    phone?: string;
    purpose?: string;
    appName?: string;
    customMessage?: string;
    otpLength?: number;
    expiryMinutes?: number;
  };
  try {
    body = await req.json();
  } catch {
    return jsonWithCors(
      req,
      { ok: false, code: 'INVALID_JSON', error: 'Invalid JSON request body.' },
      400,
      project.allowedOrigins
    );
  }

  const phone = normalizePhone(body.phone || '');
  const purpose = normalizePurpose(body.purpose);

  if (!isValidPhone(phone)) {
    return jsonWithCors(
      req,
      {
        ok: false,
        code: 'INVALID_PHONE',
        error: 'Enter a valid phone number with country code (e.g., 923001234567).',
      },
      400,
      project.allowedOrigins
    );
  }

  const limit = await checkRateLimit(phone);
  if (!limit.allowed) {
    await addOtpLog({
      projectName: project.name,
      phone,
      purpose,
      action: 'SEND',
      status: 'FAILED',
      code: 'RATE_LIMITED',
      detail: limit.error,
    });
    return jsonWithCors(
      req,
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: limit.error,
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      429,
      project.allowedOrigins
    );
  }

  const otpLength = body.otpLength === 4 || body.otpLength === 6 ? body.otpLength : project.otpLength;
  const expiryMinutes = body.expiryMinutes
    ? Math.min(30, Math.max(1, Number(body.expiryMinutes)))
    : project.expiryMinutes;
  const otp = generateOtpCode(otpLength);
  const appLabel = (body.appName?.trim() || project.brandName || 'Verification').slice(0, 40);

  const template =
    (body.customMessage && body.customMessage.includes('{{OTP}}') ? body.customMessage : '') ||
    (project.messageTemplate && project.messageTemplate.includes('{{OTP}}')
      ? project.messageTemplate
      : '');

  let message: string;
  if (template) {
    message = template
      .replaceAll('{{OTP}}', otp)
      .replaceAll('{{APP}}', appLabel)
      .replaceAll('{{EXPIRY}}', String(expiryMinutes))
      .slice(0, 700);
  } else {
    message =
      `*${appLabel}*\n\n` +
      `Your verification code is: *${otp}*\n` +
      `This code will expire in ${expiryMinutes} ${expiryMinutes === 1 ? 'minute' : 'minutes'}.\n\n` +
      `For your security, do not share this code with anyone.`;
  }

  const saved = await saveOtp({
    phone,
    otp,
    purpose,
    projectId: project.id,
    expiryMinutes,
  });

  const workerRes = await callWorker<{ ok?: boolean; messageId?: string; error?: string }>('/send', {
    method: 'POST',
    body: { phone, message },
    timeoutMs: 25000,
  });

  if (!workerRes.ok) {
    await rollbackOtp(phone, purpose, saved.rateLogId);
    const errText = workerRes.data.error || 'Failed to deliver WhatsApp OTP.';
    const code =
      workerRes.status === 503
        ? 'WHATSAPP_NOT_CONNECTED'
        : workerRes.status === 400
        ? 'NOT_ON_WHATSAPP'
        : 'WORKER_ERROR';

    await addOtpLog({
      projectName: project.name,
      phone,
      purpose,
      action: 'SEND',
      status: 'FAILED',
      code,
      detail: errText,
    });

    return jsonWithCors(
      req,
      { ok: false, code, error: errText },
      workerRes.status,
      project.allowedOrigins
    );
  }

  await Promise.all([
    recordProjectUsage(project.id),
    addOtpLog({
      projectName: project.name,
      phone,
      purpose,
      action: 'SEND',
      status: 'SUCCESS',
      code: 'OTP_SENT',
      detail: `Expires in ${expiryMinutes}m`,
    }),
  ]);

  return jsonWithCors(
    req,
    {
      ok: true,
      code: 'OTP_SENT',
      requestId: saved.requestId,
      phone,
      purpose,
      project: project.name,
      messageId: workerRes.data.messageId || null,
      expiresInSeconds: saved.expiresInSeconds,
      cooldownSeconds: OTP_COOLDOWN_SECONDS,
    },
    200,
    project.allowedOrigins
  );
}

export async function handleVerifyOtp(req: NextRequest) {
  const caller = await resolveOtpCaller(req);
  if (!caller.authorized || !caller.project) {
    return jsonWithCors(
      req,
      {
        ok: false,
        verified: false,
        code: 'INVALID_API_KEY',
        error: 'Unauthorized. Provide a valid x-api-key header or sign in as admin.',
      },
      401
    );
  }

  const project = caller.project;
  if (!caller.isAdmin && !isOriginAllowed(req, project.allowedOrigins)) {
    return jsonWithCors(
      req,
      {
        ok: false,
        verified: false,
        code: 'ORIGIN_NOT_ALLOWED',
        error: 'This origin is not permitted for the provided API key.',
      },
      403,
      project.allowedOrigins
    );
  }

  let body: { phone?: string; otp?: string; purpose?: string; requestId?: string };
  try {
    body = await req.json();
  } catch {
    return jsonWithCors(
      req,
      { ok: false, verified: false, code: 'INVALID_JSON', error: 'Invalid JSON request body.' },
      400,
      project.allowedOrigins
    );
  }

  const phone = normalizePhone(body.phone || '');
  const purpose = normalizePurpose(body.purpose);

  if (!isValidPhone(phone)) {
    return jsonWithCors(
      req,
      { ok: false, verified: false, code: 'INVALID_PHONE', error: 'Enter a valid phone number.' },
      400,
      project.allowedOrigins
    );
  }

  const result = await verifyOtpCode({
    phone,
    otpInput: body.otp || '',
    purpose,
    requestId: body.requestId,
  });

  if (!result.verified) {
    await addOtpLog({
      projectName: project.name,
      phone,
      purpose,
      action: 'VERIFY',
      status: 'FAILED',
      code: result.code,
      detail: result.error,
    });

    return jsonWithCors(
      req,
      {
        ok: false,
        verified: false,
        code: result.code,
        error: result.error,
        remainingAttempts: result.remainingAttempts,
      },
      400,
      project.allowedOrigins
    );
  }

  const verificationToken = createVerificationToken({
    phone,
    purpose,
    projectId: project.id,
  });

  await addOtpLog({
    projectName: project.name,
    phone,
    purpose,
    action: 'VERIFY',
    status: 'SUCCESS',
    code: 'OTP_VERIFIED',
  });

  return jsonWithCors(
    req,
    {
      ok: true,
      verified: true,
      code: 'OTP_VERIFIED',
      phone,
      purpose,
      project: project.name,
      verificationToken,
      message: 'OTP verified successfully.',
    },
    200,
    project.allowedOrigins
  );
}
