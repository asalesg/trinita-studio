import { NextRequest, NextResponse } from 'next/server';
import { login } from '@/features/auth/actions';

export async function GET(request: NextRequest) {
  await login('cliente');
  return NextResponse.redirect(new URL('/dashboard', request.url));
}
