# excalidraw-extensions

在已有的 Excalidraw 画布里，用原生文字工具混排文字和 LaTeX，或插入可以解组的手绘雷达图。可以直接导入[公式示例](examples/formulas.excalidraw)或[雷达图示例](examples/radar.excalidraw)。

这是独立维护的第三方组件库。Git 标签采用 `vX.Y.Z`。

从 0.1.2 开始，新建雷达图的轴半径固定为 164 个场景单位，名称和数值默认使用 Excalidraw 中号字（20）。旧图加载后保持原尺寸。编辑数据不再需要点「应用」。本版沿用 0.1.1 的普通 HTTP 新建修复。

## 快速试用

在项目目录运行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。默认是 `http://127.0.0.1:5177/`，遇到端口占用会自动顺延。服务只监听本机，没有后端代理。依赖安装完成后，字体从本机提供，包括 Excalifont 和中文回退字体。浏览器不需要访问外网。

要从空画布试用打包版本，另开终端运行 `npm run try:pack`。该命令会在项目的 `.local/` 中创建新目录，安装刚打包的 tgz 并启动生产预览。它只有官方 React 画布和扩展，不读演示页保存的内容，也不会自动保存或缩放。窗口标题显示实际安装的版本，地址以终端输出为准。

### 数学公式

在 `npm run try:pack` 输出的地址末尾加 `?math=1`，可直接双击三组原生文字示例，查看或修改公式源码。

按 **T**，点击画布，输入或粘贴下面任意一行。点空白处结束编辑，双击文字再次修改完整原文。一个文字框可以包含多条公式。

```text
面积是 $\pi r^2$，直径是 $2r$
$$\frac{a+b}{c}$$
欧拉公式 \(e^{i\pi}+1=0\)
$$\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\textcolor{#6741d9}{\pi}}$$
\[\begin{pmatrix}1&2\\3&4\end{pmatrix}\]
```

- 单个 `$` 配对用于行内公式，双美元符号和 `\[…\]` 支持跨行。未加分隔符的文本按原样显示。粘贴时要保留分隔符。
- 独立的自动宽度文字在退出编辑后按排版结果调整原生选框。点选、拖动和双击使用这个范围。与其他文字、线条及图形重叠时，可以在原生工具栏内置顶或置底。
- 左栏仍可调整字体、字号、颜色和对齐。选择 Excalifont 或 Virgil 时，Formel 根据 CuteNote 的字形尺寸排版并绘制透明 SVG。未单独着色的部分跟随原生描边色。移动、复制、删除、撤销和重做都使用原生操作。
- 采用 MathJax 4.1.3 的 base、ams 和 color 模块，支持常见分式、根式、上下标、求和、积分与矩阵。局部颜色可用 `\textcolor{#6741d9}{x}` 或 `{\color{teal}x}`。每个文字框最多处理 4096 个 UTF-16 码元和 64 个文字或公式片段。超出限制时保留原文。
- 右下角的书本图标打开「扩展帮助 → 数学公式」。支持按命令名或中文名称搜索，点击示例复制包含分隔符的完整写法。剪贴板不可用时会选中示例以便手动复制。原生问号仍打开 Excalidraw 帮助。
- 在公式里写普通文字可用 `$\text{面积 sdf}=\pi r^2$`。只有部分命令可以嵌套在 `\text{}` 内。输入错误时保留有问题的原文，其他公式照常排版。红色波浪线和气泡只显示在可编辑的画布上。宏展开、手动限宽、特殊换行等情况下，定位可能只精确到公式段。

MathJax 解析 LaTeX 并定位语法错误。退出编辑后，扩展将经过筛选的 MathML 交给 Formel 0.5.1，使用 CuteNote Regular 0.2.0 的 OpenType MATH 数据生成字形轮廓。移动和缩放会复用同一份排版结果。WebAssembly 和 TTF 都内嵌在 ESM 包内，首次需要手写公式时才初始化。无需安装 TeX。

当 WebAssembly 不可用，或公式包含 CuteNote 缺少的字形（如 `\text{中文}`）时，该段优先回退到浏览器 MathML。普通字体、特殊字母变体及部分无法区分的希腊字母组合使用 MathJax SVG。罕见字符的效果取决于本机字体。严格的内容安全策略可能禁用 WebAssembly 或样式内的本地 WOFF2 回退字体。原始授权随包提供，见 `dist/CuteNote-OFL.txt`、`dist/Formel-LICENSE.txt` 和 `dist/Formel-THIRD_PARTY.md`。

### 本地运行

扩展只在当前页面内计算。公式模块与数学字形以静态依赖随应用打包，不从 CDN 取资源，不请求后端，不上传文字或图纸。禁止通过公式加载额外宏包、图片和链接。扩展不接管宿主或 Excalidraw 的资源策略。要让整个页面离线运行，还需像本项目的演示页一样提供本地引擎字体，接入方法见下文。

### 雷达图

- 在右上角选择「增强工具 → 雷达图」。侧栏顶部的四格图标是增强工具，书本图标打开原生素材库，放大镜打开搜索。点击整行「雷达图」即可插入。点击空白处隐藏控件，点文字或外框以内的任意位置即可选中整组，包括网格之间的空白。外框以外的选框留白不参与命中。
- 拖动圆点改变数值，松手提交一次。按 Esc 或取消指针操作可放弃拖动。用原生撤销和重做回看结果。
- 选中雷达图后直接点击名称或数字即可输入，拖动文字则移动整组。回车或移开焦点提交，Tab 跳到下一项，Esc 取消。输入时图形跟随预览，非法值不会写入图纸。多个顶点重叠在零点时，可分别点击对应的数字修改。
- 选中完整雷达图后，图旁直接显示网格层数、显示数值、添加维度和维度文本框。点 × 或取消选择即可收起面板。空闲时按 Esc 不会单独关闭面板。右键保留原生菜单。
- 拖住面板任意空白处即可移动面板。文本框内拖动仍可选字，普通滚轮可以滚动内容。鼠标悬停在雷达控件上时，Ctrl 加滚轮不会缩放网页或画布。增删维度和改名时面板保持原位。方向键可微调，拖动时按 Esc 取消。取消选择后重新选中，面板会重新定位。拖动整张雷达图会清除手动定位，面板随图移动并停在新位置旁。拖动顶点保留面板位置。这些位置不写入图纸。
- 文字位置由雷达图计算。双击名称或数字可直接改内容，双击图形保持整组选中。Ctrl+单击仍可主动进入原生组内编辑。要自由移动各个成员，请先解组。
- 点面板里的「添加维度」在末尾追加一维，默认值为 50，图上自动选中新名称。将鼠标移到名称或数字上，点旁边的垃圾桶可删除该维。
- 左侧「边角 → 圆润」将外框和各层网格切换为同心圆。「尖锐」恢复多边形网格。两种模式下能力图都用直线连接真实数值点。
- 左侧原生工具可以调整整组描边、背景、填充、宽度、线型、边角、粗糙度、透明度以及字体、字号和对齐。背景填充用于数据区，网格保持透明。字号变化时，名称与数值按照新宽度重新排布。
- 在开发演示页使用底栏「本地保存」保存一份标准场景，再次保存会替换上一份。刷新或「重新打开」恢复上次手动保存。导入会替换当前画布，不覆盖本地保存。跨浏览器或大文件请使用「导出」「导入」。
- 在地址后加 `?sample=1` 可在尚未保存图纸时载入示例。加 `?plain=1` 可用不加载扩展的同版本画布打开图纸。两者可组合。开发演示和 `try:pack` 试玩页都可以加 `?floating=1`，点击顶部工具栏旁的四格图标展开紧凑菜单，同时保留原生素材库按钮。

### 批量编辑

选中雷达图后，直接修改图旁文本框中的内容。文本框固定为 12 行，增删维度不会改变面板的大小和位置。高度不足时在面板内滚动。清空文本框时会显示填写提示。每行一个维度，最后一个空格或制表符分隔名称和整数值。空行会被忽略，可直接粘贴表格中的两列。例如下面四行会生成四维雷达图。

```text
准确率 90
平均响应速度 80
F1 分数 65
覆盖度 70
```

增删或移动整行即可调整维度及顺序，第一行位于正上方，随后顺时针排列。可输入 3 至 12 行，数值为 0 到 100 的整数。合法数据即时预览。回车换行，Ctrl+Enter（Mac 上为 ⌘+Enter）或移开焦点提交，整次修改可以一步撤销。Esc 放弃当前输入。输入有误时，文本框旁会弹出气泡指明行号和原因，图纸保留上次提交的内容。

## 安装与接入

对本地安装包可执行以下命令。已有项目如已提供匹配的三项依赖，只需安装最后一个文件。

```sh
npm install react@18.3.1 react-dom@18.3.1 @excalidraw/excalidraw@0.18.1 ./excalidraw-extensions-0.1.4.tgz
```

```tsx
import { useState } from "react"
import { Excalidraw } from "@excalidraw/excalidraw"
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types"
import "@excalidraw/excalidraw/index.css"
import { useExcalidrawExtensions } from "excalidraw-extensions"
import "excalidraw-extensions/style.css"

export function Drawing() {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [readOnly, setReadOnly] = useState(false)
  const ext = useExcalidrawExtensions({ api, readOnly, sidebar: true })
  return (
    <div style={{ position: "relative", height: "100vh" }}>
      <Excalidraw
        excalidrawAPI={setApi}
        viewModeEnabled={readOnly}
        renderTopRightUI={(...args) => (
          <>
            <button onClick={() => setReadOnly(v => !v)}>
              {readOnly ? "退出只读" : "只读"}
            </button>
            {ext.renderTopRightUI(...args)}
          </>
        )}
      >
        {ext.sidebar}
      </Excalidraw>
      {ext.overlay}
    </div>
  )
}
```

根入口只提供 ESM 与 TypeScript 声明，样式从 `excalidraw-extensions/style.css` 单独导入。React、ReactDOM 和 Excalidraw 及其子路径由使用方提供。两个 MathJax 依赖由 npm 自动安装。已有接入代码不需要变更，升级包后重新构建即可。

| 参数或返回值 | 含义 |
| --- | --- |
| `api` | 画布公开的 `ExcalidrawImperativeAPI`，尚未初始化时传 `null` |
| `readOnly` | 与画布只读状态保持一致。为真时移除雷达图交互，保留公式显示 |
| `sidebar`（选项） | 可选，默认 `false`。启用时以「增强工具」替换默认素材库入口，并保留原生素材库和搜索 |
| `sidebar`（返回值） | 启用侧栏后，从首次渲染就作为 Excalidraw 子节点传入，包括 `api` 仍为 `null` 的阶段 |
| `renderTopRightUI` | 与 Excalidraw 同名 prop 同签名，可直接传入，也可像上例一样合并现有内容 |
| `overlay` | `ReactNode`，紧随画布放入同一定位容器。只有可交互控件响应指针 |

已使用 `DefaultSidebar` 或希望沿用两项返回值的项目，可省略 `sidebar: true` 及 `{ext.sidebar}`。这时增强工具是画布顶部的独立图标，避开原生工具栏，无需替换默认侧栏。两种模式均需保留 `renderTopRightUI` 以便将键盘焦点交还原生画布。独立按钮通过这个公开插槽渲染，位置以 0.18.1 默认工具栏宽度为准。两种入口共用 `MainMenu.Item`，继承引擎的字体、尺寸和主题变量。扩展样式只定义自身容器和菜单行的布局。更改接入方式后请重新构建使用方前端。

扩展通过 `api.onChange` 订阅状态，通过 `api.onPointerDown` 和 `api.onPointerUp` 区分点按和拖动，切换实例和卸载时取消订阅、释放指针。无需替换原有 `onChange` 或添加第二个画布。离线集成时，参考 `vite.config.ts` 和 `playground/index.html`，将引擎包的 `dist/prod/fonts` 作为本地 `/fonts` 提供，并在加载引擎前设置 `window.EXCALIDRAW_ASSET_PATH = "/"`。

## 版本

| 依赖 | 声明兼容范围 | 实测 |
| --- | --- | --- |
| React / ReactDOM | 仅 18.3.1 | 18.3.1 |
| @excalidraw/excalidraw | 仅 0.18.1 | 0.18.1 |

开发与打包使用 TypeScript 5.9.3 和 Vite 7.3.8。在 Windows、Node.js 26、npm 11 和 Edge 上验证。未对其他引擎版本、其他浏览器或服务端渲染作兼容承诺。

## 场景协议 v1

### 数学公式

场景中仍然只有 Excalidraw 原生 `text`。完整的文字与公式分隔符存放在 `originalText` 中，换行由引擎维护。扩展通过公开的 `api.onChange` 同步显示，编辑中的文字交还引擎绘制。公式不增加图片、文件或 `customData`。雷达图内的名称和数值不进行公式排版。

可编辑画布上，独立且自动调整宽度的公式文字在首次显示、内容或字体发生变化时会测量实际排版宽高。仅在尺寸不符时重新取得最新场景、核对图元版本，通过 `newElementWith` 更新宽高和对齐所需的横坐标，再用 `CaptureUpdateAction.NEVER` 同步。编辑本身由引擎记录，尺寸变化不增加撤销步骤。只读、锁定、旋转、分组、固定宽度、带绑定或位于容器及画框内的文字保留原始尺寸。

### 雷达图

所有成员共享同一个扁平分组。每个图元的 `customData.excalidrawExtensions` 保存 `kind: "radar"`、`schemaVersion: 1` 和 `role`。只有数据多边形带有完整配置。

```json
{
  "kind": "radar",
  "schemaVersion": 1,
  "role": "polygon",
  "config": {
    "dims": [
      { "name": "准确率", "value": 90 },
      { "name": "时效性", "value": 80 },
      { "name": "鲁棒性", "value": 65 },
      { "name": "资源效率", "value": 85 },
      { "name": "覆盖度", "value": 70 },
      { "name": "预测能力", "value": 55 }
    ],
    "color": "#6741d9",
    "levels": 4,
    "roughness": 1,
    "fill": "hachure",
    "showValues": true
  }
}
```

- `axis`、`label`、`value` 的 `index` 从 0 起，自正上方顺时针编号。`ring` 从最内层开始按 0 编号。默认网格由闭合的原生 `line` 组成。`config.grid` 为 `"circle"` 时，各层为等宽高的原生 `ellipse`。能力图始终为 `roundness: null` 的闭合 `line`，轴序号 i 对应 `points[i]`，只有末尾重复首点。关闭数值时没有 `value` 成员。
- 支持 3 至 12 维，每项为 0 至 100 的整数。名称非空，最多 40 个 UTF-16 码元。颜色为六位十六进制，网格 1 至 8 层，手绘程度为 0、1 或 2。填充可选 `hachure`、`cross-hatch`、`solid`、`zigzag`、`none`。原生背景和数据描边不同时可额外包含六位十六进制的 `fillColor`。
- 识别按当前组内角色、配置和实际几何进行校验。组 ID 和图元 ID 可由原生复制重新生成。解组立即停用控件，撤销解组后重新选中可恢复。扩展不在加载时修复图纸。
- 原生样式直接保存在场景的图元上。重新打开图纸时从数据多边形读取描边、填充和粗糙度。选中完整组调整原生样式时，必要的文字重排、网格替换和数据区样式同步使用 `CaptureUpdateAction.NEVER`，由原生样式操作负责撤销。切换多边形和圆形时，只有网格图元改变类型并替换 ID。会话中记录两种网格 ID 的对应关系，供原生撤销重做复用。重新打开文件仅依赖场景数据。
- 拖动采用场景坐标在轴上的投影。预览由引擎的 `exportToSvg` 在临时覆盖层渲染。雷达图自身不含 SVG、图片或控件。提交时重新获取包含已删除记录的整个场景，核对所选成员版本，再用 `newElementWith` 修改有变化的成员并一次性提交 `IMMEDIATELY`。与扩展无关的数据和文件保持不变。

## 使用限制

原版 0.18.1 按保存的图元宽度显示源码。公式排版比源码窄时，原版可能只显示一部分，双击可查看完整源码。原生 PNG、SVG 导出也使用源码，可能被裁切。需要保留公式排版和可编辑性时，请使用带扩展的画布打开原生场景文件。

0.18.1 未开放文字绘制回调。扩展只在公式所在的局部区域显示排版结果，鼠标事件穿透到画布。相交的文字、形状和线条由公开的 `exportToSvg` 按场景顺序合成。这样可以透出底图，置顶和置底仍使用原生操作。网格、手绘线条、字体抗锯齿与画布可能有细微差异。嵌入网页不参与合成，透明宿主底图、复杂画框裁剪和协作光标的层叠效果未经验证。

圆形网格与直线能力图的边角样式不同，原生左栏可能不会高亮某一个边角选项。仍可直接点「尖锐」或「圆润」切换。原生手绘斜线有时会略微越过边缘。该版本没有对引擎渲染结果做裁剪。

等比缩放和整体移动后可继续编辑。旋转、非等比变形、嵌套组、锁定、组内编辑、多选、成员缺失、元数据无效或图形与配置不符时只保留原生编辑能力。需要再次使用控件时，可撤销相应操作并选中完整组。拖动中若目标发生变化，会放弃当前草稿。

新图大小与画布尺寸和当前缩放无关。长名称向图外延伸，窄屏或高倍缩放时可能需要缩小画布查看。面板固定后，过长的名称或移动后的图形可能与面板重叠，可拖动面板让开。预览区域会临时盖住其下的图元。导出、保存和复制读取当前原生场景。点击演示页的保存或导出会先完成输入框编辑。演示页的本地保存受浏览器容量限制，不能代替文件备份。

## 验证

```sh
npm run typecheck
npm test
npm run test:e2e
npm run build
npm pack
npm run test:pack
```

浏览器验收前先在另一终端保持 `npm run dev` 运行。端口有变化时设置 `PLAYWRIGHT_BASE_URL`。浏览器默认使用本机 Edge，可通过 `PLAYWRIGHT_CHANNEL` 选择已安装的其他 Playwright 浏览器通道。测试页面用开发模式专用的 `?e2e=1` 提供公开 API 供断言使用。

`build` 生成组件库 `dist/` 和独立演示页 `playground-dist/`。`test:pack` 在项目内创建全新临时目录，安装实际的 tgz，检查文件清单、类型入口和 CSS，并在有偏移的真实画布上验证增强工具、原生素材库、搜索、拖动、撤销、数据编辑和断网状态下的原生文字公式。

## 增加下一个组件

1. 在 `src/` 下建立独立目录，定义配置校验、基于原生图元的创建和识别函数，使用独立的 `kind` 和协议版本。
2. 用 `src/core/extensions.tsx` 中的 `defineExtension` 绑定标题、图标、`create`、`recognize` 和 React `Editor`。可用 `pick` 为原生未命中的组件内部提供点选。识别成功时返回 `groupId`、`members` 以及组件自己的几何和配置。
3. 在编辑器内管理草稿，用 `commit(current => ...)` 合并最新场景。将声明加入 `src/index.tsx` 的 `registry`，并增加识别、复制、解组、文件往返和真实交互测试。
