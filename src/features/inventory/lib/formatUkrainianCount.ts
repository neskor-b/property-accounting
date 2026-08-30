const pluralRules = new Intl.PluralRules('uk-UA');

export type UkrainianCountForms = Readonly<
  Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
>;

export function formatUkrainianCount(
  count: number,
  forms: UkrainianCountForms,
): string {
  return `${count} ${forms[pluralRules.select(count)] ?? forms.other}`;
}
