# 技術ツールの計算基盤

ここは開発用の Cargo workspace です。公開サイトの技術ツールは、`scripts/build-tools.sh` が `docs/tools/lib/wasm/` に生成する WASM を使います。

## Rust のビルド設定

`tools/` で Cargo を実行すると、`rust-toolchain.toml` が指定する Rust 1.101.0 と WASM ターゲットを使います。配布用のビルドは `Cargo.lock` を固定し、取得済みの依存だけを使います。

[BeagleV-Fire の Rust 設定](https://github.com/uist1idrju3i/study-BeagleV-Fire/blob/768c1e78048635c1b7d2a1d3cbb5a6bfcf06a345/docs/build-options.md#rust-と-wasm-のビルド方針)を参考に、リリースでは整数のオーバーフロー検査を有効にし、シンボルを除去します。Fat LTO、単一コード生成単位、パニック時の中断を使い、増分コンパイルとデバッグ用の表明は無効にします。ブラウザーへ配る WASM はサイズを優先して `opt-level = "z"` とします。Linux ELF のリンカーオプション、RISC-V 用 CPU 設定、`no_std` 用の WASM ターゲットは適用しません。Rust 1.101 の `trim-paths = "object"` で、配布物にビルド環境の絶対パスが残るのを防ぎます。

計算用クレートでは `unsafe` を禁止します。WASM ABI の例外は固定した公開名を付けるためのモジュールだけです。Rust 1.98 以降のランタイムシンボル検査と 1.99 以降の生ポインター借用検査も使います。CI はホストと WASM の両方で Clippy を実行します。

## 数値の扱い

物理量は IEEE 754 の倍精度（`f64`）に固定します。事象数は整数 `u64` とし、JSON では JavaScript が大きな整数を丸めないよう十進文字列にします。事象数を断面積に換算するときだけ `f64` に変換し、2^53 を超える数では丸めがあり得ます。材料・単位は型とフィールド名で区別します。有限値のみ受理し、丸めによるゼロへの消失やオーバーフローを検出した場合はエラーにします。

0件の点推定は0、未観測は数値なしです。0件の片側 Poisson 上限は、50・90・95・99% のとき、入力を正確な十進プリセットとして扱い、定数と除算の数値包絡を返します。この包絡は統計的な区間ではなく、上限値の計算誤差を表します。他の信頼水準は `ln_1p` で計算し、数値包絡なしとします。傾斜換算は薄い平行層の貫通・一様照射を仮定し、角度は法線から 0° 以上 90° 未満です。高角度での適用性は別に確認してください。

将来、微小差分、長い総和・数値積分には、まず安定な式・補償和・誤差評価を選びます。厳密な換算定数には有理数、誤差保証には区間、境界の参照値には多倍長を使い分けます。公開計算で一律により広い浮動小数点型を採用する予定はありません。

## WASM ABI（試作）

`tools/` で `cargo build --locked --release --target wasm32-unknown-unknown -p rad-wasm` を実行し、外部 import のないモジュールを `WebAssembly.instantiate(bytes)` で初期化します。ネットワーク経由で読む方法はこの基盤に含めません。

- `alloc(byteLength)` は入力領域のポインタを返します。上限 256 KiB、同時に1つ。拒否は0。ホストは確保した長さだけ書き込みます。`dealloc(ptr)` で解放します。
- 各関数は入力ポインタと UTF-8 バイト数を受け取り、出力ポインタを返します。`result_len()` は出力バイト数です。出力は次の処理要求まで有効で、ホストはメモリが伸びる可能性を考慮し、処理後に `memory.buffer` から読みます。
- 出力は `{"ok":true,"result":...}` または `{"ok":false,"error":"..."}` の UTF-8 JSON。計算の失敗時に部分結果は返しません。
- `rad_see_eval` は `{"op":"sweep","confidence":0.95,"points":[{"energy_mev":200,"fluence_cm2":10000000,"observation":{"status":"observed","events":"0"}}]}` または `{"op":"tilt","angle_deg":60,"let_mev_cm2_mg_si":10,"beam_fluence_cm2":10000000}` を受け取ります。未観測は `{"status":"unobserved"}`。スイープは陽子エネルギーをダイ到達時の MeV、断面積の規格化を device 単位とし、入力順で最大1024点を処理します。
- `rad_drawio_svg` と `rad_csv_export` は `op` を除いたスイープ入力を受け、編集可能な SVG または CSV を文字列で返します。
- `rad_fluence_eval` は `Radiation::Fluence.new` が組み立てた区間と任意の線量・電流換算の条件を受け、結果、CSV、編集可能な SVG をまとめて返します。不感時間中のフルエンスは全入射にのみ加算します。電流の検算例：電荷数1、面積2 cm²、1.602176634 pA なら 5 × 10⁶ cm⁻² s⁻¹（テストの絶対許容差 10⁻⁸）。電気素量は [BIPM の SI 定義](https://www.bipm.org/en/measurement-units/si-defining-constants)に従います。
- `rad_ruby_highlight` は Ruby ソース文字列そのものを受け、エスケープ済み文字列と固定クラスの span だけを返します。ハイライトはツール用の字句表示で、Ruby 全文法の構文解析とは異なります。
- `rad_tid_eval` は `Radiation::TID.new` のブロックに追加した1〜32件の条件から、結果、CSV、編集可能な SVG をまとめて返します。入力材料を保ったまま線量の単位を換算し、異なる吸収材料の線量を比較しません。
- `rad_ddd_eval` は `material`、`reference`（対象材料・粒子・エネルギー・NIEL）、`bins`（粒子・代表エネルギー・積算フルエンス・NIEL、1〜64件）を受け、結果、CSV、再実行できる Ruby、編集可能な SVG を返します。全ビンと参照で同一材料と NIEL の定義を使います。

- `rad_see_rate_eval` は `Radiation::SEERate.new` の仕様（`axis`、`device_count`、任意の `mission_days` または `mission_years`、`poisson`、`response`、`bins`）を受け、結果、CSV、Ruby、編集可能な SVG を返します。1年は365.25日です。入力は全方向に規格化済みの値に限ります。測定点の間または指定した Weibull の適用範囲だけを評価します。微分フラックスは各ビン内で一定とみなし、評価範囲に入る幅を掛け、その区間の中央で断面積を求めます。期間フルエンスではビン中心で断面積を求めます。範囲外へ外挿せず、評価済みの合計と未評価のスペクトルの割合を分けて返します。
- SEE 発生率の検算例（任意の入力値）：微分フラックス 50 cm⁻² s⁻¹ MeV⁻¹、幅 2 MeV、断面積 10⁻⁷ cm²/台、期間 1,000 s、1台なら、評価済みの発生率は 10⁻⁵ 件/s/台、期待件数は 0.01 件、独立なポアソン事象を仮定した1件以上の確率は約 0.009950166250831947 です。独立 WASM 検査の絶対許容差は発生率で 10⁻²⁰、期待件数と確率で 10⁻¹⁷。Gappa は指定範囲の積の丸め誤差を評価し、Kani の確率ハーネスは `exp_m1` の値域を仮定します。補間、数学関数、環境モデルの妥当性を証明するものではありません。

## mruby WASM（試作）

リポジトリの最上位で次を実行します。ビルド済みの同じ SDK を使う場合は `RAD_EMSDK_ROOT` にそのルートを指定します。

```sh
git submodule update --init --depth 1 -- vendor/emsdk vendor/mruby
git -C vendor/mruby submodule update --init --depth 1 -- mrbgems/mruby-compiler/lib/prism
scripts/build-mruby-wasm.sh
(cd tools && cargo build --locked --release --target wasm32-unknown-unknown -p rad-wasm)
node --test tools/mruby-wasm/rad_mruby.test.mjs
```

`Radiation::SEE.new(confidence: 0.95)` にブロックを渡し、`see.point(energy_mev:, fluence_cm2:, events:)` で点を加えます。事象数は非負整数または十進文字列で指定し、未観測は `nil` にします。点を追加しなければ空のスイープになります。`see.tilt(let_mev_cm2_mg_si:, beam_fluence_cm2:, angle_deg: 0.0)` はスイープとは別の斜入射条件を設定します。最後の式が返したオブジェクトを JSON に変換し、物理量の範囲検証と計算は Rust が行います。以前の `Radiation::SEE.sweep` などが返す仕様も引き続き読み込めます。ホストはスイープに `op: "sweep"` を加えて `rad_see_eval` に渡し、出力関数には元の仕様を渡します。斜入射の仕様には `op: "tilt"` が含まれます。

`see.weibull(sigma_sat_cm2:, e_th_mev:, w_mev:, s:)` は陽子エネルギーに対する手入力の曲線を設定します。しきい値では断面積は0、しきい値に幅を足したエネルギーでは飽和値の約63.2%です。`see.fit_weibull` は正の観測断面積だけを使い、対数断面積の残差平方和を最小にする組を有限の候補から選びます。これは参考フィットで、係数の一意性や信頼区間は保証しません。

生成した `tools/target/mruby-wasm/rad-mruby.mjs` の既定 export で初期化します。ホストは `HEAPU8` の `_rad_input()` が示す位置に UTF-8 ソースを書き込み、`_rad_run(byteLength)` を呼びます。出力は呼び出し後の `HEAPU8` から `_rad_output()` と `_rad_output_len()` を使って読み、次の実行前にコピーします。`puts`、`print`、`p` の出力と例外の詳細は別のバッファーに保持し、ファイルや標準出力には書き込みません。実行ごとに VM を作り直し、状態は共有しません。

```ruby
Radiation::TID.new do |tid|
  tid.dose(material: :si_o2, value: 1, from: :krad, to: :gy)
  tid.areal_density(density_g_cm3: 2.7, thickness_mm: 1)
  tid.ionizing_estimate(material: :si, let_mev_cm2_mg: 10, fluence_cm2: 1e7)
  tid.margin(material: :si, shielding_mm: 1, design_dose: 40, design_unit: :gy, rdm: 1.5,
             tested_dose: 6, tested_unit: :krad, tested_material: :si, output_unit: :krad)
end
```

ブロック内のメソッドは条件を順に追加し、同じオブジェクトを返します。指定のない試験線量は `nil` で、必要線量だけを計算します。試験線量を入れる場合は吸収材料も必要です。遮蔽厚は予測条件の記録で、輸送は計算しません。試験・ロットの根拠と設計条件は[設計マージンの解説](../docs/guide/tid-assessment-and-design-margin/index.html)を参照してください。

マージンの予測線量・試験線量・表示単位は個別に指定できます。指定がなければ Gy です。CSV と JSON には表示単位の値と Gy 換算値を残します。保存済み Ruby の `design_gy:` と `tested_gy:` も Gy として使えます。必要線量との比較では、丸め誤差を吸収するため、Gy 換算値の差が8 ULP以内なら同じ線量水準と見なします。これは線量測定の許容差ではありません。

換算の参照値：1 krad(SiO₂) = 10 Gy(SiO₂)、2.7 g/cm³ × 1 mm = 0.27 g/cm²。質量 LET 10 MeV·cm²/mg、フルエンス 10⁷ cm⁻² なら 16.02176634 Gy（絶対許容差 10⁻¹³ Gy）。`1.602176634 × 10⁻⁷` は [BIPM の電気素量の定義](https://www.bipm.org/en/measurement-units/si-defining-constants)と MeV・mg の接頭語に基づく係数です。電離阻止能が層内でほぼ一定で、入力が同じ材料と照射面を基準とする場合の概算です。

入力は 64 KiB、出力は 192 KiB、スイープは 1024 点、命令数は 100 万、WASM メモリは 32 MiB が上限です。戻り値は成功（0）、入力長不正または NUL あり（1）、構文エラー（2）、Ruby 実行エラー（3）、仕様の形または値の型が不正（4）、VM 初期化エラー（5）、命令数超過（6）です。失敗時は部分出力を返しません。命令数の上限は構文解析やネイティブ処理の所要時間を制限しません。公開時は Worker の強制停止で実時間の上限も設けます。

## 検証

DDD の算術検算 (例)：10 MeV の陽子に `1e8 cm⁻²`、NIEL に `0.005 MeV·cm²/g` を入力すると `5e5 MeV/g`。同じ Si に対し、1 MeV の電子と参照 NIEL `0.002 MeV·cm²/g` を指定すると `2.5e8 cm⁻²`（絶対許容差 0.000001 cm⁻²）です。NIEL は算術検算用で、物性値ではありません。物理モデルの前提は[変位損傷の解説](../docs/guide/displacement-damage/index.html)を参照してください。 `gappa tools/proofs/ddd-niel.g` は記載範囲内の単一ビンの積、参照での除算、NIEL 比の丸め誤差を検証します。補償和全体や NIEL の物理的な妥当性は対象外です。

`cargo fmt --all -- --check`、`cargo clippy --workspace --all-targets -- -D warnings`、`cargo test --workspace` を実行します。上記の WASM ビルド後に `python3 checks/verify_wasm.py` で実際の WASM、包絡、CSV、SVG の構造を検査します。Node.js は検査での WASM 実行にだけ使います。

### 形式検証

`tools/` で次を実行します。CI では Kani と既存の `see-division.g` を実行します。

```sh
cargo install --locked kani-verifier --version 0.69.0
cargo kani setup
cargo kani --workspace -Z stubbing
gappa proofs/see-division.g
gappa proofs/tid-products.g
gappa proofs/shielding-interp.g
gappa proofs/see-rate.g
gappa proofs/star-interp.g
```

- Kani は全 binary64 入力について各物理量のコンストラクターが受理する範囲と、妥当な照射条件で未評価の観測に推定値が付かないことを検査します。0件上限は4つの信頼水準とフルエンス 1・2 cm⁻²、観測ありの断面積は事象数 1〜256 とフルエンス 1・2 cm⁻² を検査します。斜入射では正で1以下の余弦を仮定し、限定した入力で除算と積の結果を検査します。三角関数自体の証明ではありません。
- Gappa はフルエンス `[2^-20, 2^67]`、binary64 に変換済みの事象数 `[1, 2^64]`、0件上限の分子 `[0.5, 5]` について、最近接・偶数丸めでの除算結果が正の有限値となり、相対丸め誤差が `2^-53` 以下であることを検査します。整数から binary64 への変換、分子の対数、物理モデルの妥当性、配布 WASM と Rust ソースの等価性は証明の対象外です。
- 正の有限フルエンスでも、除算結果がオーバーフローしたり丸めでゼロになったりする場合があります。実装はそのとき値でなくエラーを返します。Kani が未評価と区別する0件分岐で保持するのは上限と信頼水準で、点推定の0は出力への変換時に付けます。
- TID の Kani 検査は材料不一致とゼロ密度の拒否、整数 RDM 1〜255 の格子で必要線量が有限・非負かつ単調になることを対象とします。Gappa は証明ファイルの入力区間で係数の binary64 化後の積の丸め誤差が相対 `2^-51` 以下であることを検査します。TID の物理モデル、入力の測定誤差、格子外の単調性を証明するものではありません。
- 遮蔽曲線の Kani 検査は深さの単位の排他性、正規の正値に限る線量の検査、2点の整数深さ格子での探索と補間係数の単調性を対象とします。Gappa は指定区間で、補間係数と対数差との積の演算誤差を検査します。対数・指数関数の誤差や輸送モデルの妥当性は証明の対象外です。

## NIST STAR 質量阻止能・CSDA 飛程

`rad_star_eval` は `Radiation::STAR.new` が組み立てた粒子・材料・1～64件のエネルギー・任意の板を受け取り、結果と CSV、Ruby、DrawIO 図を返します。モデルは [NIST STAR 1.2](https://physics.nist.gov/PhysRefData/Star/Text/download.html) の ESTAR、PSTAR、ASTAR。材料は Al、Si、液体の水です。Al 中の10 MeV 陽子の公式 PSTAR 出力は、全質量阻止能 33.76 MeV·cm²/g、CSDA 飛程 0.1705 g/cm² です。WASM の節点テストはこの値と完全一致します。

公式 Fortran の標準出力を節点とします。PSTAR と ASTAR は元の節点間を対数エネルギーで4等分し、3点を補います。ブラウザーでは対数線形補間だけを行います。密度は各 NIST 組成ファイルの値です。残存エネルギーは、同じ材料の CSDA 飛程から板の面密度を引き、残った飛程から逆引きします。板がない場合、板中で停止と推定される場合、正の残存飛程が表の下限未満の場合を区別します。散乱、ばらつき、二次粒子、線量は対象外です。

リポジトリの最上位で、`gfortran` を使って表を再生成、またはビルド済み WASM と比較できます。アーカイブの SHA-256、加工内容、配布条件は [第三者通知](../THIRD_PARTY_NOTICES.md) に記載しています。

```sh
python3 tools/checks/star_reference.py /path/to/STAR.tar.gz
python3 tools/checks/star_reference.py /path/to/STAR.tar.gz \
  --wasm tools/target/wasm32-unknown-unknown/release/rad_wasm.wasm
```

比較では元の節点と、対数エネルギーで節点間を8等分した奇数位置を使います。全組合せで質量阻止能は5,004点、CSDA 飛程は4,044点を比較しました。ESTAR の任意エネルギー出力には飛程がないため、ESTAR 飛程は標準節点だけです。最大相対差は質量阻止能 0.188%、飛程 0.082%。補間差の検査であり、資料の物理的な不確かさを表す値ではありません。Kani は厚さ換算の入力と2節点の整数格子での探索を検査します。Gappa は対数値を与えた場合の減算・除算・乗算を検査し、対数・指数関数自体は対象外です。

## IGRF-14 地磁気・双極子近似

`rad_igrf_eval` は十進年 `year` と1～64件の `points` を受け取ります。
`Radiation::IGRF.new(year: 2025.0) { |m| m.point(lat_deg: 35.0, lon_deg: 139.0, alt_km: 500.0) }`
で同じ条件を指定できます。引数 `coordinates` の既定値は `:geodetic`（WGS 84 楕円体からの高度）です。
`:geocentric` は地心緯度と、地心距離から IGRF の基準半径6,371.2 kmを引いた高度を使います。
どちらも東経が正です。入力範囲は十進年1900.0～2030.0、地心距離3,485 km超です。

主磁場は IAGA の IGRF-14 係数を元期間で線形補間し、2025.0年以降は年変化の予測係数を加えて求めます。
双極子磁気緯度を λ、基準半径を `a`、地心距離を `r`、一次係数の大きさを `B₀` とすると、
双極子 L は `(r/a) / cos² λ`、Størmer の鉛直遮断剛性は `c B₀ a (a/r)² cos⁴ λ / 4`（SI 入力で V）です。
双極子軸上で有限の L が求まらない場合は未定義です。全磁場による磁力線・粒子の追跡は行いません。

[NOAA 配布の参照 Fortran](https://www.ngdc.noaa.gov/IAGA/vmod/igrf14.f) とビルド済み WASM は、
リポジトリの最上位で次のように比較できます（成分・強度ごとの絶対許容差は 1 nT）。

```sh
python3 tools/checks/igrf_reference.py /path/to/igrf14.f \
  tools/target/wasm32-unknown-unknown/release/rad_wasm.wasm
gappa tools/proofs/igrf-field.g
```

2025.0年・測地緯度35°・東経139°・高度500 km では、参照プログラムの整数表示は
北24,089 nT、東−2,552 nT、下27,618 nT、全磁力36,736 nTです。
13元期・20条件（測地・地心）を比較し、最大絶対差は0.017 nT未満でした。
Kani は元期と座標の入力、一部の磁場成分から求める強度の値域（`hypot` の値域を仮定）を検証します。
Gappa は定義した入力区間で、元期からの経過年を与えた場合の係数補間の丸め誤差を検証します。
いずれも磁場の物理的な不確かさや双極子近似の精度を検証するものではありません。

## NASA AE-8 / AP-8

`rad_ae8_ap8_eval` は `model`（`ae8_min`、`ae8_max`、`ap8_min`、`ap8_max`）、`l_shell`、`b_b0`、`energies_mev` を受け取ります。L は 0 超～15.6、B/B₀ は有限の 1 以上です。エネルギーはマップの範囲内で重複なく1～64件指定します。積分フラックスはエネルギーの昇順で返し、NASA の参照実装が 0 を返す点では、物理的に粒子がいないとはみなさず `null` を返します。

微分フラックスは、隣り合う2点の積分値の差をエネルギー幅で割った区間平均です。最後の点、積分値がそろわない区間、積分値が増える区間では `null` です。マップに微分フラックスの表はありません。

固定コミットの [NASA 参照 Fortran](../THIRD_PARTY_NOTICES.md#nasa-ae-8--ap-8-radbelt) を取得し、WASM のビルド後にリポジトリの最上位で比較します。

```sh
python3 tools/checks/ae8_ap8_reference.py /path/to/trmfun.f \
  tools/target/wasm32-unknown-unknown/release/rad_wasm.wasm
gappa tools/proofs/ae8-ap8.g
```

AE-8 と AP-8 の4マップを、L 13点、B/B₀ 7点、エネルギー15点または17点の計5,824条件で比較します。参照値が正の条件では相対差の許容値を 0.1% とし、参照値が 0 の条件では WASM の積分値が `null` になることを確かめます。Kani と Gappa の対象は入力範囲や区間平均の演算です。マップ全体の単調性や物理的な精度は証明しません。

## SHIELDOSE-2

`rad-shieldose2` は IRBEM の SHIELDOSE-2 v2.10 を Rust に移植したものです。陽子と電子・制動放射を別々に評価します。入力した各スペクトルの両端を301点の計算格子の両端にそろえ、参照実装の計算規則を適用します。陽子スペクトル2種の範囲が異なる場合も、格子を成分ごとに設定します。

固定版の Fortran は `tools/crates/rad-shieldose2/upstream/` にあります。出典、SHA-256、ライセンスは [第三者通知](../THIRD_PARTY_NOTICES.md#irbem-shieldose-2) を参照してください。WASM をビルドしたあと、リポジトリーの最上位で次を実行します。

```sh
python3 tools/checks/shieldose2_reference.py
gappa tools/proofs/shieldose2.g
python3 tools/checks/package_shieldose2_source.py
```

参照比較は球線量の出力配列を呼び出し前に NaN で初期化して、参照版が書き込まなかった値を検出します。書き込んだ値は絶対差・相対差を記録し、参照版のゼロは完全一致で検査します。未書き込み要素と、それを含む合計は Rust で未評価とします。Gappa は mm から面密度への換算の丸め誤差を検査し、輸送モデルや線量全体の精度は対象外です。

## 遮蔽厚・面密度・線量曲線比較

`rad_shielding_eval` は `material`、`unit`、出力の深さの単位 `axis`、`curves`、`queries` と、任意の `density_g_cm3`、`target` を受け取ります。曲線点の `depth` と比較深さは `al_mm` または `areal_g_cm2` の片方を持ちます。曲線は共通の吸収材料と線量単位で入力し、厚さと面密度を換算するときは Al の密度が必要です。

節点の線量は入力値をそのまま返します。節点の間では線量の対数を深さに対して直線補間します。比較深さが曲線の範囲外なら `out_of_range` を真とし、線量は返しません。目標線量を RDM で割った値以下になる最初の深さを探します。その深さより先での線量は保証しません。曲線の両端と目標線量の上限を比較するときは、丸め誤差を吸収するため、差が `1e-12 × max(|境界値|, 1)` 以下なら同じ値として扱います。Ruby では `Radiation::Shielding` の `curve` ブロックに `point` を追加し、`query` と `target` で比較条件を設定します。
