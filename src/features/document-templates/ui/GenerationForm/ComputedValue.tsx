import { InfoCircleOutlined } from '@ant-design/icons';
import { Alert, Button, Input, Tooltip, Typography } from 'antd';
import {
  createContext,
  useContext,
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import type {
  ComputationPreviewDto,
  DocumentTemplateDetailsDto,
  GenerationValuesRequest,
  TemplateFieldKind,
} from '../../../../shared/document-templates/contract';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { computationAt, computationDescription } from '../../model/computed-fields';
import {
  toGenerationValues,
  type CellPath,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import type { TemplateFieldAddressDto } from '../../model/template-field-kinds';
import { TemplateValueInput } from './TemplateValueInput';
import { useTemplateComputationQuery } from '../../api/document-template-api';
import styles from './GenerationForm.module.css';

type PreviewContext = {
  readonly fieldKinds: DocumentTemplateDetailsDto['fieldKinds'];
  readonly preview: ComputationPreviewDto | null;
  readonly error: string | null;
};
const ComputationContext = createContext<PreviewContext | null>(null);

/** Derives preview queries from RHF inputs; computed values never become duplicated form state. */
export function ComputationProvider({
  template,
  children,
}: {
  readonly template: DocumentTemplateDetailsDto;
  readonly children: ReactNode;
}) {
  const { control } = useFormContext<GenerationFormValues>();
  const [fields, lists] = useWatch({ control, name: ['fields', 'lists'] });
  // useDeferredValue needs a stable input until an actual form value changes.
  const values = useMemo(
    () => toGenerationValues(template.form, { fields, lists }),
    [template.form, fields, lists],
  );
  const deferred: GenerationValuesRequest = useDeferredValue(values);
  const enabled = template.fieldKinds.some((setting) => setting.kind === 'COMPUTED');
  const query = useTemplateComputationQuery({ template, values: deferred });
  const preview = enabled ? (query.data ?? null) : null;
  const error = enabled
    ? (publicErrorOf(query.error, 'Не вдалося обчислити значення')?.message ?? null)
    : null;
  // Consumers observe calculated output, not query loading transitions or raw keystrokes.
  const context = useMemo(
    () => ({ fieldKinds: template.fieldKinds, preview, error }),
    [template.fieldKinds, preview, error],
  );
  return <ComputationContext value={context}>{children}</ComputationContext>;
}

/** Returns current preview state to the form's summary and computed cells. */
export function useComputationPreview() {
  const context = useContext(ComputationContext);
  if (!context) throw new Error('ComputationProvider is required');
  return context;
}

/** A read-only calculated output; its tooltip explains the saved operation. */
export function ComputedValue({
  address,
  rowIndex,
  id,
  ariaLabel,
}: {
  readonly address: TemplateFieldAddressDto;
  readonly rowIndex?: number;
  readonly id?: string;
  readonly ariaLabel?: string;
}) {
  const { fieldKinds, preview, error } = useComputationPreview();
  const { control } = useFormContext<GenerationFormValues>();
  const { submitCount } = useFormState({ control });
  const descriptionId = useId();
  const computation = computationAt(fieldKinds, address);
  const message =
    submitCount > 0
      ? preview?.issues.find(
          (issue) =>
            issue.name === address.name &&
            issue.list === computation?.list &&
            (address.list === null || issue.rowIndex === rowIndex),
        )?.message
      : undefined;
  const value =
    address.list === null
      ? preview?.values.fields[address.name]
      : preview?.values.lists[address.list]?.[rowIndex ?? 0]?.[address.name];
  return (
    <div className={styles.markedCell}>
      <div className={styles.cellInput}>
        <Tooltip title={computation ? computationDescription(computation) : 'Обчислюване поле'}>
          <Input
            id={id}
            aria-label={ariaLabel ?? address.name}
            readOnly
            status={message ? 'error' : undefined}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? descriptionId : undefined}
            value={value ?? ''}
            placeholder={error ? 'Помилка обчислення' : preview === null ? 'Обчислення…' : '—'}
            style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}
          />
        </Tooltip>
      </div>
      <ComputationErrorInfo message={message} descriptionId={descriptionId} />
    </div>
  );
}

/** Shows a compact post-submit hint; source details stay in keyboard-accessible tooltips. */
export function ComputationErrors() {
  const { preview, error } = useComputationPreview();
  const { control } = useFormContext<GenerationFormValues>();
  const { submitCount } = useFormState({ control });
  if (error)
    return (
      <Alert type="error" showIcon title="Не вдалося перевірити обчислення" description={error} />
    );
  if (submitCount === 0 || (preview?.issues.length ?? 0) === 0) return null;
  return (
    <Typography.Text type="danger" role="alert">
      Перевірте позначені поля списку. Деталі — у підказці біля поля.
    </Typography.Text>
  );
}

/** Subscribes to one cell's touch state; source errors never change the table's row height. */
export function ComputationSourceInput({
  address,
  rowIndex,
  path,
  kind,
  ariaLabel,
}: {
  readonly address: TemplateFieldAddressDto;
  readonly rowIndex: number;
  readonly path: CellPath;
  readonly kind: TemplateFieldKind;
  readonly ariaLabel: string;
}) {
  const { preview, fieldKinds } = useComputationPreview();
  const { control, getFieldState } = useFormContext<GenerationFormValues>();
  const valuePath = `${path}.value` as const;
  const formState = useFormState({ control, name: valuePath, exact: true });
  const touched = getFieldState(valuePath, formState).isTouched;
  const descriptionId = useId();
  const [editing, setEditing] = useState(false);
  const message =
    !editing && (touched || formState.submitCount > 0)
      ? preview?.issues.find(
          (candidate) =>
            candidate.list === address.list &&
            candidate.name === address.name &&
            candidate.rowIndex === rowIndex,
        )?.message
      : undefined;
  const validation = message ? { message, descriptionId } : undefined;
  const isSource = fieldKinds.some((setting) => {
    if (setting.kind !== 'COMPUTED' || setting.computation.list !== address.list) return false;
    const computation = setting.computation;
    return computation.operation === 'SUM'
      ? computation.column === address.name
      : computation.operation !== 'COUNT' &&
          (computation.left === address.name || computation.right === address.name);
  });
  return (
    <div className={styles.markedCell}>
      <div className={styles.cellInput}>
        <Controller
          name={valuePath}
          control={control}
          render={({ field }) => (
            <TemplateValueInput
              kind={kind}
              variant="filled"
              ariaLabel={ariaLabel}
              field={{
                ...field,
                onBlur: () => {
                  field.onBlur();
                  setEditing(false);
                },
              }}
              validation={validation}
              onFocus={() => setEditing(true)}
            />
          )}
        />
      </div>
      {isSource ? <ComputationErrorInfo message={message} descriptionId={descriptionId} /> : null}
    </div>
  );
}

function ComputationErrorInfo({
  message,
  descriptionId,
}: {
  readonly message: string | undefined;
  readonly descriptionId: string;
}) {
  return (
    <>
      <span className={styles.computationInfo}>
        {message ? (
          <Tooltip title={message} trigger={['hover', 'focus']}>
            <Button
              type="text"
              size="small"
              danger
              icon={<InfoCircleOutlined aria-hidden="true" />}
              aria-label={`Помилка: ${message}`}
              aria-describedby={descriptionId}
            />
          </Tooltip>
        ) : null}
      </span>
      {message ? (
        <span id={descriptionId} hidden>
          {message}
        </span>
      ) : null}
    </>
  );
}
