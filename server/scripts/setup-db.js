// npm run db:setup -> wipe and re-seed the database. See src/setup.js.
import { pool } from '../src/db.js';
import { setupDatabase } from '../src/setup.js';

setupDatabase()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
