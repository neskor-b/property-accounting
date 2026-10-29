import { useQuery } from '@tanstack/react-query';
import { Alert, Input, Tooltip, Typography } from 'antd';
import { createContext, useContext, useDeferredValue, useMemo, type ReactNode } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import type {
  ComputationPreviewDto,
  DocumentTemplateDetailsDto,
  GenerationValuesRequest,
} from '../../../../shared/document-templates/contract';
import { invokeAccountingApi, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { computationAt, computationDescription } from '../../model/computed-fields';
import { toGenerationValues, type GenerationFormValues } from '../../model/generation-form-schema';
import type { TemplateFieldAddressDto } from '../../model/template-field-kinds';

type PreviewContext = {
  readonly fieldKinds: DocumentTemplateDetailsDto['fieldKinds'];
  readonly preview: ComputationPreviewDto | null;
  readonly pending: boolean;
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
  const values = useMemo(
    () => toGenerationValues(template.form, { fields, lists }),
    [template.form, fields, lists],
  );
  const deferred: GenerationValuesRequest = useDeferredValue(values);
  const enabled = template.fieldKinds.some((setting) => setting.kind === 'COMPUTED');
  const query = useQuery({
    queryKey: ['template-computations', template.template.id, template.fieldKinds, deferred],
    queryFn: () =>
      invokeAccountingApi(
        () =>
          window.accountingApi.documentTemplates.previewComputations({
            templateId: template.template.id,
            values: deferred,
          }),
        'Не вдалося обчислити значення',
      ),
    enabled,
    retry: false,
    gcTime: 0,
  });
  const stale = JSON.stringify(values) !== JSON.stringify(deferred);
  return (
    <ComputationContext
      value={{
        fieldKinds: template.fieldKinds,
        preview: enabled ? (query.data ?? null) : null,
        pending: enabled && (query.isFetching || stale),
        error: enabled
          ? (publicErrorOf(query.error, 'Не вдалося обчислити значення')?.message ?? null)
          : null,
      }}
    >
      {children}
    </ComputationContext>
  );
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
  const { fieldKinds, preview, pending, error } = useComputationPreview();
  const computation = computationAt(fieldKinds, address);
  const value =
    address.list === null
      ? preview?.values.fields[address.name]
      : preview?.values.lists[address.list]?.[rowIndex ?? 0]?.[address.name];
  return (
    <Tooltip title={computation ? computationDescription(computation) : 'Обчислюване поле'}>
      <Input
        id={id}
        aria-label={ariaLabel ?? address.name}
        readOnly
        value={pending ? '' : (value ?? '')}
        placeholder={pending ? 'Обчислення…' : error ? 'Помилка обчислення' : '—'}
        style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}
      />
    </Tooltip>
  );
}

/** Shows source-specific calculation failures and transport errors beside the generation form. */
export function ComputationErrors() {
  const { preview, error, pending } = useComputationPreview();
  const messages = [...new Set(preview?.issues.map((issue) => issue.message) ?? [])];
  if (error)
    return (
      <Alert type="error" showIcon title="Не вдалося перевірити обчислення" description={error} />
    );
  if (pending || messages.length === 0) return null;
  return (
    <Alert
      type="error"
      showIcon
      title="Перевірте числа для обчислення"
      description={
        <ul>
          {messages.slice(0, 10).map((message) => (
            <li key={message}>
              <Typography.Text>{message}</Typography.Text>
            </li>
          ))}
        </ul>
      }
    />
  );
}

/** Places a calculation's source error next to the editable cell that can fix it. */
export function ComputationSourceError({
  address,
  rowIndex,
}: {
  readonly address: TemplateFieldAddressDto;
  readonly rowIndex: number;
}) {
  const { preview, pending } = useComputationPreview();
  if (pending) return null;
  const issue = preview?.issues.find(
    (candidate) =>
      candidate.list === address.list &&
      candidate.name === address.name &&
      candidate.rowIndex === rowIndex,
  );
  return issue ? (
    <Typography.Text type="danger" role="status">
      {issue.message}
    </Typography.Text>
  ) : null;
}
