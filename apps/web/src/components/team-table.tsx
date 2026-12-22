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
import { useAction } from './use-action';

const STATES: Readonly<Record<TeamMember['state'], { text: string; mark: string }>> = {
  ACTIVE: { text: 'Can log in', mark: 'bg-ink' },
  INVITED: { text: 'No password yet', mark: 'border-2 border-ink bg-marker' },
  OFF: { text: 'Switched off', mark: 'border-2 border-pencil' },
};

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
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 pt-4">
        <div>
          <h1 className="text-[2.1rem] leading-tight font-extrabold tracking-[-0.035em]">Team</h1>
          <p className="max-w-[64ch] text-pencil">
            Add a person and send them their link. They choose their own password with it.
          </p>
        </div>
        <button
          type="button"
          className="block-button block-button-primary"
          onClick={() => open('new')}
        >
          Add a person
        </button>
      </div>

      <div className="mt-6 bg-card shadow-card">
        <table className="ledger">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Works with</th>
              <th scope="col" className="w-[190px]">
                Account
              </th>
              <th scope="col" className="w-[170px]">
                Last login
              </th>
              <th scope="col" className="w-[130px]">
                <span className="sr-only">Change</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} className={member.state === 'OFF' ? 'text-pencil' : ''}>
                <td>
                  <span className="block font-bold">
                    {member.fullName}
                    {member.id === ownId && ' (you)'}
                  </span>
                  <span className="block text-sm break-all text-pencil">{member.email}</span>
                </td>
                <td>{accessLabel(member.department)}</td>
                <td>
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span aria-hidden className={`size-3 flex-none ${STATES[member.state].mark}`} />
                    {STATES[member.state].text}
                  </span>
                </td>
                <td className="tabular-nums">
                  {member.lastLoginAt === null ? 'Never' : formatTime(member.lastLoginAt)}
                </td>
                <td>
                  <button
                    type="button"
                    className="row-link text-link min-h-11 font-semibold"
                    aria-label={`Change ${member.fullName}`}
                    onClick={() => open(member)}
                  >
                    Change
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dialog
        ref={dialog}
        onClose={() => setOpened(null)}
        aria-labelledby="person"
        className="m-auto w-[min(560px,calc(100vw-24px))] rounded-[3px] bg-card p-0 text-ink shadow-high"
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
      <div className="mt-6 flex flex-wrap items-center gap-5 pb-1">
        <button type="submit" disabled={busy} className="block-button block-button-primary">
          {busy ? 'Saving' : member === null ? 'Add and get the link' : 'Save'}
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
  return (
    <div className="p-5 sm:p-8">
      <h2 id="person" className="text-3xl font-extrabold tracking-[-0.03em]">
        Send this link to {name}
      </h2>
      <p className="mt-3">
        For example on WhatsApp. Whoever opens it can choose the password for this account, so send
        it to nobody else. It works once, until {formatTime(link.expiresAt)}.
      </p>
      <input
        readOnly
        aria-label="Password link"
        value={url}
        onFocus={(event) => event.target.select()}
        className="input mt-5 font-medium"
      />
      <CopyButton text={url} label="Copy the link" />
      <p className="text-sm text-pencil">
        You cannot see it again after closing this. If it gets lost, make a new one.
      </p>
      <div className="mt-5 pb-1">
        <button type="button" onClick={onDone} className="block-button block-button-primary">
          Finished
        </button>
      </div>
    </div>
  );
}
