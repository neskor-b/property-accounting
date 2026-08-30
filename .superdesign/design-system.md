# Property Accounting Design System

## Product

Desktop Electron application for Ukrainian property accounting. The primary users are operators who need accuracy, auditability and quick comparison rather than decorative consumer UI. Key objects are inventory cards, posted operations and accounting documents.

## Visual foundation

- Keep the existing sober administrative character.
- System UI font only.
- Primary blue `#315A82`; navigation navy `#24384D`; page background `#EEF2F6`.
- White content surfaces, heading/text `#273444`, secondary text `#5D6B7A`.
- Borders `#DDE3EA` with stronger input borders `#C7D0D9`.
- Use 8px radius and very restrained shadows; rely on borders and spacing for hierarchy.
- Content padding 32px inside the persistent 240px sidebar shell.
- Use Ant Design component language and spacing; do not introduce gradients, glass effects, decorative illustrations or a new font.

## Information hierarchy

Object page order: back/title/actions → existing summary card → tabs → focused tab content. Within a tab: concise plain-language summary → primary data view → secondary details on request. Avoid repeating statistics already present in the object summary.

## Inventory tab redesign

### Allocation

Use an analytical table. Columns: location, responsible person, quantity, share and value. Quantitative columns align right. Share combines an exact percentage with a subtle single-color progress bar. Add a compact sentence summary above and a total footer row. Do not hide primary allocation facts in expansion.

### Operation history

Use a rich single-sided vertical timeline, newest first and grouped by month. Each event immediately shows date, operation type, quantity, holder route, textual state, basis document and an explicit link to the operation. Notes are previewed to two lines and can expand. Direction is communicated by icon plus text, never color alone.

### Documents

Use a compact registry table. Columns: document identity (type + number), date, status, signature state, related operation count and explicit open action. Expand a row only for supplementary note and related-operation links.

## Data formatting and accessibility

- Dates display as `DD.MM.YYYY`; timestamps as `DD.MM.YYYY HH:mm`.
- Empty cell is `—`; missing assignee is explicit `Не призначено`.
- Status uses compact textual tags; color is supplementary.
- Provide visible focus, semantic headings and keyboard-operable expansion.
- Do not make the entire row both expandable and navigational; use explicit links/buttons.
- Maintain a desktop minimum of 1024×680. At narrow content widths, structured rows stack into labeled descriptions instead of silently dropping data.

## Motion

Only standard Ant Design 150–200ms state transitions for tab selection, hover and row expansion. No page entrance animation.
