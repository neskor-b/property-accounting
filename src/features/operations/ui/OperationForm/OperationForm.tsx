import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { resolveOperationPrimitive } from '../../model/operation-type-scope';
import { operationFormResolver } from '../../model/operation-form-resolver';
import { Button, Card, Flex, Form, Space } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { InfoHint } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';
import { mechanismTexts } from '../../model/mechanism-texts';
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
  const form = useForm<OperationFormInput, undefined, OperationFormValues>({
    resolver: operationFormResolver({ types, scope, currentType }),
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
  const texts = mechanismTexts(selectedPrimitive);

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
        <Space orientation="vertical" size="large" className={styles.stack}>
          <Card title="Основні дані" size="small" className={styles.card}>
            <OperationHeaderFields primitiveScope={scope} />
          </Card>

          <Card
            title={
              <Flex align="center" gap={6}>
                {texts.holderCardTitle}
                <InfoHint text={texts.holderHint} />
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
            {texts.postAction}
          </Button>
          <InfoHint text={texts.draftHint} />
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
    <Card title={mechanismTexts(primitive).linesTitle} size="small" className={styles.card}>
      <OperationLinesFields primitive={primitive} preview={preview} />
    </Card>
  );
}
