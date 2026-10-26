import { Button, Card, Divider } from 'antd';
import { FormProvider } from 'react-hook-form';
import { Page } from '../../../../renderer/lib/components';
import { useLabelForm } from '../../model/useLabelForm';
import { LabelCards } from '../../ui/LabelCards';
import { LabelSettings } from '../../ui/LabelSettings';

export function LabelsPage() {
  const { form, submit, isBlocked, isGenerating } = useLabelForm();
  return (
    <Page
      stickyHeader={false}
      backTo="/tools"
      title="Етикетки"
      subtitle="PDF-аркуш A4 зі смужками «номер, назва, QR» для вирізання й наклеювання на майно"
      actions={
        <Button
          type="primary"
          loading={isGenerating}
          disabled={isBlocked}
          onClick={() => void submit()}
        >
          Сформувати PDF
        </Button>
      }
    >
      <FormProvider {...form}>
        <Card>
          <LabelSettings />
          <Divider style={{ margin: '20px 0' }} />
          <LabelCards />
        </Card>
      </FormProvider>
    </Page>
  );
}
