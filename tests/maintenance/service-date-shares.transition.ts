import { expect, it } from 'vitest';
import { transitionServiceDateSource } from './service-date-transition-source';

/** Explicit maintenance entry point; excluded from the ordinary test suite and Electron bundle. */
it('creates a verified service-date backup from the explicitly supplied source', async () => {
  const sourcePath = process.env.SERVICE_DATE_SOURCE_PATH;
  const outputPath = process.env.SERVICE_DATE_OUTPUT_PATH;
  if (!sourcePath || !outputPath)
    throw new Error(
      'Задайте SERVICE_DATE_SOURCE_PATH і SERVICE_DATE_OUTPUT_PATH для окремого переходу копії',
    );
  const result = await transitionServiceDateSource({ sourcePath, outputPath });
  console.log(JSON.stringify(result));
  expect(result.ok).toBe(true);
}, 120_000);
