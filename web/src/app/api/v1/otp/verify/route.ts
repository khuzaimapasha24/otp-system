import { NextRequest } from 'next/server';
import { corsPreflightResponse } from '@/lib/cors';
import { handleVerifyOtp } from '@/lib/otpHandlers';

export async function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req);
}

export async function POST(req: NextRequest) {
  return handleVerifyOtp(req);
}
