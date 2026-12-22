import { describe, expect, it } from 'vitest';
import { errorMessage } from './send';

describe('errorMessage', () => {
  it('shows what the API explains', () => {
    expect(errorMessage(409, '{"message":"Plot A-118 is no longer available"}')).toBe(
      'Plot A-118 is no longer available',
    );
    expect(errorMessage(400, '{"message":["One","Two"]}')).toBe('One. Two');
  });

  it('never shows details of a server fault', () => {
    expect(errorMessage(500, '{"message":"connect ECONNREFUSED 10.0.0.1"}')).not.toMatch(/10\.0/);
    expect(errorMessage(413, '<html>Too large</html>')).toMatch(/went wrong/);
  });
});
