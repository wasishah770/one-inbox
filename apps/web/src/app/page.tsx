import { DEPARTMENT_CODES, departmentLabel } from '@one-inbox/shared';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">One Inbox</h1>
      <p className="mt-2 text-slate-600">
        Messages are read, routed to a department and drafted as records for staff to confirm.
      </p>
      <h2 className="mt-10 text-sm font-medium uppercase tracking-wide text-slate-500">
        Departments
      </h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {DEPARTMENT_CODES.map((code) => (
          <li key={code} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            {departmentLabel(code)}
          </li>
        ))}
      </ul>
    </main>
  );
}
