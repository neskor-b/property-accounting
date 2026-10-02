import { Card, Descriptions, Tag } from 'antd';
import dayjs from 'dayjs';
import type { PersonAttributeDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { genderLabel } from '../../model/person-copy';

type Props = {
  readonly person: ResponsiblePersonDto;
  // Усі реквізити: неактивний показується, лише якщо в особи є його значення.
  readonly attributes: readonly PersonAttributeDto[];
};

export function ResponsiblePersonDetails({ person, attributes }: Props) {
  const valueOf = (attributeId: string) => person.attributeValues.find((entry) => entry.attributeId === attributeId)?.value;
  const shown = attributes.filter((attribute) => attribute.isActive || valueOf(attribute.id) !== undefined);

  return (
    <Card>
      <Descriptions column={2} bordered size="middle">
        <Descriptions.Item label="ПІБ" span={2}>{person.name}</Descriptions.Item>
        <Descriptions.Item label="Стать (для відмінювання)">{genderLabel(person.gender)}</Descriptions.Item>
        <Descriptions.Item label="Стан">
          {person.isActive ? 'Активна' : <Tag aria-label="Неактивний запис">Неактивна</Tag>}
        </Descriptions.Item>
        {shown.map((attribute) => (
          <Descriptions.Item key={attribute.id} label={attribute.isActive ? attribute.name : `${attribute.name} (неактивний)`}>
            {valueOf(attribute.id) ?? '—'}
          </Descriptions.Item>
        ))}
        <Descriptions.Item label="Оновлено">{dayjs(person.updatedAt).format('DD.MM.YYYY HH:mm')}</Descriptions.Item>
      </Descriptions>
    </Card>
  );
}
