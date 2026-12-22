import { describe, expect, it } from 'vitest';
import { CreateMessageSchema, ListMessagesSchema } from './inbox.js';

describe('CreateMessageSchema', () => {
  it('normalises the phone number and treats empty form fields as absent', () => {
    expect(
      CreateMessageSchema.parse({ body: ' Salam ', senderPhone: '0321-4455667', senderEmail: '' }),
    ).toMatchObject({ channel: 'WEB', body: 'Salam', senderPhone: '+923214455667' });
  });

  it.each([
    ['a bad phone number', { senderPhone: '12345' }],
    ['a bad email address', { senderEmail: 'nobody' }],
    ['an unknown channel', { channel: 'FAX' }],
    ['a field the sender must not set', { status: 'COMPLETED' }],
    ['a very long text', { body: 'x'.repeat(10_001) }],
  ])('rejects %s', (_name, value) => {
    expect(CreateMessageSchema.safeParse(value).success).toBe(false);
  });
});

describe('ListMessagesSchema', () => {
  it('reads numbers from the query string and limits the page size', () => {
    expect(ListMessagesSchema.parse({})).toEqual({ page: 1, limit: 10 });
    expect(ListMessagesSchema.parse({ page: '3' }).page).toBe(3);
    for (const page of ['0', '-1', '1.5', 'x', '1000000000000']) {
      expect(ListMessagesSchema.safeParse({ page }).success, page).toBe(false);
    }
    expect(ListMessagesSchema.parse({ limit: '10' }).limit).toBe(10);
    expect(ListMessagesSchema.safeParse({ limit: '1000' }).success).toBe(false);
  });
});
