# R3V 光と霧の実験室

[デモ](https://tomosud.github.io/r3v-lab/) · [原著](https://michaelmoroz.github.io/Fast-Real-Time-Volumetric-Fog-Caustics-R3V/)

## 水面

[Mykhailo Moroz 氏の記事に埋め込まれた水面デモ](https://github.com/MichaelMoroz/michaelmoroz.github.io/tree/3d396c11937d280fba4206b44fbd8e4cede00c26/r3v) を使用。upstream の player.js と water 内の GLSL 6 件は同コミットの Git blob と一致。リポジトリ付属の [MIT License](upstream/LICENSE) を同梱。外側の main.js が起動、ボタンと処理時間の表示を担当する。波動と制御、光束、ボクセル、散乱、最終画像の全パスを実行する。初回コンパイルには時間がかかる。WebGL 2、EXT_color_buffer_float、OES_texture_float_linear が必要。

## プリズムとガラス球

[Laser Fog, No Noise](https://www.shadertoy.com/view/Ncjfzz) は外部プレーヤーで参照できる。アクセス制限を受ける場合がある。ローカルのプリズム版は記事を基にした独自実装で、原作との一致は未確認。

- optics.js は白色光を 410–690 nm に分け、[SCHOTT N-BK7](https://www.edmundoptics.co.uk/ViewDocument/schott-n-bk7-optical-glass-datasheet-en.pdf) の Sellmeier 式で屈折率を求める。初期設定は分散を 550 nm 基準で 8 倍に強調。色変換は近似 RGB 感度曲線。反射はフレネル分岐と全反射を含み、光量 0.00001 以下、反射上限、経路長制限で打ち切る。
- glass.js は 3D ブロックに光線区間の候補を登録し DDA で探索。半径 3 セルの K、有限区間の角度、Simpson 3/8 則、F0 と F1 の解析補正、隣接波長間のガウス積分を使用。複数ブロックを通る同一光線の寄与は最近点を含むブロックで一度だけ加算する。
- 散乱キャッシュは隣接 6 方向への拡散を 16 回反復する近似。無限反射の厳密解ではない。カメラは RGB 3 波長でガラスの反射と透過を追跡し微弱経路を打ち切る。室内形状、照明、カメラ、光源の位置は独自設定。
- 右上の単位は ms。CPU は光路生成と 3D 分割、GPU は格子生成、多重散乱、視線追跡。GPU タイマー非対応時は命令送信時間。視点変更だけなら固定格子を再利用。ドラッグ中は解像度を一時的に下げ、静止後に再描画。全探索は高負荷。
- 旧版は classic.html に保存。

## 検証

Node.js 22 以上で `node test.mjs` を実行。ローカル表示は `python -m http.server 8000 --bind 127.0.0.1` で起動し http://127.0.0.1:8000/ を開く。WebGL 2 の Chrome で水面 5 パス、プリズム分光、空間分割と全探索を比較。初期視点の計測表示より下の領域で RGB 各チャンネルの平均絶対差は 8 bit 換算 0.001 未満。原作との画像比較ではない。
