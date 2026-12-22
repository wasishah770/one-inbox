'use client';

export default function StaffError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="max-w-xl py-20">
      <h1 className="text-4xl font-bold tracking-tight">The server did not answer</h1>
      <p className="mt-4 text-lg">
        Nothing was lost. Wait a moment and try again. When you run One Inbox on your own computer,
        check that the API and the database are started.
      </p>
      <button type="button" onClick={retry} className="block-button block-button-primary mt-8">
        Try again
      </button>
    </div>
  );
}
