import type { Result } from '../../domain/result';
import type { TemplateMarkupError, TemplateTag } from '../../domain/document-templates';

export type TemplateSourceError = { code: 'TEMPLATE_SOURCE_UNREADABLE'; message: string };
export type TemplateRenderError = { code: 'TEMPLATE_RENDER_FAILED'; message: string };

export interface DocxTemplateEngine {
  readTags(
    bytes: Uint8Array,
  ): Result<readonly TemplateTag[], TemplateSourceError | TemplateMarkupError>;
  render(
    templateBytes: Uint8Array,
    data: Record<string, unknown>,
  ): Result<Uint8Array, TemplateRenderError>;
}
