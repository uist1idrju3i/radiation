# 宇宙放射線スペクトルの検証記録

## GCR：ISO 15390:2004 の公開範囲

GCR は [ISO 15390:2004](https://www.iso.org/standard/37095.html) に切り替え、公開プレビューの表1にそろう H〜Ni（Z=1–28）のみを対象とする。§3 と §4 に太陽変調、極性反転、硬度依存の遅れ、微分スペクトルと単位換算の式がある。電子と Cu 以上は未計算とし、Fe より高い LET 側で省いた元素の寄与をゼロとはみなさない。

月平均黒点数の出典は **SILSO 原典（V2.0）を NOAA SWPC 経由で取得**。[観測 JSON](https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json) を 2026年12月20日（UTC）に取得し、`time-tag` と `ssn` を確認した。2003年10月の `ssn` は 97.8 で、SWPC 独自系列の `observed_swpc_ssn` 118.94 や平滑系列とは異なる。取得ファイルの SHA-256 は `8298ee17aa90bc6ed5b3738acbbb040951a1f7537cdce49befa9a3669a574ff3`。データは同梱しない。

[Clette ら（2014）](https://doi.org/10.1007/s11214-014-0074-2) と [Clette・Lefèvre（2016）§2.1](https://doi.org/10.1007/s11207-016-1014-y) によれば、V2.0 で旧 Zürich 尺度の係数 0.6 を外したので、`0.6 × V2.0` は旧尺度への換算にはなる。しかし V2.0 には時期別の再較正もあり、とくに同論文 §3 が扱う 1981–2015 年の Locarno 局のドリフトなどは、この換算で元に戻らない。換算値を V1.0 の復元値と呼ばない。2003年10月での尺度換算例は 58.68。以下の試算には同じ換算を用いた。

§3.3 は12か月平均、§3.4 は極性反転、§3.5–3.6 は遅れの式を定める。[Nymmik ら（1996）](https://doi.org/10.1016/0273-1177(95)00508-c) と[遅れの論文](https://doi.org/10.1016/0273-1177(95)00338-f)からは月次データに適用する細則を確定できない。下記は規格の要求ではなく、検証する実装上の仮定とする。

- [Mrigakshi ら（2012）§2.2](https://doi.org/10.1029/2012JA017611) が記述する ISO ベースの CREME2009 と同様、要求時刻を中心とする12か月窓を使う。各月平均を月内で一定とみなし、窓に収まる月の割合で重み付けする。NOAA の13か月平滑系列は使わない。
- 月の中心に置いた12か月平均を、遅れを引いた時刻の前後の月から線形補間する。
- 周期境界は [SILSO 周期表](https://sidc.be/SILSO/cyclesmm) の極小月とし、境界月の中心から次周期とする。両端の境界値の小さい方を極小とし、周期内の最大値を極大とする。式 (1) の規格化値は 0〜1 に収める。式 (6) の周期番号と極値は式 (3) の要求時刻側の周期を使い、16か月前に別周期の月が来ても、その月の黒点数を使う。式 (6) では、べき乗の底が負の場合だけ 0 とする。

**実装の検証とモデルの観測誤差を分ける。** Mrigakshi らの表2・図2(b)/(c) に合わせ、極大期は2000年7月29日〜8月24日（BR 2280）、極小期は2009年1月1〜27日（BR 2394）とする。図のモデル曲線には、論文と同じ0.1年刻みで観測期間の中心に最も近い時刻を使う。図の CREME2009 の破線を [ACE/CRIS Level 2](https://izw1.caltech.edu/ACE/ASC/level2/lvl2DATA_CRIS.html) の各元素の推奨エネルギー7点で比較する。O・Fe × 2期間のそれぞれで、図の読み取り誤差を見積もり、7点中6点以上の相対差が15%以内、かつ分解できる範囲でピーク差が1ビン以内を実装検証の目安とする。CRIS の観測との差は採否の基準にせず、その期間・エネルギーでのモデルと観測の差として併記する。観測との比較では有効日をそろえ、モデルを各エネルギービンにわたって積分し幅で割る。観測値を使った係数の再調整はしない。

図2の2000.6年・2009.0年の破線は、[著者の学位論文に収録された論文](https://macau.uni-kiel.de/receive/dissertation_diss_00014489) のベクトル座標を、図の対数軸で換算した。破線の長短を凡例と照合し、線幅の半分に相当する不確かさは約4%と見積もった。O の表1係数 `(A,C,γ,α)=(16,87.4,2.70,3.11)`、完全電離の `Z=8` と `A/Z=2`、CRIS 補正表の推奨エネルギーを確認した。2000.7年にずらしても、尺度換算した SWPC 系列では極大期 O の差が +11.0〜+17.9% 残る。

[NOAA NCEI の旧月平均系列](https://www.ncei.noaa.gov/products/space-weather/legacy-data/solar-photosphere)（2026年12月20日取得、SHA-256 `0a56dc0a5ac23fbc2ab1e9de35aa3aca0b5bf63e30235e817cd2fc1cd2bdec90`）は、[SILSO V1.0 公開アーカイブ](https://sidc.be/SILSO/versionarchive) と2000年の代表月の値が一致する。旧系列が終わる2015年5月より後のみ尺度換算した V2.0 を使い、同じ実装と時刻で検算した。2000.6年の中心12か月平均は尺度換算 V2.0 が103.92、旧系列は118.98。旧系列の検算では極大期 O −4.1〜0.0%、Fe −1.8〜−0.7%、極小期 O −2.9〜−0.6%、Fe −0.6〜0.0% で、全4組とも7/7点が基準内となった。同じ試算の実装・係数・日付で黒点系列を替えただけで差がほぼ解消したため、極大期の差は主に黒点系列の違いで説明できる。論文で使った入力ファイルそのものは確認していない。公開用計算の指定入力は NOAA SWPC のままとし、以下は尺度換算 V2.0 の結果とする。

観測には2026年12月20日取得の ACE/CRIS Level 2 日平均（2013年再解析版）を使った。各ビンとも観測と計算を同じ有効日の測定時間で重み付けし、観測の cm⁻² を m⁻² に換算した。極大期の Fe 最高エネルギービンのみ26日、残りは27日が有効。両期間・両元素の第一ビンの観測値は、ACE が別に提供する27日平均との差が0.004%未満だった。

| 時期・元素 | CREME2009：差（±15%内の点数、線の中心） | ACE/CRIS：モデルと実測との差 |
| --- | --- | --- |
| 極大・O | +13.5〜+18.2%（3/7） | +90.6〜+110.1% |
| 極大・Fe | +9.2〜+15.3%（6/7） | +70.4〜+124.1% |
| 極小・O | −2.8〜−0.5%（7/7） | −32.3〜−25.6% |
| 極小・Fe | −0.6〜0.0%（7/7） | −21.8〜−14.1% |

差は参考値に対する比で、正は試算が大きいことを示す。極大期 O の第一ビン（69.4–89.0 MeV/核子）は観測 9.990×10⁻⁴、試算 2.010×10⁻³ m⁻² s⁻¹ sr⁻¹ (MeV/核子)⁻¹。7ビン内で最大の観測・計算ビンには極小期 O で2ビンの差があったが、計算曲線のピークはビン範囲内で分解できない。

図2との比較時刻・エネルギーで仮定を一つずつ変えたとき、中心窓を半月早めると差の最大絶対値は1.63%、線形補間を最近傍月に変えると0.88%、式 (6) に16か月前の周期番号と極値を使うと1.00%だった。この感度は比較した2時期・7点に限り、全期間の誤差上限ではない。

`gcr_iso.py` は NOAA SWPC JSON と、表1の数値を入力した `Z,A,C,gamma,alpha` の CSV を受け取る。係数表そのものは同梱しない。磁気圏外の H〜Ni について各時期とも 10–100,000 MeV/核子を対数で401点取り、微分フラックスを cm⁻² s⁻¹ sr⁻¹ (MeV/核子)⁻¹ で出力する。10 MeV/核子未満の入射フラックスは外挿しない。したがって遮蔽なしの曲線では、約1.5 MeV/核子にある Fe の停止ピークと、そのピーク付近の入射粒子の寄与を図の参照線だけで補うことはできない。Al で減速した粒子の出口エネルギーは、入射スペクトルの下端とは別に扱う。

```bash
python3 analysis/model-plots/gcr_iso.py "$work/silso-v2-noaa-swpc-observed.json" \
  "$work/iso15390-ion-parameters.csv" "$work/gcr-iso-h-ni-v1.csv"
python3 analysis/model-plots/gcr_iso.py "$work/silso-v2-noaa-swpc-observed.json" \
  "$work/iso15390-ion-parameters.csv" "$work/gcr-iso-h-ni-ncei-v1.csv" \
  --ncei-legacy "$work/noaa-ncei-sunspot-monthly.txt"
```

黒点系列だけを切り替えた感度を、入射エネルギーごとに H〜Ni の最小値と最大値で示す。差は `旧系列でのフラックス / 尺度換算 V2.0 でのフラックス − 1`。観測との差でも、全元素を合算した場合の比でもない。極小期の中心12か月平均は尺度換算 V2.0 が1.417、旧系列が1.744。

| エネルギー（MeV/核子） | 極大期 | 極小期 |
| ---: | ---: | ---: |
| 10 | −25.18〜−21.26% | −0.109〜−0.089% |
| 100 | −20.45〜−14.89% | −0.083〜−0.051% |
| 1,000 | −11.37〜−6.58% | −0.035〜−0.017% |
| 10,000 | −2.62〜−1.17% | −0.007〜−0.003% |

ISO 公開プレビューの適用範囲（§1）は、粒子のエネルギーを 10¹–10⁵ MeV と記し、ここでは重イオンの「核子当たり」を明示していない。一方、§4.3.1–4.3.2 は核のエネルギー `E` と微分スペクトルを核子当たりで定義する。本計算では重イオンも10 MeV/核子を下端とする。これより下の入射フラックスは未評価で、ゼロとはみなさない。

その影響の目安として、磁気圏外・遮蔽なしの O・Fe について 10–100 MeV/核子の Si 中電子阻止能スキャンを用いた。10 MeV/核子以上での格子と端点の最大は O で **2.16**、Fe で **17.67 MeV·cm²/mg**。この範囲の Fe の LET ≥10 MeV·cm²/mg のフラックスのうち、入射 10–20 MeV/核子が極大期 **51.3%**、極小期 **52.9%** を占める。これは下端近くの既知範囲の感度であり、10 MeV/核子未満の実フラックスを見積もった値ではない。

Al で減速した後のエネルギーにはこの下端を適用しない。たとえば、15 MeV の陽子が Al 1 mm に垂直入射したとき、平板輸送と Geant4 の阻止能表では出口 **6.37 MeV**、未反応一次粒子の生存率 **99.69%**、直後の Si の LET **0.0487 MeV·cm²/mg** となる。これは輸送カーネルの確認であり、軌道・方向を積分した遮蔽スペクトルの検証ではない。

`gcr_let.py` は `gcr_iso.py` の出力と元素別 Si 阻止能表を受け取る。各表のファイル名は `si-z1.csv`〜`si-z28.csv`、列名は `energy_MeV_per_nucleon,LET_Si_MeV_cm2_mg`。試算では Geant4 11.5.0／G4EMLOW 9.0、QGSP_BIC_EMZ、`G4_Si` の電子阻止能を用いる。表1の平均質量数は入射スペクトルに用い、阻止能は各元素の代表同位体（質量数は Z 順に 1, 4, 7, 9, 11, 12, 14, 16, 19, 20, 23, 24, 27, 28, 31, 32, 35, 40, 39, 40, 45, 48, 51, 52, 55, 56, 59, 58）で評価する。表の作成には後述の `transport.cc` の 0 ヒストリー計算を使い、入射上端を質量数 × 100,000 MeV とする。CSV の全運動エネルギーを質量数で、電子阻止能を1,000で割って上記の形式にする。Geant4 の入力表・阻止能表は同梱しない。重イオンの低エネルギー側には後述のモデル切り替えの問題があり、とくに遮蔽後の高 LET 側の数値は別途照合する。

GCR の地磁気透過率には [IGRF-14 の一次係数](https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field)（2020.0 と 2025.0 から2023年初に補間）と方向付き Störmer の中心双極子近似を用いる。極大・極小とも2023年の同じ365日間の円軌道標本で、天頂向き平板の片面を横切る量を計算する。太陽活動の時期と軌道サンプリングの時期は別であり、嵐や有効カットオフの遷移域は再現しない。磁気圏外では透過率を1とし、等方強度の片面換算は π を掛ける。

```sh
python3 analysis/model-plots/gcr_let.py "$work/gcr-iso-h-ni-v1.csv" \
  "$work/gcr-si" "$work/gcr-let-h-ni.csv"
```

## BON2020 の表 B2：不採用の理由

[論文](https://doi.org/10.1029/2020SW002456)と同じ著者の [NASA 技術報告](https://ntrs.nasa.gov/citations/20190033460)を比較した。技術報告の式 (11)–(12) は `φ = (a − b ln F)²`。酸素の本文例は `a=52.51, b=6.50` だが、表 B2 の列見出しをそのまま読むと `a=6.49624149, b=53.17273558` となる。Crossref に訂正との関連付けはなく、Wiley の本文への直接アクセスは HTTP 403 だった。AGU の改訂履歴・補足資料は未確認。NASA v2.3 は申請式で、OLTARIS の公開資料、SPENVIS、公開論文・GitHub の検索からは対応する係数の実装を確認できなかった。

技術報告の図 2 が示す酸素の積分量の範囲では、`F=100 particles/(cm² day)` に対して図と本文例は約 510 MV、表の印刷順は約 56,822 MV、逆順は約 541 MV。逆順は図と同じく F が増えると φ が下がる。これは酸素の係数の向きを判断する手がかりであり、O・Fe の微分スペクトルの再現とは異なる。

[NASA CDAWeb の ACE/CRIS Level 2 日次データ](https://cdaweb.gsfc.nasa.gov/misc/NotesA.html#AC_H3_CRIS)の `AC_H3_CRIS`、`flux_O,flux_Fe` と [CRIS 各ビンの幅](https://izw1.caltech.edu/ACE/ASC/DATA/level2/cris/cris_factors.txt)で診断した。全7ビンが有効な日の算術平均を取り、ビン幅を掛けた和に 86,400 s/day と等方換算の 4π sr を掛ける。これは高低の時期の診断で、2002年7月の欠測を埋めた期間平均ではない。データ提供：ACE/CRIS instrument team and ACE Science Center。

| UTC 日付（末尾含まず） | 元素 | 採用日数 | F（cm⁻² day⁻¹） | φ 印刷順／逆順（MV） |
| --- | --- | ---: | ---: | ---: |
| 2009-12-01〜12-28 | O | 27 | 162.448 | 69,787／404 |
| 2009-12-01〜12-28 | Fe | 27 | 30.845 | 25,075／440 |
| 2002-07-01〜07-28 | O | 16 | 35.361 | 33,524／901 |
| 2002-07-01〜07-28 | Fe | 16 | 10.792 | 11,534／865 |

両順序の輸送計算には至らなかった。技術報告の式 (1) と表 B1 を記載どおりの MeV 単位で代入すると、例えば酸素の 188.4 MeV/核子付近の LIS は約 3×10⁻¹⁴ particles/(m²·s·sr·(MeV/核子)) となる。これは観測された同エネルギー帯の 1 au フラックス（約 10⁻²、同単位）と 11 桁以上違う。LIS と 1 au の値は本来同じではない。この診断だけで係数を再規格化せず、LIS の規格化、輸送の初期条件・内側境界条件、両順序の微分曲線の照合を未確定のまま記録した。どちらの順序も採用していない。

BON2020 用に事前に定めた照合基準（未実施）は、モデル変種・期間・単位・ビン幅をそろえ、O と Fe のそれぞれで (1) 分解できるピークが観測値の最大ビンから1ビン以内、(2) 正値で有効な比較ビンの80%以上で絶対相対差15%以下、(3) 原著図では読み取り誤差を考慮しても (1) と (2) を満たすことだった。

## 地球放射線帯

再現コマンドと出力の定義は [放射線帯の計算記録](README-belt-spectra.md)を参照。GEO の 82 ビンのフラックスと既存 CSV にある標本集計欄は既存値と全件一致した。SSO 800 km は 60 秒刻み・30 秒刻みの実計算結果をまだ比較していない。draw.io の SVG への書き出しは合成データで確認したが、実データの図は未作成。

SSO 800 km の60秒刻み処理は CSV が0バイトの時点でも CPU 時間が増加していた。`belt_spectra.py` は軌道内の両モデルの行を書いた後でフラッシュし、進捗を出すため、空のファイルだけでは停止を判定できない。処理は停止・再起動せず、出力が得られてから有効標本数と半刻みの差を照合する。

## Si 中の電子阻止能の直接照合

Geant4 11.5.0／G4EMLOW 9.0、QGSP_BIC_EMZ、`G4_Si`（2.330 g/cm³、平均励起エネルギー 173 eV）。`transport.cc` の事象数 0 のモードで `ion:26:56`、`ion:27:59`、`ion:28:58` を指定し、粒子全体で 100 eV から上端 100 MeV/核子まで対数格子 4,097 点を走査した。既定の非制限設定で `ComputeElectronicDEDX` を呼び、密度で規格化した値を MeV·cm²/mg に換算した。核阻止能は足していない。

[既存のビルド手順](README.md#入手と実行)で得た実行ファイルのパスを `transport` に設定する。既存の作業ディレクトリで以下を実行する。出力 CSV の `energy_MeV` を質量数で、`electronic_MeV_cm2_g` を 1,000 で割る。

```sh
"$transport" QGSP_BIC_EMZ G4_Si ion:26:56 5600 0.01 10 10 0.01 0.001 17 0 fe-si
"$transport" QGSP_BIC_EMZ G4_Si ion:27:59 5900 0.01 10 10 0.01 0.001 17 0 co-si
"$transport" QGSP_BIC_EMZ G4_Si ion:28:58 5800 0.01 10 10 0.01 0.001 17 0 ni-si
```

| 入射イオン | 直接計算の格子最大（MeV·cm²/mg、MeV/核子） | G4EMLOW の ICRU 73 表の格子最大（同単位） |
| --- | --- | --- |
| ⁵⁶Fe | 34.6105、2.0903 | 29.8135、1.5 |
| ⁵⁹Co | 36.2843、2.0941 | 31.2885、1.5 |
| ⁵⁸Ni | 37.9676、2.0927 | 32.7257、2 |

[NSRL の公開表](https://wpw.bnl.gov/nsrl/beam/ion-species-and-energies/)の ⁵⁶Fe ピークは 29.4 MeV·cm²/mg。Geant4 直接値は ICRU 73 表より約16%、NSRL の値より約18%高い。この差は Si に ICRU 90 を適用したためではない。`G4IonICRU73Data` の該当する ICRU 90 データの対象に元素 Si はない。

`G4PhysListFactory` の EMZ は Option 4 を選ぶ。既定の汎用イオンの `G4LindhardSorensenIonModel` は `ComputeDEDXPerVolume` で陽子質量に換算したエネルギー 2 MeV を境に Bragg と Bethe–Bloch を切り替える。`G4EmCalculator::ComputeDEDX` は有効電荷の補正に加え、重イオンでは仮にエネルギーの10%を失う歩幅で `CorrectionsAlongStep` を呼ぶ。この実行経路の補正は歩幅中央のエネルギーで分岐するため、入射エネルギーの約95%を粒子質量で換算した値が2 MeVを超えるまでは ICRU 73 表を参照し、それを超えると Bethe–Bloch 側に Lindhard–Sørensen と Barkas の補正を加える。

Fe の場合、この補正境界は約 2.09 MeV/核子。実行 CSV の連続する2点で、2.0813 → 2.0903 MeV/核子に対し電子阻止能が 29.68 → 34.61 MeV·cm²/mg に跳ぶ。Co・Ni でも同じ境界で 31.28 → 36.28、32.72 → 37.97 と跳ぶ。Fe の 9.3 MeV/核子では補間した直接値 18.35 に対し、[RADEF の実測論文](https://doi.org/10.1109/TNS.2008.2009983)に対応する [測定報告](https://escies.org/download/webDocumentFile?id=19698)では実測 18.5、SRIM 18.6（いずれも Si、MeV·cm²/mg）。差は全域一律ではなく、9.3 MeV/核子の一致はピーク側を保証しない。[Javanainen の学位論文](https://urn.fi/URN:ISBN:978-951-39-4727-9) の表4.1で SRIM の Fe ピークは 29.7。**図の補助線には Fe の参照値 29.4（NSRL 公開表）を用いる方針**とし、今回の Geant4 の 34.61 を Fe の上限に採用しない。NSRL の公開表と SRIM は独立した実測2件とは数えず、Fe の参照線を GCR 全体の上限や SEE のしきい値にしない。Fe・Co・Ni の公開スペクトルを計算する阻止能表は別途検証する。

## SEP の軌道別 Si LET：遮蔽なしの試算

[Mewaldt ら](https://doi.org/10.1029/2005JA011038)と [Caltech の公開データ](https://izw1.caltech.edu/sampex/DataCenter/DATA/EventSpectra/index_ace.html)の 2003 年 10 月 28 日の H、He、O のみを使用する。`sep_spectra.py` に同イベントの Fluence Spectra と Spectral Fits のテキストのパス、新規 CSV のパスを渡す。各元素の測定点のエネルギー範囲内のフィットを残し、10 月 28 日 11:00 から翌日 20:00 UTC の 33 時間（1.375 日）で割る。エネルギーは MeV/核子、元のフラックスは sr 当たりとして扱う。最悪日やピークではない。実ファイルでは H 63 点、He 61 点、O 58 点。

`sep_cutoff.py` は 33 時間の入射を時間一定・等方と仮定し、円軌道標本（既存の400 km、800 km、GEO）と磁気圏外を比較する。地磁気は [IGRF-14](https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field) の確定済み2000・2005年の1次係数を開始時刻へ線形補間した中心双極子。地球自転で地球固定座標へ変換し、[JERG-2-141 §9.3.4](https://sma.jaxa.jp/techdoc.html) の方向付き Störmer カットオフと硬度を比較する。地球に幾何学的に遮られる方向を除き、残りを天頂角の余弦と方位角で等立体角に分け、時間・立体角で平均する。この簡易遮蔽は磁場中の粒子軌道の追跡ではない。透過率は全天を分母にし、元の微分フラックスに `4π × 透過率` を掛ける。平面を横切るフルエンスの `π` 換算とは異なる。

[Labrador ら（2005）図1](https://authors.library.caltech.edu/records/24xsh-mnk44) の SAMPEX/MAST による同じ10月28日事象の酸素の平均電荷数を図から約 **6.8** と読み取った。[Mewaldt ら（2005）](https://doi.org/10.1063/1.2032701) によれば測定帯は酸素で 15–60 MeV/核子。計算ではこの代表値を全エネルギーに固定し、帯外や電荷分布は再現しない。H は +1、He は +2。酸素を完全電離の **+8** にした感度ケースは電荷数の上限であり、同じエネルギーで硬度が下がるため、このカットオフ計算では酸素のフラックスが高くなる側ではない。磁気嵐、異方性、カットオフ付近の許容・禁止硬度の混在は含まない。

計画の主図と遮蔽比較には `--projected` を使う。これは局所天頂を法線とする平板の片面へ入る `μ dΩ` を使い、カットオフがない場合は `πI` になる。全方向試算の係数 `4π` とは異なり、方向別の透過であるため単に全方向値を4で割る方法でもない。

`sep_let.py` は H・He・O の電子阻止能を用いる。Geant4 CSV の全運動エネルギーを質量数、電子質量阻止能を1,000で割って MeV/核子と MeV·cm²/mg にする。微分フラックスと LET をエネルギーで区分線形補間し、LET がしきい値以上となる各区間でフラックスを積分する。LET が増える側・減る側を別々に数え、同じエネルギーを二重計上しない。観測フィットと阻止能表を外挿しない。CSV は H・He・O の内訳と合計（cm⁻² day⁻¹）を保存する。

```sh
python3 analysis/model-plots/sep_spectra.py "$fluence" "$fit" "$work/sep-incident.csv"
python3 analysis/model-plots/sep_cutoff.py "$work/sep-incident.csv" "$work/sep-q68.csv" --oxygen-charge 6.8 --projected
python3 analysis/model-plots/sep_cutoff.py "$work/sep-incident.csv" "$work/sep-q8.csv" --oxygen-charge 8 --projected
python3 analysis/model-plots/sep_cutoff.py "$work/sep-incident.csv" "$work/sep-refined.csv" --oxygen-charge 6.8 --projected --step 30 --angles 24
python3 analysis/model-plots/sep_let.py "$work/sep-q68.csv" "$proton_si" "$alpha_si" "$oxygen_si" "$work/sep-let.csv"
```

阻止能 CSV は上記と同じ Geant4 構成で、粒子と全運動エネルギーの上端に `proton 150`、`alpha 450`、`ion:8:16 1600`（MeV）を指定して作る。これは公開前の試算であり、元素別のエネルギー刻み、軌道位相、電荷状態および阻止能表への依存を照合してから図にする。Al による減速・核反応はまだ含まない。

60秒刻み・16天頂角区間の片面試算では、Si の LET が 1 MeV·cm²/mg 以上の GEO のイベント平均は、酸素電荷数 6.8 で 6.44×10⁵、完全電離で 3.90×10⁵ cm⁻² day⁻¹。磁気圏外の同じ比較はどちらも 2.04×10⁸ cm⁻² day⁻¹。これらは H・He・O の合計で、アルミ遮蔽や実機の SEE 発生率を示す値ではない。

Fe は SEP の元素の上限ではない。[Reames（2000）](https://doi.org/10.1086/312886) は Wind で Z=34–82 の範囲の元素群を観測した。[Reames と Ng（2004）](https://doi.org/10.1086/421518) の 2–10 MeV/核子のインパルシブ型事象には、Fe より重い元素群の対酸素比がコロナ比より大きく増強した例がある。H・He・O の試算は Fe を含まないが、[Cohen ら（2005）](https://doi.org/10.1029/2005JA011004) は同時期に Fe を含むスペクトルを報告している。採用するデータの積算条件とエネルギー範囲をそろえずに足さない。曲線の終端は実環境の LET 上限ではない。

## Al 平板：一次粒子の輸送カーネル

`al_slab.Slab` は全阻止能の逆数を MeV で積分して飛程（g/cm²）を作る。入射飛程から面密度 `厚さ [mm] × 0.270 / μ` を引いて出口エネルギーを求める。減速経路で質量減衰係数（cm²/g）を積分して生存率を求める。有限の下限を持つ表では出口が表の下限に達する条件を未評価とし、停止やゼロで埋めない。散乱、破砕による二次イオンなどは含まない。

`transport.cc` の 0 ヒストリー計算に `--mass-attenuation` を付けると、登録された非弾性過程の断面積を Geant4 の `G4HadronicProcessStore` から Al の質量減衰係数に直して `inelastic_cm2_g` 列へ保存する。電子ではこのオプションを使わず、電子・放射の阻止能を扱う。ヒストリーを生成する計算に `--rear-score` を付けると、非弾性反応なしに背面へ達した一次粒子の数と出口エネルギーの一次・二次モーメントを別 CSV に書き出す。

```sh
"$transport" QGSP_BIC_EMZ G4_Al proton 250 0.01 254 25 0.01 0.01 82347 0 "$work/al-proton" --mass-attenuation
"$transport" QGSP_BIC_EMZ G4_Al proton 30 0.01 254 25 0.01 0.01 82347 5000 "$work/al-proton-30" --rear-score
```

30 MeV 陽子を 2.54 mm Al に垂直入射させ、Geant4 の密度 2.699 g/cm³ にそろえた。平板近似の生存率と出口エネルギーは 98.87%・18.427 MeV。Geant4 の QGSP_BIC_EMZ（11.5.0）では背面へ達した未反応一次陽子が 4,924/5,000（98.48 ± 0.17 ポイント）、その平均出口エネルギーが 18.388 ± 0.009 MeV。± は標準誤差を示す。出口エネルギーの代表値を同じ Si 停止能表で LET に直した差は −0.16%（平板近似から Geant4 を引いた差、Geant4 に対する比）。これは LET 分布の平均ではない。両者は同じ Geant4 の物理入力を共有するため、独立測定による検証ではない。

遮蔽ありの GCR・SEP は入射エネルギー区間を細分し、各小区間の中央のエネルギーと区間積分値を使う。天頂角の区間ごとに地磁気を透過する片面フラックスを求め、Al 通過後のエネルギーを Si の電子的 LET に換算する。GCR では、入射は 10 MeV/核子以上に限るが、出口で 10 MeV/核子未満になった粒子も Si の表の範囲内なら積算する。CSV の `resolved_exit_below_10_MeV_per_nucleon_flux_per_cm2_day` は、その出口一次粒子のしきい値なしの合計。停止と表の下限未満の通過を区別できないときは、入射フラックスを `possibly_stopped_or_untabulated_flux_upper_bound_per_cm2_day` に記録する。この値には停止する粒子も含むので、出口フラックスとみなさない。

捕捉電子・陽子は等方入射と仮定し、全方向フラックスの 1/4 を片面量とする。モデルが未定義の点をはさんで補間せず、両端の値が定義される区間だけを積算する。出口フラックスを出口エネルギービン幅で割って微分フラックスに戻す。電子の減速には Geant4 の電子過程（電離と制動放射）の連続エネルギー損失を含めるが、二次光子は数えない。

磁気圏外の太陽活動極小期では、出口が 10 MeV/核子未満で Si の表で評価できた一次粒子の片面フラックスは、Al 0、1、2.54、10 mm の順に 0、25.5、29.2、29.7 cm⁻² day⁻¹ だった。停止と表の下限未満を区別できない分の上限は同じ順に 0、59.0、208、992 cm⁻² day⁻¹。いずれも LET しきい値を適用する前の集計で、後者は出口フラックスではない。

`al-z1.csv`〜`al-z28.csv` は上記の Si と同じ粒子・全エネルギー上端で、材料を `G4_Al` に替え、`--mass-attenuation` を付けて生成する。電子は `G4_Al e- 7`、オプションなしで生成する。[Geant4 Software License](https://geant4.web.cern.ch/download/license.html) のもとで配布される本体・データは同梱しない。断面積の適用域、刻みの収束、他の粒子・角度での Monte Carlo 比較は別途検証する。

```sh
python3 analysis/model-plots/gcr_let.py "$work/gcr-iso-h-ni-v1.csv" "$work/gcr-si" \
  "$work/gcr-shield.csv" --al-dir "$work/gcr-al"
python3 analysis/model-plots/sep_shielding.py "$work/sep-incident.csv" "$work/gcr-al" \
  "$work/si-proton.csv" "$work/si-alpha.csv" "$work/si-oxygen.csv" "$work/sep-shield.csv"
python3 analysis/model-plots/belt_shielding.py analysis/model-plots/results/legacy-spectra.csv \
  "$work/belt-sso-representative-60.csv" --al-electron "$work/al-electron.csv" \
  --al-proton "$work/gcr-al/al-z1.csv" --out "$work/belt-shield.csv"
python3 analysis/model-plots/spectra_plots.py --gcr "$work/gcr-let-h-ni.csv" \
  --sep "$work/sep-let.csv" --gcr-shield "$work/gcr-shield.csv" \
  --sep-shield "$work/sep-shield.csv" --belt-shield "$work/belt-shield.csv" \
  --work "$work" --drawio "$drawio" --out "$work"
```
