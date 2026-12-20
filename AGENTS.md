# AGENTS.md

このファイルは `radiation` リポジトリで作業する開発者・AIエージェント向けの必須ルールです。リポジトリ構成やデプロイ方式を変更した場合は、同じ Pull Request でこのファイルも更新してください。

## プロジェクト概要

- 宇宙空間の放射線が半導体に与える影響を扱う技術サイトです。解説ページとツールを公開します。ツールは未公開です（Coming soon）。
- このリポジトリは静的 HTML サイトであり、Cloudflare Pages プロジェクト `radiation-moe` から公開されています。オフラインでも動作する自己完結型サイトを目指し、第三者 origin からの読み込みとアプリからの能動的なデータ送信を行わない方針です。
- 公開対象コンテンツは `docs/` 配下です。公開コンテンツにビルドシステムはありません。npm は本番 browser E2E 専用で、公開サイトの配信物には使いません。`scripts/check-security.py` が公開ファイルの静的 security invariant を検査し、`scripts/e2e-production.mjs` が本番 browser E2E を実行します。GitHub Actions では workflow の静的検査、CodeQL、dependency review、OpenSSF Scorecard、Dependabot で監視できない固定版の更新確認、本番 deployment smoke と browser E2E を実行します。
- `docs/index.html` は可逆圧縮の `docs/social-preview-cwebp.webp`（非対応のブラウザでは `docs/social-preview-zopflipng.png`）と GitHub・DeepWiki へのリンクを表示します。リンク先のリソースはページ内に読み込みません。表示用の画像2種と `docs/style.css` は precache に含めます。表示用の画像と共有用の `docs/social-preview-jpegli.jpg` は、元画像に計算したブラッグピークの曲線を重ねたものから作ります。共有用の JPEG と保管用の `docs/social-preview-source.png` はページに表示せず、precache にも含めません。AI 生成を示す C2PA メタデータは元画像だけに残します。メタデータ内の URL は読み込まれないため、`scripts/check-security.py` は SHA-256 が一致する場合に限り、元画像を外部 origin の検査から除外します。
- `.devin/wiki.json` は DeepWiki で生成するページとノートを指定し、Wiki を日本語で書く方針を伝える設定です。説明対象や注意点を変える場合は、このファイルも同じ Pull Request で更新してください。
- `vendor/yomiyasu` は日本語推敲スキル yomiyasu の shallow submodule であり、公開対象ではありません。Devin、Claude Code、Codex から使えるよう、`.devin/skills/yomiyasu`、`.claude/skills/yomiyasu`、`.agents/skills/yomiyasu` が `vendor/yomiyasu/skills/yomiyasu` への相対 symlink として配置されています。
- `main` は本番ブランチです。`main` への merge / push は自動的に本番デプロイを開始し、`https://radiation.moe/`（および本番用の `https://radiation-moe.pages.dev/`）へ反映されます。`www.radiation.moe` と `http://radiation.moe` へのアクセスは `https://radiation.moe/` へ redirect されます。
- Cloudflare Pages は GitHub 連携で動作し、Pull Request またはブランチへの push ごとに `<hash>.radiation-moe.pages.dev` 形式のプレビューを作成します。ブランチへの push では、ブランチ名を使った `<branch>.radiation-moe.pages.dev` 形式のエイリアス（例: `feature-deepwiki.radiation-moe.pages.dev`）でも同じデプロイを開けます。
- プレビューを含むすべてのデプロイは認証なしで公開されており、Cloudflare Access は設定されていません。URL を知っていれば誰でも閲覧できます。プレビューのレスポンスには `X-Robots-Tag: noindex` が付き、検索エンジンへの登録は抑制されます。
- `docs/_headers` は Cloudflare Pages が配信時に付けるセキュリティ系レスポンスヘッダと、HTML の書き換えを抑止する `Cache-Control: no-transform` を定義します。`_redirects` と Wrangler の設定ファイルはありません。`radiation.moe` に付く HSTS はリポジトリ外の Cloudflare 側の設定によるものです。`docs/_headers` にないヘッダや HSTS を変更するときは、Cloudflare 側の設定と重複しないかを必ず確認します。
- `docs/404.html` があるため、存在しないパスへのアクセスは SPA fallback ではなく HTTP 404 で返ります。radiation は SPA ではないので、リンク切れや存在しない asset を status code で検出できます。
- `docs/app.js` は `docs/sw.js` を service worker として登録します。service worker は `docs/asset-manifest.json` の versioned precache を使い、同一 origin の GET を network-first で扱い、オフラインでは cache へ退避します。cache 更新以外の目的で通信へ使わないでください。precache 対象を変えるときは `docs/asset-manifest.json` の `version` と `docs/sw.js` の `assetManifestVersion` を同じ正の整数へそろえて増やします。

## 言語と公開コンテンツ

- このリポジトリでは原則として日本語を使います。自分たちが書くソースコードのコメント、Issue、Pull Request も日本語で書きます。引用するソースコードやコメントなどは原文の言語を保ち、翻訳しません。必要な説明は引用の外に日本語で添えます。ユーザーとの会話も日本語で構いません。
- 解説は一つの問いに答えられるまとまりごとにページを分け、前提や関連するページはリンクでつなぎます。環境、半導体で起こる現象、試験結果の読み方、設計・運用上の対策は分け方の例です。
- 原理・原則から説明し、現象がデバイスやシステムにどう影響するかを示します。研究で得られた知見を部品選定、試験、設計・運用にどう使うかを、判断の条件や対策の限界とあわせて説明します。

### 科学的な根拠と数値

- 技術的な主張には信頼できる出典を付けます。規格・機関の技術文書は発行元の原典を、測定結果は原著論文や試験報告を確認します。用語の定義と訳語は該当する JERG や JIS（[JIS Z 4001 原子力用語](https://webdesk.jsa.or.jp/books/W11M0090/index/?bunsyo_id=JIS+Z+4001%3A1999)、[JIS Z 8000-10 量及び単位](https://webdesk.jsa.or.jp/books/W11M0090/index/?bunsyo_id=JIS+Z+8000-10%3A2022) など）で確認し、サイト内で統一します。各ページの初出で英語の正式名を示し、略語があれば併記します。
- 憶測や推測は書きません。原理が未解明でも、信頼できる測定や技術資料で確かめられた事実・経験則は扱ってかまいません。「実測」「経験則」など根拠の種類を示し、確かめられた条件と適用範囲、分かっていないことを区別します。規格の要求、実測値、モデルによる計算値を混同しません。
- 出典は主張や数値の近くに示します。読者が原典の該当箇所を探せるよう、資料名、発行元または著者、文書番号や DOI、版・発行年、節・図表番号などを記載します。Web 資料とデータセットの書誌情報には確認日も含めます。
- JAXA の [JERG-2-141 宇宙環境標準](https://sma.jaxa.jp/TechDoc/Docs/JAXA-JERG-2-141_N1.pdf) と [JERG-2-143A 耐宇宙環境設計標準（耐放射線設計標準）](https://sma.jaxa.jp/TechDoc/Docs/JAXA-JERG-2-143A.pdf) などを参照します。発行元の一覧で最新版を確認したうえで、設計や試験に実際に適用した版と区別します。別の軌道・部品・試験条件や地上の基準をそのまま宇宙機に当てはめません。
- 数値を公開する前に、原典の値、単位、対象物質、適用条件、不確かさや有効桁を照合します。換算や計算をした場合は出典と式、入力、単位を示し、値を代入し直して計算結果と丸めを検算します。
- 公開 HTML の外部出典リンクは、利用者が選んだときだけ遷移する `<a href="https://example.org/">` に限ります。別タブで開く必要がある場合は、`href` に続けて `target="_blank" rel="noopener noreferrer"` を指定します。`ping`、HTTP リンク、外部リソースの読み込みは認めません。CSP は緩めません。

#### 引用と公開資料

- 規格や論文の図表は転載せず、図は自作します。数値には出典を示し、発行元の著作権表示と利用条件を確認します。公表済みの著作物を引用するときは、[著作権法](https://laws.e-gov.go.jp/law/345AC0000000048/) 第32条に従い、公正な慣行に合う、目的上正当な範囲に限ります。本文が主、引用が従になるよう引用箇所を区別し、第48条に従って出所を示します。
- 発行元が一般向けに公開した出典だけを使います。非公開の設計データ、NDA・機密保持などで共有が制限された資料、輸出管理上の制限表示がある資料は扱わず、コミットしません。公開の経緯や制限が不明な資料も使いません。[経済産業省の安全保障貿易管理](https://www.meti.go.jp/policy/anpo/qanda25.html)、[EAR 15 CFR §734.7](https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C/part-734/section-734.7)、[ITAR 22 CFR §120.34](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-120/subpart-C/section-120.34) を参照し、公開されているという理由だけで個別資料の該非や許可の要否を判断しません。

#### 単位と対象材料

- 吸収線量は [BIPM の SI 文書](https://www.bipm.org/en/publications/si-brochure)に従って Gy を基本とし、シリコンなら Gy(Si) のように対象材料を示します。出典が rad(Si) や krad(Si) を使うときは原単位を残し、[NIST の換算表](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9)に従い、同じ材料で 1 Gy = 100 rad、1 krad = 10 Gy として換算します。単位の換算を別材料への換算とみなしません。
- 質量で規格化した LET を MeV·cm²/mg で示すときは対象材料を、フルエンスを cm⁻² で示すときは粒子種と積算条件を明記します。SEE の断面積は cm²/device、cm²/bit など、何当たりの値かを区別します。換算した値には換算元と換算後の単位を示します。

#### 参照先の選び方

- 要求・試験法・用語は、適用する規格の発行元が公開する原典を優先します。原理や数値は、公的機関のデータ、原著の査読論文、条件が明記された一次試験報告から、主張と条件が合う資料を選びます。資料の版やモデルのバージョンを記録し、正誤表や公開後の訂正も確認します。概要しか読めない規格から、条項やしきい値を断定しません。
- メーカーのデータシートや試験報告は、該当する部品の仕様や実測値の根拠に使えます。型番、品種・ロット、試験条件などを確認し、別の製品に一般化しません。査読論文でも条件の違いは明記します。講習資料は理解の補助に使い、Wikipedia、出典をたどれないブログ、生成 AI の出力は技術的な主張の出典にしません。
- 環境モデルの計算値にはモデル名とバージョンを添えます。軌道、期間、粒子種、エネルギー範囲、遮蔽、統計条件のうち、結果に関わる入力も記載します。モデルの出力、実測値、規格で要求される値は別々に示します。
- 学会の Data Workshop、公開リポジトリ、SNS は、資料を探したり更新に気づいたりするために使います。技術的な主張の根拠は、発行元の文書、該当する版のデータセット、論文や試験原報から引用します。公開データを使うときは登録日と観測日・試験日を区別し、利用条件も確認します。
- シミュレーションでは、入射粒子の環境、地磁気遮蔽、材料内の輸送、部品の応答を分けます。入力と出力の単位・粒子種・エネルギー範囲をそろえ、条件の合う実測やベンチマークで照合します。モデルやデータの入手条件とライセンスを確認し、再配布が認められていないものは同梱しません。

| 用途 | 参照先の例 |
| --- | --- |
| 設計要求・耐放射線保証 | JERG のほか、[JAXA 共通技術文書の JMR-012](https://sma.jaxa.jp/techdoc.html)、[ECSS の現行規格一覧](https://ecss.nl/standards/active-standards/)（E-ST-10-04: 宇宙環境、E-ST-10-12: 放射線影響の計算と設計マージン、Q-ST-60-15: 耐放射線保証、Q-ST-60: EEE 部品、Q-ST-60-13: 民生 EEE 部品の選定・管理・調達）。[ISO 21980](https://www.iso.org/standard/71848.html) は低軌道衛星向けの市販部品（COTS）の放射線評価を扱います。適用する軌道、部品群、規格の版を確認します。 |
| 放射線試験法 | [ESCC 発行一覧](https://escies.org/specification/listpubspecs?family=1&pubcode=1)（22900: 定常照射トータルドーズ、25100: SEE、22500: 変位損傷）、JEDEC の [JESD57A](https://www.jedec.org/standards-documents/docs/jesd-57)（重イオン SEE）と [JESD234](https://www.jedec.org/standards-documents/docs/jesd234)（陽子 SEE）、[DLA の MIL-STD-883](https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=283310)（Method 1019: トータルドーズ）。中性子による変位損傷には [ASTM E722](https://store.astm.org/e0722-19r26.html) と [ASTM E1854](https://store.astm.org/e1854-26.html) も参照し、等価フルエンスを示すときは材料、換算に使った損傷関数、規格の版を記載します。[JESD89B](https://www.jedec.org/standards-documents/docs/jesd-89a) は地上のソフトエラー率を扱います。 |
| 宇宙放射線環境・モデル | [JAXA SEES](https://sees.tksc.jaxa.jp/fw_e/dfw/SEES/English/WhatsSEES/whats_sees_e.shtml)、[ESA SPENVIS](https://www.spenvis.eu/models.php)、[AFRL IRENE（AE9/AP9/SPM）](https://www.vdl.afrl.af.mil/programs/ae9ap9/)、[Vanderbilt University の CREME96 / CREME-MC](https://creme.isde.vanderbilt.edu/)。モデルを使うときは対象粒子・用途・適用範囲を確認します。 |
| 宇宙放射線の観測データ | [NOAA NCEI GOES-R SEISS](https://www.ncei.noaa.gov/products/goes-r-space-environment-in-situ)、[NICT ひまわり SEDA](https://himawari-seda.nict.go.jp/en/)、[NASA SPDF CDAWeb](https://cdaweb.gsfc.nasa.gov/cdaweb/misc/master_notes.html)、[ESA 環境データの目録](https://swe.ssa.esa.int/scd_arv)。速報と校正済みデータを区別し、衛星、観測装置、観測期間、データの版、校正上の注意を記録します。ひまわり SEDA は発行元が校正上の制約を示しているため、定量評価に使う前に精度を確認します。 |
| 太陽粒子・銀河宇宙線・地磁気遮蔽 | [ESA Network of Models](https://nom.esa.int/) の [SAPPHIRE](https://nom.esa.int/models/sapphire-total-fluence)（太陽高エネルギー粒子）、[NASA BON2020](https://software.nasa.gov/software/MSC-26835-1)（銀河宇宙線）、[IAGA IGRF-14](https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt)（内部磁場）、[SPENVIS の地磁気カットオフ解説](https://www.spenvis.oma.be/help/models/cutoff.html)。ピークフラックスと積算フルエンスを区別し、内部磁場のモデルだけで粒子の透過を決めません。 |
| モデルとの照合に使う観測データ | [NOAA POES/MetOp SEM](https://www.ncei.noaa.gov/products/poes-metop-space-environment-monitor)、[NASA SPDF の Van Allen Probes データ](https://helio.data.nasa.gov/dataset/RBSP_A_ECT_REPT_L3_Sectors_Release03_PT4_2S)、[JAXA DARTS の SEDA-AP SDOM データ](https://darts.isas.jaxa.jp/en/datasets/darts:sedaap-sdom-data/)、[宇宙線データベース CRDB](https://lpsc.in2p3.fr/crdb/)。観測機器、粒子種、観測期間、エネルギーまたは磁気剛性の範囲を照合し、データセットと原著を引用します。 |
| 粒子輸送・遮蔽計算 | [Geant4](https://geant4.web.cern.ch/download/all.html)、[ESA GRAS](https://essr.esa.int/project/gras-geant4-radiation-analysis-for-space)・[MULASSIS](https://escies.org/webdocument/showArticle?groupid=6&id=743)、[JAEA PHITS](https://phits.jaea.go.jp/)、[SHIELDOSE-2](https://nom.esa.int/models/sd2)。簡易形状と詳細形状の計算を区別し、コードのバージョン、物理モデル、材料と形状、評価位置、統計条件を記録します。 |
| SEE 発生率・変位損傷 | SEE 発生率には [CREME96 / CREME-MC](https://creme.isde.vanderbilt.edu/) や [SPENVIS の SEU 計算法](https://spenvis.oma.be/help/models/longupset.html)を参照し、部品の断面積を測った条件と近似の適用範囲を確認します。変位損傷には [SR-NIEL](https://www.sr-niel.org/) も参照します。損傷関数、対象材料、しきいエネルギーを記録し、計算した変位損傷線量を部品の劣化の実測値と区別します。 |
| 物理量・単位・用語 | [NIST ESTAR/PSTAR/ASTAR](https://physics.nist.gov/PhysRefData/Star/Text/intro.html)（電子・陽子・ヘリウムイオンの阻止能・飛程）、[BIPM SI 文書](https://www.bipm.org/en/si-brochure-9)（単位）、[IEC Electropedia 395](https://electropedia.org/iev/iev.nsf/index?openform=&part=395)（原子力計測の用語）。半導体試験に固有の用語は該当する試験規格で確認します。 |
| 試験データ・技術文献 | [NASA GSFC Radiation Database](https://www.nasa.gov/goddard/etd/resources/goddard-radiation-database/)、[NASA NEPP](https://nepp.nasa.gov/)、[NASA NTRS](https://ntrs.nasa.gov/)、[ESA Radiation Reports](https://esarad.esa.int/)、[JPL Radiation Effects Database](https://www.jpl.nasa.gov/go/space-radiation/radiation-database/)、[Zenodo の RADNEXT 公開成果](https://zenodo.org/communities/radnext/records)、[IEEE Transactions on Nuclear Science](https://ieeexplore.ieee.org/xpl/RecentIssue.jsp?punumber=23)、[NSREC](https://www.nsrec.com/)、[RADECS](https://radecs.eu/conferences)、[SEE/SoCS（旧 SEE/MAPLD）](https://www.seesocs.org/)。個々の主張には一覧ページではなく、確認した論文や試験報告を引用します。 |
| 照射試験の会議録 | NSREC に併設される [IEEE Radiation Effects Data Workshop（REDW）会議録](https://ieeexplore.ieee.org/xpl/conhome/1000609/all-proceedings/popular) と [RADECS Data Workshop](https://radecs.eu/conferences) では、年別の原報から部品の型番、ロット、試験条件を確認します。全文の入手条件は文献ごとに確認します。 |
| 阻止能の実測資料 | [IAEA Stopping Power Database](https://nds.iaea.org/stopping) から、イオン、標的材料、エネルギーが合う測定原報を探します。 |
| 照射施設 | [理研 RIBF](https://ribf.riken.jp/sisetu-kyoyo/HIbeam/)、[東北大 RARiS](https://www.raris.tohoku.ac.jp/facility/aobayama/semiconductor/)、[QST TIARA](https://www.qst.go.jp/site/taka-riyoukanri/2163.html)、[大阪大 RCNP](https://www.rcnp.osaka-u.ac.jp/Divisions/np1-a/RCF/RCNPCF-WNj.html)、[RADNEXT の施設利用案内](https://radnext.web.cern.ch/transnational-access/)。利用できるビームや試験条件は各施設の運営元に確認します。施設案内は部品固有の試験結果の根拠にしません。 |

### 図解

- 図は draw.io で作成します。以下の条件を満たせば、編集データを含む `.drawio.svg` をそのまま `docs/` に置けます。ページでは同一 origin の画像を `<img>` で読み込み、図の要点を代替テキストや本文でも伝えます。描画用 JavaScript やビルド工程を公開サイトに追加せず、素材のライセンスと帰属表示の要件を確認します。
- ラベルは draw.io で SVG のテキストに変換し、`foreignObject` や `Text is not SVG` の代替表示に頼りません。外部フォント・外部画像・スクリプト・イベントハンドラ・外部参照は入れません。埋め込みの編集データも公開されるため、表示されないページや素材も含めて公開してよい内容か確認します。
- 公開前に `python3 scripts/check-security.py` を実行します。プレビューをブラウザで開き、ラベルや画像が正しく表示され、外部リソースを読み込まないことを確認します。現行の検査は SVG の名前空間 URI も外部 origin として検出するため、書き出しただけでは検査を通らない場合があります。失敗したファイルは公開せず、対応が必要な場合も CSP は緩めません。検査を変更するときは、読み込みを伴わないと確認した構文に例外を限ります。
- オフラインで初回から読めるようにするページと図は、組にして precache に含めます。precache の既存の版更新手順に従い、プレビューで外部読み込みがなく、オフラインでも説明と図を読めることを確認します。

## ツールの公開条件

- 未公開のツール（Coming soon）は、使用するモデルとデータの名称・バージョン、適用範囲、不確かさを表示します。公開前に既知の参照値との照合試験を行い、出典、入力、期待値、許容差を記録します。利用者が出力を設計の根拠にする前に、適用条件と数値を原典で確認するよう案内します。
- 利用者の入力はブラウザ内で処理し、送信しません。

## GitHub Actions の実行時間

- workflow を作成・更新するときは、依存しない検査を別ジョブで並列に実行し、依存関係や配布ツールの再取得を減らせる箇所ではキャッシュを使います。導入・変更前後の実行時間を比較し、効果がなければ理由を記録します。`Workflow Lint` の独立ジョブと本番 browser E2E の npm キャッシュを手本にします。
- `needs` には実行に必要な前提ジョブだけを指定します。本番 browser E2E は対象デプロイを待って検証する smoke job が成功してから実行します。キャッシュを使ってもバージョンの固定、署名検証、必須チェックを省略しません。
- キャッシュキーはロックファイルやツールのバージョンを基準にし、必要に応じて OS やアーキテクチャも含めます。キャッシュがなくても同じ検査を実行できるようにします。秘密情報は保存せず、信頼できないジョブの出力に権限の高いジョブが依存しないようにします。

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
- yomiyasu を更新するときは upstream の CHANGELOG とリリースノートを確認し、tag 単位で submodule のコミットを更新して、superproject 側に gitlink の変更をコミットします。最新ブランチへ自動追従させないでください。更新例は次のとおりです（`vX.Y.Z` は確認した tag に置き換えます）。

  ```sh
  git -C vendor/yomiyasu fetch --depth 1 origin refs/tags/vX.Y.Z:refs/tags/vX.Y.Z
  git -C vendor/yomiyasu checkout --detach vX.Y.Z
  git -C vendor/yomiyasu rev-parse HEAD
  git add vendor/yomiyasu
  ```

- yomiyasu の検査状態 `.yomiyasu/` には原稿の写しと検査記録が残ります。機密情報を含む文章を推敲した場合もあるため、コミットしたり公開したりしないでください。
- `.github/dependabot.yml` の `gitsubmodule` 設定で、Dependabot が `vendor/yomiyasu` の更新を週次で確認し、semver tag のリリースへ更新する Pull Request を作成します。`github-actions` 設定でも action の更新を週次で確認します。どちらにも 7 日の cooldown を設定し、公開直後のリリースをすぐ採用しないようにしています。Dependabot の PR が来た場合も、upstream の CHANGELOG とリリースノートを確認し、tag または SHA 固定の更新であることを確かめてから merge を判断してください。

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

HTML、CSS、JavaScript、画像、リンクを変更した場合はブラウザでも見た目を確認します。workflow または Dependabot 設定を変更した場合は、actionlint と zizmor で検査します。固定版 checker を変更した場合は Python の構文検査と checker の試行も行います。browser E2E、npm 依存、`.node-version` を変更した場合は npm install と本番 E2E も実行します。公開ファイル、`_headers`、service worker、asset manifest を変更した場合は静的 security invariant も実行します。

```sh
actionlint
uvx zizmor@1.33.1 --persona auditor .
python3 scripts/check-security.py
node --check docs/app.js
node --check docs/sw.js
python3 -m py_compile .github/scripts/check-pins.py .github/scripts/tracking-issue.py
python3 .github/scripts/check-pins.py consistency
python3 .github/scripts/check-pins.py upstream --report /tmp/radiation-pins.md
npm ci --ignore-scripts
npm audit signatures
npm run test:e2e
```

`.devin/wiki.json` を変更した場合は JSON 構文を確認します。

```sh
python3 -m json.tool .devin/wiki.json >/dev/null
```

`docs/_headers` を変更した場合はローカルの静的サーバーでは Cloudflare Pages のヘッダが再現されないため、PR のプレビューで実際の応答ヘッダを確認します。`package.json` は本番 browser E2E 専用です。公開コンテンツのビルドスクリプトを追加した場合は、そちらの検証コマンドを優先し、このファイルを更新します。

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

ブランチエイリアス（`<branch>.radiation-moe.pages.dev`）でも同じデプロイを開けます。プレビューは認証なしで公開されているため、HTTP レベルの確認は次のように行えます。

```sh
curl -fsSI "<プレビューURL>/"
curl -fsS "<プレビューURL>/" | head
```

プレビュー URL が見つからない、check が失敗する、または古いコミットを指している場合は、原因を解決するまで merge しません。

### 6. プレビューを確認してから merge する

ブラウザでプレビューを開き、少なくとも次を確認します。プレビューは認証なしで開けます。

- プレビューが PR の最新コミットに対応しており、HTTP 200 で表示される
- 変更したコンテンツが意図どおり表示される
- リンク、画像、CSS、JavaScript が正しく読み込まれる
- `docs/_headers` を変更した場合は `Content-Security-Policy`、`Permissions-Policy`、`Cross-Origin-Embedder-Policy`、`Cross-Origin-Opener-Policy`、`Cross-Origin-Resource-Policy`、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` が応答に含まれ、`Access-Control-Allow-Origin` が返らない
- `docs/404.html` を変更した場合は、存在しないパスが HTTP 404 で返り、`/` は HTTP 200 で返る
- `docs/app.js`、`docs/sw.js`、または `docs/_headers` の CSP を変更した場合は、service worker が登録され、online と offline の両方で `/` が表示され、offline の存在しないパスが HTTP 404 相当で返る
- 日本語の文字化け、レイアウト崩れ、ブラウザ console error がない
- 本番ドメインではなく、必ずプレビュードメインで確認している

追加 commit を push した場合は、新しいデプロイを待ってプレビュー確認をやり直します。HTML、CSS、JavaScript、画像を変更した場合は curl の応答だけで済ませず、ブラウザで見た目を確認してください。プレビューがログイン画面へ redirect された場合は、Cloudflare Access などのアクセス制御が有効になった可能性があります。merge せずにユーザーへ確認してください。

### 7. 本番デプロイを確認する

プレビューに問題がなく、かつユーザーから merge まで行うよう明確に指示されている場合だけ `main` へ merge します。merge の指示がなければ、プレビュー確認が済んでいても merge せずに Pull Request の URL と確認結果を報告して停止します。merge 後は Cloudflare Pages のデプロイ成功を確認し、本番でも応答を確認します。

```sh
curl -fsSI https://radiation.moe/
curl -fsS https://radiation.moe/ | head
```

プレビュー・本番デプロイの開始・成功・失敗を知らせるメール通知は有用な補助情報ですが、メールだけを根拠にせず、GitHub check / Cloudflare Pages dashboard / 実際の HTTP 応答を一次情報として確認します。失敗通知を受け取った場合は Cloudflare Pages のログを確認し、原因が分かるまで再デプロイや設定変更を行いません。

## トラブルシューティング

- プレビューや本番サイトがログイン画面や認証ページへ redirect された場合は、Cloudflare 側でアクセス制御が有効になった可能性があります。サイトの不具合と決めつけず、ユーザーに確認してください。2026-11-29 時点では Cloudflare Access は未設定で、プレビューは認証なしで HTTP 200 が返ります。
- プレビュー URL が出ない場合は、PR が同じリポジトリ内ブランチから作られているか、Cloudflare Pages check の状態、Pages の branch build control を確認してください。
- merge 後も本番が変わらない場合は、対象コミットの本番デプロイが成功したかを確認してください。成功していなければ Cloudflare のログを調べ、キャッシュと決めつけてむやみに再デプロイを繰り返さないでください。
- 画像や CSS のリンク切れは HTTP 404 で検出できます。ファイルが意図どおり配信されない場合は `docs/` 配下にあるか、パスの大文字小文字が一致しているかを確認してください。SPA へ変更する場合だけ、fallback と `404.html` の関係を再検討してください。
- ビルド設定が必要になった場合は、Cloudflare dashboard 側の build command / output directory とリポジトリ内の設定を両方確認し、変更にはユーザーの承認を得てください。
