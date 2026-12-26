import { isRadarConfig, type RadarConfig } from "./model"

type Props = {
  draft: RadarConfig
  change(value: RadarConfig): void
  cancel(): void
  apply(): void
}

const colors = ["#6741d9", "#1971c2", "#087f5b", "#e8590c", "#c2255c"]

export function Panel({ draft, change, cancel, apply }: Props) {
  const { dims } = draft
  const valid = isRadarConfig(draft)
  const patch = (value: Partial<RadarConfig>) => change({ ...draft, ...value })
  function edit(index: number, value: Partial<RadarConfig["dims"][number]>) {
    patch({ dims: dims.map((dim, i) => i === index ? { ...dim, ...value } : dim) })
  }
  function move(index: number, direction: number) {
    const next = dims.slice()
    next.splice(index + direction, 0, ...next.splice(index, 1))
    patch({ dims: next })
  }
  return <form className="xee-panel" aria-label="编辑雷达图"
    onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}
    onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}
    onCut={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}
    onSubmit={e => { e.preventDefault(); if (valid) apply() }}>
    <header>
      <strong>编辑雷达图</strong>
      <button type="button" aria-label="关闭面板" onClick={cancel}>×</button>
    </header>
    <div className="xee-fields">
      <div className="xee-headings"><span>维度名称</span><span>数值</span><span>排序</span></div>
      {dims.map(({ name, value }, i) => <div key={i} className="xee-dimension">
        <input type="text" required maxLength={40} aria-label={`维度名称 ${i + 1}`} value={name}
          onChange={e => edit(i, { name: e.target.value })} />
        <input type="number" min={0} max={100} required step={1}
          aria-label={`维度数值 ${i + 1}`} value={Number.isNaN(value) ? "" : value}
          onChange={e => edit(i, { value: e.target.valueAsNumber })} />
        <button type="button" aria-label={`上移维度 ${i + 1}`} disabled={!i} onClick={() => move(i, -1)}>↑</button>
        <button type="button" aria-label={`下移维度 ${i + 1}`} disabled={i === dims.length - 1} onClick={() => move(i, 1)}>↓</button>
        <button type="button" aria-label={`删除维度 ${i + 1}`} disabled={dims.length === 3}
          onClick={() => patch({ dims: dims.filter((_, index) => i !== index) })}>−</button>
      </div>)}
      <button type="button" className="xee-add" aria-label="添加维度" disabled={dims.length >= 12}
        onClick={() => patch({ dims: [...dims, { name: "维度 " + (dims.length + 1), value: 50 }] })}>
        ＋ 添加维度
      </button>
      <div className="xee-styles">
        <div className="xee-row">颜色
          <div className="xee-colors">
            {colors.map(color => <button key={color} type="button" aria-label={"颜色 " + color}
              aria-pressed={draft.color === color} style={{ backgroundColor: color }}
              onClick={() => patch({ color })} />)}
            <input type="color" aria-label="自定义颜色" value={draft.color}
              onChange={e => patch({ color: e.target.value })} />
          </div>
        </div>
        <label className="xee-row">填充
          <select aria-label="填充" value={draft.fill} onChange={e => patch({ fill: e.target.value as RadarConfig["fill"] })}>
            <option value="hachure">斜线</option>
            <option value="cross-hatch">交叉线</option>
            <option value="solid">纯色</option>
            <option value="none">无填充</option>
          </select>
        </label>
        <label className="xee-row">网格层数
          <select aria-label="网格层数" value={draft.levels} onChange={e => patch({ levels: Number(e.target.value) })}>
            {Array.from({ length: 8 }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </label>
        <label className="xee-row">显示数值
          <input type="checkbox" checked={draft.showValues} onChange={e => patch({ showValues: e.target.checked })} />
        </label>
      </div>
    </div>
    {!valid && <div className="xee-error" role="alert">名称不能为空，数值须为 0 到 100 的整数。</div>}
    <footer>
      <button type="button" onClick={cancel}>取消</button>
      <button type="submit" disabled={!valid}>应用</button>
    </footer>
  </form>
}
