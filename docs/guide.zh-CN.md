# 使用与开发指南

[项目首页](../README.zh-CN.md) · [English](guide.md) · [Markdown](#markdown-与公式) · [雷达图](#编辑雷达图) · [标注](#标注模式) · [React 接入](#安装与接入) · [场景协议](#场景协议-v1)

## 快速试用

打开[在线试玩页](https://characteristicpolynomial.github.io/excalidraw-extensions/)，双击示例笔记，看看公式和表格是怎么写的。再点一下雷达图，拖动圆点改分数。也可以从[空白画布](https://characteristicpolynomial.github.io/excalidraw-extensions/?blank=1)开始，点击顶部工具栏旁的四格按钮打开「增强工具」。

在线试玩页的语言跟随浏览器。编辑 Markdown 或雷达图数据时，会临时显示浅灰色手写工具名，语言跟随界面，工具名不会写入图纸。

左上角菜单可以打开和保存 `.excalidraw` 文件。页面仍可读取以前手动保存的图纸，新的修改不会自动保存，请在刷新前存成文件。

### 离线版

从 [v0.1.8 发布页](https://github.com/CharacteristicPolynomial/excalidraw-extensions/releases/tag/v0.1.8) 下载 `excalidraw-extensions-playground-0.1.8.zip`，解压后双击 `index.html`。编辑器、脚本、样式、字体和排版引擎都在包内，第一次打开就能断网使用。底栏的「导入」可以打开 `examples/` 里的示例。

[分类指标](../examples/metrics.excalidraw) · [英文示例](../examples/metrics-en.excalidraw) · [公式](../examples/formulas.excalidraw) · [雷达图](../examples/radar.excalidraw)

| 底栏操作 | 对图纸的影响 |
| --- | --- |
| 本地保存 | 保存到当前浏览器，覆盖上一份手动存档 |
| 重新打开 | 恢复上一次手动保存的图纸 |
| 导入 | 用文件替换当前画布，保留已有的本地存档 |
| 导出 | 下载可继续编辑的 `.excalidraw` 文件 |

移动网页文件、清理浏览数据或更换设备之前，请先导出图纸。离线版和开发演示页可以在底栏切换语言，已有图纸的文字保持原样，新建图表使用当前语言的默认标签。

## Markdown 与公式

1. 选择「增强工具 → Markdown」，点击画布空白处。
2. 在原生文字框里输入或粘贴 Markdown。可以先试下面这段。
3. 点击文字框外的空白处，或按 Ctrl+Enter（Mac 上按 ⌘+Enter）。整段笔记会变成一张背景透明的手绘 SVG，可以移动、缩放和调整层级。
4. 双击笔记可回到原生文字框编辑源码，编辑期间可以用左侧样式栏调整整段的颜色和字号。

```markdown
## 半径为 $r$ 的圆

- [x] 测量**半径**
- [ ] 计算面积

| 项目 | 公式 |
| --- | --- |
| 直径 | $2r$ |
| 面积 | $\pi r^2$ |

$$
A = \int_0^r 2\pi x\,dx = \pi r^2
$$
```

笔记支持标题、粗体、斜体、删除线、引用、列表、任务项、表格、分隔线和代码块。把源码里的 `[ ]` 改为 `[x]` 就能勾选任务。链接只显示带下划线的文字，图片只显示替代文字，原始 HTML 按文字显示。排版过程不会打开链接或下载远程内容。

### 公式与命令补全

行内公式用 `$…$` 或 `\(…\)`，独立公式用 `$$…$$` 或 `\[…\]`。多行公式建议让开头和结尾的 `$$` 各占一行。输入 `斜率是 $\frac{\Delta y}{\Delta x}$` 可以把中文和分数写在同一行。点击书本图标打开「扩展帮助」，可以搜索命令和复制示例。

在 Markdown 文字框中输入 `\` 和几个字母，按上下箭头选命令，按 Enter 或 Tab 插入，再按 Tab 依次填写参数。按 Esc 可关闭候选。直接在正文中插入数学命令时，补全会带上公式分隔符。输入法组词期间暂停补全。

公式使用 MathJax 支持的部分 LaTeX 语法，包括分数、根号、矩阵、多行对齐、颜色和公式内的 `\text{…}`。解析失败的公式保留红色原文，提示会指出首处错误所在行。双击笔记即可改正。

### 旧图纸

**T** 仍是 Excalidraw 的原生文字工具。直接输入 `面积是 $\pi r^2$`，画布会连同美元符号一起显示。雷达图标签也只显示原文。打开旧文件不会自动转换文字或改写图纸。

要给现有文字排版，双击文字并复制原文。结束编辑后，选择「增强工具 → Markdown」，点画布空白处再粘贴。原来的文字会保留在原位。需要给雷达图标签配上公式说明时，也可以在图旁单独新建 Markdown 笔记。

旧版正文中的样式命令需要手动改写。公式分隔符内受支持的 LaTeX 语法可以继续沿用。

| 旧版正文 | Markdown |
| --- | --- |
| `\textbf{结论}` | `**结论**` |
| `\emph{假设}` 或 `\textit{假设}` | `*假设*` |
| `\texttt{count}` | `` `count` `` |
| `\sout{旧方案}` | `~~旧方案~~` |

### 分享与再次编辑

分享时请保存 **.excalidraw** 文件。对方用原版 Excalidraw 也能看到已排版的 SVG、雷达图和标注。带扩展的画布还能从图元元数据中读回源码。只发送一张普通图片会丢失这些编辑信息。

双击恢复编辑适用于本扩展生成、元数据完整的 Markdown 图片。图片需要保持未旋转、未裁剪、未翻转、未编组、未锁定、未绑定。移动和缩放后依然可以编辑。若在编辑过程中保存了场景，文件里可能是原生文字草稿，重新打开文字并完成编辑即可排版。

## 编辑雷达图

选择「增强工具 → 雷达图」，像画矩形一样从一角拖到对角。单击或拖出的短边不超过 16 个场景单位时，画布保持原样，可以直接再拖一次。

1. 起初只显示细框，继续拖动即可预览手绘网格、填充和文字。按住 **Shift** 拖出正方形，网格即为正多边形。
2. 松手后，新图自动选中并显示顶点。松手前按 **Esc** 可取消，不增加撤销记录。

网格外圈的顶点落在矩形的内切椭圆上。名称和数值排在网格外，文字不会随宽高比拉伸。无论画多大，新图都用原生中号 **M（20）**，可在左侧样式栏调整字号。

- **选中图表**　点击图外空白处隐藏控件。单击名称、数值或外框内的任意位置可以重新选中整组。
- **改数值**　拖动圆点，松手提交，按 Esc 取消。多个顶点重叠在零点时，可以分别点对应的数字修改。
- **改单项**　选中后点名称或数字直接输入，按 Enter 提交、Tab 跳到下一项、Esc 取消。标签只显示原文，例如 `$F_1$` 会保留美元符号。文字位置由图表计算，拖动文字会移动整组。
- **改样式**　在左侧原生样式面板中，用「描边」调整名称、外框和网格，用「背景」调整数据轮廓、圆点、数值和填充。浅色会自动加深轮廓和数值，透明色取消填充并跟随描边。「边角 → 圆润」切换为同心椭圆，宽高相等时为同心圆。「尖锐」恢复多边形。两种模式下数据点都用直线连接。

新图默认有四层网格，并显示各项分数。已有图表保留原来的外观，包括网格层数和数值的显示状态。

### 批量编辑

**双击雷达图内部**的空白处、网格线或数据区，整张图会暂时收起，原位显示原生文字草稿。每行写一组「名称 数值」，最后一个空格或制表符分隔名称和整数值，空行会被忽略。也可以直接粘贴表格中的两列数据。

```text
准确率 90
平均响应速度 80
F1 分数 65
覆盖度 70
```

可输入 3 至 12 行，数值为 0 到 100 的整数。第一行位于正上方，随后顺时针排列。增删或移动整行即可调整维度和顺序。移开焦点或按 Ctrl+Enter（Mac 上为 ⌘+Enter）显示更新后的整图，整次编辑可以一步撤销。按 Esc 取消并恢复原图。

编辑中途保存的文件可能包含文字草稿，协作时其他人也可能看到这段文字。重新导入后，双击草稿并完成编辑即可按原配置和尺寸恢复雷达图。个别图元的 ID 和单独调整过的样式可能会变化。

## 标注模式

选择「增强工具 → 标注模式」，默认使用红色画笔。画布左下角「撤销」「重做」右侧的按钮会随当前工具变化。标注时，可以在这里切换「画笔」和「荧光笔」、清除笔迹或结束标注。颜色、粗细和透明度都在左侧原生样式栏调整。

- 点「清除我的标注」移除自己在本次页面会话中画的标注。点旁边的下拉箭头，选「清除全部标注」也会移除其他人留下的可清除标注。每次清除都可以用 Ctrl+Z 或 ⌘+Z 一次撤销。
- 点「结束标注」图标、按 Esc 或切换工具即可退出，笔迹会留在图纸上。
- 同色普通手绘线会保留。清除会跳过锁定、编组、有绑定关系或位于锁定画框中的标注。
- **标注随图纸保存和导出，打开图纸的人都能看到。** 需要干净副本时，可先清除、导出，再撤销。协作环境中，宿主可能把清除操作也同步给其他人。
- 「我的」依据当前页面内存中的随机标识。复制笔迹会沿用原标记。刷新或换页后，旧笔迹仍可用「清除全部标注」移除。

试玩页没有多人同步服务。协作时谁能看到笔迹和清除结果，取决于宿主的同步和权限设置。按范围清除需要宿主保留图元上的 `customData`。

## 静态部署

将离线 ZIP 解压后发布到静态托管服务即可分享编辑器。每个浏览器各自保留本地存档，分享具体图纸请导出 `.excalidraw` 文件。

| 构建命令 | 产物 |
| --- | --- |
| `npm run build:offline` | `offline-dist/`，脚本、样式、字体和排版引擎内嵌在 `index.html` |
| `npm run build:offline -- --gallery` | `.local/gallery-dist/`，内置中英文示例的试玩页，不显示演示底栏 |
| `npm run build` | 分文件部署使用的 `playground-dist/` 和 React 组件库 `dist/` |

试玩页优先读取旧版手动存档。没有存档时，中文界面展示中文图纸，其他语言展示英文图纸。地址末尾加 `?blank=1` 可从空白画布开始。

在线访问需要下载网页。离线版限制外部资源，联网素材库和嵌入网页可能不可用，画布中的外部链接仍可能在新标签页打开。分文件部署时请将 `playground-dist/` 的全部内容置于站点根目录，保留 `assets/` 和 `fonts/` 目录。原生字体加载失败时，Excalidraw 可能尝试访问 CDN。

## 安装与接入

把发布页的 `.tgz` 放到 React 项目根目录。已有项目如已提供匹配的三项依赖，只需安装最后一个文件。

```sh
npm install react@18.3.1 react-dom@18.3.1 @excalidraw/excalidraw@0.18.1 ./excalidraw-extensions-0.1.8.tgz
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
  const ext = useExcalidrawExtensions({ api, readOnly })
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
      />
      {ext.overlay}
    </div>
  )
}
```

根入口提供 ESM 和 TypeScript 声明，样式从 `excalidraw-extensions/style.css` 单独导入。React、React DOM、Excalidraw 及其子路径由使用方提供。

| 参数或返回值 | 含义 |
| --- | --- |
| `api` | 画布公开的 `ExcalidrawImperativeAPI`，初始化前传 `null` |
| `readOnly` | 与画布只读状态保持一致。只读时隐藏扩展控件，已排版的图形仍然可见 |
| `autocomplete` | 默认 `true`，传 `false` 关闭 Markdown 编辑时的命令补全 |
| `sidebar`（选项） | 默认 `false`。启用时以「增强工具」替换默认素材库入口，侧栏保留原生素材库和搜索 |
| `sidebar`（返回值） | 启用侧栏后，作为 Excalidraw 子节点传入 |
| `renderTopRightUI` | 与 Excalidraw 同名 prop 签名一致，可以合并现有内容 |
| `overlay` | `ReactNode`，紧随画布放入同一定位容器 |

默认入口位于 0.18.1 的工具栏旁。如需右上角的增强工具侧栏，请传入 `sidebar: true`，并从首次渲染起将 `{ext.sidebar}` 放在 `<Excalidraw>` 内。两种模式都需要保留 `renderTopRightUI`。扩展通过公开事件订阅每张画布的状态，切换实例和卸载时释放订阅，宿主可以继续使用自己的回调。

界面语言跟随 Excalidraw 的 `langCode`，支持英语、简体中文、繁體中文和日本語，其他语言回退到英语。新增翻译时可参考 `src/i18n/locales/en.ts`，在 `src/i18n/index.ts` 注册。

扩展只在浏览器内计算。宿主负责保存、同步和资源加载。要让整个应用离线运行，可参考 `vite.config.ts` 和 `playground/index.html`，将引擎包的 `dist/prod/fonts` 作为本地 `/fonts` 提供，并在加载引擎前设置 `window.EXCALIDRAW_ASSET_PATH = "/"`。

## 场景协议 v1

三种工具共用 `customData.excalidrawExtensions` 命名空间和 `schemaVersion: 1`。保存时需要保留完整场景，包括 `files` 集合。

### Markdown

- 排版后为原生 `image`，`fileId` 指向透明 SVG。元数据保存 `kind: "markdown"`、`source`、`options` 和排版时的 `width`、`height`。`options` 记录字号、颜色和换行宽度。
- 新建或重新排版的笔记统一使用手绘风格，`options.hand` 固定为 `true`。旧预览文件中的 `false` 仅用于兼容读取。打开时保留已存 SVG 的原有外观，修改内容并重新排版后使用手绘风格。
- 编辑时同一图元 ID 变为原生 `text`，带 `role: "source"`，以 `originalText` 为准。每段笔记最多 8,192 个 UTF-16 码元。排版尺寸和生成的 SVG 也有上限，大段内容建议拆成多张笔记。
- 手绘正文使用 Excalifont 和小赖字体，代码使用 Cascadia Code。常用字形随包内嵌。超出子集的字符使用系统字体，跨设备外观可能略有差异。公式优先使用 Formel 和 CuteNote，无法覆盖的公式回退到 MathJax SVG。

### 雷达图

批量编辑时，草稿是原生 `text` 图元。它的 `customData.excalidrawExtensions` 保存 `kind: "radar"`、`schemaVersion: 1`、`role: "source"`、图表配置 `config` 和水平、垂直半径 `radii`。

成图后，所有成员共享一个扁平分组。每个图元的 `customData.excalidrawExtensions` 保存 `kind: "radar"`、`schemaVersion: 1` 和 `role`。组内只有数据多边形带有完整配置。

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
    "color": "#343a40",
    "fillColor": "#a5d8ff",
    "levels": 4,
    "markers": true,
    "roughness": 1,
    "fill": "hachure",
    "showValues": true
  }
}
```

- `axis`、`label`、`value` 的 `index` 从 0 起，自正上方顺时针编号。`ring` 从最内层开始按 0 编号。默认网格由闭合的原生 `line` 组成。`config.grid` 为 `"circle"` 时，各层为原生 `ellipse`，宽高比与放置时的矩形一致。能力图始终为 `roundness: null` 的闭合 `line`，轴序号 i 对应 `points[i]`，只有末尾重复首点。关闭数值时没有 `value` 成员。
- `markers: true` 的新图为每个顶点保留一个原生 `ellipse`，角色为 `marker`，编号与轴相同。此时 `color` 为框架色，`fillColor` 为数据区选色。旧图没有圆点，保留原有的描边和填充规则。
- 支持 3 至 12 维，每项为 0 至 100 的整数。名称非空，最多 40 个 UTF-16 码元。颜色为六位十六进制，网格 1 至 8 层，手绘程度为 0、1 或 2。填充可选 `hachure`、`cross-hatch`、`solid`、`zigzag`、`none`。
- 识别按当前组内角色、配置和实际几何进行校验。组 ID 和图元 ID 可由原生复制重新生成。解组立即停用控件，撤销解组后重新选中可恢复。扩展不在加载时修复图纸。
- 原生样式保存在图元上。调整完整组的样式时，文字重排、网格替换和数据区样式同步使用 `CaptureUpdateAction.NEVER`，由原生样式操作负责撤销。切换多边形和椭圆时，只有网格图元改变类型并替换 ID。会话中记录两种网格 ID 的对应关系，供撤销和重做复用。重新打开文件仅依赖场景数据。
- 拖动使用场景坐标在轴上的投影。预览由引擎的 `exportToSvg` 绘制，雷达图自身仍为一组原生形状和文字。提交时重新读取完整场景并核对版本，若目标已变化就放弃本次草稿。正常提交只更新变化的成员，保留无关元素、已删除记录和文件。
- 扩展只为几何形状与配置相符的完整分组提供控件。宽高比在创建时确定，整体移动和等比缩放后仍可编辑。暂不支持用原生工具拉伸或旋转已创建的图表。嵌套组、锁定、组内编辑、多选或成员缺失也会停用控件。撤销相应操作后可重新选中完整分组。
- 椭圆网格与直线数据区的边角样式不同，原生左栏可能不会高亮某一个边角选项。原生手绘斜线偶尔会略微越过轮廓。长标签向图外延伸，可缩小画布查看。

### 标注

每笔是原生 `freedraw`，元数据包含 `kind: "annotation"`、`brush`（`pen` 或 `highlighter`）和 `owner`（随机的 32 位十六进制字符串）。标记只用于筛选，权限由宿主管理。未知版本和不完整标记不会触发批量清除。

## 兼容版本

| 依赖 | 声明兼容范围 | 实测 |
| --- | --- | --- |
| React / React DOM | 仅 18.3.1 | 18.3.1 |
| @excalidraw/excalidraw | 仅 0.18.1 | 0.18.1 |

开发和打包使用 TypeScript 5.9.3、Vite 7.3.8。浏览器测试以 Edge 为准，其他引擎版本、浏览器和服务端渲染尚未验证。

## 验证

安装 Node.js 和 npm，在仓库根目录执行 `npm ci` 和 `npm run dev`。打开终端打印的本地地址，默认是 `http://127.0.0.1:5177/`，端口占用时会顺延。演示服务只监听本机，没有后端代理。

开发页支持 `?plain=1` 对照原版画布，`?sample=1` 在没有存档时加载雷达图示例。执行 `npm run try:pack` 可以在项目内的临时目录安装刚打包的 tgz，打开使用真实安装包的独立画布。

`test:e2e` 和 `test:native` 都需要在另一终端运行 `npm run dev`，并保持 `http://127.0.0.1:5177/` 可访问。单独运行 `test:e2e` 时，还可通过 `PLAYWRIGHT_BASE_URL` 指定其他端口，或通过 `PLAYWRIGHT_CHANNEL` 切换默认的 Edge 浏览器通道。

```sh
npm run typecheck
npm test
npm run test:e2e
npm run test:native
npm run build
npm run build:offline
npm run test:offline
npm run build:offline -- --gallery
node tests/gallery.mjs
npm pack
npm run test:pack
```

`test:pack` 在项目内的干净临时目录安装实际 tgz，检查文件清单、类型入口、CSS 和使用已安装组件库的画布。

## 增加下一个组件

1. 在 `src/` 下建立独立目录，定义配置校验、原生图元创建和识别函数，使用独立的 `kind` 和协议版本。
2. 分组组件使用 `src/core/extensions.tsx` 中的 `defineExtension` 提供标题、图标、`create`、`recognize` 和 React `Editor`。可选的 `pick` 用于补充图形内部的点选。识别成功后返回 `groupId`、`members` 和组件自己的几何与配置。
3. 拖动预览和最终放置共用 `create`。它接收矩形中心 `center` 和按场景单位计算的 `{ width, height }`，只返回原生图元。扩展在松手后将图元写入场景并选中新分组。
4. 在编辑器内管理草稿，用 `commit(current => ...)` 合并最新场景。将声明加入 `src/index.tsx` 的 `registry`，增加放置、取消、识别、复制、解组、文件往返和真实交互测试。
