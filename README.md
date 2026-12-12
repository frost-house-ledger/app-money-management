# HouseLedger

Please refer to the [README_JP.md](README_JP.md) for the Japanese version.

<br />

Local-first personal finance — your data stays on your machine.

HouseLedger is a focused, privacy-first finance app built with tauri and React.
It’s lightweight, works offline, and is designed for daily use on desktop and Android (via Capacitor).


## **Why I created this app**

| Principle | Description |
|---|---|
| **Simple and focused** | Core features for daily money tracking without bloat. |
| **Privacy-first** | Data is stored locally by default; no cloud account is required. |
| **Fast** | Local storage keeps the app responsive and usable offline. |


## **Why this stack**

HouseLedger uses one React UI on desktop and Android, with data stored locally on each device:

```text
                  ┌─ Tauri (Desktop) ───── SQLite
React UI ─────────┤
                  └─ Capacitor (Android) ─ SQLite

          Optional direct sync over your local network
```

## **Why not these alternatives?**

The alternatives below are good technologies, but they do not fit HouseLedger's current priorities as well: local data, offline use, and one UI for desktop and Android.


| Category | Alternatives | Reason |
|---|---|---|
| UI | Flutter, React Native, .NET MAUI, Vue, Angular, Svelte | Replacing React would add no needed features. |
| Desktop | Electron | Bundled Chromium increases app size and resource use. |
| Backend | Express, Django/FastAPI, Spring Boot, ASP.NET Core, Rails, Laravel, Go/Rust frameworks | The app accesses its local database directly; a backend adds a service to maintain. Node.js remains for build tools and LAN sync. |
| Cloud and databases | Firebase, Supabase, MySQL, PostgreSQL | Hosted data and separate database services do not fit the local-first, offline design; SQLite needs no separate service. |


## **Features (one-line summary)**

| Feature | Description |
|---|---|
| **Core** | Daily entries, recurring items, and editable history with diffs. |
| **Analysis** | Monthly charts, category breakdowns, annual summaries, and [savings projections](docs/en/SAVINGS_SIMULATION.md). |
| **Sync** | Optional LAN sync between Desktop and Android (no cloud required). **Not available now** |
| **Multi-currency** | Display amounts in multiple currencies with exchange-rate support. |
| **Localization** | Multi-language UI and locale-aware formatting. |
| **CSV import/export** | [CSV formats, import steps, and the downloadable template](docs/en/DATA_BACKUP.md#csv-import-export). |

## **Screenshots**

The images below use sample data created for the README and are unrelated to any real user data.

### Daily entries

Review daily expenses, income, and investments as cards with dates, categories, and amounts.

<img src="docs/en/screenshots/daily-demo-en.png" alt="Daily entry screen" width="900" />

### Monthly recurring items

Manage recurring expenses, income, and investments, with totals for the selected month.

<img src="docs/en/screenshots/monthly-demo-en.png" alt="Monthly recurring item screen" width="900" />

### Statistics

Compare annual income and expenses, then inspect daily cash flow and balance in a monthly calendar.

<img src="docs/en/screenshots/statistics-demo-en.png" alt="Statistics screen" width="900" />

### Savings simulation

Try different starting savings, monthly income and expenses, and future change points to compare monthly balances in a year-grouped calendar.

<img src="docs/en/screenshots/savings-simulation-demo-en.png" alt="Savings simulation screen" width="900" />

See the [savings simulation guide](docs/en/SAVINGS_SIMULATION.md) for the calculation, example, and limitations.

### Analysis

Set expected monthly amounts by category, then compare actual and expected expenses in the monthly table and annual trend chart.

<img src="docs/en/screenshots/analysis-demo-en.png" alt="Analysis screen" width="900" />

<details>
<summary>History and settings</summary>

#### Input history

Review changes in a compact table with amounts in a separate column. Open **Details** to inspect categories, dates, notes, and before/after values.

<img src="docs/en/screenshots/history-demo-en.png" alt="Input history screen" width="900" />

#### Settings

Manage language, currency, CSV backups, and LAN sync from one place.

<img src="docs/en/screenshots/settings-demo-en.png" alt="Settings screen" width="900" />

</details>


## **Local data storage**

HouseLedger stores all data locally on your device. Desktop builds use Tauri's app data directory, whose default location depends on the operating system:

| OS | Default data directory |
|---|---|
| Windows | `%APPDATA%/HouseLedger` or `%LOCALAPPDATA%/HouseLedger` |
| macOS | `~/Library/Application Support/HouseLedger` |
| Linux | `~/.config/HouseLedger` |

<br />

The data directory contains the following files:

| File | Contents |
|---|---|
| `ledger.sqlite` | Daily entries and input history |
| `recurring-items.json` | Monthly recurring entries |
| `categories.json` | User-defined categories |
| `settings.json` | User preferences and app settings |


## **Tech stack**

| Component | Purpose |
|---|---|
| Tauri + React | Desktop UI and application framework |
| Vite | Development server and build tooling |
| SQLite | Local relational storage for ledger and app data |
| Capacitor | Android WebView wrapper for mobile distribution |
| Node.js | Build scripts and the local LAN sync server |


## **Security & Privacy (specifics)**

- What is never sent: your ledger, transactions, categories, and personal notes are not uploaded anywhere by default.
- LAN sync behavior: when LAN sync is enabled, data is transferred directly between devices on the same local network — nothing is forwarded to third-party servers.
- Telemetry: HouseLedger does not send usage analytics or account identifiers by default.
- Recommendations: enable OS-level disk encryption and use secure backups for extra protection. Encrypted backup/export is planned.


## **LAN Sync (still testing)**

HouseLedger runs a small sync server on the Desktop app while it’s open. Android clients can connect directly to the Desktop server on the local network to exchange data.

Simple diagram (ASCII):

```
Android Device  <--HTTP-->  Desktop (HouseLedger sync server)
			 (Wi‑Fi/LAN)             (port 30303)
```

How to use:
1. Start the Desktop app (it opens the sync server on port `30303`).
2. In the Android app: Settings → LAN sync → enter `http://<DESKTOP-IP>:30303`.
3. Tap **Sync now** (or enable auto-sync).

Notes:
- Sync only works within the same local network.
- The Desktop sync server runs only while the Desktop app is open.
- Data is transferred directly between devices; nothing is uploaded to third-party servers.


## **Installation**

- Windows: download the installer (`HouseLedger-Setup-*.exe`) from Releases and run it.
- macOS: use the provided `.dmg` or build with `npm run build:mac` when available.
- Linux: use AppImage or build from source. For development and generic builds:

```bash
npm install
npm run tauri:build
```

Development (run locally):

```bash
npm install
npm run dev
```

Release from `master`:

```bash
npm run release -- -v 2.0
```

The command updates `package.json` and `package-lock.json`, commits them as `release: 2.0`, and pushes `master`. GitHub Actions then creates the matching `v2.0` tag and publishes the Windows installers. Use `--dry-run` to check the release without changing Git.


## **Use on Android**

1. Install Android Studio (with SDK/Platform Tools).
2. Install dependencies: `npm install`.
3. Sync web assets and open Android Studio: `npm run android:studio`.

Output (debug APK): `android/app/build/outputs/apk/debug/houseledger-debug.apk`


## **Documentation**

- [Backup and restore](docs/en/DATA_BACKUP.md) — backup methods, restore steps, storage locations, [CSV formats and template](docs/en/DATA_BACKUP.md#csv-import-export), and LAN sync precautions.
- [Architecture](docs/en/ARCHITECTURE.md) — React, tauri, SQLite, Capacitor, API adapters, and LAN sync responsibilities.
- [Release Guide](docs/en/RELEASE.md) — release commands, dry runs, branch requirements, and Windows installers.
- [Security Policy](SECURITY.md) — vulnerability reporting and security guidance.


## **Roadmap**

- Encrypted backups and optional end-to-end encrypted sync (opt-in)
- Live exchange-rate management with auto refresh and manual override
- Improved Android UI and offline resilience
- More locales and translation polish
- CSV import/export improvements (mapping, category matching)


## **License**

Free for personal and commercial use.

### **Support**

If you find this app useful, please consider supporting its development. 
Your support helps maintain and improve the app.

<a href="https://www.buymeacoffee.com/kfrost533" target="_blank"><img src="./img/buyMeATea.png" alt="Buy Me a Coffee" style="height: 60px !important;width: 217px !important;" ></a>