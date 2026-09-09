import { describe, expect, it } from 'vitest';
import { resolveSetupProgress } from '../../src/application/use-cases/home/setup-progress';

const empty = {
  activeStatusCount: 0,
  activeDocumentTypeCount: 0,
  activeOperationTypeCount: 0,
  activeLocationCount: 0,
};

describe('resolveSetupProgress', () => {
  it('reports every step undone on an untouched database', () => {
    expect(resolveSetupProgress(empty)).toEqual({
      complete: false,
      steps: [
        { id: 'statuses', done: false },
        { id: 'document-types', done: false },
        { id: 'operation-types', done: false },
        { id: 'locations', done: false },
      ],
    });
  });

  it('keeps the dependency order regardless of which steps are done', () => {
    const progress = resolveSetupProgress({ ...empty, activeOperationTypeCount: 2 });

    expect(progress.steps.map((step) => step.id)).toEqual([
      'statuses',
      'document-types',
      'operation-types',
      'locations',
    ]);
    expect(progress.steps.find((step) => step.id === 'operation-types')?.done).toBe(true);
    expect(progress.complete).toBe(false);
  });

  it('treats a single active record as enough for its step', () => {
    expect(resolveSetupProgress({ ...empty, activeStatusCount: 1 }).steps[0]).toEqual({
      id: 'statuses',
      done: true,
    });
  });

  it('completes only when all four steps are done', () => {
    expect(
      resolveSetupProgress({
        activeStatusCount: 4,
        activeDocumentTypeCount: 1,
        activeOperationTypeCount: 3,
        activeLocationCount: 1,
      }).complete,
    ).toBe(true);
  });
});
