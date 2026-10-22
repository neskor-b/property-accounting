import { Form, Typography } from 'antd';
import { useId, useState } from 'react';
import type { GrammaticalCase } from '../../../../shared/document-templates/contract';
import {
  InventoryItemSelect,
  InventoryShareSelect,
  parseInventoryShareChoiceKey,
  useInventoryShareSource,
  useInventorySummariesQuery,
} from '../../../inventory';
import { PersonSelect, useResponsiblePeopleQuery } from '../../../responsible-people';
import {
  useInflectionPreviewQuery,
  useTemplateServiceValuesQuery,
} from '../../api/document-template-api';
import {
  inventoryValue,
  isShareServiceKind,
  type InventoryFieldKind,
} from '../../model/template-field-kinds';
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
  // A card, or a share for the service start and term; each keeps its own pick.
  const [cardId, setCardId] = useState('');
  const [shareKey, setShareKey] = useState('');
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const shareSelection = field.source === 'INVENTORY' && isShareServiceKind(field.inventoryKind);
  const choice = shareSelection ? parseInventoryShareChoiceKey(shareKey) : null;
  const itemId = choice?.inventoryItemId ?? (shareSelection ? '' : cardId);
  const summaries = useInventorySummariesQuery(itemId === '' ? [] : [itemId]);
  const service = useTemplateServiceValuesQuery(choice === null ? [] : [choice.servedSince]);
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
        ? {
            status: 'ready',
            text: inventoryValue(
              { item, service: service.data?.values[0] ?? null },
              field.inventoryKind,
            ),
          }
        : {
            status: 'empty',
            hint: shareSelection
              ? 'Оберіть майно та частку, щоб побачити приклад.'
              : 'Оберіть майно, щоб побачити приклад.',
          };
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
          label={
            field.source === 'PERSON'
              ? 'Особа для прикладу'
              : shareSelection
                ? 'Майно та частка для прикладу'
                : 'Майно для прикладу'
          }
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
          ) : shareSelection ? (
            <ExampleShareSelect id={subjectId} value={shareKey} onChange={setShareKey} />
          ) : (
            <InventoryItemSelect
              id={subjectId}
              label="Майно для прикладу"
              value={cardId}
              selectedItem={item}
              selectedItemError={cardId === '' ? null : summaries.error}
              onChange={setCardId}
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
          <Typography.Text type="warning">
            Не вдалося отримати приклад відмінювання.
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">{result.hint}</Typography.Text>
        )}
      </div>
    </section>
  );
}

function ExampleShareSelect({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const source = useInventoryShareSource(value);
  return (
    <InventoryShareSelect
      id={id}
      label="Майно та частка для прикладу"
      selection={{ value, disabled: false }}
      source={source}
      onChange={onChange}
      onBlur={() => undefined}
      feedback={{
        placeholder: 'Оберіть майно та частку',
        emptyNotice: (
          <Typography.Text type="secondary">Майна із залишком ще немає.</Typography.Text>
        ),
      }}
    />
  );
}
