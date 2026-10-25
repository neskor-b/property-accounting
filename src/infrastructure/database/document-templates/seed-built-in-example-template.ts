import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import type BetterSqlite3 from 'better-sqlite3';
import { builtInExampleTemplateBytes } from './built-in-example-template-bytes';

export const BUILT_IN_TEMPLATE_ID = 'built-in-example-template-v1';
const BUILT_IN_TEMPLATE_NAME = 'Навчальний приклад шаблону';
const BUILT_IN_TEMPLATE_FILE_NAME = 'Навчальний приклад шаблону.docx';

/** Inserts the deletable text-only reference template inside fresh-schema creation. */
export function seedBuiltInExampleTemplate(sqlite: BetterSqlite3.Database): void {
  const sourceBytes = builtInExampleTemplateBytes();
  const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');
  sqlite
    .prepare(
      `INSERT INTO document_templates
        (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
    )
    .run(
      BUILT_IN_TEMPLATE_ID,
      BUILT_IN_TEMPLATE_NAME,
      BUILT_IN_TEMPLATE_FILE_NAME,
      Buffer.from(sourceBytes),
      sourceSha256,
    );
}
