import { parseArgs } from 'node:util';

type MigrationOptions = {
  readonly workbook: string;
  readonly report: string;
  readonly prices: string;
  readonly out: string;
  readonly confirm: boolean;
};

export function readOptions(argv: readonly string[]): MigrationOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      workbook: { type: 'string' },
      report: { type: 'string' },
      prices: { type: 'string' },
      out: { type: 'string' },
      confirm: { type: 'boolean', default: false },
    },
  });
  for (const key of ['workbook', 'report', 'prices', 'out'] as const) {
    if (!values[key]) {
      throw new Error(`Не вказано обовʼязковий аргумент --${key}`);
    }
  }
  return {
    workbook: values.workbook as string,
    report: values.report as string,
    prices: values.prices as string,
    out: values.out as string,
    confirm: values.confirm === true,
  };
}

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  console.log('Міграція ще не реалізована. Аргументи прийнято:', options);
}

void main();
