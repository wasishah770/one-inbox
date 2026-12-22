import Link from 'next/link';

export default function MessageNotFound() {
  return (
    <div className="max-w-xl py-16">
      <h1 className="text-4xl font-bold tracking-tight">This message is not in your inbox</h1>
      <p className="mt-4 text-lg">
        If you just had it read, it belongs to another department, and they can see it now.
        Otherwise the link may be wrong.
      </p>
      <Link href="/" className="block-button block-button-primary mt-8">
        Go to the inbox
      </Link>
    </div>
  );
}
