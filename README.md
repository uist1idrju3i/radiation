# radiation.moe

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/uist1idrju3i/radiation)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/uist1idrju3i/radiation/badge)](https://securityscorecards.dev/viewer/?uri=github.com/uist1idrju3i/radiation)

宇宙空間の放射線が半導体に与える影響を扱う技術サイトです。[技術解説の目次](https://radiation.moe/guide/)から、設計・試験の導入、試験報告などを読むための用語と単位、規格や報告を用途別に探せる参考資料へ進めます。ツールの公開状況は [ツールページ](https://radiation.moe/tools/) をご覧ください。

全ページの上部メニューとトップページの本文には、「技術解説」「ツール」「[DeepWiki](https://deepwiki.com/uist1idrju3i/radiation)」が並びます。トップへ戻るには、上部のサイト名を選んでください。

## 公開環境

本番は [radiation.moe](https://radiation.moe/) です。`main` の更新で Cloudflare Pages が自動でデプロイします。
[本番用の Pages ドメイン](https://radiation-moe.pages.dev/)でも同じ内容を確認できます。

Pull Request やブランチへの push で作成されるプレビューは、URL を知っていれば誰でも閲覧できます。
検索エンジンへの登録を抑える `X-Robots-Tag: noindex` はアクセス制限ではありません。秘密情報や公開を前提としない内容はコミットしないでください。

## リポジトリ構成

| パス | 内容 |
| --- | --- |
| [`docs/`](docs/) | 配信する HTML、画像、CSS、JavaScript。サイトのビルド工程はありません。 |
| [`scripts/`](scripts/) | 静的セキュリティ検査とブラウザ E2E。npm はブラウザ E2E にだけ使います。 |
| [`.github/`](.github/) | CI、依存更新、運用設定。サイトには配信しません。 |

## 開発に参加する方へ

`main` へ直接コミットや push をせず、作業ブランチから Pull Request を作成してください。
執筆・yomiyasu の初期化と推敲・検証・公開の手順は [AGENTS.md](AGENTS.md) を参照してください。

- [静的セキュリティ検査](scripts/check-security.py)は公開ファイルを検査します。[CI](.github/workflows/) では設定や依存、本番の応答とブラウザでの動作も確認します。
- 配信ヘッダは [`docs/_headers`](docs/_headers) に定義しています。
- 脆弱性の報告方法は [SECURITY.md](SECURITY.md) を参照してください。

## ライセンス

リポジトリ本体は [BSD 3-Clause License](LICENSE) です。
