# radiation

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/uist1idrju3i/radiation)

`radiation` は Cloudflare Pages で公開している静的サイトです。現在はビルド工程がなく、`docs/` 以下のファイルをそのまま配信しています。トップページは `docs/index.html` です。

## リポジトリ構成

| パス | 内容 |
| --- | --- |
| `docs/` | 公開対象のファイルを置くディレクトリ |
| `vendor/yomiyasu/` | 日本語推敲スキル yomiyasu の shallow submodule（公開対象ではない） |
| `.agents/skills/`、`.claude/skills/`、`.devin/skills/` | yomiyasu スキル本体への symlink を置くディレクトリ |
| `.github/dependabot.yml` | Dependabot が yomiyasu submodule の更新を週次で確認する設定 |
| `AGENTS.md` | 開発者とAIエージェント向けの作業ルール |
| `SECURITY.md` | 脆弱性の報告方法 |
| `README.md` | このファイル |

## AIエージェント用の yomiyasu スキル

このリポジトリでは、AIが生成した日本語を推敲するスキル [yomiyasu](https://github.com/nanaism/yomiyasu) を git submodule として導入しています。submodule は v3.4.1（commit `3979c750b5e1fe9892bd47bb354f0fb51d534ff2`）に固定し、`.gitmodules` で shallow clone を指定しています。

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

submodule の更新は `.github/dependabot.yml` の設定により Dependabot が週次で確認し、tag リリースへの更新 Pull Request を作成します。

## 公開環境

本番サイトは `https://radiation.moe/` です。`https://radiation-moe.pages.dev/` からも同じ内容を確認できます。`main` ブランチへmergeまたはpushすると、Cloudflare Pagesが自動的にデプロイを始めます。`www.radiation.moe` と `http://` でのアクセスは `https://radiation.moe/` へredirectされます。

Pull Requestやブランチへのpushでは、Cloudflare Pagesがプレビューを作成します。URLはコミットごとの `<hash>.radiation-moe.pages.dev` と、ブランチ名を使ったエイリアス（例: `feature-deepwiki.radiation-moe.pages.dev`）です。プレビューは認証なしで公開されており、URLを知っていれば誰でも閲覧できます。機密情報や公開を前提としない内容をリポジトリへcommitしないでください。プレビューのレスポンスには `X-Robots-Tag: noindex` が付き、検索エンジンへの登録は抑制されます。

デプロイされるとメール通知が届きます。確認するときはメールだけに頼らず、GitHubのcheck、Cloudflare Pagesのデプロイ状況、実際のHTTP応答を確かめてください。

HTML、CSS、JavaScript、画像を変更したときは、表示とリンクをブラウザで確認してください。将来ビルド工程を追加した場合は、このREADMEと`AGENTS.md`の手順もあわせて更新してください。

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
