import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import type { XYPosition } from '@xyflow/react'
import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon, ArrowsOutSimpleIcon, CaretDownIcon, QuestionIcon, CrosshairIcon,
  DownloadSimpleIcon, FolderOpenIcon, GraphIcon, GridFourIcon, LinkSimpleIcon, ListBulletsIcon, MapTrifoldIcon, PackageIcon,
  CornersInIcon, CornersOutIcon, PauseIcon, PlayIcon, PlusIcon, SelectionIcon, TrashIcon, SidebarSimpleIcon, SkipForwardIcon, SlidersHorizontalIcon, SquareIcon, TerminalWindowIcon,
  WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { Link as PageLink } from 'react-router-dom'
import type { Device, Link, Project } from '../engine/model'
import { blankProject, exampleProject, makeDevice, makeLink, parseProject } from '../engine/project'
import { Analysis, DeviceInspector, LinkInspector, RequestEditor } from './Panels'
import { applySelection, Topology } from './Topology'
import { ContextHelp } from './ContextHelp'
import { Library } from './Library'
import { planRoute } from '../engine/routing'
import type { Selection } from './Topology'
import { downloadFile, exportDiagram, filename } from './exportDiagram'
import { useProject, useSimulation } from './useStudio'
import { nodeHeight, nodeWidth } from './geometry'

type View = 'canvas' | 'library' | 'inspector' | 'analysis'
type Panel = Exclude<View, 'canvas'>
const views = [
  ['canvas', '캔버스', GraphIcon], ['library', '장비', PackageIcon], ['inspector', '속성', SlidersHorizontalIcon],
  ['analysis', '분석', TerminalWindowIcon],
] as const

function IconButton({ title, onClick, children, disabled, pressed }: {
  title: string; onClick: () => void; children: ReactNode; disabled?: boolean; pressed?: boolean
}) {
  return <button className="icon-button" type="button" title={title} aria-label={title} aria-pressed={pressed} onClick={onClick} disabled={disabled}>{children}</button>
}

function DeleteSelectionButton({ disabled, onDelete }: { disabled: boolean; onDelete: () => void }) {
  const touchStart = useRef<XYPosition | null>(null)
  return <button className="icon-button" type="button" title="선택 항목 삭제" aria-label="선택 항목 삭제" disabled={disabled}
    onClick={onDelete}
    onPointerDown={event => {
      touchStart.current = event.isPrimary && event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null
    }}
    onPointerCancel={() => { touchStart.current = null }}
    onPointerUp={event => {
      const start = touchStart.current
      touchStart.current = null
      if (!start || !event.isPrimary || event.pointerType !== 'touch') return
      const { clientX, clientY } = event
      if (Math.hypot(clientX - start.x, clientY - start.y) > 10 ||
        !event.currentTarget.contains(document.elementFromPoint(clientX, clientY))) return
      // Chromium can suppress the synthetic click after a canvas touch-selection gesture.
      onDelete()
    }}><TrashIcon size={16} /></button>
}

function ResizeHandle({ axis, value, min, max, onChange, title, reverse = false }: {
  axis: 'x' | 'y'; value: number; min: number; max: number; onChange: (value: number) => void; title: string; reverse?: boolean
}) {
  const drag = useRef({ point: 0, value })
  const change = (next: number) => onChange(Math.min(max, Math.max(min, next)))
  return <div className={`resize-handle resize-${axis}`} role="separator" tabIndex={0} aria-label={title}
    aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
    onKeyDown={event => {
      const [previous, next] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
      if (event.key !== previous && event.key !== next) return
      event.preventDefault()
      change(value + (event.key === next ? 12 : -12) * (reverse ? -1 : 1))
    }}
    onPointerDown={event => {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { point: axis === 'x' ? event.clientX : event.clientY, value }
    }}
    onPointerMove={event => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      const point = axis === 'x' ? event.clientX : event.clientY
      change(drag.current.value + (point - drag.current.point) * (reverse ? -1 : 1))
    }} />
}

function Workspace() {
  const { current: project, update, undo, redo, past, future, issue } = useProject()
  const simulation = useSimulation()
  const flow = useReactFlow()
  const file = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const workspace = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<Selection[]>(project.devices[1] ? [{ type: 'device', id: project.devices[1].id }] : [])
  const [boxSelect, setBoxSelect] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [nativeFullscreen, setNativeFullscreen] = useState(false)
  const [view, setView] = useState<View>('canvas')
  const [closed, setClosed] = useState<Partial<Record<Panel, boolean>>>({})
  const [dimensions, setDimensions] = useState({ library: 222, inspector: 292, analysis: 216 })
  const [showRequest, setShowRequest] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [origin, setOrigin] = useState('')
  const [lastLinkId, setLastLinkId] = useState<string>()
  const [grid, setGrid] = useState(true)
  const [showMap, setShowMap] = useState(() => window.matchMedia('(min-width: 691px)').matches)
  const [notice, setNotice] = useState('')
  const [generation, setGeneration] = useState(0)
  const menu = useRef<HTMLDetailsElement>(null)
  const selected = selection.filter(item => (item.type === 'device' ? project.devices : project.links).some(element => element.id === item.id))
  const primary = selected.length === 1 ? selected[0] : undefined
  const device = primary?.type === 'device' ? project.devices.find(item => item.id === primary.id) : undefined
  const edge = primary?.type === 'link' ? project.links.find(item => item.id === primary.id) : undefined
  const lastLink = project.links.find(link => link.id === lastLinkId)
  const connectionEndpoints = origin ? { source: origin } : lastLink
  const active = ['실행 중', '일시정지'].includes(simulation.status)
  const route = useMemo(() => planRoute(project), [project])
  const plannedEdges = new Set(showRequest && route.ok ? route.hops.map(hop => hop.link.id) : [])
  const traveledEdges = new Set(simulation.events.filter(event => event.kind === 'send' && event.edge).map(event => event.edge!))

  useEffect(() => {
    const sync = () => setNativeFullscreen(document.fullscreenElement === workspace.current)
    const exit = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('.help-dialog[open]')) setExpanded(false)
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', exit)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', exit)
    }
  }, [])

  useEffect(() => {
    function handleHistoryShortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) ||
        event.altKey || event.key.toLowerCase() !== 'z') return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, dialog[open]')) return
      if (event.target instanceof HTMLElement && event.target.isContentEditable) return
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    }

    document.addEventListener('keydown', handleHistoryShortcut)
    return () => document.removeEventListener('keydown', handleHistoryShortcut)
  }, [undo, redo])

  async function toggleFullscreen() {
    if (nativeFullscreen) { await document.exitFullscreen(); return }
    if (expanded) { setExpanded(false); return }
    if (workspace.current?.requestFullscreen) {
      try { await workspace.current.requestFullscreen(); return } catch { /* An embedded preview can restrict native fullscreen. */ }
    }
    setExpanded(true)
  }

  function fitRoute() {
    if (!route.ok) return
    setView('canvas')
    const ids = [route.hops[0].from, ...route.hops.map(hop => hop.to)]
    void flow.fitView({ nodes: ids.map(id => ({ id })), padding: '12%', maxZoom: 1, duration: 180 })
  }

  function changeProject(next: Project) {
    update(() => next)
    setSelection([])
    simulation.reset()
    setView('canvas')
    setConnecting(false)
    setBoxSelect(false)
    setOrigin('')
    setNotice('')
    setLastLinkId(undefined)
    setGeneration(value => value + 1)
  }

  function panel(target: Panel) {
    setClosed(current => ({ ...current, [target]: true }))
    setView('canvas')
  }

  function open(target: View) {
    setView(target)
    if (target !== 'canvas') setClosed(current => ({ ...current, [target]: false }))
  }

  function add(model: string, kind: Device['kind'], position?: XYPosition) {
    if (project.devices.length >= 200) { setNotice('장비는 200개까지 추가할 수 있습니다.'); return }
    const bounds = canvas.current?.getBoundingClientRect()
    const center = bounds && flow.screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
    const point = position ?? { x: (center?.x ?? 0) - nodeWidth / 2 + (project.devices.length % 3) * 18, y: (center?.y ?? 0) - nodeHeight / 2 + (project.devices.length % 4) * 18 }
    const next = makeDevice(model, kind, point.x, point.y)
    update(current => ({ ...current, devices: [...current.devices, next] }))
    setSelection([{ type: 'device', id: next.id }])
    setShowRequest(false)
    setView('canvas')
  }

  function connect(source: string, target: string) {
    const existing = project.links.find(link => link.source === source && link.target === target)
    if (!existing && project.links.length >= 800) { setNotice('연결은 800개까지 만들 수 있습니다.'); return }
    const link = existing ?? makeLink(source, target)
    if (!existing) update(current => ({ ...current, links: [...current.links, link] }))
    setLastLinkId(link.id)
    setSelection([{ type: 'link', id: link.id }])
    setShowRequest(false)
  }

  function select(next?: Selection) {
    if (connecting && next?.type === 'device') {
      if (!origin) { setOrigin(next.id); setSelection([next]); return }
      if (origin !== next.id) connect(origin, next.id)
      setOrigin('')
      setConnecting(false)
      return
    }
    setSelection(next ? [next] : [])
    if (next) {
      setShowRequest(false)
      setClosed(value => ({ ...value, inspector: false }))
    }
  }

  function remove(devices: string[], links: string[]) {
    const removed = new Set(devices)
    const removedLinks = new Set(links)
    update(current => {
      const devices = current.devices.filter(item => !removed.has(item.id))
      const nextLinks = current.links.filter(item => !removedLinks.has(item.id) && !removed.has(item.source) && !removed.has(item.target))
      if (devices.length === current.devices.length && nextLinks.length === current.links.length) return current
      return {
        ...current, devices, links: nextLinks,
        request: { ...current.request, from: removed.has(current.request.from) ? '' : current.request.from, to: removed.has(current.request.to) ? '' : current.request.to },
      }
    })
    setSelection([])
  }

  function deleteSelection() {
    if (!selected.length) return
    remove(selected.filter(item => item.type === 'device').map(item => item.id),
      selected.filter(item => item.type === 'link').map(item => item.id))
    canvas.current?.focus({ preventScroll: true })
  }

  function moveDevices(positions: ReadonlyMap<string, XYPosition>) {
    update(current => {
      let changed = false
      const devices = current.devices.map(item => {
        const point = positions.get(item.id)
        if (!point) return item
        const x = Math.max(-1_000_000, Math.min(1_000_000, point.x))
        const y = Math.max(-1_000_000, Math.min(1_000_000, point.y))
        if (item.x === x && item.y === y) return item
        changed = true
        return { ...item, x, y }
      })
      return changed ? { ...current, devices } : current
    })
  }

  function onCanvasKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return
    if (event.key === 'Escape') {
      setSelection([])
      setBoxSelect(false)
      setConnecting(false)
      setOrigin('')
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      event.stopPropagation()
      deleteSelection()
      return
    }
    const vectors: Record<string, XYPosition> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    }
    if (!Object.hasOwn(vectors, event.key) || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    event.stopPropagation()
    const { x, y } = vectors[event.key]
    const devices = project.devices.filter(item => selected.some(element => element.type === 'device' && element.id === item.id))
    if (!devices.length || event.altKey) {
      const viewport = flow.getViewport()
      void flow.setViewport({ ...viewport, x: viewport.x - x * 64, y: viewport.y - y * 64 })
      return
    }
    const step = event.shiftKey ? 30 : 10
    moveDevices(new Map(devices.map(item => [item.id, { x: item.x + x * step, y: item.y + y * step }])))
  }

  function duplicate() {
    if (!device || project.devices.length >= 200) return
    const next = { ...device, id: crypto.randomUUID(), x: device.x + 34, y: device.y + 90, name: `${device.name.slice(0, 95)} 복제` }
    update(current => ({ ...current, devices: [...current.devices, next] }))
    setSelection([{ type: 'device', id: next.id }])
  }

  function editDevice(patch: Partial<Device>) {
    update(current => ({ ...current, devices: current.devices.map(item => item.id === device?.id ? { ...item, ...patch } : item) }))
  }

  function editLink(patch: Partial<Link>) {
    update(current => ({ ...current, links: current.links.map(item => item.id === edge?.id ? { ...item, ...patch } : item) }))
  }

  function menuAction(action: () => void) {
    if (menu.current) menu.current.open = false
    action()
  }

  async function readFile(input?: File) {
    if (!input) return
    try {
      if (input.size > 2_000_000) throw new Error('프로젝트 파일은 2MB 이하여야 합니다.')
      changeProject(parseProject(await input.text()))
    } catch (error) {
      const message = error instanceof Error && !['SyntaxError', 'ZodError'].includes(error.name) ? error.message : 'JSON 형식 또는 프로젝트 스키마를 확인하세요.'
      setNotice(`불러오기 실패. ${message}`)
    }
  }

  const style = {
    '--left-width': closed.library ? '0px' : `${dimensions.library}px`,
    '--right-width': closed.inspector ? '0px' : `${dimensions.inspector}px`,
    '--analysis-height': closed.analysis ? '0px' : `${dimensions.analysis}px`,
  } as CSSProperties

  return <div className="studio" ref={workspace} style={style} data-view={view} data-expanded={expanded}>
    <header className="toolbar">
      <div className="brand"><span className="brand-symbol"><GraphIcon size={22} weight="bold" /></span><h1>Network<span> Studio</span></h1></div>
      <div className="project-tools">
        <details className="file-menu" ref={menu}>
          <summary title="프로젝트 메뉴" aria-label="프로젝트 메뉴"><FolderOpenIcon size={17} /><span>프로젝트</span><CaretDownIcon size={11} /></summary>
          <div className="menu-content" onKeyDown={event => { if (event.key === 'Escape' && menu.current) menu.current.open = false }}>
            <button onClick={() => menuAction(() => changeProject(blankProject()))}><PlusIcon size={15} /> 새 프로젝트</button>
            <button onClick={() => menuAction(() => changeProject(exampleProject()))}><GraphIcon size={15} /> 웹 서비스 예제</button>
            <button onClick={() => menuAction(() => file.current?.click())}><FolderOpenIcon size={15} /> JSON 불러오기</button>
            <button onClick={() => menuAction(() => downloadFile(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), filename(project, 'json')))}><DownloadSimpleIcon size={15} /> 프로젝트 JSON 저장</button>
            {(['svg', 'png'] as const).map(format => <button key={format} onClick={() => menuAction(() => {
              void exportDiagram(project, format).catch((error: Error) => setNotice(error.message))
            })}><DownloadSimpleIcon size={15} /> {format.toUpperCase()} 내보내기</button>)}
          </div>
        </details>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={event => {
          void readFile(event.target.files?.[0])
          event.target.value = ''
        }} />
        <input className="project-name" aria-label="프로젝트 이름" maxLength={100} value={project.name} onChange={event => {
          const name = event.target.value
          update(current => ({ ...current, name }))
        }} />
        <div className="history">
          <IconButton title="실행 취소" disabled={!past.length} onClick={undo}><ArrowCounterClockwiseIcon size={17} /></IconButton>
          <IconButton title="다시 실행" disabled={!future.length} onClick={redo}><ArrowClockwiseIcon size={17} /></IconButton>
        </div>
      </div>
      <div className="simulation-tools">
        <button className="request-button" onClick={() => { setShowRequest(true); open('inspector') }}><CrosshairIcon size={16} /><span>요청 설정</span></button>
        <IconButton title="한 단계 실행" disabled={simulation.status === '실행 중' || !project.request.from || !project.request.to}
          onClick={() => simulation.status === '일시정지' ? simulation.step() : simulation.start(project, true)}><SkipForwardIcon size={16} /></IconButton>
        <IconButton title="정지" disabled={!active} onClick={simulation.stop}><SquareIcon size={15} /></IconButton>
        <IconButton title="초기화" disabled={simulation.status === '대기'} onClick={simulation.reset}><ArrowClockwiseIcon size={16} /></IconButton>
        <select className="speed mono" aria-label="실행 속도" value={simulation.speed} onChange={e => simulation.setSpeed(+e.target.value)}>
          {[0.5, 1, 2, 4].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
        </select>
        <button className="run-button" disabled={!active && (!project.request.from || !project.request.to)} onClick={() => {
          if (simulation.status === '실행 중') simulation.pause()
          else if (simulation.status === '일시정지') simulation.resume()
          else simulation.start(project)
        }}>{simulation.status === '실행 중' ? <PauseIcon size={16} weight="fill" /> : <PlayIcon size={16} weight="fill" />}
          {simulation.status === '실행 중' ? '일시정지' : simulation.status === '일시정지' ? '재개' : '실행'}</button>
        <PageLink to="/guide" className="icon-button help-link" aria-label="도움말" title="도움말"><QuestionIcon size={19} /></PageLink>
      </div>
    </header>
    <nav className="touch-nav" aria-label="작업 화면">{views.map(([target, label, Icon]) =>
      <button key={target} aria-pressed={view === target} onClick={() => open(target)}><Icon size={17} />{label}</button>)}</nav>
    <div className="workbench">
      <aside className="library panel" data-closed={!!closed.library} aria-label="장비 라이브러리">
        <div className="panel-heading"><PackageIcon size={17} /><h2>장비 라이브러리</h2><IconButton title="장비 패널 접기" onClick={() => panel('library')}><SidebarSimpleIcon size={16} /></IconButton></div>
        <Library add={add} />
        <ResizeHandle axis="x" title="장비 패널 너비" value={dimensions.library} min={176} max={360} onChange={library => setDimensions(value => ({ ...value, library }))} />
      </aside>
      <main className="canvas-area">
        <div className="panel-heading canvas-heading">
          <GraphIcon size={16} /><h2>토폴로지</h2>
          <span className="canvas-tab">{selected.length ? `${selected.length}개 선택` : `${project.devices.length}개 장비`}</span>
          <div className="canvas-tools">
            {closed.library && <IconButton title="장비 라이브러리 열기" onClick={() => open('library')}><PackageIcon size={16} /></IconButton>}
            {closed.inspector && <IconButton title="속성 패널 열기" onClick={() => open('inspector')}><SlidersHorizontalIcon size={16} /></IconButton>}
            {closed.analysis && <IconButton title="분석 패널 열기" onClick={() => open('analysis')}><TerminalWindowIcon size={16} /></IconButton>}
            <IconButton title="영역 선택 모드" pressed={boxSelect} onClick={() => {
              setBoxSelect(!boxSelect)
              setConnecting(false)
              setOrigin('')
              canvas.current?.focus({ preventScroll: true })
            }}><SelectionIcon size={17} /></IconButton>
            <DeleteSelectionButton disabled={!selected.length} onDelete={deleteSelection} />
            <IconButton title="장비 연결 모드" pressed={connecting} onClick={() => { setConnecting(!connecting); setBoxSelect(false); setOrigin('') }}><LinkSimpleIcon size={17} /></IconButton>
            <IconButton title="격자 표시 전환" pressed={grid} onClick={() => setGrid(!grid)}><GridFourIcon size={16} /></IconButton>
            <IconButton title="미니맵 표시 전환" pressed={showMap} onClick={() => setShowMap(!showMap)}><MapTrifoldIcon size={16} /></IconButton>
            <IconButton title="화면 맞춤" onClick={() => { void flow.fitView({ padding: '7%', maxZoom: 1 }) }}><ArrowsOutSimpleIcon size={16} /></IconButton>
            <IconButton title={expanded || nativeFullscreen ? '전체 화면 종료' : '전체 화면'} pressed={expanded || nativeFullscreen}
              onClick={() => { void toggleFullscreen() }}>{expanded || nativeFullscreen ? <CornersInIcon size={17} /> : <CornersOutIcon size={17} />}</IconButton>
          </div>
        </div>
        <div className="canvas-surface" ref={canvas} tabIndex={0} aria-label="캔버스 작업 영역"
          onKeyDownCapture={onCanvasKey} onPointerDownCapture={event => {
            if (!(event.target as HTMLElement).closest('button, input, select, textarea')) canvas.current?.focus({ preventScroll: true })
          }}>
          <Topology key={generation} project={project} selection={selected} connectionEndpoints={connectionEndpoints} boxSelect={boxSelect} plannedEdges={plannedEdges}
            traveledEdges={traveledEdges} pulse={simulation.pulse} pulseDuration={420 / simulation.speed} tapConnect={connecting} onSelect={select}
            onSelectionChange={(type, changes) => {
              setSelection(current => applySelection(current, type, changes))
              if (changes.some(change => change.selected)) {
                setShowRequest(false)
                setClosed(current => current.inspector ? { ...current, inspector: false } : current)
              }
            }}
            onAdd={add} onConnect={connect} showMap={showMap} grid={grid} onMove={moveDevices} />
          {boxSelect && <div className="canvas-hint" role="status">빈 공간에서 드래그해 여러 항목을 선택하세요.</div>}
          {connecting && <div className="canvas-hint" role="status">{origin ? '목적지 장비를 선택하세요.' : '출발 장비를 선택하세요.'}</div>}
          {!project.devices.length && !connecting && <div className="canvas-empty"><GraphIcon size={29} /><strong>아직 배치한 장비가 없습니다</strong><button onClick={() => open('library')}>장비 라이브러리 열기</button></div>}
          {(notice || issue) && <div className="notice" role="status"><WarningCircleIcon size={16} /><span>{notice || issue}</span>{notice && <IconButton title="알림 닫기" onClick={() => setNotice('')}><XIcon size={14} /></IconButton>}</div>}
        </div>
      </main>
      <aside className="inspector panel" data-closed={!!closed.inspector} aria-label="속성 패널">
        <div className="panel-heading"><SlidersHorizontalIcon size={17} /><h2>속성</h2><IconButton title="속성 패널 접기" onClick={() => panel('inspector')}><SidebarSimpleIcon size={16} /></IconButton></div>
        <div className="inspector-tabs">
          <button aria-pressed={!showRequest} onClick={() => setShowRequest(false)}>선택 항목</button>
          <button aria-pressed={showRequest} onClick={() => setShowRequest(true)}>요청</button>
        </div>
        <div className="inspector-body">
          {showRequest ? <RequestEditor project={project} route={route} events={simulation.events} onFocusRoute={fitRoute} patch={patch => update(current => ({ ...current, request: { ...current.request, ...patch } }))} /> :
            device ? <DeviceInspector key={device.id} device={device} devices={project.devices} update={editDevice} duplicate={duplicate} remove={() => remove([device.id], [])} /> :
              edge ? <LinkInspector link={edge} devices={project.devices} update={editLink} remove={() => remove([], [edge.id])} /> :
                selected.length > 1 ? <section className="form-section"><h3>{selected.length}개 항목 선택됨</h3><button onClick={deleteSelection}>선택한 항목 모두 삭제</button></section> :
                <p className="analysis-empty">캔버스에서 장비 또는 연결을 선택하세요.</p>}
        </div>
        <ResizeHandle axis="x" reverse title="속성 패널 너비" value={dimensions.inspector} min={240} max={420} onChange={inspector => setDimensions(value => ({ ...value, inspector }))} />
      </aside>
      <section className="analysis panel" data-closed={!!closed.analysis} aria-label="시뮬레이션 분석">
        <div className="panel-heading analysis-heading"><ListBulletsIcon size={16} /><h2>시뮬레이션 분석</h2><ContextHelp topic="analysis" /><IconButton title="분석 패널 접기" onClick={() => panel('analysis')}><CaretDownIcon size={16} /></IconButton></div>
        <Analysis events={simulation.events} project={project} runtime={simulation.runtime} />
        <ResizeHandle axis="y" reverse title="분석 패널 높이" value={dimensions.analysis} min={137} max={460} onChange={analysis => setDimensions(value => ({ ...value, analysis }))} />
      </section>
    </div>
    <footer className="statusbar">
      <span className="status-value"><i className={simulation.status === '실패' ? 'failed' : active ? 'active' : ''} />{simulation.status}</span>
      <span className="mono">{simulation.events.at(-1)?.at ?? 0} ms</span>
      <span className="status-count">{project.devices.length} 장비 <b>·</b> {project.links.length} 연결</span>
      <span className="status-mode">논리 시뮬레이션</span>
    </footer>
  </div>
}

export function Studio() {
  return <ReactFlowProvider><Workspace /></ReactFlowProvider>
}
