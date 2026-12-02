import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { isMongoConfigured } from '@/lib/mongodb';

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ authenticated: false });
  }

  return NextResponse.json({
    authenticated: true,
    mongoConfigured: isMongoConfigured(),
    appName: process.env.APP_NAME || 'Verification',
  });
}
