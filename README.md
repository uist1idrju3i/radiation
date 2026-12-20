# radiation

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/uist1idrju3i/radiation)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/uist1idrju3i/radiation/badge)](https://securityscorecards.dev/viewer/?uri=github.com/uist1idrju3i/radiation)

宇宙空間の放射線が半導体に与える影響を扱う技術サイトです。[公開サイト](https://radiation.moe/)から解説、参照資料、ツールの案内へ進めます。執筆・公開の方針は [AGENTS.md](AGENTS.md) を参照してください。

`radiation` は Cloudflare Pages で公開している静的サイトです。公開コンテンツにビルド工程はなく、`docs/` 以下のファイルをそのまま配信しています。npm は公開コンテンツではなく、本番 browser E2E だけに使います。トップページは `docs/index.html` です。`docs/sw.js` の service worker は `docs/asset-manifest.json` の versioned precache を使い、同一 origin の GET を network-first で扱い、オフラインでは cache へ退避します。

## リポジトリ構成

| パス | 内容 |
| --- | --- |
| `docs/` | 公開対象のファイルを置くディレクトリ |
| `vendor/yomiyasu/` | 日本語推敲スキル yomiyasu の shallow submodule（公開対象ではない） |
| `.agents/skills/`、`.claude/skills/`、`.devin/skills/` | yomiyasu スキル本体への symlink を置くディレクトリ |
| `.devin/wiki.json` | DeepWiki で生成するページとノートを指定し、Wiki を日本語で書く方針を伝える設定 |
| `.github/dependabot.yml` | Dependabot が yomiyasu submodule、GitHub Actions、npm の更新を週次で確認する設定 |
| `.github/workflows/` | workflow の静的検査、CodeQL、dependency review、OpenSSF Scorecard、固定版の更新確認、deployment smoke と browser E2E の workflow |
| `.github/scripts/` | Dependabot で監視できない固定版を確認し、tracking issue へ結果を反映するスクリプト |
| `scripts/` | 公開ファイルと `_headers` の静的 security invariant、本番 browser E2E を検査するスクリプト |
| `package.json`、`package-lock.json` | 本番 browser E2E に使う `playwright-core` を固定する npm 設定 |
| `.node-version` | 本番 browser E2E に使う Node.js の固定版 |
| `docs/_headers` | Cloudflare Pages が配信時に付けるセキュリティ系レスポンスヘッダ |
| `docs/index.html` | サイトの主題と、解説・参照資料・ツールへの案内を示すトップページ |
| `docs/guide/index.html` | 宇宙放射線の影響を知るための導入 |
| `docs/references/index.html` | 参照資料の選び方と用途別の資料一覧 |
| `docs/tools/index.html` | ツールの案内 |
| `docs/style.css` | 公開ページのレイアウトと配色を定義するスタイルシート |
| `docs/404.html` | 存在しないパスを HTTP 404 で返すためのページ |
| `docs/app.js` | service worker を登録するスクリプト |
| `docs/asset-manifest.json` | service worker が事前 cache する asset と manifest version を定義するファイル |
| `docs/social-preview-jpegli.jpg` | 元画像にブラッグピークの曲線を重ね、共有用に切り抜いた JPEG |
| `docs/social-preview-source.png` | 保管用の元画像（AI 生成を示す C2PA メタデータを保持） |
| `docs/social-preview-cwebp.webp`、`docs/social-preview-zopflipng.png` | 同じ曲線を重ねた画像を元の寸法で保存した WebP と PNG。どちらも可逆圧縮で、WebP 非対応ブラウザでは PNG を使う |
| `docs/sw.js` | オフライン用の cache を管理する service worker |
| `AGENTS.md` | 開発者とAIエージェント向けの作業ルール |
| `SECURITY.md` | 脆弱性の報告方法 |
| `README.md` | このファイル |

## AIエージェント用の yomiyasu スキル

このリポジトリでは、AIが生成した日本語を推敲するスキル [yomiyasu](https://github.com/nanaism/yomiyasu) を git submodule として導入しています。submodule は v3.6.0（commit `d0cb703cbca12320bbd800bd7a3ec3fd35a03288`）に固定し、`.gitmodules` で shallow clone を指定しています。

clone 直後はスキルを使う前に次を実行してください。

```sh
git submodule update --init --depth 1 vendor/yomiyasu
```

各エージェント用の symlink は次のとおりです。実体は `vendor/yomiyasu/skills/yomiyasu/` です。

| パス | 利用者 |
| --- | --- |
| `.devin/skills/yomiyasu` | Devin |
| `.claude/skills/yomiyasu` | Claude Code |
| `.agents/skills/yomiyasu` | Codex と Agent Skills 標準対応エージェント |

Devin と Claude Code では `/yomiyasu` で呼べます。Codex では upstream のプラグイン設定の影響で `yomiyasu:yomiyasu` と表示される場合があるため、`$` で呼ぶときは一覧に表示される名前を使ってください。詳細な運用ルールは `AGENTS.md` に記載しています。

yomiyasu は nanaism によって公開されている MIT License のソフトウェアです。同梱の Unicode 由来データは Unicode License V3 に従います。著作権・許諾通知は `vendor/yomiyasu/LICENSE` と `vendor/yomiyasu/UNICODE-LICENSE.txt` を参照してください。

submodule の更新は `.github/dependabot.yml` の設定により Dependabot が週次で確認し、tag リリースへの更新 Pull Request を作成します。GitHub Actions と npm の更新も週次で確認します。公開直後のリリースをすぐ採用しないように、すべてに 7 日の cooldown を設定しています。Dependabot が扱えない固定値は、週次の `固定版の更新確認` workflow が tracking issue で報告します。

## 公開環境

本番サイトは `https://radiation.moe/` です。`https://radiation-moe.pages.dev/` からも同じ内容を確認できます。`main` ブランチへmergeまたはpushすると、Cloudflare Pagesが自動的にデプロイを始めます。`www.radiation.moe` と `http://` でのアクセスは `https://radiation.moe/` へredirectされます。

Pull Requestやブランチへのpushでは、Cloudflare Pagesがプレビューを作成します。URLはコミットごとの `<hash>.radiation-moe.pages.dev` と、ブランチ名を使ったエイリアス（例: `feature-deepwiki.radiation-moe.pages.dev`）です。プレビューは認証なしで公開されており、URLを知っていれば誰でも閲覧できます。機密情報や公開を前提としない内容をリポジトリへcommitしないでください。プレビューのレスポンスには `X-Robots-Tag: noindex` が付き、検索エンジンへの登録は抑制されます。

デプロイされるとメール通知が届きます。確認するときはメールだけに頼らず、GitHubのcheck、Cloudflare Pagesのデプロイ状況、実際のHTTP応答を確かめてください。

HTML、CSS、JavaScript、画像を変更したときは、表示とリンクをブラウザで確認してください。将来ビルド工程を追加した場合は、このREADMEと`AGENTS.md`の手順もあわせて更新してください。

## セキュリティ検査

GitHub Actionsでは対象ごとに次の検査を実行します。

| workflow | 実行時期 | 内容 |
| --- | --- | --- |
| `Workflow Lint` | Pull Requestと`main`へのpush | actionlint で workflow の構文を検査し、zizmor で GitHub Actions の権限や参照の固定を監査し、静的 security invariant を確認します |
| `CodeQL` | Pull Requestと`main`へのpush、週次 | workflow と、存在する場合は JavaScript / TypeScript / Python を CodeQL で解析します |
| `Dependency Review` | Pull Request | 追加・更新される依存に既知の脆弱性がないか確認します |
| `固定版の更新確認` | 週次と手動実行 | Dependabot で監視できない actionlint、zizmor、runner label、Node.js LTS の固定状態を確認し、tracking issue へ結果を反映します |
| `Deployment Smoke` | `main`へのpush、週次、手動実行 | Cloudflare Pages のデプロイ完了を待ち、本番のヘッダ、404、Cloudflare 側機能の再発を確認し、browser E2E で service worker・offline・cache・外部通信を検査します |

`main`へのpushと週次では、OpenSSF Scorecardも実行し、結果をGitHub code scanningとOpenSSFの公開APIへ登録します。`main`へのpushでは、Deployment Smoke が Cloudflare Pages の対象 commit のデプロイ完了を待ってから本番を確認します。 runner は job の性質で使い分け、軽量な lint・invariant・smoke は `ubuntu-slim`、CodeQL / Scorecard / browser E2E と runner 廃止の監視 workflow は `ubuntu-latest` を使います。すべての外部actionはfull length SHAに固定し、workflowとjobの権限は必要最小限にします。

`docs/_headers` では、Content Security Policy、clickjackingの抑制、cross-originでの埋め込み制限、不要なブラウザ権限の無効化、MIME sniffingの抑制、referrerの送信抑止を設定しています。`Cache-Control: no-transform` は Cloudflare が HTML へスクリプトなどを自動挿入する機能への防御として付けています。ページ本体の CSP は第三者 origin の読み込みを許可せず、`connect-src 'none'` により `fetch()`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`navigator.sendBeacon()`、`<a ping>` など script interface による通信を止めます。`sw.js` にだけ cache 更新用の `connect-src 'self'` を認め、利用者データを送る用途には使いません。Cloudflare Pagesが既定で返す `Access-Control-Allow-Origin: *` は、このサイトで必要ないため外しています。`docs/404.html` により、存在しないパスは SPA fallback の HTTP 200 ではなく HTTP 404 で返ります。Cloudflare Pagesのpreviewを確認するときは、表示だけでなく、これらのレスポンスヘッダと status code も確認してください。

## 変更手順

1. `main`を最新の状態にし、作業ブランチを作成してください。
2. サイトに公開するファイルを変更するときは、`docs/`以下で作業してください。
3. コミットメッセージ、Pull Requestのタイトルと本文を日本語で書き、作業ブランチをpushしてPull Requestを作成してください。
4. Cloudflare Pagesのcheckが成功するまで待ち、checkの結果からプレビューURLを確認してください。
5. ブラウザでプレビューを開き、最新の変更が意図どおりに表示されるかを確認してください。プレビューは認証なしで開けます。
6. プレビューに問題がなく、mergeすることを明示的に指示された場合だけ`main`へmergeできます。merge後はデプロイの成功と本番サイトの応答を確認してください。

`main`への直接commitやpushはしないでください。プレビューを確認する前にmergeもしないでください。運用ルールの詳細と確認コマンドは`AGENTS.md`を参照してください。

## プレビューが確認できないとき

プレビューURLが見つからないとき、checkが失敗したとき、または古いコミットの内容が表示されたときは、原因を解決するまでmergeしないでください。

プレビューや本番サイトがログイン画面へredirectされた場合は、Cloudflare側でアクセス制御が設定された可能性があります。この場合はドキュメントの記述が実態とずれているものとして、mergeを保留してユーザーに確認してください。
