# 陽子と α 粒子の阻止能・飛程・深さ方向のエネルギー付与

捕捉放射線の線量–深さ曲線については、[別の計算記録](README-dose.md)を参照。絶対線量には IRBEM 5.1.1 同梱の SHIELDOSE-2 2.10（1994年）を使う。当初の候補だった NASA CCMC の公開コードは1980年の SHIELDOSE であり、SHIELDOSE-2 ではない。

## 目的と入力

「粒子が物質に与えるエネルギー」のページの模式図と比較できるよう、一様な材料中の粒子輸送を計算する。試験の再現や部品の耐性判定には使わない。実験開始時のコミットは `50d22b148851591e75b7ab9ca50301c429bd5b2a`。この記録には IRENE による計算を含めない。

`conditions.json` は事前入力と判定基準。陽子 10、30、60 MeV と α 粒子 20、40、80 MeV を Al と Si に入射させる。すべて粒子全体の運動エネルギー。Geant4 の NIST 材料と、NIST SRD 124 の対応物質は、平均励起エネルギーが Al 166 eV、Si 173 eV。Al の密度は Geant4 で 2.699 g/cm³、NIST で 2.6989 g/cm³。Si は双方 2.330 g/cm³。比較する質量阻止能と CSDA 飛程は密度で規格化された単位を用いる。

## 事前基準

| 指標 | 基準 |
| --- | --- |
| CSDA 飛程の NIST との差の絶対値 | 陽子 5% 以下、α 粒子 8% 以下（全 12 条件） |
| 入射点での全質量阻止能の差の絶対値 | 陽子 8% 以下、α 粒子 12% 以下（全 12 条件） |
| 深さ曲線のピーク | 基準ビンの標準誤差 2% 以下。ビン幅・生成カット・最大ステップを半分にしたとき、ピーク深さの差が基準ビン幅以内 |
| 計算領域への感度 | 厚さと半幅を倍にしても、元の厚さの範囲で積分した平均付与エネルギーの差の絶対値が 1% 以下 |

差は `100 × (計算値 / 基準値 − 1)`。上限まで事象数を増やすのは統計誤差の条件が未達の場合に限る。幾何条件や阻止能で未達の場合は基準を変更せず、公開用の図の生成を停止する。

## 計算方法

- `QGSP_BIC_EMZ` は核反応を含む Geant4 の参照リストに EM Option 4 を組み合わせる。輸送では陽子と α 粒子について電離、散乱、核反応を扱う。Geant4 のログで粒子に登録された過程とパラメータを確認する。
- 電子阻止能は `G4EmCalculator::ComputeElectronicDEDX` の既定の非制限カット（`DBL_MAX`）、核阻止能は `ComputeNuclearDEDX` で求める。両者の和を密度で割った全質量阻止能の逆数を、100 eV から入射エネルギーまで対数等間隔 4,096 区間の台形則で積分する。100 eV 未満は含めない。格子を半分にした積分と、下端を約 1 keV に上げた積分の差を診断値として残す。CSDA 飛程は核反応を含む輸送での平均停止深さやピーク深さではない。
- 幾何の尺度 `R` は NIST の CSDA 飛程を材料密度で割って mm に換算し、2 桁に丸めた長さ。基準は厚さ `1.5 R`、半幅 `2 R` の有限平板。真空から垂直入射する単色ペンシルビームを用いる。ビン厚さは `R/100`、最大ステップはビン厚さの 1/5、二次生成カットはビン厚さの 1/10。真空への逃げは前面・後面・側面に分けて運動エネルギーを集計する。
- 深さビンごとに、横断面全体で一次粒子と二次粒子の付与エネルギーを事象単位で合計する。平均の標準誤差はビンごとに保存した事象数、和、二乗和から算出する。縦軸はビン幅で割った入射粒子あたりの MeV/mm であり、吸収線量でも LET でもない。層の数を増やした感度計算ではビン幅とともに生成カットと最大ステップも半減する。別に厚さ・半幅を倍にした領域でも計算する。
- `CLHEP::RanecuEngine`、独立な乱数種 10 組、各 10,000 事象を基準、細分、拡張の各条件で用いる。同じ組の種を条件間でそろえる。基準のピークの標準誤差が 2% を超える場合は各種に定数 1,000,003 を加えた組を追加し、各条件あたり最大 100 万事象まで繰り返す。出入りの確認では `付与量 + 逃げた運動エネルギー − 入射運動エネルギー` を記録する。核反応の Q 値や静止質量は集計しないため、この残差は厳密なエネルギー保存誤差ではない。

## 入手と実行

Geant4 11.5.0 は [CERN の正式リリース](https://geant4.web.cern.ch/download/11.5.0.html) のソースを使用する。取得アーカイブの SHA-256 は `4f2551bca6d6d6a22c4b1855e2dc79d3e33a488bc5085f74fffeb35e997b95a9`。環境は Ubuntu 22.04.5 LTS x86_64、GCC 11.4.0、CMake 3.22.1、Ninja 1.10.1、Python 3.12.16、curl 7.81.0。元のタグの `cmake/Modules/G4DatasetDefinitions.cmake` が指定する配布データ 12 件を取得した。各アーカイブの SHA-256 は `geant4-datasets.sha256` に記録した。

以下は実験用ディレクトリの中で実行し、`repo` にはこのリポジトリの絶対パスを設定する。NIST の一時ファイルと比較明細は公開用の出力先には置かない。

```sh
curl -fsSL https://gitlab.cern.ch/geant4/geant4/-/archive/v11.5.0/geant4-v11.5.0.tar.gz -o geant4-v11.5.0.tar.gz
printf '%s  %s\n' 4f2551bca6d6d6a22c4b1855e2dc79d3e33a488bc5085f74fffeb35e997b95a9 geant4-v11.5.0.tar.gz | sha256sum -c -
tar xf geant4-v11.5.0.tar.gz
cmake -S geant4-v11.5.0 -B g4-build-11.5.0 -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DGEANT4_INSTALL_DATA=ON -DGEANT4_BUILD_MULTITHREADED=OFF \
  -DCMAKE_INSTALL_PREFIX="$PWD/g4-install-11.5.0"
ninja -C g4-build-11.5.0 -j2
cmake --install g4-build-11.5.0
find g4-build-11.5.0 -type f -name '*.tar.gz' -print0 | xargs -0 sha256sum | sed -E 's@  .*/@  @' | LC_ALL=C sort -k2 | diff - "$repo/analysis/model-plots/geant4-datasets.sha256"
source g4-install-11.5.0/bin/geant4.sh
cmake -S "$repo/analysis/model-plots" -B a-transport-build -G Ninja \
  -DGeant4_DIR="$PWD/g4-install-11.5.0/lib/cmake/Geant4" -DCMAKE_BUILD_TYPE=Release
cmake --build a-transport-build --parallel 2
python3 "$repo/analysis/model-plots/measure.py" "$PWD" --binary "$PWD/a-transport-build/transport" --stopping-only
python3 "$repo/analysis/model-plots/measure.py" "$PWD" --binary "$PWD/a-transport-build/transport" --jobs 2
python3 "$repo/analysis/model-plots/collect.py" "$PWD" "$repo/analysis/model-plots/results"
python3 "$repo/analysis/model-plots/plots.py" "$PWD" --drawio "$drawio"
```

`measure.py` は NIST SRD 124 の公式 PSTAR／ASTAR から材料・粒子・エネルギーを指定して照合用の ASCII 表を取得する。検査では全質量阻止能の単位と CSDA 列の単位を確認し、射影飛程は合否に使わない。正規化した入力のハッシュを記録し、輸送の実行コマンドとツールが出した条件は組合せ・反復ごとの `.cmd`／`.log` に保存する。`plots.py` には draw.io 32.8.8 の実行ファイルの絶対パスを渡す。

## 阻止能・飛程の照合結果

`results/stopping-grid.csv` は Geant4 で計算した阻止能の格子。`results/summary.json` は NIST 入力のハッシュと12条件の判定を示す。全条件で CSDA 飛程と入射点の全質量阻止能が事前基準を満たした。次の差は Geant4 を NIST と比較した符号付き相対差で、各値を小数第2位に丸めた。

| 粒子 | CSDA 飛程の差 | 全質量阻止能の差 |
| --- | ---: | ---: |
| 陽子 | +0.02% ～ +0.61% | −0.40% ～ −0.08% |
| α 粒子 | −0.38% ～ +0.90% | −1.16% ～ +0.23% |

積分の下端を約 1 keV に上げた場合の差の絶対値は最大 0.016%、格子を半分にした場合は最大 0.00014% だった。入射点12条件で Geant4 の核阻止能は 0、NIST は正の値だった。Geant4 11.5.0 の `G4EmCalculator::ComputeNuclearDEDX` が呼ぶ `G4ICRU49NuclearStoppingModel::ComputeDEDXPerVolume` は、粒子の運動エネルギーを陽子質量と粒子質量の比で換算した値が、電荷数の二乗に 1 MeV を掛けた値を超えると 0 を返す。今回の12入射点はすべてこの条件に当たる。ただし積分格子の低エネルギー側では核阻止能は 0 ではない。

最初の阻止能計算では Geant4 の物理テーブルを構築する前に `G4EmCalculator` を呼んだため、`FindEmModel` で異常終了した。阻止能計算の直前に `G4RunManager::BeamOn(0)` で物理テーブルを初期化すると、同じ入力と基準で12条件を計算できた。

深さ曲線は12条件すべてが事前基準を満たした。ピークの標準誤差は最大 0.191%、細分化によるピーク深さの差は 0.25 基準ビン、領域を倍にしたときの積分差の絶対値は最大 0.040% だった。各条件の基準・細分・拡張の各設定につき10組、計10万事象を計算した。ビン・事象の集計は `results/bins.csv` と `results/events.csv`、最大差と合否の集計は `results/summary.json` に保存した。深さ曲線の図は「粒子が物質に与えるエネルギー」に掲載する。NIST と照合したのは阻止能と CSDA 飛程であり、深さ曲線の独立した実測との照合ではない。

## 出典と利用条件

- M. J. Berger ほか、NIST Standard Reference Database 124（NISTIR 4999）、[DOI 10.18434/T4NC7P](https://doi.org/10.18434/T4NC7P)、データ最終更新 2017 年 7 月。[表の方法と定義 §3.5](https://physics.nist.gov/PhysRefData/Star/Text/programs.html)、[免責事項](https://www.nist.gov/physical-measurement-laboratory/database-disclaimer)（2026 年 12 月 20 日確認）。表全体の再配布許諾は確認できていないため同梱しない。
- Geant4 Collaboration、[11.5.0 ソースタグ](https://gitlab.cern.ch/geant4/geant4/-/releases/v11.5.0)、[Physics List Guide](https://geant4.web.cern.ch/documentation/pipelines/master/plg_html/PhysicsListGuide/physicslistguide.html)、[Geant4 Software License](https://geant4.web.cern.ch/download/license.html)（2026 年 12 月 20 日確認）。Geant4 本体とデータセットは再配布しない。Geant4 は ICRU 系の阻止能情報を利用するため、この照合は独立した実測検証ではない。
