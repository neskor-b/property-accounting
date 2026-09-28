import type { Result } from '../../domain/result';
import type { DocumentStructure, TemplateLayout } from '../../domain/document-templates';

export type MarkingSegment = { offset: number; text: string; bold: boolean; italic: boolean; underline: boolean };
export type MarkingBlock =
  | { kind: 'PARAGRAPH'; paragraph: number; align: 'left' | 'center' | 'right' | 'justify'; numbered: boolean; segments: readonly MarkingSegment[]; textBoxes: readonly (readonly MarkingBlock[])[] }
  | { kind: 'TABLE'; table: number; rows: readonly { cells: readonly { blocks: readonly MarkingBlock[] }[] }[] };
export type MarkingViewDto = { blocks: readonly MarkingBlock[]; notices: readonly string[] };
export type TemplateSourceError = { code: 'TEMPLATE_SOURCE_UNREADABLE'; message: string };
export type TemplateCompileError = { code: 'TEMPLATE_COMPILE_FAILED'; message: string };

export interface DocxTemplateEngine {
  readMarkingView(bytes: Uint8Array): Result<{ view: MarkingViewDto; structure: DocumentStructure }, TemplateSourceError>;
  compile(bytes: Uint8Array, layout: TemplateLayout): Result<Uint8Array, TemplateCompileError>;
  inspect(templateBytes: Uint8Array): Result<void, TemplateCompileError>;
  render(templateBytes: Uint8Array, data: Record<string, unknown>): Result<Uint8Array, TemplateCompileError>;
}
