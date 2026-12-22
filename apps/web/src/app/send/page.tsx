import type { ChatView } from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Chat } from '@/components/chat';
import { readApi } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Send us a message',
  description: 'Write to the office of the society, record a voice note or send a photo.',
};

/** Open to everyone: residents, dealers and buyers write here instead of on WhatsApp. */
export default async function SendPage() {
  const chat = await readApi<ChatView>('chat');
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-[680px] items-center justify-between gap-6 px-4 py-2 sm:px-6">
          <span className="text-xl font-extrabold tracking-[-0.03em]">One Inbox</span>
          <Link
            href="/login"
            className="text-link inline-flex min-h-11 items-center text-sm font-medium"
          >
            Staff login
          </Link>
        </div>
      </header>
      <Chat start={chat} />
    </div>
  );
}
