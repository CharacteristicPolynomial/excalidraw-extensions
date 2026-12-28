# 在 Excalidraw 0.18.1 中编辑数学公式

**0.1.3 采用原生文字框混排。** 输入和双击编辑时保留完整源码，退出编辑后由本地 MathJax 排版。实现和限制见 [使用与开发指南](guide.md#在画布上写公式)。下文保留 0.1.2 时期对独立公式对象等备选方案的调研记录。

## 原版实测

在 Windows Edge 中用 `?plain=1` 打开未加载扩展的官方 0.18.1 画布，用原生文字工具输入 `$$\frac{1}{2}+x^2$$`。结束输入后，画布保留了美元符号、反斜杠和上下标语法，场景里只有一个普通 text 图元。安装包的公开图元类型中没有公式类型。项目的 Mermaid 依赖树中虽有 KaTeX，原生文本工具没有调用它排版。

上游的 [MathJax 方案 #6037](https://github.com/excalidraw/excalidraw/pull/6037) 包括 LaTeX、AsciiMath 和图元子类型改造。查询时该 PR 仍未合并。[维护者对预览版的说明](https://github.com/excalidraw/excalidraw/issues/9591) 也体现了预览环境与发布包之间的区别。当前项目可使用的能力以本机固定版本为准。

## 现有实现有哪些值得借鉴的地方

| 方案 | 已有做法 | 对这个组件库的启发 |
| --- | --- | --- |
| [ExcaliMath](https://github.com/DynoW/excalimath) | 用 React 封装 Excalidraw，提供 KaTeX 预览、分式与矩阵等模板，可点回公式编辑 | 优先借鉴编辑体验。尚未验证其标准文件在新浏览器中的二次编辑 |
| [Excalidraw LaTeX Helper](https://chromewebstore.google.com/detail/excalidraw-latex-helper/jheeenhfehagediklndplljomgcknmia) | 浏览器扩展识别双美元符号，退出输入后在本地转成公式图片 | 可让公式输入框兼容带分隔符的粘贴，不自动扫描和改写画布上的文字 |
| [ExcaliPDF 作者的实现说明](https://github.com/excalidraw/excalidraw/issues/5265#issuecomment-4161014897) | KaTeX 排版，经 html2canvas 生成 PNG，源码放在 customData 中 | 源码随图纸走，整张图片便于拖动。放大栅格结果有清晰度限制 |
| [MathLive](https://mathlive.io/mathfield/guides/interacting/) | 可视化公式输入与 LaTeX 双向同步 | 如果需要像填空一样输入分子分母，可以增加这个输入方式，存档仍用同一份源码 |

以上是公开资料调研，未安装这些扩展或读取任何宿主应用。原版行为做过本地验证，第三方的导入导出承诺仍需单独实测。

## 最重要的选择是图纸里存什么

**保留全原生图元约束时**，用 text 和 line 做小范围排版。优先支持上下标和分式，按公式层级计算基线，文字和分数线组成扁平分组。优点是原版也能解组并改各个字符。根号伸缩、积分上下限、嵌套矩阵、跨字体基线都需要额外的排版规则。首版应明确支持的语法范围，遇到超出范围的输入时保留源码并提示。

**若以后单独允许公式使用矢量图片**，建议试验 [MathJax 的 tex2svgPromise](https://docs.mathjax.org/en/latest/web/convert.html) 和 [按公式内嵌字形的 fontCache 设置](https://docs.mathjax.org/en/latest/options/output/svg.html)。把结果作为原生 image 的文件数据，使用公开的 [addFiles 和 updateScene](https://docs.excalidraw.com/docs/@excalidraw/excalidraw/api/props/excalidraw-api)。这样可以利用现成排版器处理更复杂的数学记号。原版能操作整条公式，重编 LaTeX 需要扩展。图片内不能逐字选中，必须验证导出和重新打开后的字形、颜色及清晰度。雷达图仍使用原生实体图元。

[KaTeX 的直接输出格式](https://katex.org/docs/options) 是 HTML 和 MathML，适合输入预览。若选 MathJax 落盘，建议预览也使用同一排版器，避免两套排版结果不一致。将所需组件和字体[放在本地并按需加载](https://docs.mathjax.org/en/latest/web/hosting.html)，限制允许的宏、输入大小和资源引用，参考 [MathJax Safe 配置](https://docs.mathjax.org/en/latest/options/safe.html)。不把公式上传给渲染服务。

## 建议的验证顺序

1. 用分式、上下标、求和、矩阵和含中文的公式逐项确认支持范围，在 50%、100%、400% 缩放下检查对齐和清晰度。
2. 只在明确插入或编辑公式时处理输入。将源码、协议版本和必要样式放进 `customData.excalidrawExtensions`。编辑期间预览，失焦或确认时一次提交。错误、取消或原图被删除时不写场景。
3. 复制后只改副本。若采用图片方案，修改时生成新的文件引用，避免影响原图和历史记录。逐次验证撤销、重做。
4. 断网，在新浏览器导入标准 .excalidraw 文件并双击重编，再关闭扩展对照显示。检查无扩展时的文件完整性、损坏数据的降级以及不相关的文本和文件是否保留。
