import { NextRequest, NextResponse } from 'next/server';
import { enterVisitorMode } from '@/features/auth/actions';

export async function GET(request: NextRequest) {
  await enterVisitorMode();
  return NextResponse.redirect(new URL('/dashboard', request.url));
}
