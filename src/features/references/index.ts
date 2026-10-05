// Reference catalogs (locations, responsible persons, statuses, accounting books, document
// registers) are configuration read by other features; this feature owns no screen yet (item 9
// of the roadmap adds one). The public API is a read hook other features' `ui`/`pages` genuinely
// consume, and the `ReferenceSelect` field itself, which lets a form create a catalog entry
// without leaving it (§8.7). `useCreateReference` stays internal: only `ReferenceSelect` calls it,
// via a same-feature import.
export { useReferenceOptions, useDeactivateReference, useRenameReference, invalidateReferenceOptions } from './api/reference-api';
export { ReferenceSelect } from './ui/ReferenceSelect';

// Рішення 60: settings-фіча (Задача 4) — цей екран того самого роду, що ReferenceSelect вище:
// одна фіча в застосунку монтує п'ять примірників ReferenceSection (по одному на вкладку) і
// потребує їх ярликів. `referenceCopy` розширює API рівно настільки: ReferenceSection як готова
// панель довідника, і мапа копії — з якої settings-фіча читає лише tabLabel для кожної вкладки,
// решта полів лишається деталлю самого ReferenceSection. Внутрішні хелпери reference-copy.ts, що
// їх не читає жоден зовнішній споживач, не експортуються.
export { ReferenceSection } from './ui/ReferenceSection';
export { referenceCopy } from './lib/reference-copy';

// Модалка з одним полем «Назва» не знає ні виду довідника, ні мутації (рішення 65) — тому нею
// перейменовується й тип операції з панелі фічі `operation-types`. Четвертий реальний споживач.
export { ReferenceNameModal } from './ui/ReferenceNameModal';
