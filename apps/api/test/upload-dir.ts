import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Created by the tests and deleted after them. */
export const TEST_UPLOAD_DIR = join(tmpdir(), 'one-inbox-test-uploads');
