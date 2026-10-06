import type { MovementPrimitive } from '../../../../shared/schemas';
import {
  operationTypesForPrimitive,
  resolveOperationPrimitive,
} from '../../model/operation-type-scope';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Card, Flex, Form, Space } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { InfoHint } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
import {
  buildOperationFormSchema,
  type OperationFormInput,
  type OperationFormValues,
} from '../../model/operation-form-schema';
import { mechanismCopy } from '../../model/mechanism-copy';
import { operationSaveFailureField } from '../../model/operation-save-failure';
import { useBalancePreview } from '../../model/useBalancePreview';
import { OperationHeaderFields } from '../OperationHeaderFields';
import { OperationHolderFields } from '../OperationHolderFields';
import { OperationLinesFields } from '../OperationLinesFields';
import styles from './OperationForm.module.css';
import { useSaveFailure } from '../../../../renderer/lib/notifications';

type SaveOperation = (values: OperationFormValues, primitive: MovementPrimitive) => Promise<void>;

type OperationFormProps = {
  readonly mode: 'create' | 'edit';
  readonly primitiveScope?: MovementPrimitive | null;
  /** The operation's own type when editing; it still resolves after being deactivated. */
  readonly currentType?: { readonly id: string; readonly primitive: MovementPrimitive } | null;
  readonly defaultValues: OperationFormInput;
  readonly isSaving: boolean;
  /** Receives the validated values and the mechanism they were validated under. */
  readonly onSaveDraft: SaveOperation;
  readonly onSaveAndPost: SaveOperation;
};

export function OperationForm({
  mode,
  primitiveScope = null,
  currentType = null,
  defaultValues,
  isSaving,
  onSaveDraft,
  onSaveAndPost,
}: OperationFormProps) {
  const operationTypes = useOperationTypes();
  const types = operationTypes.data ?? [];
  const scope = mode === 'create' ? primitiveScope : null;
  const availableTypes = operationTypesForPrimitive(types, scope);
  // React Hook Form itself is created once and never `reset` (docs/rules/renderer.md §5 — a failed
  // save keeps entered values), so a plain `useWatch` on this same `control`, further down, is
  // enough to read the currently selected primitive on every render.
  const form = useForm<OperationFormInput, undefined, OperationFormValues>({
    // A custom resolver, not `zodResolver(buildOperationFormSchema({ primitive }))` directly:
    // `primitive` needs the *currently validated* `operationTypeId`, which only exists once this
    // very `useForm()` call returns a `control` — so it cannot be read via `useWatch(control, …)`
    // before this call without a circular reference. Reading `values.operationTypeId` from the
    // resolver's own argument sidesteps that entirely, and — unlike a `useMemo` capturing the
    // primitive known at mount — recomputes it from `operationTypes.data` fresh on every
    // validation call, which is the actual requirement (§3.2: the primitive decides which fields
    // are required, and it can change after mount).
    resolver: (values, context, options) => {
      const primitive = resolveOperationPrimitive({
        types,
        operationTypeId: values.operationTypeId,
        scope,
        currentType,
      });
      if (
        scope !== null &&
        values.operationTypeId !== '' &&
        !availableTypes.some((type) => type.id === values.operationTypeId)
      ) {
        return {
          values: {},
          errors: {
            operationTypeId: { type: 'validate', message: 'Виберіть тип операції для цієї дії' },
          },
        };
      }
      return zodResolver(buildOperationFormSchema({ primitive }))(values, context, options);
    },
    defaultValues,
  });
  const { control, handleSubmit, setError } = form;
  const applySaveFailure = useSaveFailure({ setError, message: 'Не вдалося зберегти операцію' });

  const navigate = useNavigate();
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const selectedPrimitive = resolveOperationPrimitive({
    types,
    operationTypeId,
    scope,
    currentType,
  });
  const copy = mechanismCopy(selectedPrimitive);

  async function submit(values: OperationFormValues, save: SaveOperation): Promise<void> {
    try {
      // The schema requires a type, so this only fails for a type deactivated mid-session that is
      // not the operation's own; it then becomes the generic save notification.
      if (selectedPrimitive === null) throw new Error('Не вдалося визначити тип операції');
      await save(values, selectedPrimitive);
    } catch (error) {
      applySaveFailure(error, operationSaveFailureField);
    }
  }

  // Ant Design's Form supplies layout only (docs/rules/renderer.md §5); React Hook Form owns all
  // state, and two finishing actions (§8.3, крок 7) each carry their own intent instead of one
  // shared `onFinish`.
  return (
    <FormProvider {...form}>
      <Form
        layout="vertical"
        aria-label={mode === 'create' ? 'Форма створення операції' : 'Форма редагування операції'}
        className={styles.form}
      >
        <Space direction="vertical" size="large" className={styles.stack}>
          <Card title="Основні дані" size="small" className={styles.card}>
            <OperationHeaderFields primitiveScope={scope} />
          </Card>

          <Card
            title={
              <Flex align="center" gap={6}>
                {copy.holderCardTitle}
                <InfoHint text={copy.holderHint} />
              </Flex>
            }
            size="small"
            className={styles.card}
          >
            <OperationHolderFields primitive={selectedPrimitive} />
          </Card>

          <OperationLinesCard primitive={selectedPrimitive} />
        </Space>

        <Space className={styles.actions} size="middle">
          <Button onClick={() => navigate({ to: '/operations' })}>Скасувати</Button>
          <Button
            loading={isSaving}
            onClick={handleSubmit((values) => submit(values, onSaveDraft))}
          >
            Зберегти чернетку
          </Button>
          <Button
            type="primary"
            loading={isSaving}
            onClick={handleSubmit((values) => submit(values, onSaveAndPost))}
          >
            {copy.postAction}
          </Button>
          <InfoHint text={copy.draftHint} />
        </Space>
      </Form>
    </FormProvider>
  );
}

// Below `FormProvider`, so the preview reads the form through its context and the per-keystroke
// line state stays out of the form's own render.
function OperationLinesCard({ primitive }: { readonly primitive: MovementPrimitive | null }) {
  const preview = useBalancePreview(primitive);
  return (
    <Card title={mechanismCopy(primitive).linesTitle} size="small" className={styles.card}>
      <OperationLinesFields primitive={primitive} preview={preview} />
    </Card>
  );
}
