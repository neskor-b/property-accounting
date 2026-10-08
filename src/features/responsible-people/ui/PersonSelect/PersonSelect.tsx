import { Select, Typography } from 'antd';
import { useResponsiblePeopleQuery } from '../../api/responsible-people-api';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

type PersonSelectProps = {
  readonly id?: string;
  // For a select with no visible label of its own, such as a table cell.
  readonly ariaLabel?: string;
  readonly value: string | null;
  readonly onChange: (person: ResponsiblePersonDto) => void;
  // Attributes whose values are shown under the name and searched together with it.
  readonly attributeIds: readonly string[];
  readonly placeholder?: string;
};

function attributeValuesOf(
  person: ResponsiblePersonDto,
  attributeIds: readonly string[],
): readonly string[] {
  return attributeIds
    .map(
      (attributeId) =>
        person.attributeValues.find((entry) => entry.attributeId === attributeId)?.value ?? '',
    )
    .filter((text) => text !== '');
}

export function PersonSelect({
  id,
  ariaLabel,
  value,
  onChange,
  attributeIds,
  placeholder = 'Оберіть особу',
}: PersonSelectProps) {
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const options = (people.data ?? []).map((person) => {
    const details = attributeValuesOf(person, attributeIds).join(' · ');
    return {
      value: person.id,
      label: person.name,
      details,
      searchText: `${person.name} ${details}`.toLocaleLowerCase('uk-UA'),
    };
  });

  return (
    <Select
      id={id}
      aria-label={ariaLabel}
      showSearch={{
        filterOption: (input, option) =>
          option?.searchText.includes(input.trim().toLocaleLowerCase('uk-UA')) ?? false,
      }}
      placeholder={placeholder}
      loading={people.isLoading}
      status={people.isError ? 'error' : undefined}
      value={value}
      onChange={(personId: string) => {
        const person = people.data?.find((candidate) => candidate.id === personId);
        if (person) onChange(person);
      }}
      options={options}
      optionRender={(option) => (
        <div>
          <div>{option.data.label}</div>
          {option.data.details !== '' && (
            <Typography.Text type="secondary">{option.data.details}</Typography.Text>
          )}
        </div>
      )}
      style={{ width: '100%' }}
    />
  );
}
