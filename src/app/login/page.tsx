import React from 'react';
import LoginPortal from '@/features/auth/components/LoginPortal';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const demoModeEnabled = process.env.DISABLE_DEMO_LOGIN !== 'true';
  return <LoginPortal demoModeEnabled={demoModeEnabled} />;
}
