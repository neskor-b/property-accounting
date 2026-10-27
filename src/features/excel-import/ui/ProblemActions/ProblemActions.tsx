import { Flex, Input, Select, Typography } from 'antd';
import { useFormContext } from 'react-hook-form';
import {
  importFieldTitles,
  type ImportField,
  type RowAction,
  type RowProblem,
} from '../../../../shared/excel-import/contract';
import { rowActionCopy } from '../../lib/excel-import-copy';
import { withOverride, withRowDecision, type ImportFormValues } from '../../model/import-form';

const useCardSeparator = ':';

function candidatesOf(problem: RowProblem): readonly string[] {
  return problem.kind === 'POSSIBLE_DUPLICATE' || problem.kind === 'AMBIGUOUS_CARD'
    ? problem.candidates
    : [];
}

function optionValueOf(action: RowAction): string {
  return action.kind === 'USE_CARD'
    ? `USE_CARD${useCardSeparator}${action.nomenclatureNumber}`
    : action.kind;
}

function actionOf(optionValue: string): RowAction {
  if (optionValue.startsWith(`USE_CARD${useCardSeparator}`)) {
    return { kind: 'USE_CARD', nomenclatureNumber: optionValue.slice('USE_CARD'.length + 1) };
  }
  return { kind: optionValue as Exclude<RowAction['kind'], 'USE_CARD'> };
}

/** The fields a value problem can be fixed in, with the text the file currently has. */
function fixableFields(problem: RowProblem): readonly { field: ImportField; text: string }[] {
  if (problem.kind === 'MISSING_VALUE') {
    return problem.fields.map((field) => ({ field, text: '' }));
  }
  if (problem.kind === 'INVALID_NUMBER') {
    return problem.failures.map((failure) => ({ field: failure.field, text: failure.text }));
  }
  if (problem.kind === 'NUMBER_CELL_LOOKALIKE') {
    return [{ field: problem.field, text: problem.fileNumber }];
  }
  return [];
}

/**
 * The controls of one problem row: a choice among the actions the problem offers (the card to
 * join is one option per candidate) and, for a missing or unreadable value or a number that lost
 * its leading zeros, a field to type the correct one. Writes into the form's decisions and overrides; the review recomputes from them.
 */
export function ProblemActions({ problem }: { readonly problem: RowProblem }) {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const candidates = candidatesOf(problem);
  const options = problem.actions.flatMap((kind) =>
    kind === 'USE_CARD'
      ? candidates.map((number) => ({
          value: `USE_CARD${useCardSeparator}${number}`,
          label: `${rowActionCopy.USE_CARD} №${number}`,
        }))
      : [{ value: kind, label: rowActionCopy[kind] }],
  );
  const fixable = fixableFields(problem);

  return (
    <Flex vertical gap={4}>
      {fixable.map(({ field, text }) => (
        <Input
          key={field}
          size="small"
          aria-label={`${importFieldTitles[field]}, рядок ${problem.row}`}
          addonBefore={importFieldTitles[field]}
          defaultValue={text}
          placeholder="Виправлене значення"
          onBlur={(event) =>
            setValue(
              'overrides',
              withOverride(getValues('overrides'), {
                row: problem.row,
                field,
                value: event.target.value,
              }),
            )
          }
        />
      ))}
      {options.length > 1 ? (
        <Select
          size="small"
          aria-label={`Дія для рядка ${problem.row}`}
          value={optionValueOf(problem.effective)}
          options={options}
          onChange={(optionValue) =>
            setValue(
              'decisions',
              withRowDecision(getValues('decisions'), {
                row: problem.row,
                problem: problem.kind,
                action: actionOf(optionValue),
              }),
            )
          }
          style={{ minWidth: 240 }}
        />
      ) : (
        <Typography.Text type="secondary">{options[0]?.label}</Typography.Text>
      )}
    </Flex>
  );
}
