import { ok, type Result } from '../../domain/result';
import type { MergeFailure } from './failures';
import type { LoadedMergeSource, MergeSourceReader } from './ports';

/**
 * Reads the chosen copies one by one; a repeated path is read once. The first
 * copy that cannot be read ends the call with that copy's failure, which names
 * the file.
 */
export async function readMergeSources(
  reader: MergeSourceReader,
  paths: readonly string[],
): Promise<Result<readonly LoadedMergeSource[], MergeFailure>> {
  const copies: LoadedMergeSource[] = [];
  for (const path of new Set(paths)) {
    // Sequential on purpose: each read unpacks a database into the temporary folder.
    const copy = await reader.read(path);
    if (!copy.ok) {
      return copy;
    }
    copies.push(copy.value);
  }
  return ok(copies);
}
