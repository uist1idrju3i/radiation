# 地球放射線帯の軌道別スペクトル

捕捉電子と捕捉陽子の全方向微分フラックス（cm⁻² s⁻¹ MeV⁻¹）を計算する。エネルギーは粒子1個当たりの運動エネルギー（MeV）。遮蔽・太陽粒子・銀河宇宙線・吸収線量はこの計算に含まない。惑星間空間には捕捉成分の曲線を描かない。

## 入力と軌道

[IRBEM 5.1.1](https://github.com/PRBEM/IRBEM/tree/IRBEM-5.1.1)（`d2a376cac3d4708b1e1642882c3b3489fd6fbbe1`）の AE8 MAX、AP8 MIN と Jensen–Cain 1960 の地磁気モデルを使う。電子 0.05–7 MeV、陽子 0.1–250 MeV の各41点。地磁気モデルとの組合せは [JERG-2-141](https://sma.jaxa.jp/techdoc.html) §9.3.1.2、表9-3 による。太陽活動の異なる設定で得た電子・陽子のモデル値であり、両者を同じ期間に観測した値ではない。

軌道は2023年1月1日 00:00 UTC から365日間の比較例。初期位相は0°。低軌道の地球半径は 6,371.2 km とし、円軌道を一次 J2 永年項で進める。

| CSV の軌道 | 条件 | 時間刻み |
| --- | --- | ---: |
| `iss` | 400 km、51.6°、初期昇交点赤経 0° | 60 s |
| `sso-800` | 800 km、98.6°、初期昇交点赤経 78.693634017°の比較用条件 | 60 s |
| `geo` | 地心距離 42,164 km、赤道上、東経140°固定 | 3,600 s |

800 km の条件は、[線量–深さ曲線](README-dose.md)の 600 km SSO とは異なる。実機の地方時を再現する計算ではない。

## 陽子の LET 参照線

陽子パネルの横軸は運動エネルギーのままとし、[GCR/SEP 計算の Si 表](README-spectra-validation.md)の `si-z1.csv` から電子的 LET が最大となる格子点に破線を引く。Geant4 11.5.0／QGSP_BIC_EMZ では約0.057 MeV、0.55 MeV·cm²/mg。AP8 MIN の入射エネルギー下端（0.1 MeV）より低い。一次陽子の直接電離の参照線であり、捕捉粒子のフラックスや核反応で生じる二次粒子の LET の上限ではない。

作図は `python3 analysis/model-plots/belt_plots.py analysis/model-plots/results/legacy-spectra.csv "$work/belt-sso-representative-60.csv" --proton-si "$work/gcr-si/si-z1.csv" --work "$work" --drawio "$drawio" --out "$work/spectra-belt.drawio.svg"`。

## 再現手順

IRBEM の取得とビルドは [線量–深さ曲線の再現手順](README-dose.md#再現手順)に従う。ライブラリのパスを `lib`、既存の作業ディレクトリのパスを `work` に設定し、リポジトリ直下から実行する。

```sh
python3 analysis/model-plots/belt_spectra.py "$lib" "$work/belt-spectra.csv"
python3 analysis/model-plots/belt_spectra.py "$lib" "$work/belt-spectra-half.csv" --half-step
```

`--orbit` で求める軌道を指定できる（複数回指定可）。CSV の出力先に既存ファイルは指定できない。GEO と ISS 類似軌道のフラックス・標本数の比較には、既存の `results/legacy-spectra.csv`、および半刻みの `results/legacy-spectra-half.csv` の同一条件を使う。

800 km SSO の刻み比較には `--orbit sso-800 --day 15 --day 106 --day 197 --day 288` を指定し、同じ4日で `--half-step` の有無を変えた。各日は2023年の通算日で、1月1日から進めた軌道のうち、その日の標本だけを使う。60秒では5,760点、30秒では11,520点。両方で正だったエネルギー点では、30秒値に対する60秒値の相対差の絶対値が、電子（40点）で中央値0.55%、最大1.42%、陽子（41点）で中央値0.39%、最大1.39% だった。この4日間の刻み比較は年平均の検証ではない。

IRBEM が返した非負の値を足し、全軌道標本数で割って、モデルが値を返した範囲での期間平均への寄与を求める。未定義値（−10³¹）や負の微分値を、実際のフラックスがゼロであるとはみなさない。`valid_samples` は非負の標本数で、そのうち `zero_samples` は数値ゼロの件数。`negative_samples` と `undefined_samples` は別に記録する。全点が未定義のエネルギーに対してゼロの曲線は描かない。刻みを半分にした結果と比較し、発散やモデル境界の不連続を確認する。短時間変動や方向分布の予測には使わない。
