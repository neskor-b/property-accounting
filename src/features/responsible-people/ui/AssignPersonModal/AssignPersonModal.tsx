import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { App as AntdApp, Form, Modal, Select, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import { useAssignPersonToLocation } from '../../api/responsible-people-api';

const assignPersonSchema = z.object({
  personId: z.string().min(1, 'Оберіть особу'),
});

type AssignPersonFormValues = z.infer<typeof assignPersonSchema>;

type Props = {
  readonly locationId: string;
  // Активні особи, ще не закріплені за цим місцем.
  readonly candidates: readonly ResponsiblePersonDto[];
  readonly open: boolean;
  readonly onClose: () => void;
};

export function AssignPersonModal({ locationId, candidates, open, onClose }: Props) {
  const { notification } = AntdApp.useApp();
  const fieldId = useId();
  const assignment = useAssignPersonToLocation();
  const { control, formState: { errors }, handleSubmit, reset, setError } = useForm<AssignPersonFormValues>({
    resolver: zodResolver(assignPersonSchema),
    defaultValues: { personId: '' },
  });

  async function submit(values: AssignPersonFormValues): Promise<void> {
    try {
      await assignment.mutateAsync({ locationId, personId: values.personId });
      reset();
      onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося закріпити особу');
      if (failure?.code === 'PERSON_INACTIVE' || failure?.code === 'CATALOG_RECORD_NOT_FOUND') {
        setError('personId', { type: 'server', message: failure.message });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося закріпити особу'));
    }
  }

  function cancel(): void {
    reset();
    onClose();
  }

  return (
    <Modal
      open={open}
      title="Закріпити особу"
      okText="Закріпити"
      cancelText="Скасувати"
      okButtonProps={{ disabled: candidates.length === 0 }}
      confirmLoading={assignment.isPending}
      onOk={() => void handleSubmit(submit)()}
      onCancel={cancel}
      destroyOnHidden
    >
      {candidates.length === 0 ? (
        <Typography.Text type="secondary">
          Немає активних осіб, які ще не закріплені за цим місцем.{' '}
          <Link to="/settings/people/new">Створити особу</Link>
        </Typography.Text>
      ) : (
        <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
          <Form.Item
            label="Відповідальна особа"
            htmlFor={fieldId}
            validateStatus={errors.personId ? 'error' : undefined}
            help={errors.personId?.message}
          >
            <Controller
              name="personId"
              control={control}
              render={({ field }) => (
                <Select
                  id={fieldId}
                  autoFocus
                  placeholder="Оберіть особу"
                  showSearch={{ optionFilterProp: 'label' }}
                  value={field.value === '' ? null : field.value}
                  onChange={(next: string | null) => field.onChange(next ?? '')}
                  onBlur={field.onBlur}
                  options={candidates.map((person) => ({ value: person.id, label: person.name }))}
                />
              )}
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
}
