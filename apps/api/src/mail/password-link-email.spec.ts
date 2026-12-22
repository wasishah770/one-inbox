import { describe, expect, it } from 'vitest';
import { passwordLinkEmail } from './password-link-email.js';

const mail = {
  to: { name: 'Sana Malik', address: 'sana@mail.example' },
  isNewAccount: true,
  token: 'the-secret-token',
  expiresAt: '2026-12-25T18:30:00.000Z',
};

describe('passwordLinkEmail', () => {
  it('has the link, with the secret after the #, and says until when it works', () => {
    const { subject, text } = passwordLinkEmail(mail, 'https://inbox.example');
    expect(subject).toBe('Your One Inbox account');
    expect(text).toContain('Hello Sana Malik,');
    expect(text).toContain('\nhttps://inbox.example/set-password#the-secret-token\n');
    expect(text).toMatch(/until Friday,? 25 December at 11:30 pm \(Pakistan time\)/i);
  });

  it('says something else to someone who forgot their password', () => {
    const { subject, text } = passwordLinkEmail({ ...mail, isNewAccount: false }, 'http://x');
    expect(subject).toBe('Your new One Inbox password');
    expect(text).not.toContain('new account');
  });
});
