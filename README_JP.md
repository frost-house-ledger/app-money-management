# HouseLedger

ローカルファーストのパーソナルファイナンスアプリ — データはお使いの端末にのみ保存されます。

HouseLedger は tauri と React で作られた、軽量でプライバシー重視の家計管理アプリです。オフラインで動作し、デスクトップおよび Capacitor 経由の Android での日常利用を想定しています。

## 作った理由

- **シンプルかつ集中**: 日々の家計管理に必要なコア機能に絞り、余計な機能は持たせない設計です。
- **プライバシー重視**: データはデフォルトで端末内に保存され、クラウドアカウントは不要です。
- **高速**: ローカルストレージにより高速に動作し、オフラインでも利用できます。


## 機能（概要）

- **コア** — 日次エントリ、月次の固定項目、編集可能な履歴（差分表示）
- **分析** — 月次グラフ、カテゴリ別内訳、年次サマリー
- **貯金シミュレーション** — 現在の貯金額と月間収支から将来の推移を試算。変更月ごとの収入・支出も設定可能（[使い方と計算方法](docs/jp/SAVINGS_SIMULATION.md)）
- **同期** — Desktop と Android 間のオプション LAN 同期（クラウド不要）
- **マルチ通貨** — 為替レートに基づく複数通貨表示
- **多言語対応** — UI の多言語化とロケールに依存した書式設定
- **CSV入出力** — [CSV形式・インポート手順・テンプレート](docs/jp/DATA_BACKUP.md#csv-import-export)

## 画面デモ

下記は README 用のサンプルデータを入れた画面です。実際のユーザーデータとは関係ありません。

### 日次入力

日々の費用・収入・投資を、日付・カテゴリ・金額つきのカードで確認できます。

<img src="docs/jp/screenshots/daily-demo.png" alt="日次入力画面" width="900" />

### 月次固定項目

固定費・固定収入・定期投資を月単位で管理し、選択月の合計を確認できます。

<img src="docs/jp/screenshots/monthly-demo.png" alt="月次固定項目画面" width="900" />

### 統計

年間の収入・費用推移と、月単位で確認できる収支・残高カレンダーを表示します。

<img src="docs/jp/screenshots/statistics-demo.png" alt="統計画面" width="900" />

### 貯金シミュレーション

現在の貯金額、月間収入・支出、変更月ごとの金額を入力し、月別カレンダーで将来の収支と貯金見込みを比較できます。

<img src="docs/jp/screenshots/savings-simulation-demo.png" alt="貯金シミュレーション画面" width="900" />

計算例・入力方法・制約は[貯金シミュレーションガイド](docs/jp/SAVINGS_SIMULATION.md)を参照してください。

### 分析

カテゴリごとに月間の見込み額を設定し、統計・分析で実績支出と見込み支出を表や年間グラフで比較できます。

<img src="docs/jp/screenshots/analysis-demo.png" alt="分析画面" width="900" />

<details>
<summary>履歴と設定</summary>

#### 入力履歴

金額を独立列にした表で履歴を確認できます。「詳細」を開くと、カテゴリ・日付・メモや更新前後の内容を確認できます。

<img src="docs/jp/screenshots/history-demo.png" alt="入力履歴画面" width="900" />

#### 設定

表示言語、通貨、CSV入出力、LAN同期をまとめて管理できます。

<img src="docs/jp/screenshots/settings-demo.png" alt="設定画面" width="900" />

</details>


## 技術スタック

| コンポーネント | 用途 |
|---|---|
| tauri + React | デスクトップ UI とアプリフレームワーク |
| Vite | 開発サーバーとビルドツール |
| SQLite | ローカルのリレーショナルストレージ（台帳・アプリデータ） |
| Capacitor | Android 向けの WebView ラッパー |
| Node.js | ビルドスクリプトとローカル LAN 同期サーバ |

## セキュリティとプライバシー（詳細）

- 保存場所: データは tauri の user data ディレクトリに保存されます。一般的なパス:
	- Windows: `%APPDATA%/HouseLedger` または `%LOCALAPPDATA%/HouseLedger`
	- macOS: `~/Library/Application Support/HouseLedger`
	- Linux: `~/.config/HouseLedger`
- 送信されないもの: 台帳、トランザクション、カテゴリ、個人メモなどはデフォルトで外部に送信されません。
- LAN 同期の挙動: LAN 同期を有効にすると、同一ネットワーク上のデバイス間で直接データが送受信されます（第三者サーバーは介在しません）。
- テレメトリ: HouseLedger はデフォルトで使用状況やアカウント識別子の送信を行いません。
- 推奨: OS のディスク暗号化を有効にし、バックアップは安全に保管してください。将来的に暗号化バックアップを予定しています。

## LAN 同期（仕組み）

Desktop アプリは起動中に簡易な同期サーバーを立ち上げます。Android クライアントは同一 LAN 上から直接そのサーバーに接続してデータをやり取りします。

簡易図（ASCII）:

```
Android Device  <--HTTP-->  Desktop (HouseLedger sync server)
						 (Wi‑Fi/LAN)             (port 30303)
```

使い方:
1. Desktop アプリを起動（同期サーバーがポート `30303` で待ち受けます）
2. Android で: 設定 → LAN sync → `http://<DESKTOP-IP>:30303` を入力
3. 「Sync now」をタップ（または自動同期を有効にする）

注意:
- 同期は同一ネットワーク内でのみ動作します。
- Desktop を終了すると同期サーバーは停止します。
- データは直接デバイス間でやり取りされ、外部サーバーへは送られません。

## インストール（OS別・簡易）

- Windows: Releases からインストーラー（`HouseLedger-Setup-*.exe`）をダウンロードして実行
- macOS: 提供されている `.dmg` を使用するか、`npm run build:mac` でビルド
- Linux: AppImage を使うか、ソースからビルド。開発向け:

```bash
npm install
npm run tauri:build
```

開発（ローカル実行）:

```bash
npm install
npm run dev
```

`master` からリリース:

```bash
npm run release -- -v 0.2.0
```

このコマンドは `package.json` と `package-lock.json` を更新し、対応する `v0.2.0` タグを作成して、`master` とタグを push します。その後 GitHub Actions が Windows インストーラーをビルドして公開します。Git を変更せず確認する場合は `--dry-run` を付けてください。

## Android での利用（Capacitor）

1. Android Studio（SDK / Platform Tools 含む）をインストール
2. 依存関係をインストール: `npm install`
3. Web アセットを同期して Android Studio を開く: `npm run android:studio`

出力（デバッグ APK）: `android/app/build/outputs/apk/debug/houseledger-debug.apk`

## ドキュメント

- [バックアップと復元](docs/jp/DATA_BACKUP.md) — バックアップ方法、復元手順、保存場所、[CSV形式とテンプレート](docs/jp/DATA_BACKUP.md#csv-import-export)、LAN 同期時の注意点
- [アーキテクチャ](docs/jp/ARCHITECTURE.md) — React、tauri、SQLite、Capacitor、API アダプター、LAN 同期の役割
- [リリースガイド](docs/jp/RELEASE.md) — リリースコマンド、ドライラン、ブランチ要件、Windows インストーラー
- [セキュリティポリシー](SECURITY.md) — 脆弱性の報告方法とセキュリティ上の注意

## データ保存

アプリの全データはユーザーの app data フォルダにローカル保存されます。

| ファイル | 内容 |
|---|---|
| `ledger.sqlite` | 日次エントリと入力履歴 |
| `recurring-items.json` | 月次の固定項目 |
| `categories.json` | ユーザー定義のカテゴリ |
| `settings.json` | ユーザー設定とアプリ設定 |

## ロードマップ

- 暗号化されたバックアップとオプトインのエンドツーエンド暗号化同期
- 為替レートのライブ管理（自動更新と手動オーバーライド）
- Android UI の改善とオフライン耐性強化
- より多くのロケールと言語の翻訳品質向上
- CSV 入出力の改善（マッピング、カテゴリ自動マッチング）


## 改良案

- 年間タブに実際の今の金額を入力、それをベースに実際の収支データから、グラフでどのくらいプラスか、マイナスかを時系列で表示する機能(今の日付までの収支をグラフ化)
 - シミュレーション機能は年間タブのまま。表示中の実際残高を基点に将来 N ヶ月分の収支予測を行い、グラフでシミュレーション結果を表示します。

 ## ライセンス

- 個人利用および商用利用は無料です。

詳細は [LICENSE](LICENSE) ファイルをご覧ください。