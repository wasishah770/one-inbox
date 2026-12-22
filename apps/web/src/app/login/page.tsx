import type { Metadata } from 'next';
import { LoginScreen } from '@/components/login-screen';
import { DEMO_LOGINS, DEMO_PASSWORD } from '@/lib/demo-logins';

export const metadata: Metadata = { title: 'Log in' };

export default function LoginPage() {
  const demo =
    process.env.NODE_ENV === 'development'
      ? { logins: DEMO_LOGINS, password: DEMO_PASSWORD }
      : null;
  return <LoginScreen demo={demo} />;
}
