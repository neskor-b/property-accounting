import { Form, Typography } from 'antd';
import { useId, useState } from 'react';
import type { GrammaticalCase } from '../../../../shared/document-templates/contract';
import { InventoryItemSelect, useInventorySummariesQuery } from '../../../inventory';
import { PersonSelect, useResponsiblePeopleQuery } from '../../../responsible-people';
import { useInflectionPreviewQuery } from '../../api/document-template-api';
import { inventoryValue, type InventoryFieldKind } from '../../model/template-field-kinds';
import { personPreview, type personSubstituteSetting } from '../../model/template-setup';
import styles from './FieldExample.module.css';

export type ExampleField =
  | {
      readonly source: 'PERSON';
      readonly personSetting: ReturnType<typeof personSubstituteSetting>;
      readonly grammaticalCase: GrammaticalCase;
    }
  | { readonly source: 'INVENTORY'; readonly inventoryKind: InventoryFieldKind };

type Outcome =
  | { readonly status: 'ready'; readonly text: string }
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'empty'; readonly hint: string };

/**
 * One block that lets the user pick a sample person or inventory card and shows how the configured
 * field would read for it. The chosen sample is local to the block and is never saved with the template.
 */
export function FieldExample({ field }: { readonly field: ExampleField }) {
  const subjectId = useId();
  const [personId, setPersonId] = useState<string | null>(null);
  const [itemId, setItemId] = useState('');
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const summaries = useInventorySummariesQuery(itemId === '' ? [] : [itemId]);
  const alphabetical = [...(people.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, 'uk-UA'),
  );
  const person = alphabetical.find((candidate) => candidate.id === personId) ?? alphabetical[0];
  const item = summaries.data?.find((candidate) => candidate.id === itemId) ?? null;
  const preview =
    field.source === 'PERSON' && person
      ? personPreview({ person, ...field.personSetting, grammaticalCase: field.grammaticalCase })
      : null;
  const inflected = useInflectionPreviewQuery(preview?.request ? [preview.request] : []);

  function outcome(): Outcome {
    if (field.source === 'INVENTORY') {
      return item
        ? { status: 'ready', text: inventoryValue(item, field.inventoryKind) }
        : { status: 'empty', hint: 'Оберіть майно, щоб побачити приклад.' };
    }
    if (!preview) return { status: 'empty', hint: 'Немає особи для прикладу.' };
    if (!preview.request) return { status: 'ready', text: preview.nominative };
    if (inflected.isError) return { status: 'failed' };
    if (inflected.isFetching) return { status: 'loading' };
    return { status: 'ready', text: inflected.data?.[0]?.text ?? '' };
  }
  const result = outcome();

  return (
    <section className={styles.example} aria-label="Приклад значення">
      <Form layout="vertical" className={styles.subject}>
        <Form.Item
          label={field.source === 'PERSON' ? 'Особа для прикладу' : 'Майно для прикладу'}
          htmlFor={subjectId}
          style={{ marginBottom: 0 }}
        >
          {field.source === 'PERSON' ? (
            <PersonSelect
              id={subjectId}
              value={person?.id ?? null}
              onChange={(next) => setPersonId(next.id)}
              attributeIds={[]}
            />
          ) : (
            <InventoryItemSelect
              id={subjectId}
              label="Майно для прикладу"
              value={itemId}
              selectedItem={item}
              selectedItemError={itemId === '' ? null : summaries.error}
              onChange={setItemId}
              onBlur={() => undefined}
            />
          )}
        </Form.Item>
      </Form>
      <div className={styles.result} aria-live="polite">
        <Typography.Text type="secondary" className={styles.caption}>
          Так виглядатиме значення
        </Typography.Text>
        {result.status === 'ready' ? (
          <span className={styles.value}>{result.text || '—'}</span>
        ) : result.status === 'loading' ? (
          <Typography.Text type="secondary">Оновлення прикладу…</Typography.Text>
        ) : result.status === 'failed' ? (
          <Typography.Text type="warning">Не вдалося отримати приклад відмінювання.</Typography.Text>
        ) : (
          <Typography.Text type="secondary">{result.hint}</Typography.Text>
        )}
      </div>
    </section>
  );
}
