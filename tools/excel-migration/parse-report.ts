export type ReportLine = {
  readonly name: string;
  readonly quantity: number;
  readonly person: string;
};

/**
 * Три позиції рапорту користувач уже розніс у книгу №5 руками. Вони є в
 * основній таблиці з тією самою кількістю, тож рапорт їм нічого не додає:
 * вони дістають свій аркуш і не займають місця в послідовності від 75.
 */
export const ALREADY_PLACED: readonly {
  readonly prefix: string;
  readonly sheet: string;
}[] = [
  { prefix: 'OptiLube лубрикант', sheet: '69' },
  { prefix: 'RESCUE SHEET', sheet: '70/2' },
  { prefix: 'TAPE, ADHESIVE, fabric, 2 to 2.5', sheet: '71' },
];

export const REPORT_BOOK_NAME = '№ 5';
export const REPORT_FIRST_PAGE = 75;

/** Аркуші йдуть парами: ціла сторінка, потім її друга половина через скісну. */
export function sheetSequence(count: number, firstPage: number): readonly string[] {
  const sheets: string[] = [];
  let page = firstPage;
  while (sheets.length < count) {
    sheets.push(String(page));
    if (sheets.length < count) sheets.push(`${page}/2`);
    page += 1;
  }
  return sheets;
}

function placedSheetOf(name: string): string | null {
  const found = ALREADY_PLACED.find((entry) => name.startsWith(entry.prefix));
  return found?.sheet ?? null;
}

export function allocateReportSheets(lines: readonly ReportLine[]): readonly {
  readonly line: ReportLine;
  readonly sheet: string;
  readonly alreadyPlaced: boolean;
}[] {
  const fresh = lines.filter((line) => placedSheetOf(line.name) === null);
  const sheets = sheetSequence(fresh.length, REPORT_FIRST_PAGE);
  let next = 0;
  return lines.map((line) => {
    const placed = placedSheetOf(line.name);
    if (placed !== null) return { line, sheet: placed, alreadyPlaced: true };
    const sheet = sheets[next];
    next += 1;
    return { line, sheet, alreadyPlaced: false };
  });
}

export function resolvePersonFullName(short: string, candidates: readonly string[]): string {
  const surname = short.trim().split(/\s+/)[0];
  const matches = candidates.filter((candidate) => candidate.startsWith(surname));
  if (matches.length !== 1) {
    throw new Error(`Прізвище «${surname}» з рапорту дає ${matches.length} збігів у довіднику осіб`);
  }
  return matches[0];
}
