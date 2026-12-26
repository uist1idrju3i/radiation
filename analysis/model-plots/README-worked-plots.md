# 観測・遮蔽・SEE の計算例の図

```sh
python3 analysis/model-plots/worked_plots.py <作業ディレクトリ> --drawio <drawio実行ファイル> --out docs
```

- GOES-16： [NOAA NCEI の公開再処理データ](https://www.ngdc.noaa.gov/stp/space-weather/satellite-data/satellite-systems/goesr/solar_proton_events/sgps_sep2017_event_data/) の `se_sgps-l2-avg5m_g16_s20172440000000_e20172732355000_v2_0_0.nc`（2026年12月25日確認、SHA-256 `f5da29fe3a7dc3092a311a191ee015d6cb97773c6425e64214db2d0dab5fafb2`）。`L2_SciData_TimeStamp` は5分平均の開始時刻。2017年9月28日 UTC の `AvgDiffProtonFlux[:, 0, 0]`（−X、P1、1020–1860 keV）に `DiffValidL1bSamplesInAvg[:, 0, 0]` 秒を掛ける。`YawFlipFlag = 0`（直立）を確認する。フラックスが充填値・非有限・負、または有効秒数が0なら積算しない。品質選別では `DiffDQFdtcSum`、`DiffDQFoobSum`、`DiffDQFerrSum` がすべて0の5分枠だけを採用する。欠測秒は予定秒から選別前の有効秒を引いた値。4時間区間ごとの集計だけを `results/goes16-sgps-2017-09-28.csv` に保存する。フルエンスの単位は陽子 cm⁻² sr⁻¹ keV⁻¹。
- 遮蔽：`results/legacy-depth.csv` の GEO、1・5・9 mm Al、`total_Gy_Si`。同じ半球相当の曲線を使い、一様5 mm と1 mm・9 mm の50%ずつの重み付き和を比べる。
- SEE： [SEE 発生率の予測](../../docs/guide/see-rate-prediction/index.html#unmeasured) の架空条件のみ。
