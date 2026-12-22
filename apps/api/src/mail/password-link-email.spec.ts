import { describe, expect, it } from 'vitest';
import { passwordLinkEmail } from './password-link-email.js';

const mail = {
  to: { name: 'Sana Malik', address: 'sana@mail.example' },
  isNewAccount: true,
  token: 'the-secret-token',
  expiresAt: '2026-12-25T18:30:00.000Z',
};
const LINK = 'https://inbox.example/set-password#the-secret-token';

describe('passwordLinkEmail', () => {
  it('has the link, with the secret after the #, and says until when it works', () => {
    const { subject, text, html } = passwordLinkEmail(mail, 'https://inbox.example');
    expect(subject).toBe('Set up your One Inbox account');
    expect(text).toContain(`\n${LINK}\n`);
    expect(html).toContain(`href="${LINK}"`);
    for (const version of [text, html]) {
      expect(version).toContain('Hello Sana Malik,');
      expect(version).toContain('sana@mail.example');
      expect(version).toMatch(/until.*Friday,? 25 December at 11:30 pm \(Pakistan time\)/is);
    }
  });

  it('says something else to someone who forgot their password', () => {
    const { subject, text, html } = passwordLinkEmail({ ...mail, isNewAccount: false }, 'http://x');
    expect(subject).toBe('Reset your One Inbox password');
    expect(text).not.toContain('created');
    expect(html).not.toContain('Welcome');
  });

  it('never turns a name into markup', () => {
    const to = { ...mail.to, name: `<img src=x onerror="alert('1')"> & Sons` };
    const { html, text } = passwordLinkEmail({ ...mail, to }, 'https://inbox.example');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; Sons');
    expect(text).toContain(to.name);
  });

  it('brings its logo along and loads nothing from the internet', () => {
    const { html, attachments } = passwordLinkEmail(mail, 'https://inbox.example');
    const [logo] = attachments;
    expect(attachments).toHaveLength(1);
    expect(html).toContain(`src="cid:${logo?.cid ?? ''}"`);
    expect(html).not.toMatch(/src="http/);
    expect(logo?.content.subarray(1, 4).toString()).toBe('PNG');
  });
});
