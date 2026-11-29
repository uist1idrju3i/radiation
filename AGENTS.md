# AGENTS.md

このファイルは `radiation` リポジトリで作業する開発者・AIエージェント向けの必須ルールです。リポジトリ構成やデプロイ方式を変更した場合は、同じ Pull Request でこのファイルも更新してください。

## プロジェクト概要

- このリポジトリは静的 HTML サイトであり、Cloudflare Pages プロジェクト `radiation-moe` から公開されています。
- 公開対象コンテンツは `docs/` 配下です。現在はビルドシステム、パッケージマネージャー、GitHub Actions、ローカルテスト基盤はありません。
- `vendor/yomiyasu` は日本語推敲スキル yomiyasu の shallow submodule であり、公開対象ではありません。Devin、Claude Code、Codex から使えるよう、`.devin/skills/yomiyasu`、`.claude/skills/yomiyasu`、`.agents/skills/yomiyasu` が `vendor/yomiyasu/skills/yomiyasu` への相対 symlink として配置されています。
- `main` は本番ブランチです。`main` への merge / push は自動的に本番デプロイを開始し、`https://radiation.moe/`（および本番用の `https://radiation-moe.pages.dev/`）へ反映されます。
- Cloudflare Pages は GitHub 連携で動作し、標準設定では Pull Request またはブランチへの push ごとに `<hash>.radiation-moe.pages.dev` 形式のプレビューを作成します。
- プレビューデプロイは Cloudflare Access で保護されています。未認証アクセスが Cloudflare Access のログイン画面へ 302 redirect されるのは正常です。

## 絶対に守ること

1. `main` へ直接 commit / push しない。どんなに小さな変更でも、必ず作業ブランチと Pull Request を使う。
2. プレビュー確認なしで `main` へ merge しない。Cloudflare Pages の build 成功だけを根拠に merge してはいけない。
3. Cloudflare Access を迂回・無効化しない。認証情報や Cookie を探したり、Access を回避する方法を使ったりしない。認証済みブラウザで確認できない場合は、必ずユーザーに確認を依頼する。
4. Cloudflare 側の設定を無断で変更しない。Pages、DNS、Access、通知などのダッシュボード設定はリポジトリ外の本番設定なので、明示的なユーザー承認なしに変更しない。
5. 秘密情報を commit しない。API token、service token、Cookie、メール認証コードなどをファイルやログへ残さない。
6. ユーザーの未コミット変更を巻き込まない。作業前に `git status` を確認し、無関係な変更は上書きせず、コミットにも含めない。
7. ユーザーの明確な指示なく `main` への merge を実行しない。プレビュー確認と CI の成功後でも、`gh pr merge`、GitHub UI、手動 merge、fast-forward merge の方法を問わず、merge の明示指示があるまでは Pull Request で停止する。PR 作成だけを指示された場合は、必ず PR 作成までで停止する。

## yomiyasu スキルの運用

### 配置と初期化

- upstream は `https://github.com/nanaism/yomiyasu`、submodule は `vendor/yomiyasu`、固定バージョンは v3.4.1（commit `3979c750b5e1fe9892bd47bb354f0fb51d534ff2`）です。`.gitmodules` に `shallow = true` を記録しています。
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
- 日本語の記事、ドキュメント、PR の説明文、コミットメッセージなどを書いたり直したりするときは、yomiyasu スキルで推敲してください。コードや設定の意味、事実、数値、条件、手順、責任分界を変えてはいけません。コードを直したあとの作業報告には使わなくてかまいません。
- yomiyasu の出力は文体の提案として扱い、意味が変わる恐れの候補や「書き手に確かめたい点」がある場合は確認してから採用します。運用ルール、手順、公開手順の正確さを文体上の理由だけで変えないでください。

### 更新と状態ファイル

- `vendor/yomiyasu` 内のファイルを直接編集しないでください。プロジェクト固有の語の扱いが必要な場合は、upstream が用意する `.yomiyasu-words/` を検討します。
- yomiyasu は MIT License、同梱の Unicode 由来データは Unicode License V3 で提供されています。submodule 内の `LICENSE` と `UNICODE-LICENSE.txt` を削除したり、license 文面を書き換えたりしないでください。
- yomiyasu を更新するときは upstream の CHANGELOG とリリースノートを確認し、tag 単位で submodule のコミットを更新して、superproject 側に gitlink の変更をコミットします。最新ブランチへ自動追従させないでください。更新例は次のとおりです（`vX.Y.Z` は確認した tag に置き換えます）。

  ```sh
  git -C vendor/yomiyasu fetch --depth 1 origin refs/tags/vX.Y.Z:refs/tags/vX.Y.Z
  git -C vendor/yomiyasu checkout --detach vX.Y.Z
  git -C vendor/yomiyasu rev-parse HEAD
  git add vendor/yomiyasu
  ```

- yomiyasu の検査状態 `.yomiyasu/` には原稿の写しと検査記録が残ります。機密情報を含む文章を推敲した場合もあるため、コミットしたり公開したりしないでください。
- `.github/dependabot.yml` の `gitsubmodule` 設定で、Dependabot が `vendor/yomiyasu` の更新を週次で確認し、semver tag のリリースへ更新する Pull Request を作成します。Dependabot の PR が来た場合も、上記のとおり upstream の CHANGELOG とリリースノートを確認し、tag 単位の更新であることを確かめてから merge を判断してください。

## 標準ワークフロー

### 1. 安全なブランチを作る

最新の `main` から、用途が分かるブランチを作成します。

```sh
git status --short --branch
git switch main
git pull --ff-only
git switch -c docs/example-change
```

ブランチ名の例: `docs/update-agents`、`feat/add-page`、`fix/broken-link`。

### 2. 変更する

- サイトに公開するファイルは `docs/` 配下に配置します。
- Cloudflare Pages の `_headers` または `_redirects` を使う場合も `docs/` 配下に置きます。
- 画像、CSS、JavaScript、音声などのパスは大文字小文字を含めて実ファイルと一致させます。
- 外部コードや素材を利用する場合は、ライセンスと帰属表示の要件を確認し、必要な attribution を追加します。
- ソースコードコメント、GitHub Issue、Pull Request は日本語で書きます。ユーザーとの会話も日本語で構いません。

### 3. ローカル検証する

yomiyasu の配置を変更した場合は、submodule のコミット、symlink の解決、スキルの `SKILL.md` が読めることを確認します。

```sh
git submodule status
for p in .devin/skills/yomiyasu .claude/skills/yomiyasu .agents/skills/yomiyasu; do
  test -f "$p/SKILL.md" && echo "ok $p"
done
python3 .devin/skills/yomiyasu/scripts/yomiyasu_lint.py --version
```

現在はビルド工程がないため、公開コンテンツを変更した場合は最低限ローカルの静的サーバーで確認します。

```sh
python3 -m http.server 4173 --directory docs
curl -fsSI http://127.0.0.1:4173/
```

HTML、CSS、JavaScript、画像、リンクを変更した場合はブラウザでも見た目を確認します。将来 `package.json` やビルドスクリプトが追加された場合は、そちらの検証コマンドを優先し、このファイルを更新します。

### 4. Pull Request を作る

コミットメッセージ、PR タイトル、PR 本文は日本語で書きます。PR には少なくとも次を記載します。

- 変更内容と理由
- 実施したローカル検証
- Cloudflare Pages プレビューの確認結果（確認後に更新する）
- 本番公開への影響有無

```sh
git push -u origin HEAD
gh pr create --title "<日本語のタイトル>" --body "<日本語の本文>"
```

Pull Request はこのリポジトリ内のブランチから作成します。Cloudflare Pages の PR プレビューは、fork からの PR では作成されない場合があります。

### 5. Cloudflare Pages プレビューを待つ

GitHub の `Cloudflare Pages` check が成功するまで待ちます。

```sh
gh pr checks --watch
```

最新コミットに対応するプレビュー URL は、次のコマンドで抽出できます。

```sh
gh api repos/uist1idrju3i/radiation/commits/$(git rev-parse HEAD)/check-runs \
  --jq '.check_runs[]? | select(.app.slug=="cloudflare-workers-and-pages") | .output.summary // empty' \
  | grep -Eo 'https://[A-Za-z0-9.-]+\.radiation-moe\.pages\.dev' \
  | head -n 1
```

プレビュー URL が見つからない、check が失敗する、または古いコミットを指している場合は、原因を解決するまで merge しません。

### 6. プレビューを確認してから merge する

Cloudflare Access で認証したブラウザでプレビューを開き、少なくとも次を確認します。

- 認証後に HTTP 200 で表示される
- プレビューが PR の最新コミットに対応している
- 変更したコンテンツが意図どおり表示される
- リンク、画像、CSS、JavaScript が正しく読み込まれる
- 日本語の文字化け、レイアウト崩れ、ブラウザ console error がない
- 本番ドメインではなく、必ずプレビュードメインで確認している

追加 commit を push した場合は、新しいデプロイを待ってプレビュー確認をやり直します。Cloudflare Access で認証できない場合は「確認できた」とみなさず、ユーザーに認証済みのブラウザでの確認を依頼するか、スクリーンショットなどの証跡を求めます。

### 7. 本番デプロイを確認する

プレビューに問題がなく、かつユーザーから merge まで行うよう明確に指示されている場合だけ `main` へ merge します。merge の指示がなければ、プレビュー確認が済んでいても merge せずに Pull Request の URL と確認結果を報告して停止します。merge 後は Cloudflare Pages のデプロイ成功を確認し、本番でも応答を確認します。

```sh
curl -fsSI https://radiation.moe/
curl -fsS https://radiation.moe/ | head
```

プレビュー・本番デプロイの開始・成功・失敗を知らせるメール通知は有用な補助情報ですが、メールだけを根拠にせず、GitHub check / Cloudflare Pages dashboard / 実際の HTTP 応答を一次情報として確認します。失敗通知を受け取った場合は Cloudflare Pages のログを確認し、原因が分かるまで再デプロイや設定変更を行いません。

## トラブルシューティング

- 未認証でプレビューへアクセスしたときに 302 redirect されるのは、Cloudflare Access による正常な保護です。サイトの不具合とは判断しないでください。
- プレビュー URL が出ない場合は、PR が同じリポジトリ内ブランチから作られているか、Cloudflare Pages check の状態、Pages の branch build control を確認してください。
- merge 後も本番が変わらない場合は、対象コミットの本番デプロイが成功したかを確認してください。成功していなければ Cloudflare のログを調べ、キャッシュと決めつけてむやみに再デプロイを繰り返さないでください。
- ファイルが 404 になる場合は、`docs/` 配下にあるか、パスの大文字小文字が一致しているか、`docs/` 直下に `index.html` があるかを確認してください。
- ビルド設定が必要になった場合は、Cloudflare dashboard 側の build command / output directory とリポジトリ内の設定を両方確認し、変更にはユーザーの承認を得てください。
