# excalidraw-extensions

把可编辑的手绘雷达图加入已有的 React 画布。图形完全由 Excalidraw 的原生折线和文字组成。保存为标准 `.excalidraw` 文件后，未安装扩展的编辑器也能打开、移动、复制和解组。示例文件在 [examples/radar.excalidraw](examples/radar.excalidraw)。

这是独立维护的第三方组件库。Git 标签采用 `vX.Y.Z`。

`0.1.1` 修复了通过局域网 HTTP 地址访问时点击「雷达图」无法新建的问题。新旧版本使用同一场景协议，原有文件无需转换。升级后需重新构建使用方的前端，确认加载的是新包。

## 快速试用

从源码目录运行以下命令。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。默认是 `http://127.0.0.1:5177/`，遇到端口占用会自动顺延。服务只监听本机，没有后端代理。依赖安装完成后，字体从本机提供，包括 Excalifont 和中文回退字体。浏览器不需要访问外网。

- 在右上角选择「增强工具 → 雷达图」。点击空白处隐藏控件，点击图中任意线条或文字重新选组。
- 拖动圆点改变数值，松手提交一次。按 Esc 或取消指针操作可放弃拖动。用原生撤销和重做回看结果。
- 「编辑雷达图」支持改名、数值、排序、增删维度、颜色、填充、网格层数和数值开关。面板打开时，拖动和输入都先修改草稿。「应用」一次提交，「取消」放弃草稿。多个数值为零时用对应行分别恢复。
- 使用底栏「本地保存」保存一份标准场景，再次保存会替换上一份。刷新或「重新打开」恢复上次手动保存。导入会替换当前画布，不覆盖本地保存。跨浏览器或大文件请使用「导出」「导入」。
- 在地址后加 `?sample=1` 可在尚未保存图纸时载入示例。加 `?plain=1` 可用不加载扩展的同版本画布打开图纸。两者可组合。

## 安装与接入

对本地安装包可执行以下命令。已有项目如已提供匹配的三项依赖，只需安装最后一个文件。

```sh
npm install react@18.3.1 react-dom@18.3.1 @excalidraw/excalidraw@0.18.1 ./excalidraw-extensions-0.1.1.tgz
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

根入口只提供 ESM 与 TypeScript 声明，样式从 `excalidraw-extensions/style.css` 单独导入。三个运行时依赖及其子路径都由使用方提供。

| 参数或返回值 | 含义 |
| --- | --- |
| `api` | 画布公开的 `ExcalidrawImperativeAPI`，尚未初始化时传 `null` |
| `readOnly` | 与画布只读状态保持一致。为真时移除扩展交互和订阅 |
| `renderTopRightUI` | 与 Excalidraw 同名 prop 同签名，可直接传入，也可像上例一样合并现有内容 |
| `overlay` | `ReactNode`，紧随画布放入同一定位容器。只有手柄和表单响应指针 |

扩展通过 `api.onChange` 订阅状态，切换实例和卸载时取消订阅、释放指针。无需替换原有 `onChange` 或添加第二个画布。离线集成时，参考 `vite.config.ts` 和 `playground/index.html`，将引擎包的 `dist/prod/fonts` 作为本地 `/fonts` 提供，并在加载引擎前设置 `window.EXCALIDRAW_ASSET_PATH = "/"`。

## 版本

| 依赖 | 首版声明兼容范围 | 实测 |
| --- | --- | --- |
| React / ReactDOM | 仅 18.3.1 | 18.3.1 |
| @excalidraw/excalidraw | 仅 0.18.1 | 0.18.1 |

开发与打包使用 TypeScript 5.9.3 和 Vite 7.3.8。首版在 Windows、Node.js 26、npm 11 和 Edge 上验证。未对其他引擎版本、其他浏览器或服务端渲染作兼容承诺。

## 场景协议 v1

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

- `axis`、`label`、`value` 的 `index` 从 0 起，自正上方顺时针编号。`ring` 从最内层开始按 0 编号。网格与数据区都是首尾闭合的 `line`。关闭数值时没有 `value` 成员。
- 支持 3 至 12 维，每项为 0 至 100 的整数。名称非空，最多 40 个 UTF-16 码元。颜色为六位十六进制，网格 1 至 8 层，手绘程度为 0、1 或 2。填充可选 `hachure`、`cross-hatch`、`solid`、`none`。
- 识别按当前组内角色、配置和实际几何进行校验。组 ID 和图元 ID 可由原生复制重新生成。解组立即停用控件，撤销解组后重新选中可恢复。扩展不在加载时修复图纸。
- 拖动采用场景坐标在轴上的投影。预览由引擎的 `exportToSvg` 在临时覆盖层渲染。图纸中没有 SVG、图片或控件。提交时重新获取包含已删除记录的整个场景，核对所选成员版本，再用 `newElementWith` 修改有变化的成员并一次性提交 `IMMEDIATELY`。与扩展无关的数据和文件保持不变。

## 使用限制

等比缩放和整体移动后可继续编辑。旋转、非等比变形、嵌套组、锁定、组内编辑、多选、成员缺失、元数据无效或图形与配置不符时只保留原生编辑能力。需要再次使用控件时，可撤销相应操作并选中完整组。拖动中若目标发生变化，会放弃当前草稿。

长名称向图外延伸，可能需要缩小画布查看。窄屏上展开面板会遮住部分画布，关闭后可直接拖动。预览区域会临时盖住其下的图元。导出、保存和复制只读取已应用的场景。演示页的本地保存受浏览器容量限制，不能代替文件备份。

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

`build` 生成组件库 `dist/` 和独立演示页 `playground-dist/`。`test:pack` 在项目内创建全新临时目录，安装实际的 tgz，检查文件清单、类型入口和 CSS，并在有偏移的真实画布上验证拖动和撤销。

## 增加下一个组件

1. 在 `src/` 下建立独立目录，定义配置校验、基于原生图元的创建和识别函数，使用独立的 `kind` 和协议版本。
2. 用 `src/core/extensions.tsx` 中的 `defineExtension` 绑定标题、图标、`create`、`recognize` 和 React `Editor`。识别成功时返回 `groupId`、`members` 以及组件自己的几何和配置。
3. 在编辑器内管理草稿，用 `commit(current => ...)` 合并最新场景。将声明加入 `src/index.tsx` 的 `registry`，并增加识别、复制、解组、文件往返和真实交互测试。
