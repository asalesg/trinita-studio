import React from 'react';
import LoginPortal from '@/features/auth/components/LoginPortal';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const demoModeEnabled = process.env.DISABLE_DEMO_LOGIN !== 'true';
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return (
    <LoginPortal
      demoModeEnabled={demoModeEnabled}
      googleConfigured={googleConfigured}
    />
  );
}
