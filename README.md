# Polaroid 3D · Instant Film Studio

一个纯前端、零后端、手机端丝滑运行的 **3D 拍立得 / Instax 交互相纸工坊**。上传照片即可实时显影、倾斜查看高光与哑光边框的真实材质差异、翻面写下祝福语，并一键导出**完全离线可互动的单文件 HTML** 发给朋友打开把玩。

在线预览（启用 GitHub Pages 后）：[https://ssomemax.github.io/Polaroid_3d/](https://ssomemax.github.io/Polaroid_3d/)

---

## 核心特性

- **4 种标准物理相纸尺寸（严格按 mm 比例建模，`0.42 mm` 真实相纸厚度）**
  - **instax mini**：相纸 `54 × 86 mm`，画面 `46 × 62 mm`
  - **instax SQUARE**：相纸 `72 × 86 mm`，画面 `62 × 62 mm`
  - **instax WIDE**：相纸 `108 × 86 mm`，画面 `99 × 62 mm`
  - **Polaroid 600 / SX-70 / i-Type**：相纸 `88 × 107 mm`，画面 `79 × 79 mm`
- **单 Pass 双材质 WebGL 渲染（专为移动端流畅度优化）**
  - **画面窗**：高光塑料覆膜反光 + 3px 内凹斜边阴影
  - **相纸边框**：细腻哑光纸纹与多色边框（经典白、复古暖白、磨砂黑、樱花粉、鼠尾草绿、雾霾蓝）
  - **金属 / 全息字迹**：支持马克笔、烫银、烫金、全息镭射反光
- **12 秒化学显影动画 & 摇晃加速**
  - 支持鼠标/触控拖拽晃动或手机陀螺仪加速显影
- **正反面互动与实时编辑**
  - 正面下巴手写题字 + 角落石英日期印记，背面支持浅白手写背 / 经典黑背与多行留言
  - 纯图形圆形悬浮 Dock（翻面、重播显影、手机端体感光影）
- **纯前端一键导出单文件 HTML**
  - 将压缩后的照片、相纸参数与精简版 `viewer.min.js` 运行时打包为单个 `.html` 文件，发给收件人即可直接离线互动预览

---

## 本地开发与手机预览

需要 Node.js 20+：

```bash
# 1. 安装依赖
npm install

# 2. 构建 Studio 与导出用的精简浏览端 (dist/)
npm run build

# 3. 本地启动预览服务（默认 http://127.0.0.1:18766/）
npm run serve

# 如需在同一 Wi-Fi 下用手机直接访问调试：
node serve.mjs 18766 0.0.0.0
```

---

## 目录结构

```text
├── build.mjs             # esbuild 双产物构建（viewer.min.js + studio.min.js + dist/index.html）
├── serve.mjs             # 本地静态预览服务器
├── package.json
├── assets/
│   ├── fonts/            # Caveat 手写字体 (SIL OFL)
│   ├── licenses/         # 第三方开源许可
│   └── sample.jpg        # 内置默认示例照片 (CC0)
└── src/
    ├── formats.js        # 4 种标准相纸 mm 参数与视觉预设
    ├── composer.js       # Offscreen Canvas 照片裁切、滤镜、文字与材质遮罩合成
    ├── shaders.js        # 单 Pass 双材质、显影曲线与箔膜反光着色器
    ├── stage.js          # 轻量 3D 圆角相纸舞台与触控/陀螺仪交互
    ├── viewer.js         # 独立单文件导出体运行时入口
    ├── exporter.js       # 纯前端组装并下载独立可互动 HTML
    └── studio.js         # 手机优先的编辑与预览界面
```

---

## 致谢与许可

- 本项目基于 MIT 协议开源，详见 [`LICENSE`](LICENSE)。
- 3D 渲染体验与着色器设计灵感来自 Ann Nguyen 的 [interactive-greeting-card-skill](https://github.com/annnguyentt/interactive-greeting-card-skill)。
- 依赖与字体许可：
  - [three.js](https://threejs.org)（MIT License）：[`assets/licenses/three.js-LICENSE.txt`](assets/licenses/three.js-LICENSE.txt)
  - [Caveat](https://fonts.google.com/specimen/Caveat)（SIL Open Font License）：[`assets/licenses/Caveat-OFL.txt`](assets/licenses/Caveat-OFL.txt)
