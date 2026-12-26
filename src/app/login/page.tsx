import React from 'react';
import { getLoginEmployeeOptions } from '@/features/auth/actions';
import LoginPortal from '@/features/auth/components/LoginPortal';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const employees = await getLoginEmployeeOptions();
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return <LoginPortal employees={employees} googleConfigured={googleConfigured} />;
}
