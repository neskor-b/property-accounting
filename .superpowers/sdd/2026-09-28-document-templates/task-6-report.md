# Task 6 report — DOCX renderer and engine

## Delivered

- Added `DocxTemplateEngine` and its application-owned marking view and error types. The OOXML reader and compiler now use those types without an application dependency on infrastructure or shared contracts.
- Added `OoxmlDocxTemplateEngine` and a Docxtemplater adapter for inspection and rendering. It uses paragraph loops, line breaks, empty null values, compressed `Uint8Array` output, and typed failures. Inspection loads the installed `InspectModule`; `errorLogging: false` keeps expected malformed-template failures quiet.
- The end-to-end table plus paragraph case exposed two compiler needs: list column marks inside paragraph repeats must replace the selected paragraph range, and table repeats need the explicit `{-w:tr list}` marker to expand even a one-cell row. Both are covered by rendered-output tests.

## Test evidence

- Red: `corepack pnpm@10.34.5 vitest run tests/integration/docx-template-engine.test.ts` failed while the engine module was absent. The initial implementation then exposed a table row that concatenated three values, and a test assertion that assumed line-break XML stayed in one run. The table compiler was corrected; the assertion now checks the actual run sequence for `w:br`.
- Green focused: `corepack pnpm@10.34.5 vitest run tests/integration/docx-template-engine.test.ts tests/integration/docx-template-compiler.test.ts` — 17 tests passed.
- Full gate: `corepack pnpm@10.34.5 typecheck && corepack pnpm@10.34.5 lint && corepack pnpm@10.34.5 test` — all commands passed; 51 test files, 780 tests.
- `git diff --check` — passed.

## Self review

- Required rendered cases pass: one list in a table and paragraph sequence, numbered paragraph repetition, literal braces and XML special characters, multiline `w:br`, and empty values. Invalid ZIP and unclosed loop errors return stable typed failures.
- The compiler's explicit row marker changes compiled template syntax, so the compiler expectation was updated. The rendered result is now asserted independently in the engine test.
- No unrelated Task 5 fallback pairing change was needed. No known remaining concern in Task 6 scope.
