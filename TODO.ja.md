# Walz の実装計画

[English](TODO.md) | [日本語](TODO.ja.md)

小さい言語仕様、WAT の包含、Wasm GC、静的解析のしやすさを維持する。
チェックは実装と回帰検査の完了を意味し、設計だけでは付けない。

## Componentの構成

- [x] 静的な `@lib` とCore Module・Componentを分離。外部Componentは定義として選択し、明示的にinstantiateする。
- [x] `@expose` / `@connect` の具体的な値アダプターを推論し、型・effect・所有権・証明の検査を保つ。
- [x] `build --wit` でworld.witを生成し、`--wit-input` で既存契約を検証する。
- [x] メモリの同一性とaliasを記録し、生成ABIコードのメモリ参照を明示。Core externrefのFFIメタデータを検証する。
- [x] Node/Chromiumで値・非同期接続・インスタンスの分離・正常終了時のバッファ解放・native失敗の分離を確認する。
- [x] instance形式の `@connect` からresource interfaceとown/borrowを推論する。型alias・所有関数の単相化・canonical drop・例外時のスコープ解放を保ち、Node/Chromiumで同一性・close回数・バッファ・ホストオブジェクトの到達性を確認する。明示的なnative WIT backendも引き続き利用可能。
- [x] ソースComponentコンストラクターの明示的な型引数を追加。閉じた値型の正規化、既存の制約・検査、定義の共有、独立したinstance、具体的なWITを保ち、Node/Chromiumで値・endpointのmove・失敗・バッファ解放を検査する。
- [x] 明示した接続から読み取る `@component.type` を追加。ABIのscalar型、名前付き型のport、共有payload制限、resourceの所有権を保ち、静的モジュール・コンストラクターとのフェーズ境界・nativeホスト戻り値の解放とreject・Node/Chromiumを検査する。
- [x] WIT resourceのborrow寿命を、サスペンド・開始待ち・取消し確認の遅延を含めて検査。不正なreturn/cancel/dropを拒否し、native／推論adapterでborrowのJS参照表と保存した例外のスタックによる保持を解消する。[検査手順](docs/wit-borrows.md)を追加。
- [x] 可視で閉じたnominal型の内部配置と、先行する接続先への段階的な型照会を追加。opaqueの境界、phantom型の同一性、ABI注釈、独立したinstance、resourceの同一性を保つexport ascriptionを検証し、WIT再検証・Node・Chromiumで確認する。
- [ ] 転送中のコピーを先に解放せず、対応ホストのnative破棄・キャンセルAPIを定める。

契約と現行の制限は[Component構成](docs/component-composition.md)を参照。

## セルフホスト用コンパイラの部品

- [x] 所有権の最初の対応: 共有・非unit payloadのbox、明示move/close/own match、関数の引数・戻り値、分岐の合流。マーカーを消す前に独立したv1契約検査器を通し、Lean・Rust・両ABI・セルフビルドstageと照合。[対応範囲](docs/selfhost-ownership.md)を参照。
- [x] 構造化loop/recurをv1所有権契約へ接続。型付き同時更新・入れ子の文脈・通常終了時の消費を検査し、for/for-eachは条件・本体・継続の検査より前に展開する。
- [x] Core関数importの基盤: 署名・名前・インデックス空間・WATの両表記・静的ライブラリ選択・未知effect・独立IR検証・バイナリsection。所有値とホストの境界は拒否を維持。[規約](docs/selfhost-imports.md)を参照。
- [x] native例外の基盤: tag、throw/throw_ref、try_tableのcatchと例外参照、独立IR検査とバイナリ出力。effectは保守的に検査し、所有値を伴う例外経路は拒否を維持。[規約](docs/selfhost-exceptions.md)を参照。
- [x] v2所有権グラフとnative例外・制御フローの抽出: 合流・backedge・catch・送出する呼び出し・未確定の所有引数を検査し、既存Lean契約と照合。所有集合・型判定も共有化。[規約](docs/selfhost-ownership-control.md)を参照。
- [x] native数値ラベルと型に基づく非null rethrow。構造化ループのフレーム数と、明示的trapの呼び出し要約を検査する。
- [x] 独立したresource貸出トレース検査器。own/move/drop、共有borrow・再borrow、型同一性、サスペンド、return、遅延する取消し完了を検査。710トレースを実行可能Leanモデル・Canonical ABI・両ABI・Chromium・セルフコンパイルと照合。[規約と制限](docs/selfhost-resource-loans.md)。
- [x] 有界な通常経路のresourceソース契約抽出をcheck-only APIへ接続。型付きWITポリシー・destructor照合、using/move/close、再borrowする直接呼び出し、サスペンド、両分岐を検査。型・effect・元の診断位置、Lean・Rust共通例・両ABI・セルフコンパイルを照合。[ソース契約](docs/selfhost-resource-source.md)。
- [x] 定義した関数のowned戻り値を、出力する所有者集合の厳密な契約で検査。静的resourceモジュールの選択・alias・再export・private境界・destructor依存・元ファイルの診断位置も保持。Lean・Rust・両ABI・Chromium・セルフビルドbridgeで照合する。
- [x] 明示的なresource例外経路: unit tag・名前付きnative catch・borrowする呼び出しの例外終了と解決・usingのスコープ解放・未確定の所有引数・制御式の型を検査。Lean・native制御の比較例・両ABI・Chromium・セルフビルドと照合。
- [x] 明示的な非trapホスト契約。borrowの返却・呼び出しの解決を検査してから展開し、Core例外とComponent取消しを分け、実行中のソーススコープを巻き戻す。通常returnとの競合、モジュールaliasも保ち、Lean・Canonical ABIの実行例・両ABI・Chromium・セルフビルドと照合。[契約と制限](docs/selfhost-resource-hosts.md)。
- [x] 明示的なホスト型ポリシーを受け取る同期Core resourceコンパイラ。ハンドルへの変換前に例外経路を検査し、using解放とcatch分岐を生成、Core IRを検証して実ホストで実行する。両ABI・Chromium・セルフビルドで照合し、asyncとown/borrowの生exportは拒否。[実装と制限](docs/selfhost-resource-codegen.md)。
- [ ] 次: 検査したホスト契約を実行するWIT/resource ABI adapter、開始前の取消し、post-return／canonicalバッファの寿命、WITのResultやendpoint型へ進む。未モデル化のtrapは回復対象にしない。
- [ ] resourceの静的検査を経路列挙から分離し、到達不能な継続・必ず例外終了する初期値や条件・最後以外の送出する引数・payload付きtag・例外参照へ対応する。
- [ ] その後: 非同期・task取消し、WIT/Component出力とresource adapterをセルフ版へ移す。

- [x] 具体化したレイアウト・フィールド型を再利用し、GC型の推移閉包を疎グラフと反復SCCへ置き換え。再帰グループ・親型・資源上限の制約を保つ。
- [x] コンパイルとマクロクエリ検査から中間テキスト化を除き、独立した構文検査と元のソース範囲を保つ。
- [x] 同じソース位置のatom共有、論理訪問数の上限、独立検査済みindex付きarenaの再利用で生成構文を削減する。出力・診断を保つ再実行可能なベンチマークループを用意。
- [x] 閉じたrecord/tupleの `@abi.type` を検査し、不変のlayout情報を保持する。opaqueの所有・元の範囲・命令の独立検査を維持。[対応範囲](docs/selfhost-abi.md)を参照。
- [x] 全ソースの検証失敗を解消。resultの個数と期待型、変数条件、数値リテラルとローカル番号の区別、演算子・文字列の推論を修正。文blockをWasmの型へ揃え、独立検査を維持する。
- [x] セルフコンパイルしたCore stageとportable版の出力一致を検証。維持しているコーパスをseedと両stageで比較する。[固定点の検証手順](docs/selfhost-stages.md)を参照。
- [x] Playgroundでセルフビルド版を選択可能にする。遅延ロード・stageハッシュ検証・展開後Walz・サブセットの診断・Workerのキャンセルを実装する。
- [x] Node/Chromiumでセルフビルド版のメモリ保持を検査。自己ビルドの反復・例外・Worker取消しを確認し、保持した例外の遅延スタックからコンパイラのclosureを解放する。[検査手順](docs/selfhost-memory.md)を追加。
- [ ] bootstrapのbytes/treeと一時IRの割当てを計測・削減する。不変snapshotと範囲検査を保つpacked GC byte格納を検討する。検査中の保持ヒープは安定しているが、常駐メモリ容量が大きい。
- [ ] 短いprojectで構文interningが増やす約0.2 msの処理を減らす。[計測結果](docs/selfhost-tuning.md)を参照。

- [x] 展開処理の段階・ファイル別計測とキャッシュ命中率を追加。具体化ごとに型解決済みの関数シグネチャ・戻り値型を再利用し、診断と比較対象の生成Wasmを維持。[計測手順](docs/selfhost-profiling.md)を追加。

残る差分と検証条件は [Rust / bootstrap parity](docs/selfhost-parity.md) で追跡する。

- [x] 関数・型の別名と再export、基本型の型クラス制約、名前付き・波括弧・generic構造体構築を追加。Rust版との実行・拒否結果を比較する。
- [x] 具体化キャッシュの上限を拡張し、unitの空returnと短絡論理演算の連鎖を扱う。独立した型検査と副作用の評価順を保つ。
- [x] i16/i32配列からbytesへの検査付きコピーと、非null初期値の型検査を追加。範囲・評価順・サブタイプ・loopの分岐深さを保つ。

- [x] `walz/parser/` のS式parser。不変のpostorder構文木、UTF-8バイト範囲、
  コメント、WAT文字列のデコード、明示的な資源上限を持つ。
- [x] `walz/checker/` の独立したスカラーchecker。名前解決・推論・不変の未検証IR・
  operand/control stack・シグネチャ・ラベル・opaqueな検査済みmoduleを扱う。
- [x] unit/i32/i64のバイナリ生成。可変local、block/loop、br/br_if、return、
  if/select、単一束縛の字句スコープlet、呼び出し、export、正規形LEB128に対応。
- [x] 不変snapshotを作るcore bytes-builder、bootstrapファイル処理、
  native・Core/Component・Chromium・trap後の解放・既存コンパイラとの比較検証。
- [x] 検査だけのファイルコマンドと、wasmparserを使った未検証IRの差分検証。
- [x] 固定入力のスカラーコンパイラベンチ。Core/Component・最適化したRust API・
  Rust WAT/validatorと比較し、正規化後の出力一致を必須にして生の測定値を保存する。
- [ ] 浮動小数点・SIMD・block引数・多値の結果を追加する。
- [x] GC型のIR・検査・生成。struct/array、packed field、再帰グループ、宣言された
  subtype、nullable参照、cast、array fill/copyに対応。Core/Component/Chromiumで
  ソースと未検証IRを独立したvalidatorと比較する。型の照合は宣言indexと親の関係を
  使い、再帰型の完全な同値判定は未実装なので、有効なWasmも保守的に拒否する場合がある。
- [x] 可変GC値の構築・アクセスに対する保守的なpure検査。直接呼出しを推移的に追い、
  不変GC値の構築・読取りはpureとして扱う。
- [ ] memory、import、関数／外部参照、再帰型の完全な同値判定を追加する。
  non-defaultableな明示localには初期化の検査を追加する。
- [x] 1. 静的モジュール。相対パスの`@use`、型／関数の選択export、opaque境界、
  ファイルidentityと位置、予約された組み込み`walz:core`。
- [x] 2. 固定構文のlowering。逐次multi-let、型付きloopと末尾recurの同時更新、
  for、list／tupleのfor-each。遅延評価を維持する。
- [x] 3. GC effectの上限。pure／reads／writes／allocates、全命令の和集合、
  到達不能命令も含む直接呼出しの推移的検査。
- [x] 4. 最小bootstrap core。封印したbytes／string／list／tuple／Option／Result、
  UTF-8とsnapshotの検査、網羅的match、list／bytes builder。
- [x] 5. 上限付きの型／関数の単相化。alias、明示／推論による適用、shared／nonunit制約、
  キャッシュ、再帰グループ。1〜5をCore／Component／Chromiumとnativeのproject例で検査する。
- [x] 宣言的な式マクロ。型付きfragment、繰り返し、再帰呼出し、定義／呼出し側のhygiene、
  明示／反復／委譲の束縛、infer／selector、scalar guard、選択import／alias／再export。
  型照会用の式も独立して検査し、実行／出力せず、展開上限を適用する。
- [ ] 残りのcore、所有権／proof／ABIの検査を移植する。
  検査を実装するまでは未対応の高水準契約を拒否する。
- [x] 現在のサブセットをstage 1でコンパイルし、stage 1/2の出力一致と独立検証を必須にする。Rust版との全機能一致とホストアダプター生成は別途進める。

[コンパイラの部品](docs/selfhost.md)と[frontendの範囲・上限](docs/selfhost-frontend.md)を参照。現在の実装は
サブセットの範囲でセルフコンパイルする。完全なRust CLIの置き換えではない。

## セルフホスト後の改善順

ソースの型と型・effect・所有権・ABI検査を、実装の共有から独立させる。
保存済み計測を維持し、新しい候補を計測してから既定動作を変更する。

1. [x] 宣言・正規化した型引数ごとの具体化、Wasm関数型、code/type sectionのサイズ、
   呼び先、export・参照の同一性、同一本体の候補を計測する。
2. [x] 計測した重複処理を共通helperへ分離する。型付きwrapper・評価順・trapを保つ。
3. [x] 検査後の関数型と参照先が一致するprivate関数を、関数参照を取得されない場合に任意で共有する。
   indexの参照関係・観測可能な同一性・独立Wasm検証を維持し、Binaryenも別途評価する。
4. [ ] 型引数の依存を、呼び先・制約・型付きマクロ照会・GC/ABI操作まで解析する。
   ソース検証後に展開処理を共有し、不明な依存は保持する。
5. [ ] 大きな重複が残る場合にshape/dictionary共有を評価する。metadata・wrapper・間接呼び出しと
   backend対応の費用を含め、数値/SIMDの特殊化を基本とする。
6. [ ] WATのラベルと値の省略記法の曖昧さを解消する。WATを優先し、両frontendで明示構文を要求する。
7. [ ] 期待型・制御フローの共通規則を定める。文のunit・result vector・到達不能stackの多相性を含め、
   Rust版とセルフ版で正例・負例を共有する。
8. [ ] generic要求・マクロ展開・検証をたどる任意で上限付きの診断originを追加する。
   UTF-8範囲を保ち、非対応・不正ソース・コンパイラ内部の不整合を区別する。

[設計の比較](<reports/Walz 単相化 共有方式 比較.md>)を参照。
[計測と共有の実装](docs/selfhost-sharing.md)では、generic関数323個の本体は16,521 bytesで、
このコンパイラのcode payloadの約3.5%。異なる型引数の完全一致重複はなかった。
条件付きの4・5は未完了のまま残し、関数の数だけを根拠に機構を増やさない。
埋め込みcoreソースのリテラル構築は、別の計測済みサイズ改善対象として扱う。

## SIMDライブラリの計画

opaqueな格納表現と明示的なeffectを持つ通常のライブラリとして実装する。
構築・ABI変換と保持済みデータのクエリを分けて測り、速いJS実装と
スカラーWasmの対照を置いてからSIMDの効果を評価する。

- [x] 基盤: 不変のdense bitmapとi32列、集合演算、正確なi64合計、
  値ABIのバッチ処理、GC・ABI・Chromium検査、測定記録の保存。
- [x] 1a: 文字列の辞書符号化列。一意な辞書と検証済みSIMDコード列を公開し、
  値による選択・復号・辞書とコードのsnapshotを提供する。構築用の可変索引は保持しない。
- [ ] 1b: 16／8 laneで比較するu8／u16列。表現可能な値と末尾laneを検査し、
  コードを暗黙に切り詰めない。
- [ ] 1c: 同じ長さのvalidity bitmapを使うnullable列。行ごとにOptionを作らず、
  欠損値の選択・集計・復号の規約を定める。
- [ ] 2: 少数bitの整数・enum向けBit-sliced index。bit幅・plane長・paddingを検査し、
  値を個別に復号せずに条件を評価する。
- [ ] 3: SIMDによる積集合・差集合を持つ整列整数集合。順序・一意性・論理末尾を検査し、
  疎な集合とdense bitmapの使い分けを測る。
- [ ] 4: SoAの矩形・座標列による一括ヒットテスト・可視判定。
  範囲・行の対応・NaN／無限大の規約を定め、選択bitmapを返す。
- [ ] 5: SIMDのhex／Base64 codecとbyte分類器。不正入力・長さ・padding・
  block境界の規約を定め、単発のABI変換込みでも測定する。
- [ ] 6: 不変のSwiss Table型索引。制御byteの一致後にもキーを照合し、
  capacity・探索終了・衝突処理を検査する。

[SIMDコレクション](docs/simd-collections.md)を参照。1〜6は候補であり、
既存基盤の速度測定はこれらの速度を示すものではない。
[辞書列API](docs/dictionary-column.md)の初版はi32コードを使う。
native・両JS backend・強制GC・不正snapshot・Chromiumを検査済み。
INと範囲の行クエリは、選択・昇順の行ID列挙・正確な合計を融合し、中間bitmapを作らない。
任意の不変な集計・行ID索引は未実装で、公開された列は構築用の索引を保持しない。

## Arquero風のテーブルライブラリ

- [x] `walz/table/`のスカラー版初実装。不変の列・選択行、select/filter/derive/
  groupby/rollup/orderby/slice、inner・outer・semi・antiの等値結合、基本集計、
  式・スキーマの検査、JS・TS向けAPI、Core＋JSPI・Componentの一括snapshot。
  公式Arquero 8.0.3との比較、native、GC、trap後の解放、型定義、Chromiumを検査する。
- [x] 数値filterを固定入力で公式Arqueroと直接計測する。元のセル評価・同じ配置の
  スカラー比較・SIMD・JSのcount走査を比較し、常駐処理・構築＋初回query・query＋
  出力変換を分ける。2回分を`benchmarks/table/`に保存し、専用コレクションの速度と混同しない。
- [ ] 集計・join・整列と、構築単独・出力単独の計測を、入力型とbackendを広げて追加する。
- [x] 保存済みtable成果物をプロファイルする。12種類のCPU・heap、別passのフェーズ計測、
  export呼び出し回数、検査済みのblock短絡モデル、Binaryen 133の比較実験を保存した。
  `benchmarks/table/profiles/20261113-r1/`を参照。
- [x] 数値・bool・nullishの一括構築・出力と、列名解決・行数取得を外へ出す内部readerを追加した。
  最大640KiBのバッファをchecked borrowとfinallyで再利用し、型タグとsnapshotを保つ。
  文字列とbig-endian環境ではscalar I/Oを維持する。
- [x] base/orderが同じ選択列である不変条件を保持し、その場合はfilterを一度だけ走査する。
- [x] 全域的な数値計画のpairマスクで、ANDが0／ORが全bitなら他方の評価を省略する。
  汎用scalar式の短絡評価・trapは維持する。
- [x] 同じ列への順序比較2つを融合し、blockを再利用してvectorの論理合成後に一度だけ
  bitmask化する。汎用計画と同じ数値配置のスカラー比較を対照として維持する。
- [x] privateなpairマスクから必要な長さの行ID配列を作り、prefixの確保とcopyを除いた。
  公開listのsnapshot構築は維持する。
- [ ] 数値列の主表現を型付きにしてCell確保を減らし、列指向の利用者には行object構築を避ける。
  変更後profileでは、構築時のGCとJS object構築が主な費用になっている。
- [ ] 比較pairを超える計画全体の特殊化と、定数のhoistを評価する。
- [ ] scalar filterの中間値を安全な範囲でunbox化する。derive・出力の値の意味と
  実行される分岐のtrapを維持する。
- [ ] 各targetとブラウザの検証後、tableの`wasm-opt -O3`を選択可能にする。
  raw Coreの実験ではSIMDが1.04倍／1.08倍になった。標準ビルドは現状を維持する。
- [ ] 既存SIMD・辞書列を使う物理列と実行計画の特殊化。
  null・undefined・NaN、JSの数値変換、文字列の順序、浮動小数点の集計規則を保つ。
- [x] 数値定数との比較と論理合成のfilterに、必要時に構築するf64x2キャッシュを統合する。
  厳密・非厳密比較の型マスク、安全なスカラーフォールバック、元のセル評価と同じ配置の
  スカラー比較モードをnative・Core＋JSPI・Componentで検査する。
  集計はf64の加算順序を維持し、辞書列の実行計画は別に進める。
- [ ] assign/concat/dedupe/except/intersect/union、fold/pivot/spread/unroll、
  impute/lookup/cross/sample、reduce/relocate/rename/unorder、選択helper、params、
  カスタム関数、window、追加集計の互換範囲を広げる。
- [ ] Arrow・ファイル形式と、構築・出力の一括転送adapter。
- [ ] 大きいGC式モジュールのコンパイル・engine初期化・実行を分けてプロファイルする。
  現在のdebug nativeワークフローには費用がかかる。

対応範囲は[テーブル処理ガイド](docs/table.md)、比較・所有検査の再実行は`just test-table`。

## バイナリ codec からのコア改善（1 → 2 → 3 → 4 → 5）

- [x] 1: 固定幅・明示 endian の bytes 読み取りと packed 配列への書き込み。型付き操作と `walz:core` の bytes/view API を追加。unsigned offset、16bit の符号拡張、整数／浮動小数点のビット保持、評価順、変更前の全範囲検査を定義。両 endian・非整列・view 内の境界・effect・opaque・両 JS backend を検査済み。
- [x] 2: immutable bytes-view の範囲を直接 UTF-8 検証し、payload をコピーせず string-view にする。明示的な実体化、元バッファの保持、全 backend での厳密な UTF-8 規約を記載・検査済み。
- [x] 3: サイズ／offset の加算・乗算・整列を検査する core helper。Wasm i32/i64 の wrapping を変更せず、失敗を明示し、暗黙の数値変換を増やさない。
- [x] 4: 検証済みの不変範囲を view・小さな共有値の関数のインライン化・各反復の unsigned ガード経由で引き継ぐ。独立した must 解析で証明した冗長な検査を除き、未確認の検査と Wasm GC 配列の境界検査は残す。
- [x] 5: 条件を満たす共有の tuple/Option/Result の格納用割り当てを、ローカルの match/drop・分岐・小さな関数のインライン化経由で除去。内部の戻り値にも適用し、payload の同一性・評価順・明示的な trap/例外・所有権の境界と公開 ABI を維持。
- [ ] 後続: 大きい関数・再帰・ループで持ち回る値の汎用 multi-value 特殊化。現在の consumer fusion は未確認・escape の格納表現を残し、コード複製量を制限する。
- [ ] 後続: 可変バッファを消費して immutable bytes/list にする freeze。内部 storage の排他所有を先に定義する。現在の Own は一意性を保証しない。コピー削減と保持される capacity の両方を測定。

構文の追加は小さく保ち、codec 固有命令より core API と型付き IR を優先する。ABI/runtime は [FlatBuffers の公開計画](walz/flatbuffers/TODO.md) を参照。

1 の仕様は[固定幅アクセス](docs/byte-access.md)に記載し、FlatBuffers の reader/builder でも使用する。`just test-byte-access` で再検査でき、Chromium は `e2e/runtime/byte-access.spec.mjs` に収録。workspace テスト、`just check`、両 JS backend、bytes/FlatBuffers の Chromium 8件が成功。

2 は `$string-view.from-bytes-view`、`$bytes-view.is-utf8` / `to-string`、`@bytes.is-utf8` / `@string.from-bytes` の範囲指定を追加。共通 validator は選択範囲だけを読み、不正 UTF-8 は none/0、範囲外は trap。検証成功後にコピーする。FlatBuffers も範囲付き decode を使用。[view の規約](docs/views.md#validate-a-byte-range-as-a-string-view)を参照。`just test-utf8-views` と `just test-views` で再検査できる。GC 同一性・解放、suspend/reject/cancel、4方式での厳密な decoder との比較、workspace テスト、`just check`、Node 23件、Chromium 20件が成功。

3 は `$i32.checked-add-u`、`$i32.checked-mul-u`、`$i32.checked-align-up-u` と i64 版の通常関数6つを追加。Option を返し、符号なしの最上位ビットと非ゼロの2の累乗の整列に対応する。不正な整列・overflow は none。[規約](docs/checked-integers.md)と[レイアウト例](examples/checked-layout.walz)を参照。FlatBuffers は要素ループ外でベクトルの byte 数を一度だけ検査し、アプリ側の上限を維持する。再実行は `just test-checked-integers`。Wasmtime の最適化 on/off、4方式と無限精度 BigInt の比較、workspace 681件、Node 11件、`just check`、対象を絞った Chromium 8件が成功。最初の全 fixture 起動は300秒でタイムアウトしたため、対象 fixture を独立して再ビルドした。

4 は、ローカル・ループ識別子を刷新する作業量制限付きインライン化と、不変なスナップショット・アクセスの正常終了・unsigned ガードを追う must 解析を追加。検証済みの部分範囲を折り返しなく合成し、ループの初期値は不変条件に使わない。証明した reader は helper 内の明示的な検査2つを省き、GC の `array.get_u` の検査と元の分岐条件の評価は維持する。診断情報は削除判断に使わない。signed/i64 推論、再帰・一般的な関数間契約、未対応の制御構造をまたぐ範囲は検査を残す。[規約](docs/range-optimization.md)と[走査例](examples/range-scan.walz)を参照。再実行は `just test-range-optimization`。最適化 on/off の raw Wasm 比較で null trap・ホスト副作用・例外・可変フィールドの再読込・複数のネストしたループ呼び出しを検査。workspace 686件が成功（既存の ignore 3件）、`just check`、`just proof-check`、Node 19件、現行ソースを再ビルドした範囲・FlatBuffers の Chromium 8件も成功。Lean の証明対象は算術規則で、処理系全体ではない。ベンチマーク上の速度向上は未計測。

5 は Wasm 関数のシグネチャを変えず、consumer fusion と共有値の関数のインライン化を使用。対象のローカル値を payload のローカル変数に置き換え、複数の match・未使用値・検査付き関数の入れ子・unit/null の区別・tuple/Result を返す処理にも対応。従来の構築直後の Result 最適化が `@default` の payload の副作用・trap まで落とす不具合も修正した。未知・escape・外部値の subtype 検査、構築側の try/label/loop のスコープ、同一性を持つ enum、owned/resource/borrow を扱う関数は規約を維持し、作業量制限で中止した変換は元に戻す。[規約](docs/value-optimization.md)と[パイプライン例](examples/value-pipeline.walz)を参照し、`just test-value-optimization` で再検査できる。workspace 692件（既存の ignore 3件）、`just check`、`just proof-check`、Node 35件、対象を絞った値・範囲・FlatBuffers の Chromium 12件が成功。raw Wasm の最適化 on/off、ホストの評価履歴、不正な外部値、4方式と BigInt の比較、payload の reject/cancel、ABI の後始末を検査。汎用 multi-value と速度の実測は後続で、変換の正しさは compiler TCB に属し、新しい Lean の証明対象ではない。

## Angle 型引数表記

- [x] 型・関数・heap 型の参照位置で `$Name<T, U>` を `@inst` の糖衣として受け付ける。入れ子の値型、汎用クロージャ、名前付き構築、マクロの型引数、具体化した export に対応。参照 wrapper の明示、既存の検査と具体化の共有、元の位置、WAT のリテラル名、演算子を維持し、formatter・Watz 表示・LSP の回復・Playground サンプルにも対応。

[規則](docs/generics.md#angle-application-shorthand)と[実行例](examples/angle-applications.walz)を参照し、`just test-angle-applications` で再検査できる。最適化 on/off で明示的な `@inst` と出力 Wasm が一致することを検査。名前空間・import の別名、WAT の通常名・引用名・suffix を含む名前、不正／深い適用、型制約、エラー位置、未完の編集バッファにも対応。workspace 701件（既存の ignore 3件）、`just check`、`just proof-check`、文書検査、Node 5件（4方式とサンプルの網羅性）、新しくビルドした Wasm コンパイラを使う独立した Chromium Playground 2件が成功。日英チートシート・仕様と Walz skill の参照を更新し、既存の Playground プロセスは維持した。

## ユーザー定義構文（1 → 2 → 3 → 4）

- [x] 1: 構文ノードの識別・展開コンテキスト・入力と出力の対応を保持。複製・削除・定義元を追跡。
- [x] 2: `@macro` の宣言的・衛生的な式マクロ、明示的な `@use` / `@export`、繰り返し、展開量の上限。
- [x] 3: LSP の署名・定義・補完・展開表示と診断。消えた引数や生成した一時変数の型を原文へ誤表示しない。
- [x] 4: `bind` による呼び出し側の束縛と本体スコープの宣言・整合検査。エラー編集中にも宣言情報を利用。

`infer` で通常の推論型を取得し、`when` で型・既存の型クラスによるルール選択を行う。生成した型適用も既存の単相化へ戻し、型・effect・所有権・race の検査を省略しない。[規約](docs/user-macros.md)、[実行例](examples/user-macros/main.walz)。

## マクロの実用性から追加した機能

- [x] 通常の汎用関数の型引数を呼び出し境界で推論。曖昧さ・制約・effect・所有権と同型再帰を検査。
- [x] `walz-type-info-v1` の読み取り専用型情報と構造 selector。opaque な内部型を公開しない。
- [x] マクロ／手書き展開／独立モデルの値・副作用・例外・所有権の差分 fuzz、同じ失敗分類での縮小と replay。
- [x] JSON／LSP と `macro-expand --text` で入力の複製・破棄を表示。構文出現数と実行回数を区別。

## マクロ評価で残った4課題

- [x] 1: 展開後は該当関数だけを再検査。型環境が変わる具体化は全体を再検査し、最終的な全体の契約検査を維持。既存上限で256/512関数を検査。
- [x] 2: 呼び出し先と一致する明示的な束縛インターフェースの委譲。初期値への漏れと曖昧なルールを拒否。
- [x] 3: 反復identのbind、letグループの展開順、空列・重複・初期値のcallerスコープと多段委譲。
- [x] 4: 未完のバッファでも現在のimport・未保存のマクロ宣言を回復。型・展開は未検査のまま、元ファイルの定義位置と補完を提供。

[同じ評価入力による追試](evals/reports/20261109-macro-usability-v1-r2/REPORT.md)：必須20検査と前回の未達4課題が成功。

## マクロ評価 v2 の改善

- [x] 同一関数の検査を式から再開。推論の仮ローカルを持ち越さず、具体化時の全体再検査と最終契約検査を維持。単一関数512展開と深い展開の診断を回帰検査。
- [x] 末尾以外の反復、body 全体の転送、初期化式の caller スコープを診断の help で説明。
- [ ] trap・例外・所有権を維持できるスカラー式／ローカルの削除を検証。
- [ ] 再帰的な Result 束縛マクロを別課題で評価し、追加構文の必要性を判断。

[同じ入力による比較](evals/reports/20261109-macro-authoring-v2-r3/REPORT.md)：必須11検査が成功、単一関数512展開が成功。残る合成課題3件は現行仕様の制約として維持。

## 非同期機能を実用へ接続する（1 → 2 → 3 → 4）

- [x] test / bench の Core＋JSPI、明示 host と binding、ケース単位の解放と期限。
- [x] WIT の共有値型と同期 world export adapter。native async / resource の対応範囲は下記を参照。
- [x] 明示的な Stream batch read、部分受理を返す sendMany、ファイルの chunk 転送と比較 bench。
- [x] 公開呼出しとホスト側スコープの期限・取消し、所有する timer future。Walz 内の子取消し・join の期限も追加。

[バッチ転送](docs/stream-batches.md)、[スコープと期限](docs/scoped-tasks.md)。

## 今回の追加（1 → 3 → 5 → 4）

- [x] 1: 型グラフ・ABI layout/flatten/schema のメモ化、サイズ制限と DAG 回帰検査。
- [x] 3: Walz の子タスク単位の取消しと join-timeout。両 JS backend とブラウザで解放を検査。
- [x] 5: stdio LSP の diagnostics / hover / definition。UTF-16、未保存 import、cache 上限、request cancellation。
- [x] 4: native WIT async worlds と imported resource の own/borrow。標準 Canonical ABI、raw jco と Wasmtime 50 で検査。

[LSP](docs/lsp.md)、[native worlds](docs/native-worlds.md) に実行条件と未対応範囲を記載する。HTTP や WASI ネットワーク binding は別工程。

## 使い勝手の修正（1 → 2 → 3 → 4 → 5）

- [x] 1: 通常のJS/Component ABIからtest/benchの生成exportを除外し、全ソース検査と各runnerの動作を維持。
- [x] 2: 単相化した型・関数の診断を、型引数とスコープ内の別名で表示。診断表示の展開も制限。
- [x] 3: LSPで現在の宣言syntaxを回復し、未検査表示を区別。未入力の括弧、定義移動、lexical shadowing、core importのcompletion。
- [x] 4: 個別取消し・native own/borrow・backend別stdoutの説明を同期。
- [x] 5: 期待型が確定したstringリテラルと、shared/nonunitの`$option.ok-or` / `$result.map-err`。評価順とGC同一性を検査。

[修正後の評価](evals/reports/20261108-usability-fixes-v2/REPORT.md) に検査結果と制限を記録した。

## 高水準の糖衣（1 → 2 → 3）

- [x] 1: `@for-each`。共有可能な非unit要素のlistを、単一名・tuple・フィールドpatternで走査。
- [x] 2: `@let {:field $binding ...}`。non-nullの共有構造体から必要なフィールドを一度読み、ローカルに束縛。
- [x] 3: `@struct.update`。対象・旧値・更新式を一度ずつ評価する、通常の可変フィールド更新。

[規約](docs/high-level-forms.md) と [実行例](examples/high-level.walz)。既存IRへ展開し、型・effect・所有権・opaqueを検査。LSP、最適化の有無、Core / Component / Chromiumの実行と中断・例外経路を検査する。

## CLI から実用アプリケーションまで（2 → 1 → 3 → 4 → 5）

Rust 1.99 を処理系と CI の基準にする。

- [x] 2: `walz run` のエントリー・引数・標準入出力・終了コード・明示ホスト capability。割り込みの解放完了も待つ。
- [x] 1: `walz build --target core-js` に必要なランタイムだけを同梱し、チェックアウト不要の JS 成果物を生成する。
- [x] 3: WIT の record / enum / flags / unsigned・world 選択・型付き export 雛形、および WASI 0.3.0 のファイル値 adapter。
- [x] 4: Wasm validator の型を共有し、数値・SIMD のメモリ命令と型付きマクロを同じ関数で扱う。未知の命令と所有権の境界は閉じる。
- [x] 5: 共有 payload の Future / Stream writer、backpressure・close・取消し、スコープ付き spawn / join。両 JS backend と Playground で実行する。

[CLI](docs/cli.md)、[WIT](docs/wit-bindings.md)、[WASI 値 adapter](docs/wasi-files.md)、[validator](docs/wat-validator.md)、[writer / 子タスク](docs/scoped-tasks.md) に対応範囲と制限を記載した。

## 直近の優先順位

複雑なアプリケーションで確認した不足を、次の順に進める。

1. [x] bytes/text の検索・分割・検査付き整数解析と text/JSON builder を標準ライブラリにまとめる。ログ集計・在庫台帳・workflow で再利用し、出力と計測値を照合する。
2. [x] マクロ版と明示版、Wasmtime と Node の差分検査を増やす。不正ソースと取消しのタイミングを fuzz し、失敗入力の縮小と回帰 corpus の保存まで行う。
3. [x] 既存の値型を対象に WIT binding を生成する。effect/capability は WIT から推測せず、別の信頼する policy で指定する。
4. [x] 型付きの外部 resource handle と明示 close を追加し、正常・Result の err・例外・取消しで終了処理を検査する。現在の own box は OS 資源の destructor を持たない。
5. [x] 小さな型付き IR 最適化として、生成直後に match する Result/Pair を簡約する。評価順・例外・所有権を保つ検査を用意し、証明済みの範囲と未証明の範囲を分ける。
6. [x] JSON 値と parser を Walz ライブラリで実装する。配列・null・数値の字句と Unicode escape を扱い、重複を確認してからジェネリクスを判断する。

1 の API と境界は [walz/core/README.md](walz/core/README.md)、変更前後の出力照合・測定値・生成サイズは [実装記録](docs/stdlib/20261105.md) に保存した。
JSON 値・parser・配列・null・小数/指数の字句を扱う API を追加した。数値は正確な text として保持する。binary float の変換は後続。詳細は [JSON 値](docs/json-values.md)。

## 型付きコアの小さな拡張（1 → 2 → 3 → 4 → 5）

- [x] 名前付きstruct構築。`@struct.new`、独立したfield-map・期待型リテラルの糖衣、ソース順一回評価、opaque・所有権・effectの既存検査を維持する。[規約](docs/struct-construction.md)。
- [x] ローカル参照と期待型付き数値の省略形、letの`(type T)`注釈。曖昧な幅・暗黙のmove/変換は認めず、単相化・静的解析・両JS ABIで確認する。
- [x] 基本型向けのAdd/Eq/Ord制約と記号演算子。単相化時に固定インスタンスを検査し、辞書を作らず既存のWasm命令へ解決する。[規約](docs/typeclasses.md)。
- [x] Logical/Bitwise/Shift制約。短絡する`&&`/`||`、`&`/`|`/`^`、`<<`/`>>`/`>>>`。右辺の静的検査・所有権・待機とWasmのシフト規則を維持する。
- [x] Sub/Mul/Div制約と`- * /`。Wasmの折返し・符号付き除算のtrap・float除算を保ち、json-valueを省略記法で整理する。

- [x] 1: 標準スカラーの変換・飽和変換・丸め・sqrt・min/max・reinterpret・回転・符号拡張。署名をWasm validatorと照合する。
- [x] 2: `@result.do`。既存のresult.letへ展開し、左から右の一度だけの評価とerrの短絡を保つ。
- [x] 3: スカラーnewtypeと明示wrap/unwrap。nominalな検査とopaqueを保ち、実行用表現では消去する。
- [x] 4: 型付きreturn・名前付きblock/br/br_if。所有権とescapeを追い、抜けるusingだけを逆順にcloseする。
- [x] 5: 所有値と例外の併用。引数評価途中の所有slot、catch、反復、未処理例外の経路をRustとLeanで検査する。

仕様と限界は [数値・Result・newtype・制御](docs/core-expressions.md)。`just test-core-expressions`、Nodeの両ABI、Chromiumで検査する。

## 開発ツールと標準コレクション

- [x] `check --json` で既存の診断契約と終了コードを機械処理可能にする。
- [x] `type-at` で元ファイルの行・Unicode列を問い合わせ、型注釈・型alias・具体化位置を返す。詳細は [外部ツール向けの検査](docs/tooling.md)。
- [x] textキーの `dict<T>` と、不変listを作る `list-builder<T>` を通常のWALZライブラリとして提供する。共有可能・非unitの制約、opaque、effectを検査する。
- [x] 衝突・拡張・更新・削除・再利用・参照同一性・不変スナップショットをWasmtimeで検査し、Core＋JSPI / Componentを独立したMapと照合する。詳細は [コレクション](docs/collections.md)。

## リポジトリの独立

- [x] Wasmtime の作業ディレクトリから独立させ、言語・crate・CLI・拡張子を Walz / walz / .walz に改名する。
- [x] `mizchi/walz-lang` を公開し、独立した環境での検査結果を記録する。

## 1. 文字列・bytes・list の境界表現

- [x] 不変な bytes/text の GC 表現と WIT list<u8>/string の Canonical ABI adapter。
- [x] 共有要素の不変 list<T> と ABI adapter。所有要素と borrow は禁止。詳細は [list](docs/lists.md)。
- [x] UTF-8 の厳密な検証、バイト長・符号なし添字・開始位置と長さによるスライス。
- [x] 検査付き bytes.from-array と、連結・整数変換・JSON string の標準ライブラリ初版。
- [x] bytes/text の検索・最初の区切りでの分割と、断片をためる text/JSON object builder。
- [x] 不変bytes/stringのゼロコピービュー。相対範囲・UTF-8境界・opaqueとeffectを検査し、GCでの共有・回収と両ABIを確認する。標準型名は`$string`に統一する。[規約](docs/views.md)。
- [ ] Unicode の文字数・書記素・正規化などの操作。

## 2. 汎用 WIT binding と実用 I/O

- [x] 対応する WIT 値型から import と export 実装雛形の型を生成する。
- [x] 同期の共有値 world の native export instance adapter。元の interface 名と型・関数署名を検査する。
- [x] native world の共有 payload async endpoint と imported resource own/borrow ABI。所有要素の list・record と full WASI worlds は対象外。
- [x] 固定した text I/O の型・host effect・必須 capability と manifest、明示的な host 接続。
- [x] 対応する WIT 値型の freestanding import と明示的な effect/capability policy。対応範囲は [WIT binding](docs/wit-bindings.md) を参照。
- [x] Node の標準入出力・ファイルを、値だけを渡す text I/O capability に接続。
- [x] WASI 0.3.0 に固定したファイル値 adapter。descriptor はホスト所有、名前付きの明示 grant を使う。
- [ ] WASI の native resource world とネットワーク binding。
- [x] UTF-8 入力の空行をフィルタして出力し、途中取消しでも解放する CLI。

## 3. 外部 resource と終了処理

- [x] 型付き resource handle と同期 destructor。既存の own box とは区別する。
- [x] 明示 close と using。正常・例外・取消しの全終了経路を検査する。
- [x] 所有値と try/throw の併用。正常・例外・分岐経路と評価途中の所有値を検査し、Leanの制御フロー証明書で照合する。
- [ ] 所有 payload の Future/Stream 配送。
- [x] 必要な ABI 境界に限定した borrow。一般的な lifetime 機構は必要性を見て判断する。

## 4. モジュールと可視性

- [x] バイナリComponentは `@use` で定義を選択し、`instantiate` / `@connect` で状態・型付き接続を明示する。未使用インスタンスの初期化も維持する。
- [ ] Component依存のasync／Future／Stream／resource境界。取消し例外・join・端点の寿命の契約を定めてから受理する。
- [ ] Component依存のホストcapabilityの明示的な接続と、Core／Core＋JSPIでの呼出し。現状はComponent出力のみ。

- [x] namespace/public/use と名前空間、相対 include、循環検出、単一 Wasm への静的リンク。
- [x] 非公開関数・型・tag と、公開する名前の検査。
- [x] 公開する型の opaque 宣言。別名と推論された参照にも適用。
- [x] ファイル単位の named import/export と再公開。同じ canonical path の定義・型を共有し、選んだ名前だけを束縛する。
- [ ] フィールド単位の可視性。
- [x] bytes/text の標準ライブラリと、ログ集計の可変な内部表現の隠蔽。

## 5. 利用者定義のジェネリクス

- [x] 型・具体的なクロージャ型を引数とする単相化。明示した type.params と適用形を関数・型・alias・クロージャで共有。
- [x] 具体化後の型と呼び出し先を閉じたままにする。型・effect・所有権・opaque を DCE 前に検査。
- [x] map/fold などを重複せず記述する。walz/core/list.walz と examples/generic-lists.walz。詳細は [単相化](docs/generics.md)。
- [x] where による shared/nonunit/callable と effect 上限。具体化時に型・署名・推論 effect を検査し、制約を実行用コードへ残さない。

## 6. 解析精度と契約の拡張（6.1–6.3 の初版を実装）

- [x] 6.1 引数・捕捉・割当て箇所・不明を区別する読み書きの対象。
- [x] 6.2 別名・格納先・呼び出し・返却を追う escape 解析。
- [x] 6.3 分岐で得た non-null・i32 の範囲・配列境界の事実を式の位置とともに保持する。
- [ ] 6.4 明示的なループ不変条件・減少量と、入口／反復での証明義務。
- [ ] 6.5 GC・配列・再帰を含む事前条件／事後条件と law の拡張。
- [ ] 6.6 解析の根拠を使う最適化パスと意味保存の検査。
- [x] 到達しない関数・型・tag・ホスト import の除去。型・effect・所有権の全ソース検査を維持し、Core / Component / profiler の ID と ABI をそろえる。
- [x] Wasmtime guest profiler と Core＋JSPI の再現可能な比較計測、ABI 割当てと UTF-8 検証のチューニング。

既存の effect 上限・所有権検査は維持する。may 情報を must な非別名性や純粋性へ読み替えない。
未知のコード、再帰、ループ、例外、中断を、未検査の仮定で処理しない。
解析の改善と、契約モデル／コンパイラの健全性の証明を分けて記録する。

6.1–6.3 は `analyze` の memory/facts と Rust API に実装した。引数間の非別名性は仮定せず、
割当ては箇所単位で併合し、アクセスパスは深さ3で不明へ広げる。
数値範囲は i32 の符号なしビット区間を対象とし、ループの持ち回り値は型の上限へ広げる。
i64 の区間、可変フィールドの値の精密化、関数間の範囲契約は後続。
既存の effect 契約や Wasm 出力は変更せず、得た情報による命令除去は6.6で扱う。

## 7. writer と言語内タスク

- [x] JS 向け Core＋JSPI 出力。使用する型の codec を生成し、既存の取消しと Stream の終了処理を共有する。
- [x] 共有 payload の pending Future/Stream writer と、既存 resource を使う所有権の protocol。
- [x] 一要素単位の受理・終了、backpressure、close と取消し。
- [x] スコープ付き spawn/join/drop。明示捕捉、GC 同一性、兄弟の失敗・親の取消しと解放を検査する。
- [x] Stream のバッチ転送と部分進捗、公開呼出しとホスト側スコープの期限・取消し。
- [x] Walz 内の子だけの取消し・期限。親と兄弟を保ち、子孫と disposal の完了を待つ。
- [ ] select と任意スコープの取消しトークン。
- [x] 共有 payload の future/stream を標準の native async ABI に接続。Walz SDK の子 scheduler は別境界。

## 8. 任意の WAT 命令とマクロの混在

- [x] `v128` と通常 SIMD の非メモリ命令を型付きコアで検査。GC格納・捕捉・単相化、Core / Component / Chromium で確認。ABI 境界はスカラー等へ明示変換。[SIMD](docs/simd.md)。
- [x] jsimdを参考に4種類のバルクカーネルを実装し、保持したGC値とコピー込みの双方でJS・参照Wasmと比較。[測定結果](docs/simd-kernels.md)。
- [x] SIMDの実測で見つかったCore＋JSPIの数値list ABIを、対応するTypedArrayの一括コピーで改善。値検査・解放とArrayの経路を維持し、同一Wasmで変更前後を交互に測定。
- [ ] pack前の中間GCコピーを減らし、pack済みデータの再利用を増やす。型検査・値検査・例外時の解放を維持し、保持したデータと単発呼び出しを分けて再測定する。
- [x] 数値・SIMD の線形メモリ命令と型付きマクロを混在させる。
- [x] その命令の型と結果を Wasm validator の operand stack と共有する。
- [x] 閉じた命令一覧、保守的な effect / escape、数値だけの境界で所有権の迂回を拒否する。
- [ ] 任意の stack 区間・多値・table/ref 命令への一般化。未知の opcode の自動受理はしない。

bytes/text とモジュールは Rust/Node/Chromium で検査する。構文と ABI の詳細は SPEC.md を参照。
UTF-8 validator、ファイル展開、名前解決と adapter は TCB に含み、Lean による意味保存の証明はまだない。

## ログ集計からの改善（1 → 2 → 3 → 4 → 6）

- [x] 1: GC 配列のコピーと文字列ライブラリ。別名、UTF-8、整数境界を検査。
- [x] 2: result.let / stream.fold-result。展開後の型・所有権・effect 検査、EOF・err・取消し時の解放。
- [x] 3: opaque 型とレベル enum。内部からだけ変更できる集計状態。
- [x] 4: コメントを保持する fmt / fmt-check と、開始括弧位置・アプリケーションエラーの診断。
- [x] 6: 行長・不正率・チャンクサイズを変えた交互比較。JSON 1行出力、行 enum の統合、集計状態の直接参照。

この順序の5（単相化ジェネリクス）は明示的な型引数と具体化後の検査を実装した。6.6 は共有 Result/Pair の直後の match の簡約を実装し、一般の解析依存の最適化は後続。

## 改善後の実用例での確認

- [x] Unicode の品目名を扱う在庫台帳。具体的な GC ハッシュ表と動的 JSON Lines。
- [x] 手書き版とマクロ版の結果・I/O 失敗・取消し後の解放の照合、Core / Component / Chromium での実行。
- [x] main の記述量、展開後 IR、生成サイズ、交互実行時間の記録。
- [x] bytes/text の検索・分割・整数解析のライブラリ化。
- [x] 直後に match する共有 Result/Pair の簡約。意味保存の検査を伴う6.6の課題として扱う。

## 共有メモリの検証

- [x] 固定atomicセルの検証モード、ホスト契約、独立Lean traceカーネル。
- [x] rawアドレス・部分重複・非atomic命令の拒否と、load/storeの論理的な更新喪失の対照実験。
- [x] 公開後不変のreadonly領域、論理範囲を検査するload、私有memory併用と独立Lean traceカーネル。ホスト初期化・不変性は前提として明示。
- [ ] Owned<R>による排他領域の分割・Worker間のmoveとjoin。
- [ ] ロックやチャネルのプロトコル不変条件・線形化可能性。データ競合排除と別に扱う。

## 簡潔索引と汎用マルチスレッドホスト

- [x] 不変BitVectorのrank/selectとu8 Wavelet MatrixのrangeFreq/quantile。空・境界・欠落を独立oracleと同方式JSで照合。
- [x] スカラー／SIMDの交互比較で、単独rankはスカラー・Wavelet内部はSIMDを選ぶ。1/2/4 Worker、実際のjsimd公開API、通信込みのバッチ計測を新しいrunとして保存。
- [x] Node／ブラウザの汎用WorkerHostへキュー・個別取消し・join・終了を分離。索引layoutはdriverに置く。別の非同期WALZをCore＋JSPIとComponentで実行。
- [x] 公開前コピー・非公開のshared memory・全reader終了待ち。取消しの個別bit、終了失敗の再試行、Chromiumを検査。
- [ ] 小さい索引向けの共有memory capacity削減。現在16MiB固定で、byteLengthは使用サイズ。
- [ ] 索引構築・Worker起動を含むcold-startの分布とp95、実アプリでの損益分岐を計測する。

[Workerホスト](docs/worker-host.md)、[readonly領域](docs/readonly-regions.md)、[索引と計測](docs/succinct.md)。任意のJS driverやホスト全体のrace-free、静的Builder freeze、GC参照のスレッド間転送は保証に含めない。
