import type { Result } from '../../domain/result';
import type { LabelSpec } from './label-content';

/** Every label of one PDF, copies already expanded, in print order. */
export type LabelSheet = {
  readonly labels: readonly LabelSpec[];
};

export type LabelWriteFailure = {
  readonly code: 'LABEL_WRITE_FAILURE';
  readonly message: string;
};

/** Turns a sheet into a PDF file at `destinationPath`; knows labels, never inventory. */
export interface LabelSheetWriter {
  write(input: {
    readonly destinationPath: string;
    readonly sheet: LabelSheet;
  }): Promise<Result<void, LabelWriteFailure>>;
}
