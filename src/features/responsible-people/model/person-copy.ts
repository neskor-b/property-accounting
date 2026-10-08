import type { ResponsiblePersonDto } from '../../../shared/responsible-people/contract';

export const genderLabels: Record<'AUTO' | 'MASCULINE' | 'FEMININE', string> = {
  AUTO: 'Визначати автоматично',
  MASCULINE: 'Чоловіча',
  FEMININE: 'Жіноча',
};

export function genderLabel(gender: ResponsiblePersonDto['gender']): string {
  return genderLabels[gender ?? 'AUTO'];
}
