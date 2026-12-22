import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const hanken = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-hanken' });

export const metadata: Metadata = {
  title: { default: 'One Inbox', template: '%s | One Inbox' },
  description: 'Review, correct and confirm records drafted from incoming messages.',
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: '#d9d8d2' };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={hanken.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
