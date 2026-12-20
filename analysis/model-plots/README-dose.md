# 捕捉放射線の線量–深さ曲線

## 公開ツールと出典

捕捉電子には AE8 MAX、捕捉陽子には AP8 MIN を使う。いずれも [IRBEM 5.1.1](https://github.com/PRBEM/IRBEM/tree/IRBEM-5.1.1)（コミット `d2a376cac3d4708b1e1642882c3b3489fd6fbbe1`）の実装で、地磁気モデルは Jensen–Cain 1960。JAXA JERG-2-141（2010年制定・NOTICE-1）の §9.3.1.2・表9-3 に、この組合せの地磁気モデルが示されている。元期の実測値や、その年の短期的な放射線の変動を再現するモデルではない。

線量は同じ IRBEM 5.1.1 に同梱された SHIELDOSE-2 2.10（S. M. Seltzer、1994年、[NISTIR 5477](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5477.pdf)）で求める。当初の入手先候補だった [NASA CCMC のアーカイブ](https://git.sciencecloud.nasa.gov/ccmc-share/modelwebarchive/-/tree/main/SHIELDOSE)にあるコードは1980年の SHIELDOSE であり、ここで使う SHIELDOSE-2 ではない。

IRBEM の `source/prot_and_elbr_bas2.f` は、D. Heynderickx が指摘した Al 以外の検出器での制動放射表の取り違えについて、2013年6月の訂正を記録している。`DRATB` の第4添字が Al 以外で訂正され、`elbrbas2` がその配列を検出器別に取り出す。`source/shieldose2.f` は外部の原表を読まず、この関数を呼ぶ。半球出力でも制動放射の球換算に半無限平板の結果を使うため、訂正の有無を条件として記録する。今回の公開計算は訂正を含む IRBEM 版に限定し、半球から入射したときの Al 球の中心にある Si の線量を扱う。結果は全方向入射の球中心線量の半分であり、ここでは2倍しない。

IRBEM 5.1.1 の `LICENCE` と `source/AE8_AP8.f` は LGPL-3.0-or-later を示す。AE8/AP8 のマップと SHIELDOSE-2 の応答表は固定版の Fortran ソースに含まれる。本リポジトリには IRBEM 本体、バイナリ、表を同梱しない。上記リンクとコードは2026年12月20日に確認した。

## 計算条件

| 軌道 | 初期条件 | 時間刻み |
| --- | --- | ---: |
| ISS 類似 | 400 km、傾斜角 51.6°、昇交点赤経 0° | 60 s |
| 太陽同期軌道の例 | 600 km、傾斜角 97.787669525°、昇交点赤経 78.693634017° | 60 s |
| GEO | 地心距離 42,164 km、赤道上、東経 140° | 3,600 s |

期間は2023年1月1日 00:00 UTC から365日。低軌道は地球半径 6,371.2 km を基準にした円軌道で、一次の J2 永年項で昇交点赤経と軌道面内の位相を進める。GEO は地球固定座標系で位置を固定する。太陽同期軌道の初期傾斜角は赤道半径を用いた円軌道の一次 J2 式から定めたもので、実際の地方時を再現する条件ではない。

IRBEM の `fly_in_nasa_aeap1` で、全方向の微分フラックスを電子 0.05–7 MeV、陽子 0.1–250 MeV の各41点で求める。IRBEM が返す未定義値（−10³¹）と負の微分フラックスは積算から除き、非有限値があれば停止する。各エネルギーで非負の値の和を全サンプル数で割り、期間あたりのモデル内寄与とする。除外された区間で実際のフラックスがゼロとはみなさない。CSV に有効数、全数、未定義値以外の負値の件数と大きさを記録する。

SHIELDOSE-2 はスペクトルの対数を補間するため、正の値の連続区間を渡す。正の値の内側に欠けがあればエラーとし、値を補間で埋めない。太陽陽子と銀河宇宙線は計算しない。二次荷電粒子の局所的な付与と近似的な中性子線量を含む設定（`INUC=3`）で、直接電子、制動放射、捕捉陽子の寄与を分ける。遮蔽厚は 0.1–100 mm Al の34点、線量の対象は Si（`IDET=3`）。rad(Si) を100で割って Gy(Si) に換算する。

## 再現手順

リポジトリの外に作業用ディレクトリを作り、`repo` をこのリポジトリの絶対パスに設定する。

```sh
git clone --depth 1 --branch IRBEM-5.1.1 https://github.com/PRBEM/IRBEM.git
test "$(git -C IRBEM rev-parse HEAD)" = d2a376cac3d4708b1e1642882c3b3489fd6fbbe1
make -C IRBEM OS=linux64 ENV=gfortran64 IRBEM_NTIME_MAX=100000 all
lib=IRBEM/bin/libirbem.linux64.gfortran64.so
python3 "$repo/analysis/model-plots/legacy_dose.py" "$lib" annual
python3 "$repo/analysis/model-plots/legacy_dose.py" "$lib" annual-half --half-step
```

基準と半分の時間刻みで得た合計線量を 1、3、10 mm Al で比較する（差の絶対値5%以下）。同じ3軌道・1年・半球・Si の IRENE 1.58.001 内蔵 AE8/AP8＋ShieldDose2 とは、同じ3深さで電子と制動放射の和、および捕捉陽子を照合する。IRENE の軌道伝播、SAA の位置補正、エネルギー格子、フラックス・線量の積分処理は別実装なので、比較は一致を前提としたものではない。線量計算だけを比べるために、IRENE の年平均フラックスを IRBEM の SHIELDOSE-2 に渡す比較も行う。IRENE の絶対線量・スペクトルや照合用ファイルは掲載しない。
