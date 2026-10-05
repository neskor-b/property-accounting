import { Button, Flex } from 'antd';
import { useState } from 'react';
import type { ReferenceDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { AssignPersonModal } from '../AssignPersonModal';
import { LocationAssignedPeople } from '../LocationAssignedPeople';

type Props = {
  readonly location: ReferenceDto;
  readonly assigned: readonly ResponsiblePersonDto[];
  // Активні особи, ще не закріплені за цим місцем.
  readonly candidates: readonly ResponsiblePersonDto[];
};

// Закріплення виконується одразу, без кнопки «Зберегти»: це дії над парами «місце — особа», а не поля картки.
export function LocationPeopleSection({ location, assigned, candidates }: Props) {
  const [isAssigning, setIsAssigning] = useState(false);

  return (
    <>
      {location.isActive ? (
        <Flex justify="flex-end" style={{ marginBottom: 12 }}>
          <Button onClick={() => setIsAssigning(true)}>Закріпити особу</Button>
        </Flex>
      ) : null}
      <LocationAssignedPeople locationId={location.id} people={assigned} />
      <AssignPersonModal locationId={location.id} candidates={candidates} open={isAssigning} onClose={() => setIsAssigning(false)} />
    </>
  );
}
