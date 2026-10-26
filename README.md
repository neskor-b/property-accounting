# AssetLedger

**Know what you have. See where it is. Keep every movement in view.**

An offline desktop workspace for inventory, movements, responsible people, and supporting documents. Replace scattered spreadsheets with clear balances, connected records, and workflows you can make your own.

**macOS & Windows · Fully offline · Configurable workflows · Ukrainian interface**

![AssetLedger dashboard with inventory totals, unfinished work, and analytics](src/features/help/screenshots/home-dashboard.png)

See current totals, unfinished work, and balance distributions from the home screen.

## What you can do

- **Track your inventory:** record receipts, transfers, disposals, commissioning, and returns to storage.
- **Find answers quickly:** search cards, filter balances, and see who holds what and where.
- **Adapt your workflow:** define your own locations, categories, operation types, document types, and statuses—without code changes.
- **Work with existing records:** import and reconcile Excel files, export XLSX reports, print QR labels, and generate DOCX documents.
- **Keep control of your data:** work locally and move data and configuration between macOS and Windows through backups.

AssetLedger is not tied to a particular industry. You choose the terminology and configuration for your use case. Detailed instructions are available in the app’s **Help** section.

## A closer look

### One inventory card, the full picture

Distribution by location and person, operation history, linked documents, and editable details—all in separate tabs on the same card.

![Inventory card with summary details, tabs, and distribution by location and responsible person](src/features/help/screenshots/inventory-card.png)

### Follow the movements

Review posted operations and drafts, with dates, source and destination details, and supporting document links. Only posted operations change balances.

![Operation journal with posted movements and a draft](src/features/help/screenshots/operations-list.png)

### Keep paperwork connected

Track document references, statuses, and whether paperwork is signed. These are document records, not stored scans or digital signatures.

![Document register with statuses and signature indicators](src/features/help/screenshots/documents-list.png)

### Make it yours

Configure reference lists, required document details, and status sequences. Custom operation types use five fixed accounting mechanisms to keep balance calculations consistent.

![Settings with configurable document types and reference lists](src/features/help/screenshots/settings-document-types.png)

### Everyday tools, in one place

DOCX templates, balances as of a date, turnover reports, data checks, QR labels, Excel reconciliation, and Excel import.

![Tools page showing reporting, document, label, and Excel tools](src/features/help/screenshots/tools.png)

### Your forms, less typing

Connect DOCX template fields to your records and review the values before generating a file. Prepare the layout in Word; configure field filling in AssetLedger.

![DOCX template field configuration](src/features/help/screenshots/template-setup.png)

*Screenshots come from the in-app Help and show test data.*

## Is it right for you?

Built for one person working locally: no server, cloud account, or internet connection needed. There is no multi-user access, synchronization, built-in database encryption, separate edit audit log, or historical price valuation. Keep your own backups and protect your device.

I built AssetLedger for my own daily use and share it with others who find it useful. It is a personal project without a commercial support commitment, and a supporting register rather than a replacement for official records or original paperwork.

## Installing on macOS

1. Download the ZIP (`AssetLedger-darwin-arm64-<version>.zip`) from this repository or obtain it directly from the author.
2. Double-click it; macOS unpacks **AssetLedger.app** next to the archive.
3. Drag **AssetLedger.app** into **Applications** and launch it.

### Updating to a new version

1. Quit AssetLedger (⌘Q).
2. Unpack the new ZIP and drag the new **AssetLedger.app** into **Applications**; choose **Replace** when asked.
3. Launch AssetLedger.

Your data is not stored inside the app: the database lives in `~/Library/Application Support/AssetLedger`, so replacing the app keeps it. Make a backup before updating anyway.

### Why macOS may block the first launch

This project was built for personal use, and I have not set up paid Apple Developer ID signing and notarization. An unidentified-developer warning reflects that missing verification; it does not itself mean malware was detected. Only proceed with a copy from a source you trust.

After trying to open the app, go to **System Settings → Privacy & Security → Open Anyway** and confirm. See [Apple’s instructions](https://support.apple.com/en-gb/102445).

### Terminal alternative

If the settings option does not work, open **Terminal** after copying the app into Applications:

```sh
xattr -dr com.apple.quarantine "/Applications/AssetLedger.app"
```

Then launch the app again. This removes the quarantine attribute only from AssetLedger and its contents; it does not disable Gatekeeper system-wide. Adjust the path if you installed it elsewhere.

If permissions prevent the change and the app is owned by an administrator, use:

```sh
sudo xattr -dr com.apple.quarantine "/Applications/AssetLedger.app"
```

Enter your Mac administrator password when prompted; characters are not displayed. You may need to repeat this after downloading a new version. If macOS explicitly reports detected malware, do not bypass the warning; contact the author.
