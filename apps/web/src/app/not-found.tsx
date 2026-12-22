import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24">
      <h1 className="text-4xl font-bold tracking-tight">There is nothing at this address</h1>
      <p className="mt-4 text-lg">The message may have been removed, or the link is incomplete.</p>
      <Link href="/" className="block-button block-button-primary mt-8">
        Go to the inbox
      </Link>
    </main>
  );
}
