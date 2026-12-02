import { NextRequest } from 'next/server';
import { corsPreflightResponse } from '@/lib/cors';
import { handleSendOtp } from '@/lib/otpHandlers';

export const maxDuration = 60;

export async function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req);
}

export async function POST(req: NextRequest) {
  return handleSendOtp(req);
}
