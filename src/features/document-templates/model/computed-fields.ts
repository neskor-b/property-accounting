import type {
  ComputationDto,
  TemplateFieldKindDto,
} from '../../../shared/document-templates/contract';
import type { TemplateFieldAddressDto } from './template-field-kinds';

/** Copy for calculation choices and their explanations, shared by setup and generation views. */
export const computationOperations: Record<
  ComputationDto['operation'],
  { label: string; description: string; example: string }
> = {
  PRODUCT: {
    label: 'Вартість позиції',
    description: 'Помножити два поля поточного рядка.',
    example: '3 × 125,50 = 376,50',
  },
  SUM: {
    label: 'Сума колонки',
    description: 'Скласти значення колонки, наприклад кількість майна.',
    example: '2 + 3 + 5 = 10',
  },
  COUNT: {
    label: 'Кількість позицій',
    description: 'Порахувати заповнені рядки списку.',
    example: 'Три заповнені рядки → 3',
  },
  SUM_PRODUCT: {
    label: 'Загальна вартість',
    description: 'Помножити кількість на ціну в кожному рядку та скласти результати.',
    example: '(2 × 100,00) + (3 × 50,00) = 350,00',
  },
};

/** Finds a complete computation; a missing setting is an unconfigured draft. */
export function computationAt(
  kinds: readonly TemplateFieldKindDto[],
  address: TemplateFieldAddressDto,
): ComputationDto | null {
  const setting = kinds.find(
    (candidate) => candidate.list === address.list && candidate.name === address.name,
  );
  return setting?.kind === 'COMPUTED' ? setting.computation : null;
}

/** A readable explanation without exposing an expression language. */
export function computationDescription(computation: ComputationDto): string {
  const scope = `Список «${computation.list}»`;
  switch (computation.operation) {
    case 'COUNT':
      return `${scope} · кількість заповнених рядків`;
    case 'SUM':
      return `${scope} · сума «${computation.column}»`;
    case 'PRODUCT':
      return `У рядку · «${computation.left}» × «${computation.right}»`;
    case 'SUM_PRODUCT':
      return `${scope} · сума «${computation.left}» × «${computation.right}»`;
  }
}
