import { describe, expect, it } from 'vitest';
import {
  MAX_TAGS_PER_RECORD,
  MAX_TAG_LABEL_LENGTH,
  foldTagLabel,
  normalizeTagLabels,
} from '../../src/domain/record-tags/tags';

describe('позначки запису', () => {
  it('зводить пробіли й обрізає краї, зберігаючи порядок введення', () => {
    const result = normalizeTagLabels(['  на  підпис ', 'звірити']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(['на підпис', 'звірити']);
  });

  it('зводить перенос рядка до пробілу, а не відхиляє його', () => {
    const result = normalizeTagLabels(['чекаємо\nнакладну']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(['чекаємо накладну']);
  });

  it('відхиляє позначку, порожню після обрізання', () => {
    const result = normalizeTagLabels(['   ']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TAG_LABEL_REQUIRED');
  });

  it('відхиляє позначку, довшу за межу', () => {
    const result = normalizeTagLabels(['я'.repeat(MAX_TAG_LABEL_LENGTH + 1)]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TAG_LABEL_TOO_LONG');
  });

  it('приймає позначку рівно на межі довжини', () => {
    const result = normalizeTagLabels(['я'.repeat(MAX_TAG_LABEL_LENGTH)]);
    expect(result.ok).toBe(true);
  });

  it('відхиляє перелік, довший за межу кількості', () => {
    const labels = Array.from({ length: MAX_TAGS_PER_RECORD + 1 }, (_, index) => `тег ${index}`);
    const result = normalizeTagLabels(labels);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TOO_MANY_TAGS');
  });

  it('відхиляє повтор без урахування регістру', () => {
    const result = normalizeTagLabels(['Терміново', 'терміново']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('DUPLICATE_TAG_LABEL');
  });

  it('приймає порожній перелік як зняття всіх позначок', () => {
    const result = normalizeTagLabels([]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([]);
  });

  it('згортає регістр українською', () => {
    expect(foldTagLabel('Терміново')).toBe('терміново');
  });
});
