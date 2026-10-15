import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button } from 'antd';
import { useForm, useWatch } from 'react-hook-form';
import { useFailureToast } from '../../../renderer/lib/notifications';
import { maxLabelsPerSheet } from '../../../shared/labels/contract';
import { useGenerateLabelsMutation, useOpenLabelsFileMutation } from '../api/labels-api';
import {
  labelFormDefaults,
  labelFormSchema,
  labelsRequestFrom,
  type LabelFormValues,
} from './label-form-schema';

const generateFailureMessage = 'Не вдалося сформувати етикетки';
const openFailureMessage = 'Не вдалося відкрити файл';

/**
 * Owns the label form and its submit: validation, the mutation and the toast that follows. A
 * dismissed save dialog shows nothing. `isBlocked` repeats the backend's limits for quick
 * feedback — nothing to print, or more labels than one file holds.
 */
export function useLabelForm() {
  const { notification } = AntdApp.useApp();
  const failureToast = useFailureToast();
  const form = useForm<LabelFormValues>({
    resolver: zodResolver(labelFormSchema),
    defaultValues: labelFormDefaults,
  });
  const generate = useGenerateLabelsMutation();
  const openFile = useOpenLabelsFileMutation();
  const isBlocked = useWatch({
    control: form.control,
    name: 'cards',
    compute: (cards) =>
      cards.length === 0 ||
      cards.reduce((sum, card) => sum + (card.copies || 0), 0) > maxLabelsPerSheet,
  });

  async function openGenerated(filePath: string, key: string): Promise<void> {
    try {
      await openFile.mutateAsync(filePath);
      notification.destroy(key);
    } catch (error) {
      failureToast(openFailureMessage)(error);
    }
  }

  const submit = form.handleSubmit(async (values) => {
    try {
      const outcome = await generate.mutateAsync(labelsRequestFrom(values));
      if (outcome.status === 'CREATED') {
        const key = `labels:${outcome.filePath}`;
        notification.success({
          key,
          message: 'Етикетки сформовано',
          description: `${outcome.filePath} · ${outcome.labelCount} етик.`,
          btn: (
            <Button
              size="small"
              type="primary"
              onClick={() => void openGenerated(outcome.filePath, key)}
            >
              Відкрити
            </Button>
          ),
        });
      }
    } catch (error) {
      failureToast(generateFailureMessage)(error);
    }
  });

  return { form, submit, isBlocked, isGenerating: generate.isPending };
}
