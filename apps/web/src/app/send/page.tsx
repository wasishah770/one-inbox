import type { ChatView } from '@one-inbox/shared';
import type { Metadata } from 'next';
import { Chat } from '@/components/chat';
import { readApi } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Chat with our office',
  description: 'Write to the office of the society, record a voice note or send a photo.',
};

/** Open to everyone: residents, dealers and buyers write here instead of on WhatsApp. */
export default async function SendPage() {
  return <Chat start={await readApi<ChatView>('chat')} />;
}
