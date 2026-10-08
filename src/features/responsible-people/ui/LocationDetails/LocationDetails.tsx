import { Card, Descriptions, Tag, Typography } from 'antd';
import { FormSection } from '../../../../renderer/lib/components';
import type { ReferenceDto } from '../../../../shared/references/contract';
import { LocationAssignedPeople } from '../LocationAssignedPeople';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

type Props = {
  readonly location: ReferenceDto;
  readonly assigned: readonly ResponsiblePersonDto[];
};

// The same split into sections as in the form: viewing and editing must look like one page.
export function LocationDetails({ location, assigned }: Props) {
  return (
    <Card>
      <FormSection
        title="Місце"
        description="За цією назвою місце обирають в операціях, документах і фільтрах."
      >
        <Descriptions
          column={1}
          size="small"
          colon={false}
          styles={{ label: { width: 220 } }}
          style={{ paddingBottom: 24 }}
        >
          <Descriptions.Item label="Назва">
            <Typography.Text strong>{location.name}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="Стан">
            {location.isActive ? <Tag color="success">Активне</Tag> : <Tag>Неактивне</Tag>}
          </Descriptions.Item>
        </Descriptions>
      </FormSection>
      <FormSection
        title="Відповідальні особи"
        description="Закріплені особи показуються першими, коли в операції обирають особу для цього місця. На залишки й проведення закріплення не впливає. Змінюються в режимі редагування."
      >
        <LocationAssignedPeople people={assigned} />
      </FormSection>
    </Card>
  );
}
