# リリースガイド

リリースは `master` ブランチから作成します。リリースコマンドを実行する前に、開発作業を `master` へマージしてください。

## 前提条件

- Node.js 22 以降
- Git の作業ツリーがクリーンであること
- リポジトリへの push 権限
- GitHub Actions でリリースを作成する権限

最初に作業ツリーとブランチを確認します。

```bash
git status
git branch --show-current
```

ブランチは `master` である必要があります。このリポジトリには `master` というブランチとタグの両方が存在した履歴があるため、参照を確認・同期するときは明示的な ref を使用してください。

```bash
git diff refs/heads/master refs/heads/dev
git push origin refs/heads/master:refs/heads/master
```

## ドライラン

Git やパッケージファイルを変更せず、バージョンとリリース条件を検証します。

```bash
npm run release -- -v 1.3 --dry-run
```

リリースバージョンは `1.3` や `1.3-beta.1` のような `major.minor` 形式です。

## リリースの作成

```bash
npm run release -- -v 1.3
```

スクリプトは次の処理を行います。

1. 現在のブランチが `master` であることを確認する。
2. 作業ツリーがクリーンであることを確認する。
3. `package.json` と `package-lock.json` を更新する。
4. バージョン変更をコミットする。
5. `release: 1.3` というコミットメッセージでコミットする。
6. `master` を `origin` へ push する。

push により Windows リリースワークフローが起動します。ワークフローはリリースコミットから注釈付きタグ `v1.3` を作成し、そのタグから Windows インストーラーを公開します。

リリースコミットのメッセージは `release: <version>` 形式である必要があります。たとえば `release: 2.1` は `v2.1` タグを作り、Tauri のバージョン `2.1.0` を公開します。それ以外のコミットメッセージではリリースされません。指定タグが既に存在する場合、ワークフローは既存タグを変更せず失敗します。

## 公開されるインストーラー

GitHub Actions はテストを実行し、Windows x64 と x86 の Tauri インストーラーをビルドします。

`package.json` のバージョンがリリースバージョンの基準です。`npm run release` はリリースコミットの作成前に Tauri の設定へ同期し、GitHub Actions もビルド前に同期します。`2.0` のような2要素のバージョンは Tauri 向けに `2.0.0` へ正規化されます。

| 公開名 | Tauri ターゲット | ファイル名の形式 |
| --- | --- | --- |
| x64 | `nsis` | `HouseLedger-v<major>.<minor>-x64.exe` |
| x86 | `i686-pc-windows-msvc` | `HouseLedger-v<major>.<minor>-x86.exe` |

## ローカルでのビルド確認

リリース前に通常のチェックを実行します。

```bash
npm test -- --runInBand
npm run react:build
git diff --check
```

Windows インストーラーをローカルでビルドする場合:

```bash
npm run tauri:build
```

Windows の両アーキテクチャをビルドする場合:

```bash
rustup target add i686-pc-windows-msvc
npm run dist:win:all
```

ローカルの Tauri ビルド成果物は `src-tauri/target/` 以下に作成されます。

## 問題発生時

リリーススクリプトは既存タグを上書きしません。ワークフローが失敗した場合は、再実行前に GitHub Actions のログを確認してください。リリーススクリプトは、未使用のタグが見つかるまでマイナーバージョンを増加させます。
