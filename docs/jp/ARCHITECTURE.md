# アーキテクチャ

HouseLedger は、React の共通 UI と、プラットフォームごとのデータアダプターで構成されたローカルファーストの家計管理アプリです。

## 全体のデータフロー

```text
React UI
  |
  +-- src/lib/api.js（実行環境を判定）
        |
        +-- Tauri: api-android.js -> Tauri SQL plugin -> SQLite
        |
        +-- Android/Web: api-android.js -> Capacitor SQLite
```

## 主なレイヤー

### React アプリケーション

`src/main.jsx` がアプリとグローバルエラーバウンダリーを初期化します。`src/App.jsx` は画面遷移、選択月、設定、共通データの読み込みと更新を管理します。

機能画面は `src/components/` 以下にあります。

- 日次入力・編集
- 月次固定項目の入力・編集
- 入力履歴
- 統計・カテゴリ分析
- 設定

UI から Tauri や SQLite を直接呼び出さず、API 抽象化レイヤーを経由します。

### API 抽象化

`src/lib/api.js` が実行時にアダプターを選択します。

- Tauri デスクトップでは、Tauri SQL plugin を使う `src/lib/api-android.js` を使用
- Android と Web では、Capacitor SQLite を使う `src/lib/api-android.js` を使用

この境界により、React コンポーネントがプラットフォーム固有の処理に依存しないようにしています。

### デスクトップのデータ保存

Tauri SQL plugin は、日次項目、履歴、カテゴリ、固定項目、目標額を SQLite に保存します。

データベースでは SQLite WAL ジャーナリングを使用します。データベースを開いたままバックアップとしてコピーしないでください。

### Android のデータ保存

Capacitor アダプターは共通 API を実装し、Android アプリのプライベート領域にある SQLite を使用します。共通 API の契約を変更した場合は、Tauri と Android の両環境で実装・テストしてください。

### LAN 同期

デスクトップアプリの起動中、ポート `30303` で同期サーバーが待ち受けます。現在のエンドポイントは次のとおりです。

- `GET /sync/ping`
- `GET /sync/export`
- `POST /sync/import`

LAN 同期は、ローカルネットワーク上の端末間で直接 HTTP 通信を行います。クラウドサービスではなく、現時点ではエンドツーエンド暗号化と認証を提供していません。

## データフローのルール

1. 外部入力は API または永続化境界で検証する。
2. renderer 側のコードをファイルシステムパスやネイティブモジュールから分離する。
3. 詳細な失敗情報は内部ログへ記録し、UI には簡潔で対処可能なメッセージを表示する。
4. 共通 API のメソッドを変更する場合は、両プラットフォームのアダプターを更新する。
5. 日付フィルター、インポート／エクスポート、同期ペイロード、通貨表示には対象を絞ったテストを追加・更新する。

## ビルド対象

- Vite は renderer を `dist/` にビルドします。
- Tauri は Windows x64 向け NSIS インストーラーを作成します。
- Capacitor は Vite の出力を Android プロジェクトへコピーします。
