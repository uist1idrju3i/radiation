# AGENTS.md

このファイルは `radiation` リポジトリで作業する開発者・AIエージェント向けの必須ルールです。リポジトリ構成やデプロイ方式を変更した場合は、同じ Pull Request でこのファイルも更新してください。

## 絶対に守ること

1. `main` へ直接 commit / push しない。どんなに小さな変更でも、必ず作業ブランチと Pull Request を使う。
2. プレビュー確認なしで `main` へ merge しない。Cloudflare Pages の build 成功だけを根拠に merge してはいけない。
3. プレビューは認証なしの公開 URL であり、URL を知っていれば誰でも閲覧できる。機密情報や公開を前提としない内容を含むファイルを commit しない。Cloudflare Access などのアクセス制御を独断で有効化・変更しない。ログイン画面への redirect など、ドキュメントにない認証の挙動を観測した場合は、サイトの不具合と決めつけず、ユーザーに確認する。
4. Cloudflare 側の設定を無断で変更しない。Pages、DNS、Access、通知などのダッシュボード設定はリポジトリ外の本番設定なので、明示的なユーザー承認なしに変更しない。Cloudflare 側の設定を変更した場合は、このファイルと `README.md` の記述も同じ Pull Request で実態に合わせて更新する。
5. 秘密情報を commit しない。API token、service token、Cookie、メール認証コードなどをファイルやログへ残さない。
6. ユーザーの未コミット変更を巻き込まない。作業前に `git status` を確認し、無関係な変更は上書きせず、コミットにも含めない。
7. ユーザーの明確な指示なく `main` への merge を実行しない。プレビュー確認と CI の成功後でも、`gh pr merge`、GitHub UI、手動 merge、fast-forward merge の方法を問わず、merge の明示指示があるまでは Pull Request で停止する。PR 作成だけを指示された場合は、必ず PR 作成までで停止する。
8. workflow の権限を緩めない。外部 action は full length SHA に固定し、`GITHUB_TOKEN` の権限は workflow と job で必要最小限にする。zizmor、actionlint、CodeQL、dependency review、OpenSSF Scorecard、deployment smoke、browser E2E の検査を無効化したり、警告を理由なく無視したりしない。
9. オフラインで動く自己完結型サイトの方針を崩さない。第三者 origin の script、style、image、font、media、worker、manifest を追加しない。ページ本体では、`fetch()`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`navigator.sendBeacon()`、`<a ping>` など script interface による通信を CSP の `connect-src 'none'` で禁止する。`/sw.js` だけ cache 更新のために `connect-src 'self'` を許可し、利用者データの送信へ使わない。同一 origin でも、アプリが利用者のデータを能動的に送信する仕組みをユーザー承認なしに追加しない。

## 公開範囲と構成

- `tools/` は技術ツールの開発用 Cargo workspace です。`docs/` への配信やサイトのビルド手順とは分けます。計算基盤の検証手順は [tools/README.md](tools/README.md) に記載します。

- 宇宙空間の放射線が半導体に与える影響を扱う静的 HTML サイトです。GitHub と連携する Cloudflare Pages プロジェクト `radiation-moe` は `docs/` をビルドせず配信します。npm は本番 browser E2E 専用です。`vendor/yomiyasu` やエージェント設定は配信しません。
- `docs/_headers` は配信ヘッダを定義します。`Cache-Control: no-transform` は HTML の書き換えを抑えます。`_redirects` や Wrangler の設定はありません。`radiation.moe` の HSTS は Cloudflare 側の設定です。`docs/_headers` にないヘッダや HSTS を変更するときは、Cloudflare 側の設定と重複しないか必ず確認します。
- `docs/404.html` により、存在しないパスは HTTP 404 になります。`docs/app.js` が登録する service worker は同一 origin の GET を network-first で扱い、オフラインではキャッシュを使います。キャッシュ更新以外の通信に使わないでください。precache 対象を変えるときは `docs/asset-manifest.json` の `version` と `docs/sw.js` の `assetManifestVersion` を同じ正の整数へそろえて増やします。
- `.devin/wiki.json` は DeepWiki で生成する日本語のページとノートを指定します。説明対象や注意点を変える場合は、このファイルも同じ Pull Request で更新してください。

### 公開ページを追加・変更するとき

| URL | ファイル | 役割 |
| --- | --- | --- |
| `/` | `docs/index.html` | トップと各ページへの案内 |
| `/guide/` | `docs/guide/index.html` | 技術解説の目次 |
| `/guide/introduction/` | `docs/guide/introduction/index.html` | 宇宙放射線と半導体の導入 |
| `/guide/radiation-detectors/` | `docs/guide/radiation-detectors/index.html` | 放射線の検出とビーム計測 |
| `/guide/terms-units/` | `docs/guide/terms-units/index.html` | 技術解説で使う用語と単位 |
| `/guide/energy-loss/` | `docs/guide/energy-loss/index.html` | 粒子の阻止能と飛程 |
| `/guide/shielding-dose/` | `docs/guide/shielding-dose/index.html` | 線量–深さ曲線と計算例 |
| `/guide/irene-dose-results/` | `docs/guide/irene-dose-results/index.html` | IRENE による捕捉粒子線量の条件別比較 |
| `/guide/tid-testing/` | `docs/guide/tid-testing/index.html` | TID の照射条件とアニール |
| `/guide/see-testing/` | `docs/guide/see-testing/index.html` | SEE の試験条件と断面積の作図 |
| `/guide/shielding/` | `docs/guide/shielding/index.html` | 遮蔽厚・面密度と材料の比較 |
| `/guide/see-mitigation/` | `docs/guide/see-mitigation/index.html` | SEL 保護、メモリ対策、可用性 |
| `/guide/references/` | `docs/guide/references/index.html` | 技術解説の参考資料 |
| `/tools/` | `docs/tools/index.html` | ツールの公開状況と案内 |
| 存在しない URL | `docs/404.html` | HTTP 404 とサイト内への案内 |

- 上部のメインメニューは、404 を含む全ページで「技術解説」「ツール」「DeepWiki」の順に並べます。トップページの本文にも同じ順でリンクを置きます。トップへ戻るときは、上部のサイト名を使います。現在のページへのリンクには `aria-current="page"` を付けます。技術解説の個別ページでは、親の目次へのリンクに `aria-current="location"` を付けます。DeepWiki は外部サイトなので、現在地として扱いません。
- 公開サイトの表示名は `radiation.moe` です。404 を含む全ページで、タイトルとヘッダーの表示名、フッターの免責文をそろえます。トップの Open Graph にも同じサイト名を使います。
- フッターの免責文は「当サイトは現状有姿で提供し、いかなる保証も行いません。」とします。
- 技術解説の個別ページは `docs/guide/<名前>/index.html` に置き、`/guide/<名前>/` で公開します。技術解説の目次に、各ページのリンクと短い説明を載せます。
- 初回からオフラインで読めるようにするページは、表示に必要なファイルとともに `docs/asset-manifest.json` の `precache` に加え、上記の手順で版を更新します。主なページの URL や見出し、共通ナビゲーションを変えるときは `scripts/e2e-production.mjs` も更新し、オンラインとオフラインの表示および HTTP 404 を確認します。

#### パソコンとモバイルでの使いやすさ

- 変更したページを幅 320 CSS px のスマホ表示とパソコン表示で開き、ページ全体が横にはみ出さず、主要なリンクやボタンを見つけやすく、タップしやすいことを確かめます。プレビューでは両方の幅のスクリーンショットを残します。
- ライト・ダークの両方で本文とフォーカス表示が見やすく、キーボードで操作できることを確かめます。JavaScript を無効にしても共通ナビゲーションで移動できるようにします。オフラインと通信の要件は「絶対に守ること」の第 9 項に従います。

### 共有画像とページ表示用画像

- ブラッグピークの曲線を重ねた `docs/social-preview-cwebp.webp` と代替の `docs/social-preview-zopflipng.png` はページに表示し、主要ページや共通 CSS・JS とともに precache に含めます。共有用の `docs/social-preview-jpegli.jpg` と保管用の `docs/social-preview-source.png` はページに表示せず、precache にも入れません。
- AI 生成を示す C2PA メタデータは元画像だけに残します。メタデータ内の URL は読み込まれないため、`scripts/check-security.py` は SHA-256 が一致する場合に限り、この元画像を外部 origin の検査から除外します。

## 言語と公開コンテンツ

- このリポジトリでは原則として日本語を使います。自分たちが書くソースコードのコメント、Issue、Pull Request も日本語で書きます。引用するソースコードやコメントなどは原文の言語を保ち、翻訳しません。必要な説明は引用の外に日本語で添えます。ユーザーとの会話も日本語で構いません。
- 解説は一つの問いに答えられるまとまりごとにページを分け、前提や関連するページはリンクでつなぎます。環境、半導体で起こる現象、試験結果の読み方、設計・運用上の対策は分け方の例です。
- 原理・原則から説明し、現象がデバイスやシステムにどう影響するかを示します。研究で得られた知見を部品選定、試験、設計・運用にどう使うかを、判断の条件や対策の限界とあわせて説明します。

### 科学的な根拠と数値

- 技術的な主張には信頼できる出典を付けます。規格・機関の技術文書は発行元の原典を、測定結果は原著論文や試験報告を確認します。用語の定義と訳語は該当する JERG や JIS（[JIS Z 4001 原子力用語](https://webdesk.jsa.or.jp/books/W11M0090/index/?bunsyo_id=JIS+Z+4001%3A1999)、[JIS Z 8000-10 量及び単位](https://webdesk.jsa.or.jp/books/W11M0090/index/?bunsyo_id=JIS+Z+8000-10%3A2022) など）で確認し、サイト内で統一します。各ページの初出で英語の正式名を示し、略語があれば併記します。
- 憶測や推測は書きません。原理が未解明でも、信頼できる測定や技術資料で確かめられた事実・経験則は扱ってかまいません。「実測」「経験則」など根拠の種類を示し、確かめられた条件と適用範囲、分かっていないことを区別します。規格の要求、実測値、モデルによる計算値を混同しません。
- 主張や数値の近くに番号注を置き、ページ末尾の「出典」一覧へリンクします。一覧には資料名、発行元または著者、文書番号や DOI、版・発行年、節・図表番号などを記載し、本文の引用箇所へ戻るリンクを付けます。Web 資料とデータセットの書誌情報には確認日も含めます。参考資料ページでは、資料ごとに書誌情報を示します。
- 出典へのリンクは DOI、資料の紹介ページ、発行元の資料一覧の順に優先します。いずれも見つからない場合に限り、PDF に直接リンクできます。公開 HTML の例外は `scripts/check-security.py` の `pdf_link_exceptions` で管理します。
- JAXA の [JERG-2-141 宇宙環境標準](https://sma.jaxa.jp/techdoc.html) と [JERG-2-143A 耐宇宙環境設計標準（耐放射線設計標準）](https://sma.jaxa.jp/techdoc.html) などを参照します。発行元の一覧で最新版を確認したうえで、設計や試験に実際に適用した版と区別します。別の軌道・部品・試験条件や地上の基準をそのまま宇宙機に当てはめません。
- 数値を公開する前に、原典の値、単位、対象物質、適用条件、不確かさや有効桁を照合します。換算や計算をした場合は出典と式、入力、単位を示し、値を代入し直して計算結果と丸めを検算します。
- 公開 HTML の外部出典リンクは、利用者が選んだときだけ遷移する `<a href="https://example.org/">` に限ります。別タブで開く必要がある場合は、`href` に続けて `target="_blank" rel="noopener noreferrer"` を指定します。`ping`、HTTP リンク、外部リソースの読み込みは認めません。CSP は緩めません。

#### 引用と公開資料

- 規格や論文の図表は転載せず、図は自作します。数値には出典を示し、発行元の著作権表示と利用条件を確認します。公表済みの著作物を引用するときは、[著作権法](https://laws.e-gov.go.jp/law/345AC0000000048/) 第32条に従い、公正な慣行に合う、目的上正当な範囲に限ります。本文が主、引用が従になるよう引用箇所を区別し、第48条に従って出所を示します。
- 発行元が一般向けに公開した出典だけを使います。非公開の設計データ、NDA・機密保持などで共有が制限された資料、輸出管理上の制限表示がある資料は扱わず、コミットしません。公開の経緯や制限が不明な資料も使いません。[経済産業省の安全保障貿易管理](https://www.meti.go.jp/policy/anpo/qanda25.html)、[EAR 15 CFR §734.7](https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C/part-734/section-734.7)、[ITAR 22 CFR §120.34](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-120/subpart-C/section-120.34) を参照し、公開されているという理由だけで個別資料の該非や許可の要否を判断しません。

#### 単位と対象材料

- 吸収線量は [BIPM の SI 文書](https://www.bipm.org/en/publications/si-brochure)に従って Gy を基本とし、シリコンなら Gy(Si) のように対象材料を示します。出典が rad(Si) や krad(Si) を使うときは原単位を残し、[NIST の換算表](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9)に従い、同じ材料で 1 Gy = 100 rad、1 krad = 10 Gy として換算します。単位の換算を別材料への換算とみなしません。
- 質量で規格化した LET を MeV·cm²/mg で示すときは対象材料を、フルエンスを cm⁻² で示すときは粒子種と積算条件を明記します。SEE の断面積は cm²/device、cm²/bit など、何当たりの値かを区別します。換算した値には換算元と換算後の単位を示します。

#### 参照資料の選び方

- 出典を選ぶ基準はこの節で管理します。技術解説の「[参考資料](docs/guide/references/index.html)」には資料名、発行元、用途、リンク、確認した版、入手条件、確認日を示します。目録は個別文書の代わりにせず、確認できない情報は未確認と記載します。執筆・引用のルールは公開ページに載せません。
- 規格の発行元、公的機関のデータ、原著の査読論文、条件の明記された一次試験報告を優先し、該当する版と訂正を確認します。概要から規格の条項やしきい値を断定せず、型番・ロット・試験条件の異なる部品には測定結果を一般化しません。照射施設の案内は、部品固有の試験結果の根拠にはなりません。
- 規格は文書番号、改訂、追補・正誤票、適用範囲を発行元で照合します。最新版とプロジェクトが指定する版は区別します。URL に古い番号が残る場合は発行元の書誌と本文の表紙を照合し、本文を確認できなければ書誌・概要の範囲だけを記述します。無償、有償、要登録・申請と、再配布の可否は別々に確認します。
- 学会、公開リポジトリ、SNS は資料の発見に使い、技術的な主張の根拠は原典から引用します。講習資料は理解の補助に使い、Wikipedia、出典をたどれないブログ、生成 AI の出力は根拠にしません。観測日・試験日と登録日は区別し、利用条件を確認します。
- 計算ではモデル名とバージョン、結果に関わる軌道・期間・粒子種・エネルギー範囲・遮蔽・統計条件を記載します。入射環境、地磁気遮蔽、材料内の輸送、部品の応答を分け、単位と範囲をそろえて実測やベンチマークと照合します。モデルやデータの入手条件とライセンスを確認し、再配布が認められていないものは同梱しません。
- 観測データでは速報と校正済みの値を区別し、衛星・観測機器、観測期間、データの版、校正上の制約を記録します。粒子輸送では物理モデル、材料・形状、評価位置も記録します。SEE 発生率では断面積の測定条件と近似の適用範囲を、変位損傷では損傷関数、対象材料、しきいエネルギーを確認し、計算値を部品の劣化の実測値と区別します。
- 規格の要求値、試験・観測の実測値、モデルの計算値を区別します。たとえば、阻止能の計算表と電子阻止能の実測データベースは、粒子、材料、エネルギー範囲に加え、電子成分と全阻止能のどちらかを確認してから比較します。試験報告に観測事象がなくても、試験条件と事象の判定基準を示さずに「影響なし」とは記載しません。

### 図解

- 図は draw.io で作成します。以下の条件を満たせば、編集データを含む `.drawio.svg` をそのまま `docs/` に置けます。ページでは同一 origin の画像を `<img>` で読み込み、図の要点を代替テキストや本文でも伝えます。描画用 JavaScript やビルド工程を公開サイトに追加せず、素材のライセンスと帰属表示の要件を確認します。
- ラベルは draw.io で SVG のテキストに変換し、`foreignObject` や `Text is not SVG` の代替表示に頼りません。外部フォント・外部画像・スクリプト・イベントハンドラ・外部参照は入れません。埋め込みの編集データも公開されるため、表示されないページや素材も含めて公開してよい内容か確認します。
- 公開前に `python3 scripts/check-security.py` を実行します。プレビューをブラウザで開き、ラベルや画像が正しく表示され、外部リソースを読み込まないことを確認します。現行の検査は SVG の名前空間 URI も外部 origin として検出するため、書き出しただけでは検査を通らない場合があります。失敗したファイルは公開せず、対応が必要な場合も CSP は緩めません。検査を変更するときは、読み込みを伴わないと確認した構文に例外を限ります。
- オフラインで初回から読めるようにするページと図は、組にして precache に含めます。precache の既存の版更新手順に従い、プレビューで外部読み込みがなく、オフラインでも説明と図を読めることを確認します。

## ツールの公開条件

- 準備中かどうかは公開の [ツールページ](docs/tools/index.html) で案内します。README.md やこのファイルに公開状況を重複して記載しません。
- 公開するツールは、使用するモデルとデータの名称・バージョン、適用範囲、不確かさを表示します。公開前に既知の参照値との照合試験を行い、出典、入力、期待値、許容差を記録します。利用者が出力を設計の根拠にする前に、適用条件と数値を原典で確認するよう案内します。
- 利用者の入力はブラウザ内で処理し、送信しません。

## 変更・検証・公開

### 作業ブランチと Pull Request

- `git status` で既存の変更を確認し、最新の `main` から用途が分かる作業ブランチを作ります。PR は同一リポジトリ内のブランチから作ります。fork の PR にはプレビューが作成されない場合があります。
- 公開ファイルと Pages の `_headers`・`_redirects` は `docs/` に置き、リンクのパスと大文字・小文字を実ファイルに合わせます。画像や CSS が表示されない場合は、配置とパスを確認します。外部コードや素材はライセンスと帰属表示の要件を確認し、必要な表示を追加します。SPA へ変更する場合だけ、fallback と `404.html` の関係を再検討します。
- コミットメッセージと PR のタイトル・本文は日本語で書きます。PR には変更内容と理由、ローカル検証、プレビューの確認結果（確認後に更新）、本番公開への影響を記載します。

### ローカル検証

| 変更対象 | 検証 |
| --- | --- |
| 公開コンテンツ | `python3 -m http.server 4173 --directory docs` で配信し、`curl -fsSI http://127.0.0.1:4173/` で応答を確認。HTML、CSS、JavaScript、画像、リンクの変更はブラウザでも表示を確認。 |
| 公開ファイル、ヘッダ、service worker、マニフェスト | `python3 scripts/check-security.py`。JavaScript の変更時は `node --check`（`docs/app.js`、`docs/sw.js` など）。静的検査の変更時は `python3 -m unittest discover -s scripts -p 'test_*.py'` も実行。 |
| workflow または Dependabot 設定 | actionlint と zizmor。バージョンと引数は [Workflow Lint](.github/workflows/workflow-lint.yml) と照合。 |
| 固定版の確認スクリプト | `python3 -m py_compile .github/scripts/check-pins.py .github/scripts/tracking-issue.py`、`python3 .github/scripts/check-pins.py consistency`、`python3 .github/scripts/check-pins.py upstream --report <出力パス>`。 |
| browser E2E、npm 依存、`.node-version` | `npm ci --ignore-scripts`、`npm audit signatures`、`npm run test:e2e`。[本番検証 workflow](.github/workflows/deployment-smoke.yml) も参照。 |
| yomiyasu の配置 | `git submodule status` でコミットを確認。3つの symlink の参照先に `SKILL.md` があることを確認し、`python3 .devin/skills/yomiyasu/scripts/yomiyasu_lint.py --version` を実行。 |
| `.devin/wiki.json` | `python3 -m json.tool .devin/wiki.json` で構文を確認。 |

### PR のプレビュー確認

- `gh pr checks --watch` などで GitHub の `Cloudflare Pages` check の成功を待ちます。プレビューは認証なしで公開され、`X-Robots-Tag: noindex` が付きます。
- 最新の PR コミットを checkout した状態なら、次のコマンドで対応する `<hash>.radiation-moe.pages.dev` の URL を取得できます。`<branch>.radiation-moe.pages.dev` のエイリアスは古いコミットを指していないか確認してから使います。

```sh
gh api repos/uist1idrju3i/radiation/commits/$(git rev-parse HEAD)/check-runs \
  --jq '.check_runs[]? | select(.app.slug=="cloudflare-workers-and-pages") | .output.summary // empty' \
  | grep -Eo 'https://[A-Za-z0-9.-]+\.radiation-moe\.pages\.dev' \
  | head -n 1
```

- `curl -fsSI "<プレビューURL>/"` で HTTP 200 を確認します。ブラウザでは内容・リンク・画像・CSS・JavaScript を確認し、文字化け、レイアウト崩れ、コンソールエラーがないことを確かめます。HTML、CSS、JavaScript、画像の変更は curl だけで済ませません。
- `docs/_headers` の変更時はローカルの静的サーバーでは再現できないため、プレビューで `Content-Security-Policy`、`Permissions-Policy`、`Cross-Origin-Embedder-Policy`、`Cross-Origin-Opener-Policy`、`Cross-Origin-Resource-Policy`、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` の値と、`Access-Control-Allow-Origin` が返らないことを確認します。
- `docs/404.html` の変更時は存在しないパスの HTTP 404 と、`/` の HTTP 200 を確認します。`docs/app.js`、`docs/sw.js` または CSP の変更時は SW の登録、`/` のオンライン・オフライン表示、オフラインの存在しないパスの HTTP 404 相当の応答を確認します。
- プレビューが見つからない、失敗する、古い場合は merge せず、PR のブランチ、GitHub check、Pages の branch build control やログを確認します。想定外の認証へ転送された場合は、サイトの不具合と決めつけたり設定を変えたりせず、merge を保留してユーザーに確認します。
- 本番ではなくプレビューで確認し、追加 commit を push した場合は新しいデプロイで確認し直します。明示的な merge 指示がなければ、プレビュー URL と確認結果を報告して停止します。

### 本番デプロイの確認

- `main` への merge または push が Cloudflare Pages の本番デプロイを開始します。merge を明示的に指示され、実行した場合は、対象コミットのデプロイ成功と `curl -fsSI https://radiation.moe/` などで本番応答を確認します。`www.radiation.moe` と `http://radiation.moe` へのアクセスは `https://radiation.moe/` へ転送されます。
- 通知メールだけで判断せず、GitHub check、Cloudflare Pages のデプロイ状況、実際の HTTP 応答を確認します。失敗や未反映の場合は対象コミットとログを確認し、キャッシュと決めつけたり、原因が分からないまま再デプロイや設定変更をしたりしません。
- ビルド工程が必要になった場合は、Cloudflare の build command / output directory とリポジトリ内の設定を照合し、変更前にユーザーの承認を得ます。変更する場合は README.md とこのファイルも更新します。

### GitHub Actions の実行時間

- workflow を作成・更新するときは、依存しない検査を別ジョブで並列に実行し、依存関係や配布ツールの再取得を減らせる箇所ではキャッシュを使います。導入・変更前後の実行時間を比較し、効果がなければ理由を記録します。`Workflow Lint` の独立ジョブと本番 browser E2E の npm キャッシュを手本にします。
- `needs` には実行に必要な前提ジョブだけを指定します。本番 browser E2E は対象デプロイを待って検証する smoke job が成功してから実行します。キャッシュを使ってもバージョンの固定、署名検証、必須チェックを省略しません。
- キャッシュキーはロックファイルやツールのバージョンを基準にし、必要に応じて OS やアーキテクチャも含めます。キャッシュがなくても同じ検査を実行できるようにします。秘密情報は保存せず、信頼できないジョブの出力に権限の高いジョブが依存しないようにします。

## yomiyasu スキルの運用

### 配置と初期化

- upstream は `https://github.com/nanaism/yomiyasu`、submodule は `vendor/yomiyasu`、固定バージョンは v3.6.0（commit `d0cb703cbca12320bbd800bd7a3ec3fd35a03288`）です。`.gitmodules` に `shallow = true` を記録しています。
- clone 直後や symlink が壊れている場合は、エージェントで作業する前に次を実行します。

  ```sh
  git submodule update --init --depth 1 vendor/yomiyasu
  ```

- symlink は次の配置です。どれも実体のコピーではなく、`vendor/yomiyasu/skills/yomiyasu` への相対 symlink です。symlink を実体コピーへ置き換えないでください。

| パス | 主な利用者 |
| --- | --- |
| `.devin/skills/yomiyasu` | Devin |
| `.claude/skills/yomiyasu` | Claude Code |
| `.agents/skills/yomiyasu` | Codex と Agent Skills 標準対応エージェント |

### 呼び出し名と使用範囲

- Devin と Claude Code では `yomiyasu` として読み込まれ、明示的には `/yomiyasu` で呼べます。
- Codex では symlink 先の upstream リポジトリ直下に `.claude-plugin/plugin.json` というプラグイン設定があるため、スキル名が `yomiyasu:yomiyasu` と表示される場合があります。`$` で明示的に呼ぶときは、一覧に表示される名前（この配置では `$yomiyasu:yomiyasu`）を使います。
- 日本語の記事、ドキュメント、PR の説明文、コミットメッセージなどを書いたり直したりするときは、必ず yomiyasu スキルで推敲します。コードや設定の意味、事実、数値、条件、手順、責任分界を変えてはいけません。コードを直したあとの作業報告には使わなくてかまいません。
- スキルの `SKILL.md` に従い、`.yomiyasu-words/` があれば参照します。原稿・出典と読み比べて検査の指摘を確認し、`yomiyasu_check.py run` と `verify` で提出稿を照合します。推敲と事実確認は別々に行います。
- yomiyasu の出力は文体の提案として扱い、意味が変わる恐れの候補や「書き手に確かめたい点」がある場合は確認してから採用します。運用ルール、手順、公開手順の正確さを文体上の理由だけで変えないでください。

### 更新と状態ファイル

- `vendor/yomiyasu` 内のファイルを直接編集しないでください。プロジェクト固有の語の扱いが必要な場合は、upstream が用意する `.yomiyasu-words/` を検討します。
- yomiyasu は MIT License、同梱の Unicode 由来データは Unicode License V3 で提供されています。submodule 内の `LICENSE` と `UNICODE-LICENSE.txt` を削除したり、license 文面を書き換えたりしないでください。
- yomiyasu を更新するときは upstream の CHANGELOG とリリースノートを確認し、tag 単位で submodule のコミットを更新して、superproject 側に gitlink の変更をコミットします。最新ブランチへ自動追従させないでください。
- 原稿の写しや検査記録を含む `.yomiyasu/` は、コミットも公開もしないでください。
- 依存更新の周期や cooldown は [Dependabot の設定](.github/dependabot.yml) を参照します。Dependabot の PR でも upstream の CHANGELOG とリリースノートを読み、タグまたは SHA で固定されていることを確認してから merge を判断してください。
