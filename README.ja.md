# Walz

[English](README.md) | 日本語

Walzは、Wasmの意味論をそのままに、高水準のコードを書きやすくするためのWebAssembly Text Format（WAT）の拡張です。WATのS式構文を維持し、Wasm GCとComponent Modelを前提に設計しています。

**実験段階です。** 言語仕様はまだ安定しておらず、構文や意味論に互換性のない変更が入る可能性があります。

[Playgroundを開く](https://mizchi.github.io/walz-lang/)と、ブラウザでWalzを試せます。

CargoでCLIをインストールします（Rust 1.99以降）：

```sh
cargo install --git https://github.com/mizchi/walz-lang --locked --bin walz
```

## 言語の特徴

- **Wasm GCとComponent Model:** GC管理のstruct/arrayと、WITを通じた明示的なComponentインターフェース。[Component構成](docs/component-composition.md)を参照。
- **高水準の構文:** `@let`・enum・`@match`・ループ・名前付きstruct構築・明示的な捕捉を持つクロージャなど、`@`で区別する拡張。
- **ジェネリクスと単相化:** 制約付きの汎用関数・型、明示的な型引数、一意に決まる場合の型引数推論。
- **effect検査:** 宣言したeffectの上限を、操作や呼び出しに照らして検査。
- **衛生的マクロ:** 束縛スコープを明示し、型検査器への問い合わせができる式マクロ。
- **明示的な所有権・借用検査:** 所有値の明示的なmoveと、スコープ外へ持ち出せないresource borrow。共有linear memoryには、範囲を限定した領域・アクセス契約を使います。[所有権](docs/verification.md)・[resourceの借用](docs/wit-borrows.md)・[メモリ領域](docs/readonly-regions.md)を参照。

高水準のデータ抽象はWASI 0.3の`option`・`result`・`future`・`stream`に合わせ、WITで相互運用しやすい形にそろえます。これらの型は、組み込みデータ型とポータブルな操作を提供する`walz:core`から明示的に取り込みます。OSの機能やI/Oは明示的なホストimportから受け取ります。[ランタイムの対応範囲](docs/runtime.md)を参照してください。

同梱ライブラリは `walz:simd/bitmap`・`walz:flatbuffers/reader` のように配置に依存しない名前で参照できます。ローカルモジュールは `./`・`../` の相対パスを使います。サードパーティのパッケージ解決は未定義です。[静的モジュール](docs/static-modules.md)を参照してください。

Core Wasm・Core＋JSPI・WebAssembly Componentへ出力できます。CLI・LSP・ViteのESM連携・TS7 Content Mapperを用意しています。

ソースも印字も、基本形式はWalzのS式です。`walz print file.walz`はWalzを出力し、`walz print --format watz file.walz`で人間のレビュー向けの[Watz表示](docs/review-syntax.md)を選べます。

## 試す

```sh
walz new app
cd app
walz run                    # 42
walz build                  # target/main.wasm
walz test
walz bench --list
walz bench --samples 10
```

checkoutからは`cargo install --path . --locked --bin walz`でインストールします。`walz new`はオフラインでソース・テスト・ベンチ・英日資料と[Walz skill](docs/agent-skills.md)を生成します。テストにはWasm GC対応のWasmtime、ベンチにはNode.js 24以降、law・race-free契約・検証付き実行にはLeanが必要です。[CLIガイド](docs/cli.md)と[導入手順](docs/getting-started.md)に詳細があります。

手元では`just playground`を実行します（wasm-packが必要）。ビルドやコンパイラの選択は[Playgroundガイド](docs/playground.md)を参照してください。

## 実装例

- [FlatBuffers encoder/decoder](walz/flatbuffers/README.ja.md)
- [JSONの値とparser](docs/json-values.md)
- [テーブル処理](docs/table.md)
- [辞書符号化した列](docs/dictionary-column.md)
- [SIMD bitmapと数値列](docs/simd-collections.md)
- [簡潔データ構造の索引](docs/succinct.md)
- [ワークフローplanner](examples/apps/workflow/README.md)
- [Walz製コンパイラ](docs/selfhost.md)

## ドキュメント

現行のガイドは英語を基本とし、README・チートシート・仕様には日本語版も用意しています。過去の評価記録は元の言語で保存します。
最初は導入手順、次に言語ガイドへ進んでください。機能一覧には実装済みの機能と保証の範囲をまとめています。
Rustコンパイラを引き続き主実装とし、実験的なセルフホスト版Coreコンパイラは[対応範囲を限定](docs/selfhost-parity.md#current-status)しています。

| 読みたいこと | 文書 |
| --- | --- |
| インストールし、最初のプログラムを実行・テスト・計測 | [導入](docs/getting-started.md)・[CLI](docs/cli.md) |
| 実行できるコードで基本の書き方を学ぶ | [言語ガイド](docs/language-guide.md) |
| 機能・対応範囲・制限を一覧する | [機能一覧](docs/features.md) |
| 目的に合う詳細ガイドを探す | [ドキュメント索引](docs/README.ja.md) |
| 構文と契約を引く | [チートシート](CHEATSHEET.ja.md) / [English](CHEATSHEET.md)・[仕様](SPEC.ja.md) / [English](SPEC.md)・[コアAPI](docs/stdlib-api.md) |
| JavaScript・TypeScriptから使う | [Vite ESM](docs/vite.md)・[TS7 Content Mapper](docs/content-mapper.md) |
| コーディングエージェントでWALZを読み書きする | [skillとCLI例](docs/agent-skills.md) |
| セルフホストの達成範囲と残課題を確認する | [現在の対応](docs/selfhost-parity.md#current-status)・[Core resourceコンパイル](docs/selfhost-resource-codegen.md) |
| 処理系を変更する | [開発](docs/development.md)・[アーキテクチャ](docs/architecture.md) |

[サンプル一覧](examples/catalog.json)、[初期サンプルの評価](ASSESSMENT.md)、[現在の未対応範囲と TODO](TODO.md)。
Wasmtime 内の試作からの独立・旧名 gcwat の記録は [MIGRATION.md](MIGRATION.md) に残しています。

## ライセンス

[Apache License 2.0](LICENSE)。
