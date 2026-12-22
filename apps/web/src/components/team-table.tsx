'use client';

import {
  departmentLabel,
  DEPARTMENT_CODES,
  type Department,
  type PasswordLink,
  type TeamMember,
} from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { formatTime } from '@/lib/format';
import { send } from '@/lib/send';
import { CopyButton } from './copy-button';
import { Problem } from './problem';
import { Tag } from './tag';
import { useAction } from './use-action';

/** The accounts of all staff. Only admins get here. */
export function TeamTable({ members, ownId }: { members: readonly TeamMember[]; ownId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState<TeamMember | 'new' | null>(null);

  function open(target: TeamMember | 'new') {
    setOpened(target);
    dialog.current?.showModal();
  }

  return (
    <>
      <div className="flex items-center justify-between gap-6 pt-4">
        <h1 className="page-title">Team</h1>
        <button
          type="button"
          className="block-button block-button-primary"
          onClick={() => open('new')}
        >
          Add a person
        </button>
      </div>

      <ul className="sheet mt-5 divide-y divide-line">
        {members.map((member) => (
          <li key={member.id}>
            <button
              type="button"
              aria-label={`Change ${member.fullName}`}
              onClick={() => open(member)}
              className="grid w-full items-center gap-x-6 gap-y-1 px-4 py-4 text-left hover:bg-ink/[0.035] sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_130px_60px]"
            >
              <span>
                <span className="block font-semibold">
                  {member.fullName}
                  {member.id === ownId && ' (you)'}
                </span>
                <span className="block text-sm break-all text-pencil">{member.email}</span>
              </span>
              <span>{accessLabel(member.department)}</span>
              <span>{member.state !== 'ACTIVE' && <Tag state={member.state} />}</span>
              <span className="text-link max-md:hidden">Change</span>
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        onClose={() => setOpened(null)}
        aria-labelledby="person"
        className="m-auto w-[min(560px,calc(100vw-24px))] rounded-[8px] bg-card p-0 text-ink shadow-high"
      >
        {opened !== null && (
          <Person
            member={opened === 'new' ? null : opened}
            isSelf={opened !== 'new' && opened.id === ownId}
            onDone={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </>
  );
}

function accessLabel(department: Department | null): string {
  return department === null ? 'Everything (admin)' : departmentLabel(department);
}

function Person({
  member,
  isSelf,
  onDone,
}: {
  member: TeamMember | null;
  isSelf: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [link, setLink] = useState<PasswordLink | null>(null);
  const [name, setName] = useState(member?.fullName ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const chosen = String(form.get('department') ?? '');
    const fields = { fullName: name, department: chosen === 'ADMIN' || isSelf ? null : chosen };
    if (member === null) {
      void run(
        () => send<PasswordLink>('POST', 'staff', { ...fields, email: form.get('email') }),
        (created) => {
          setLink(created);
          router.refresh();
        },
      );
    } else {
      const active = isSelf || form.get('active') === 'on';
      void run(
        () => send('PATCH', `staff/${member.id}`, { ...fields, active }),
        () => {
          router.refresh();
          onDone();
        },
      );
    }
  }

  if (link !== null) return <LinkCard name={name} link={link} onDone={onDone} />;
  return (
    <form onSubmit={submit} className="p-5 sm:p-8">
      <h2 id="person" className="text-3xl font-extrabold tracking-[-0.03em]">
        {member === null ? 'Add a person' : member.fullName}
      </h2>
      {member !== null && <p className="text-pencil">{member.email}</p>}

      <label htmlFor="fullName" className="mt-6 block font-semibold">
        Full name
      </label>
      <input
        id="fullName"
        className="input mt-1.5"
        required
        minLength={2}
        maxLength={120}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {member === null && (
        <>
          <label htmlFor="email" className="mt-4 block font-semibold">
            Email, used to log in
          </label>
          <input id="email" name="email" type="email" required className="input mt-1.5" />
        </>
      )}
      <label htmlFor="department" className="mt-4 block font-semibold">
        Works with
      </label>
      <select
        id="department"
        name="department"
        required
        disabled={isSelf}
        defaultValue={member === null ? '' : (member.department ?? 'ADMIN')}
        className="input mt-1.5"
      >
        <option value="" disabled>
          Choose a department
        </option>
        {DEPARTMENT_CODES.map((code) => (
          <option key={code} value={code}>
            {departmentLabel(code)}
          </option>
        ))}
        <option value="ADMIN">Everything (admin, also manages the team)</option>
      </select>
      {member !== null && (
        <label className="mt-5 flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            name="active"
            defaultChecked={member.state !== 'OFF'}
            disabled={isSelf}
            className="size-5 accent-ink"
          />
          Can log in
        </label>
      )}
      {isSelf && (
        <p className="text-sm text-pencil">Only another admin can change your own access.</p>
      )}
      <Problem text={error} />
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <button type="submit" disabled={busy} className="block-button block-button-primary">
          {busy ? 'Saving' : member === null ? 'Add this person' : 'Save'}
        </button>
        <button type="button" onClick={onDone} className="text-link min-h-11 font-medium">
          Cancel
        </button>
      </div>
      {member !== null && member.state !== 'OFF' && !isSelf && (
        <div className="mt-6 border-t border-kerb pt-4">
          <p>
            {member.state === 'INVITED'
              ? `${member.fullName} has not chosen a password yet.`
              : 'Forgot the password?'}
          </p>
          <button
            type="button"
            disabled={busy}
            className="text-link min-h-11 font-semibold"
            onClick={() =>
              void run(
                () => send<PasswordLink>('POST', `staff/${member.id}/link`),
                (created) => {
                  setLink(created);
                  router.refresh();
                },
              )
            }
          >
            Make a new password link
          </button>
        </div>
      )}
    </form>
  );
}

function LinkCard({
  name,
  link,
  onDone,
}: {
  name: string;
  link: PasswordLink;
  onDone: () => void;
}) {
  // The part after # never reaches a server, so the secret does not end up in any log.
  const url = `${window.location.origin}/set-password#${link.token}`;
  const until = formatTime(link.expiresAt);
  const copy = (
    <>
      <input
        readOnly
        aria-label="Password link"
        value={url}
        onFocus={(event) => event.target.select()}
        className="input mt-4 font-medium"
      />
      <CopyButton text={url} label="Copy the link" />
      <p className="text-sm text-pencil">
        You cannot see it again after closing this. If it gets lost, make a new one.
      </p>
    </>
  );
  return (
    <div className="p-5 sm:p-8">
      {link.delivery === 'SENT' ? (
        <>
          <h2 id="person" className="text-3xl font-extrabold tracking-[-0.03em]">
            Email sent to {name}
          </h2>
          <p className="mt-3">
            It went to <span className="font-semibold break-all">{link.email}</span>, with a link to
            choose a password. The link works once, until {until}.
          </p>
          <details className="mt-4">
            <summary className="text-link min-h-11 py-2 font-medium">Did it not arrive?</summary>
            <p className="mt-1">
              Ask {name} to look in the spam folder. You can also send this link yourself, to nobody
              else.
            </p>
            {copy}
          </details>
        </>
      ) : (
        <>
          <h2 id="person" className="text-3xl font-extrabold tracking-[-0.03em]">
            Send this link to {name}
          </h2>
          {link.delivery === 'FAILED' && (
            <Problem text="The email could not be sent. Please send the link yourself." />
          )}
          <p className="mt-3">
            For example on WhatsApp. Whoever opens it can choose the password for this account, so
            send it to nobody else. It works once, until {until}.
          </p>
          {copy}
        </>
      )}
      <div className="mt-5">
        <button type="button" onClick={onDone} className="block-button block-button-primary">
          Finished
        </button>
      </div>
    </div>
  );
}
