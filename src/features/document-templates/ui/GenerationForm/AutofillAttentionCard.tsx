import { Button, Card, Flex, Select, Typography } from 'antd';
import { useId } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type { TemplateFormDto } from '../../../../shared/document-templates/contract';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import {
  missingExplanations,
  targetOptionLabel,
  targetQuestion,
  type TemplateSettings,
} from '../../model/operation-autofill';
import type { OperationAutofill } from './useOperationAutofill';
import { useTargetFills, type TargetWithFill } from './useTargetFills';
import styles from './GenerationForm.module.css';

type Props = {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly autofill: OperationAutofill;
  // The document's date, which a date field may take instead of the operation's.
  readonly documentDate: string | null;
};

// Whether a target has a row in the card. Every target with a choice or without a candidate keeps
// its row while the operation stays, so a row never vanishes under the user's focus; a filled one
// shows up only while some of its fields are empty, or when the sources are reviewed.
function hasRow({ target, fill }: TargetWithFill, reviewing: boolean): boolean {
  if (target.kind === 'LIST') return target.resolution.status === 'MISSING';
  if (target.resolution.status !== 'FILLED') return true;
  return (reviewing && target.resolution.options.length > 0) || fill.emptyPaths.length > 0;
}

// What a row says about its target now; a missing candidate is a neutral hint, not an error.
function rowHint({ target, fill }: TargetWithFill, chosen: boolean): string {
  if (target.kind === 'LIST') return `${missingExplanations.LIST} Додайте рядки вручну.`;
  if (fill.origin === 'MANUAL') return 'Заповнено вручну.';
  if (target.resolution.status === 'MISSING') return missingExplanations[target.kind];
  if (fill.origin === 'NONE') return chosen ? 'Значення не підставлено.' : 'Ще не обрано.';
  if (fill.emptyPaths.length > 0)
    return 'Підставлено з операції, але не всі поля отримали значення.';
  return target.resolution.fromSavedChoice
    ? 'Підставлено за попереднім вибором.'
    : 'Підставлено з операції.';
}

/**
 * «Потребують уваги» (specification §8.8 «Подання автозаповнення»): the targets of the chosen
 * operation that offer a choice or have no candidate, with the choice in place and a way to the
 * existing editor for a value to type by hand. Once nothing is left unresolved, or while the
 * sources are reviewed, it is «Джерела заповнення». Not shown when it has no row. Runs under the
 * form's `FormProvider`.
 */
export function AutofillAttentionCard({ form, settings, autofill, documentDate }: Props) {
  const id = useId();
  const { control, setFocus } = useFormContext<GenerationFormValues>();
  const choices = useWatch({ control, name: 'autofill.choices' });
  const fills = useTargetFills({ form, settings, operation: autofill.selected });
  const operation = autofill.selected;
  const rows = fills.filter((entry) => hasRow(entry, autofill.savedChoicesRevealed));
  if (operation === null || rows.length === 0) return null;

  // A list without rows in the operation is explained, never unresolved: rows are added by hand.
  const unresolved = rows.some(
    ({ target, fill }) => target.kind !== 'LIST' && fill.origin === 'NONE',
  );
  const title = unresolved ? 'Потребують уваги' : 'Джерела заповнення';

  return (
    <Card
      size="small"
      className={`${styles.card} ${styles.wide}`}
      title={<span id={`${id}-title`}>{title}</span>}
    >
      <section aria-labelledby={`${id}-title`} aria-describedby={`${id}-explanation`}>
        <Typography.Paragraph id={`${id}-explanation`} type="secondary">
          Оберіть джерела для підстановки або заповніть поля вручну. Порожні поля не заважають
          сформувати документ.
        </Typography.Paragraph>
        <div className={styles.attentionRows}>
          {rows.map(({ target, fill }) => {
            const rowId = `${id}-${target.key}`;
            const hintId = `${rowId}-hint`;
            const hasChoice = target.kind !== 'LIST' && target.resolution.options.length > 0;
            const emptyPath = fill.emptyPaths[0];
            const hint = rowHint({ target, fill }, choices[target.key] !== undefined);
            const emptyNames = fill.emptyPaths.map(
              (path) => form.fields[Number(path.slice('fields.'.length))],
            );
            return (
              <div key={target.key} className={styles.attentionRow}>
                <div className={styles.attentionChoice}>
                  {hasChoice ? (
                    <>
                      <label htmlFor={rowId}>{targetQuestion(target)}</label>
                      <Select
                        id={rowId}
                        aria-describedby={hintId}
                        value={choices[target.key]}
                        placeholder="Оберіть"
                        onChange={(option: string) => void autofill.choose(target.key, option)}
                        options={target.resolution.options.map((option) => ({
                          value: option,
                          label: targetOptionLabel({ target, option, operation, documentDate }),
                        }))}
                        optionRender={(option) => (
                          <span className={styles.optionText}>{option.label}</span>
                        )}
                      />
                    </>
                  ) : (
                    <Typography.Text strong>{target.label}</Typography.Text>
                  )}
                </div>
                <Flex vertical gap={2} id={hintId}>
                  <Typography.Text type="secondary">{hint}</Typography.Text>
                  {emptyNames.length > 0 && fill.origin !== 'NONE' ? (
                    <Typography.Text type="secondary">
                      Не заповнено: {emptyNames.join(', ')}.
                    </Typography.Text>
                  ) : null}
                  {target.kind !== 'LIST' && emptyPath !== undefined ? (
                    <Button
                      type="link"
                      size="small"
                      style={{ paddingInline: 0, alignSelf: 'flex-start' }}
                      aria-label={`Заповнити вручну: ${target.label}`}
                      onClick={() => setFocus(`${emptyPath}.value`)}
                    >
                      Заповнити вручну
                    </Button>
                  ) : null}
                </Flex>
              </div>
            );
          })}
        </div>
      </section>
    </Card>
  );
}
