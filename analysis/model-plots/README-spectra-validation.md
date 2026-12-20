# 宇宙放射線スペクトルの検証記録

## GCR：ISO 15390:2004 の公開範囲

GCR は [ISO 15390:2004](https://www.iso.org/standard/37095.html) に切り替え、公開プレビューの表1にそろう H〜Ni（Z=1–28）のみを対象とする。§3 と §4 に太陽変調、極性反転、硬度依存の遅れ、微分スペクトルと単位換算の式がある。電子と Cu 以上は未計算とし、Fe より高い LET 側で省いた元素の寄与をゼロとはみなさない。

月平均黒点数の出典は **SILSO 原典（V2.0）を NOAA SWPC 経由で取得**。[観測 JSON](https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json) を 2026年12月20日（UTC）に取得し、`time-tag` と `ssn` を確認した。2003年10月の `ssn` は 97.8 で、SWPC 独自系列の `observed_swpc_ssn` 118.94 や平滑系列とは異なる。取得ファイルの SHA-256 は `8298ee17aa90bc6ed5b3738acbbb040951a1f7537cdce49befa9a3669a574ff3`。データは同梱しない。

[Clette ら（2014）](https://doi.org/10.1007/s11214-014-0074-2) と [Clette・Lefèvre（2016）§2.1](https://doi.org/10.1007/s11207-016-1014-y) によれば、V2.0 で旧 Zürich 尺度の係数 0.6 を外したので、`0.6 × V2.0` は旧尺度への換算にはなる。しかし V2.0 には時期別の再較正もあり、とくに同論文 §3 が扱う 1981–2015 年の Locarno 局のドリフトなどは、この換算で元に戻らない。換算値を V1.0 の復元値と呼ばない。候補の 2003年10月での尺度換算例は 58.68。ISO 曲線への入力にはまだ使っていない。

§3.3 は12か月平均、§3.4 は極性反転、§3.5–3.6 は遅れの式を定める。[Mrigakshi ら（2012）§2.2](https://doi.org/10.1029/2012JA017611) が記述する ISO ベースの CREME2009 は要求時刻を中心とする12か月窓を使う。NOAA の13か月平滑系列は代用しない。[Nymmik ら（1996）](https://doi.org/10.1016/0273-1177(95)00508-c) と[遅れの論文](https://doi.org/10.1016/0273-1177(95)00338-f)、[SPENVIS 実装比較資料](https://www.spenvis.oma.be/download/g4suw2005/presentations/gcr.pdf) を調べたが、**中心窓を月次値に割り当てる細則、遅れ時刻が月の間に来るときの補間、式 (6) で16か月前が隣の周期となるときの極値・周期番号と負の底の扱い**を再現できる形では確認できなかった。推測で補わず、ISO 曲線は計算しない。

公開モデルとの照合には [Norbury ら](https://doi.org/10.1016/j.lssr.2018.05.003) の SPENVIS/ISO による H・He の図を同一期間・単位で使う。ACE/CRIS Level 2 の O・Fe はモデル入力にせず、同じ有効日・同じ7ビンで計算をビン積分して幅で割り、独立に比べる。計算前の基準は、分解できるピークの差が1ビン以内、かつ各元素・各期間の正値の有効ビンの80%以上で相対差15%以下。公開図では読み取り誤差を記録する。観測値を使った係数の再調整はしない。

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

断面積の適用域、低エネルギー側での停止・未評価区間、軌道と入射角の畳み込み、他の粒子・角度での比較と背面の二次粒子は今後の検証対象で、遮蔽図はまだ生成しない。
