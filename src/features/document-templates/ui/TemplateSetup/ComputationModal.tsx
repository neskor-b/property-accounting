import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Flex, Form, Modal, Radio, Select, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import type {
  ComputationDto,
  DocumentTemplateDetailsDto,
} from '../../../../shared/document-templates/contract';
import { computationOperations } from '../../model/computed-fields';
import { fieldKindAt, type TemplateFieldAddressDto } from '../../model/template-field-kinds';

const schema = z
  .object({
    operation: z.enum(['COUNT', 'SUM', 'PRODUCT', 'SUM_PRODUCT']),
    list: z.string().min(1, 'Оберіть список'),
    left: z.string(),
    right: z.string(),
    format: z.enum(['NUMBER', 'QUANTITY', 'MONEY']),
  })
  .superRefine((values, context) => {
    if (values.operation !== 'COUNT' && !values.left)
      context.addIssue({ code: 'custom', path: ['left'], message: 'Оберіть колонку' });
    if ((values.operation === 'PRODUCT' || values.operation === 'SUM_PRODUCT') && !values.right)
      context.addIssue({ code: 'custom', path: ['right'], message: 'Оберіть другу колонку' });
  });
type Values = z.infer<typeof schema>;

/** Owns an isolated RHF draft; saving returns a complete calculation, cancellation changes nothing. */
export function ComputationModal({
  details,
  address,
  initial,
  onSave,
  onClose,
}: {
  readonly details: DocumentTemplateDetailsDto;
  readonly address: TemplateFieldAddressDto;
  readonly initial: ComputationDto | null;
  readonly onSave: (computation: ComputationDto) => void;
  readonly onClose: () => void;
}) {
  const id = useId();
  const { control, handleSubmit, setValue, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    defaultValues: {
      operation: initial?.operation ?? (address.list === null ? 'SUM_PRODUCT' : 'PRODUCT'),
      list:
        initial?.list ??
        address.list ??
        (details.form.lists.length === 1 ? details.form.lists[0].name : ''),
      left:
        initial && 'column' in initial
          ? initial.column
          : initial && 'left' in initial
            ? initial.left
            : '',
      right: initial && 'right' in initial ? initial.right : '',
      format: initial?.format ?? 'MONEY',
    },
  });
  const values = useWatch({ control });
  const operation = values.operation ?? 'SUM_PRODUCT';
  const isProduct = operation === 'PRODUCT' || operation === 'SUM_PRODUCT';
  const list = details.form.lists.find((candidate) => candidate.name === values.list);
  const columns = (list?.columns ?? []).filter((name) => {
    if (address.list === list?.name && name === address.name) return false;
    const kind = fieldKindAt(details.fieldKinds, { list: list?.name ?? null, name });
    return kind === 'TEXT' || kind === 'INVENTORY_PRICE' || kind === 'OPERATION_QUANTITY';
  });
  const options = columns.map((name) => ({ value: name, label: name }));
  const summary =
    operation === 'COUNT'
      ? `Порахувати заповнені рядки списку «${values.list || '…'}».`
      : operation === 'SUM'
        ? `Скласти значення «${values.left || '…'}» списку «${values.list || '…'}».`
        : operation === 'PRODUCT'
          ? `У кожному рядку помножити «${values.left || '…'}» на «${values.right || '…'}».`
          : `Для кожного рядка списку «${values.list || '…'}» помножити «${values.left || '…'}» на «${values.right || '…'}» та скласти результати.`;
  function save(next: Values): void {
    if (next.operation !== 'COUNT' && !columns.includes(next.left)) {
      setError('left', { message: 'Оберіть доступну колонку' });
      return;
    }
    if (
      (next.operation === 'PRODUCT' || next.operation === 'SUM_PRODUCT') &&
      !columns.includes(next.right)
    ) {
      setError('right', { message: 'Оберіть доступну колонку' });
      return;
    }
    const base = { list: next.list, format: next.format };
    onSave(
      next.operation === 'COUNT'
        ? { ...base, operation: 'COUNT' }
        : next.operation === 'SUM'
          ? { ...base, operation: 'SUM', column: next.left }
          : { ...base, operation: next.operation, left: next.left, right: next.right },
    );
  }
  return (
    <Modal
      open
      title={`Обчислення · ${address.name}`}
      width={640}
      onCancel={onClose}
      onOk={() => void handleSubmit(save)()}
      okText="Зберегти обчислення"
      cancelText="Скасувати"
      okButtonProps={{ disabled: details.form.lists.length === 0 }}
    >
      <Form layout="vertical" onFinish={handleSubmit(save)} style={{ marginTop: 20 }}>
        <Form.Item label="Що обчислити?" htmlFor={`${id}-operation`}>
          <Controller
            control={control}
            name="operation"
            render={({ field }) => (
              <Radio.Group
                {...field}
                id={`${id}-operation`}
                onChange={(event) => {
                  field.onChange(event);
                  const next = event.target.value as Values['operation'];
                  setValue(
                    'format',
                    next === 'COUNT' ? 'NUMBER' : next === 'SUM' ? 'QUANTITY' : 'MONEY',
                  );
                }}
              >
                <Flex vertical gap={12}>
                  {(address.list === null
                    ? (['SUM_PRODUCT', 'SUM', 'COUNT'] as const)
                    : (['PRODUCT'] as const)
                  ).map((value) => (
                    <Radio key={value} value={value}>
                      <Flex vertical gap={2}>
                        <Typography.Text strong>
                          {computationOperations[value].label}
                        </Typography.Text>
                        <Typography.Text type="secondary">
                          {computationOperations[value].description}
                        </Typography.Text>
                      </Flex>
                    </Radio>
                  ))}
                </Flex>
              </Radio.Group>
            )}
          />
        </Form.Item>
        {details.form.lists.length === 0 ? (
          <Alert
            type="info"
            showIcon
            title="У шаблоні немає списків"
            description="Додайте повторюваний список із колонками у Word та імпортуйте шаблон."
          />
        ) : null}
        {address.list === null ? (
          <Form.Item
            label="Список-джерело"
            htmlFor={`${id}-list`}
            validateStatus={formState.errors.list ? 'error' : undefined}
            help={formState.errors.list?.message}
          >
            <Controller
              name="list"
              control={control}
              render={({ field }) => (
                <Select
                  {...field}
                  id={`${id}-list`}
                  placeholder="Оберіть список"
                  options={details.form.lists.map((candidate) => ({
                    value: candidate.name,
                    label: candidate.name,
                  }))}
                  onChange={(value) => {
                    field.onChange(value);
                    setValue('left', '');
                    setValue('right', '');
                  }}
                />
              )}
            />
          </Form.Item>
        ) : (
          <Typography.Paragraph type="secondary">
            Поточний список: «{address.list}»
          </Typography.Paragraph>
        )}
        {operation !== 'COUNT' && list ? (
          <>
            <Form.Item
              label={isProduct ? 'Кількість · перший множник' : 'Колонка для підсумку'}
              htmlFor={`${id}-left`}
              validateStatus={formState.errors.left ? 'error' : undefined}
              help={formState.errors.left?.message}
            >
              <Controller
                name="left"
                control={control}
                render={({ field }) => (
                  <Select
                    {...field}
                    value={field.value || undefined}
                    id={`${id}-left`}
                    placeholder="Оберіть колонку"
                    options={options}
                  />
                )}
              />
            </Form.Item>
            {isProduct ? (
              <Form.Item
                label="Ціна · другий множник"
                htmlFor={`${id}-right`}
                validateStatus={formState.errors.right ? 'error' : undefined}
                help={formState.errors.right?.message}
              >
                <Controller
                  name="right"
                  control={control}
                  render={({ field }) => (
                    <Select
                      {...field}
                      value={field.value || undefined}
                      id={`${id}-right`}
                      placeholder="Оберіть колонку"
                      options={options}
                    />
                  )}
                />
              </Form.Item>
            ) : null}
            <Typography.Paragraph type="secondary">
              Доступні текстові колонки, ціна та кількість. Під час заповнення вони мають містити
              числа.
            </Typography.Paragraph>
            {columns.length === 0 ? (
              <Alert
                type="warning"
                showIcon
                title="Немає доступних числових колонок"
                description="Джерелом може бути текст, ціна або кількість. Обчислювані поля не можуть бути джерелами інших обчислень."
              />
            ) : null}
          </>
        ) : null}
        <Form.Item label="Формат результату" htmlFor={`${id}-format`}>
          <Controller
            name="format"
            control={control}
            render={({ field }) => (
              <Select
                {...field}
                id={`${id}-format`}
                options={[
                  { value: 'NUMBER', label: 'Число · 1 250,5' },
                  { value: 'QUANTITY', label: 'Кількість · 1 250,125' },
                  { value: 'MONEY', label: 'Грошова сума · 1 250,00' },
                ]}
              />
            )}
          />
        </Form.Item>
        <Alert
          type="info"
          showIcon
          title="Як рахуватиметься"
          description={
            <Flex vertical gap={8}>
              <span>{summary}</span>
              <Typography.Text type="secondary">
                Умовний приклад: {computationOperations[operation].example}
              </Typography.Text>
              {values.format === 'MONEY' && isProduct ? (
                <Typography.Text type="secondary">
                  Кожна позиція округлюється до копійки перед підсумком.
                </Typography.Text>
              ) : null}
            </Flex>
          }
        />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
          Після збереження обчислення натисніть «Застосувати» в налаштуваннях поля.
        </Typography.Paragraph>
      </Form>
    </Modal>
  );
}
