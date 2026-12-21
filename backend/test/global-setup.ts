import { execSync } from 'child_process';
import { rmSync } from 'fs';
import { join } from 'path';

/** Once before all test files: a fresh, empty test database. */
export default function globalSetup() {
  const root = join(__dirname, '..');
  // Deleting the file is the reset (no destructive prisma command needed).
  for (const f of ['test.db', 'test.db-journal']) {
    rmSync(join(root, 'prisma', f), { force: true });
  }
  rmSync(join(root, 'test-uploads'), { recursive: true, force: true });
  execSync('npx prisma db push --skip-generate', {
    cwd: root,
    env: { ...process.env, DATABASE_URL: 'file:./test.db' },
    stdio: 'ignore',
  });
}
