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
  const form = useForm<OperationFormInput, undefined, OperationFormValues>({
    // The mechanism decides which fields are required and changes with the chosen type, so the
    // schema is rebuilt on every validation from the values being validated.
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
