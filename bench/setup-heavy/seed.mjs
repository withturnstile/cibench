import { PGlite } from '@electric-sql/pglite';

const db = new PGlite('database');
await db.exec(`
  CREATE TABLE projects (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text UNIQUE);
  INSERT INTO projects (name)
    SELECT 'Project ' || lpad(n::text, 5, '0') FROM generate_series(1, 50000) n;
  ANALYZE projects;
`);
await db.close();
