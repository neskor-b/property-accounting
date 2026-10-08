import { Link } from '@tanstack/react-router';
import { Card, Descriptions, Space, Typography } from 'antd';
import { FormSection } from '../../../../renderer/lib/components';
import { useReferenceOptions } from '../../../references';
import { genderLabel } from '../../model/person-copy';
import type {
  PersonAttributeDto,
  ResponsiblePersonDto,
} from '../../../../shared/responsible-people/contract';

type Props = {
  readonly person: ResponsiblePersonDto;
  // All requisites: an inactive one is shown only if the person has a value for it.
  readonly attributes: readonly PersonAttributeDto[];
};

const notSpecified = <Typography.Text type="secondary">Не вказано</Typography.Text>;

// The same split into sections as in the form: viewing and editing must look like one page.
export function ResponsiblePersonDetails({ person, attributes }: Props) {
  const valueOf = (attributeId: string) =>
    person.attributeValues.find((entry) => entry.attributeId === attributeId)?.value;
  const locations = useReferenceOptions('LOCATION');
  const assignedLocations = (locations.data ?? []).filter((location) =>
    person.locationIds.includes(location.id),
  );
  const shown = attributes.filter(
    (attribute) => attribute.isActive || valueOf(attribute.id) !== undefined,
  );

  return (
    <Card>
      <FormSection
        title="Особа"
        description="За цим ім'ям особу обирають в операціях і документах з шаблонів."
      >
        <Descriptions
          column={1}
          size="small"
          colon={false}
          styles={{ label: { width: 220 } }}
          style={{ paddingBottom: 24 }}
        >
          <Descriptions.Item label="ПІБ">
            <Typography.Text strong>{person.name}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="Стать (для відмінювання)">
            {genderLabel(person.gender)}
          </Descriptions.Item>
          <Descriptions.Item label="Місця зберігання">
            {assignedLocations.length === 0 ? (
              <Typography.Text type="secondary">Не закріплено</Typography.Text>
            ) : (
              <Space size={[12, 4]} wrap>
                {assignedLocations.map((location) => (
                  <Link
                    key={location.id}
                    to="/settings/locations/$locationId"
                    params={{ locationId: location.id }}
                  >
                    {location.isActive ? location.name : `${location.name} (неактивне)`}
                  </Link>
                ))}
              </Space>
            )}
          </Descriptions.Item>
        </Descriptions>
      </FormSection>
      <FormSection
        title="Реквізити"
        description="Додаткові дані особи: їх можна показувати в таблиці осіб і підставляти в документи з шаблонів."
      >
        {shown.length === 0 ? (
          <Typography.Text type="secondary">Реквізитів ще немає.</Typography.Text>
        ) : (
          <Descriptions column={{ xs: 1, md: 2 }} layout="vertical" size="small" colon={false}>
            {shown.map((attribute) => (
              <Descriptions.Item
                key={attribute.id}
                label={attribute.isActive ? attribute.name : `${attribute.name} (неактивний)`}
              >
                {valueOf(attribute.id) ?? notSpecified}
              </Descriptions.Item>
            ))}
          </Descriptions>
        )}
      </FormSection>
    </Card>
  );
}
