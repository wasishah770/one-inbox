// Failure paths against small mail servers on this computer. No email leaves it.
import { createServer, type AddressInfo, type Server } from 'node:net';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SmtpMailer } from './smtp-mailer.js';

const mail = {
  to: { name: 'Sana Malik', address: 'sana@society.pk' },
  isNewAccount: true,
  token: 'the-secret-token',
  expiresAt: '2026-12-25T18:30:00.000Z',
};
const PASSWORD = 'mail-password';

let server: Server | undefined;
const logged = vi.spyOn(Logger.prototype, 'error');

beforeEach(() => {
  logged.mockReset();
});
afterEach(() => {
  server?.close();
  server = undefined;
});

/** Answers every line a mailer sends, and keeps those lines. */
async function mailServer(answer: (line: string) => string) {
  const lines: string[] = [];
  const started = createServer((socket) => {
    socket.on('error', () => undefined);
    socket.write('220 ready\r\n');
    socket.on('data', (data) => {
      for (const line of data.toString().split('\r\n').filter(Boolean)) {
        lines.push(line);
        socket.write(`${answer(line)}\r\n`);
      }
    });
  });
  server = started;
  await new Promise<void>((resolve) => started.listen(0, '127.0.0.1', resolve));
  return { port: (started.address() as AddressInfo).port, lines };
}

const mailer = (port: number) =>
  new SmtpMailer({
    host: '127.0.0.1',
    port,
    address: 'inbox@society.pk',
    password: PASSWORD,
    senderName: 'One Inbox',
    webOrigin: 'http://localhost:3000',
  });

describe('SmtpMailer', () => {
  it('never sends the password or the link to a server without encryption', async () => {
    const { port, lines } = await mailServer((line) =>
      line.startsWith('EHLO') ? '250-hello\r\n250 AUTH PLAIN LOGIN' : '502 not supported',
    );
    await expect(mailer(port).sendPasswordLink(mail)).resolves.toBe('FAILED');
    expect(lines[0]).toMatch(/^EHLO/);
    expect(lines.join('\n')).not.toMatch(/AUTH|MAIL FROM|the-secret-token/);
  });

  it('reports a server that cannot be reached, without secrets in the log', async () => {
    const { port } = await mailServer(() => '');
    await new Promise((resolve) => server?.close(resolve));
    await expect(mailer(port).sendPasswordLink(mail)).resolves.toBe('FAILED');
    const log = JSON.stringify(logged.mock.calls);
    expect(log).toContain('could not be sent');
    expect(log).not.toMatch(/mail-password|the-secret-token|sana@/);
  });

  it('does not even try sample addresses, which cannot receive email', async () => {
    const { port, lines } = await mailServer(() => '250 ok');
    for (const address of ['a@staff.example', 'b@example.com', 'c@mail.test']) {
      const to = { name: 'Sample', address };
      await expect(mailer(port).sendPasswordLink({ ...mail, to })).resolves.toBe('NOT_SENT');
    }
    expect(lines).toEqual([]);
  });
});
