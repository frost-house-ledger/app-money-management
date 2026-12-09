# Data Backup and Restore

HouseLedger stores finance data locally by default. Backups are the user's responsibility, especially before upgrading, migrating to another device, or enabling LAN synchronisation.

## Stored data

### Desktop

Tauri stores application data in its app data directory. The exact path varies by operating system:

- Windows: `%APPDATA%/HouseLedger` or `%LOCALAPPDATA%/HouseLedger`
- macOS: `~/Library/Application Support/HouseLedger`
- Linux: `~/.config/HouseLedger`

The main files are:

| File | Contents |
| --- | --- |
| `ledger.sqlite` | Daily entries, history, and other relational data |
| `recurring-items.json` | Monthly recurring entries |
| `categories.json` | User category definitions and ordering |


### Android

The Android build uses Capacitor SQLite. The database is stored in the application's private storage and is not directly accessible as a normal user file. Use CSV export or LAN synchronisation to move data from Android.


## CSV backup

CSV export is the recommended user-facing backup method because it can be stored outside the application directory and inspected before restoration.

The application supports these scopes:

- `daily`: daily entries only
- `monthly`: recurring entries only
- `all`: daily entries and recurring entries

Exported files use the pattern `amm-<scope>-backup-YYYY-MM-DD.csv`.

Keep exported files in a secure location. CSV files are not encrypted and may contain amounts, titles, notes, and category information.

<a id="csv-import-export"></a>

## CSV import formats

CSV import supports two formats:

1. **Legacy format (`format.csv` layout)**: for importing daily entries prepared in another finance app or spreadsheet.
2. **HouseLedger backup format**: for restoring daily and monthly data exported by the app. A `record_scope` column identifies each row's scope.

### Legacy format template

[Download format.csv](../format.csv)

| Column | Required | Contents and format |
| --- | --- | --- |
| `date` | Yes | Date in `YYYY-MM-DD` format (for example, `2026-05-08`) |
| `type` | Yes | `expense` or `income`. `expense` imports as an app expense; `income` imports as income |
| `title` | Yes | Entry title |
| `price` or `amount` | One is required | Non-negative number; enter without thousands separators or currency symbols |
| `category` | No | Category ID, such as `food`, `transport`, or `utilities`. Unknown IDs are added as new categories |
| `description` or `note` | No | Note |

Column names are case-insensitive. Use lowercase category IDs, not localized display names. The legacy format does not preserve investment as a separate entry type. To restore app backups that include investments, use the HouseLedger backup format.

CSV files use UTF-8 and comma-separated values. Quote fields containing commas or quotation marks according to CSV rules; escape a quotation mark by doubling it (`""`). Avoid line breaks inside cells.

### HouseLedger backup format

Import files exported by HouseLedger without manually changing their headers or `record_scope` values. The main columns are:

| Column | Purpose |
| --- | --- |
| `record_scope` | `daily` entry or `monthly` recurring item |
| `type`, `title`, `amount` | Entry type, title, and amount |
| `entry_date` | Daily entry date (`YYYY-MM-DD`) |
| `start_month`, `end_month` | Recurring item's start and end (`YYYY-MM`). End month may be empty |
| `category_id`, `category_name_jp`, `category_name_en`, `category_name_de`, `category_icon` | Category information |
| `note` | Daily entry note |
| `id`, `sync_id`, `created_at`, `updated_at` | Record identity, sync, and timestamps |


## Restore from CSV

1. Export a fresh backup from the current installation before importing anything.
2. Check the CSV format and columns. For a legacy CSV, use the template above.
3. Import the CSV from the application import action.
4. Review the daily and monthly screens after import.
5. Check a few totals and categories against the original backup.

Daily entries with content identical to existing entries are skipped during import. Create a backup before importing.

Avoid opening and resaving CSV files in spreadsheet software if possible. It may change dates, numeric precision, encoding, or column names.


## Direct Desktop backup

For a complete Desktop backup, close HouseLedger first and copy the entire app data directory to a secure location. Copying an open SQLite database can produce an inconsistent backup because SQLite uses WAL journalling.

Restore a direct backup only while HouseLedger is closed. Preserve the directory structure and make a separate copy of the current directory before replacing it.


## LAN synchronisation

LAN synchronisation is a device-to-device transfer mechanism, not a backup replacement. It runs on port `30303` while the Desktop application is open and is intended for devices on the same trusted local network.

Create an independent CSV or Desktop backup before synchronising. A sync mistake or an unwanted overwrite can otherwise affect both devices.


## Security

- Treat CSV files and copied application directories as sensitive financial records.
- Do not upload unencrypted backups to public repositories or shared storage.
- Use operating-system disk encryption and access controls where available.
- Encrypted backup and end-to-end encrypted synchronisation are not currently provided.