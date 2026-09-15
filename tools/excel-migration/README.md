# Excel Migration Tool

One-time migration script to populate the property-accounting database from Excel sources.

## Usage

```bash
pnpm migrate --workbook <file> --report <file> --prices <file> --out <file> [--confirm]
```

### Arguments

- `--workbook` (required): Excel workbook with property data and movements
- `--report` (required): JSON file with historical balances for reconciliation
- `--prices` (required): Excel file with price lists for revaluation
- `--out` (required): Output path for the SQLite database
- `--confirm` (optional): Skip confirmation prompt and commit migration

## Output

Creates an SQLite database at the specified path with:
- Imported properties and movements
- Calculated balances reconciled against the historical report
- Prices applied for asset revaluation

## Note

This script is one-time use but remains in the repository as the authoritative way to reproduce the database from source Excel files. It is not part of the application build.
