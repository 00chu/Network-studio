import { useMemo, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import {
  Background, BaseEdge, Controls, Handle, MiniMap, Position, ReactFlow, MarkerType, SelectionMode, BackgroundVariant, getBezierPath,
  useReactFlow,
} from '@xyflow/react'
import type { Connection, Edge, EdgeProps, Node, NodeProps, XYPosition } from '@xyflow/react'
import { ArrowsLeftRightIcon, BracketsCurlyIcon, CellTowerIcon, DatabaseIcon, DesktopIcon, GlobeIcon, HardDriveIcon, PlugsConnectedIcon, ShieldIcon, StackIcon, SwapIcon } from '@phosphor-icons/react'
import type { Device, Link, Project } from '../engine/model'
import type { SimulationEvent } from '../engine/simulation'
import { deviceColor } from './catalog'
import { nodeHeight, nodeWidth, verticalLink } from './geometry'

export const deviceIcons = {
  host: DesktopIcon, switch: SwapIcon, router: ArrowsLeftRightIcon, firewall: ShieldIcon, web: GlobeIcon,
  app: StackIcon, database: DatabaseIcon, cache: HardDriveIcon, broker: PlugsConnectedIcon, service: CellTowerIcon, custom: BracketsCurlyIcon,
}

type Endpoint = 'source' | 'target'
type StudioNode = Node<Device & { endpoint?: Endpoint }, 'device'>
type StudioEdge = Edge<{ pulse?: SimulationEvent; duration: number }, 'signal'>
export type Selection = { type: 'device' | 'link'; id: string }
type SelectionChange = { id: string; selected: boolean }

export function applySelection(current: Selection[], type: Selection['type'], changes: readonly SelectionChange[]) {
  const changesById = new Map(changes.map(change => [change.id, change.selected]))
  const next = current.filter(item => item.type !== type || changesById.get(item.id) !== false)
  const existing = new Set(next.filter(item => item.type === type).map(item => item.id))
  for (const [id, selected] of changesById) {
    if (selected && !existing.has(id)) next.push({ id, type })
  }
  return next
}

function DeviceNode({ data, selected }: NodeProps<StudioNode>) {
  const Icon = deviceIcons[data.kind]
  const { endpoint } = data
  return <div className={`device-node ${selected ? 'selected' : ''}`} data-endpoint={endpoint} style={{ '--device-color': deviceColor(data.kind) } as CSSProperties}>
    {endpoint && <span className="endpoint-label">{endpoint === 'source' ? '출발' : '목적지'}</span>}
    <Handle type="target" position={Position.Left} />
    <Handle type="target" id="top" position={Position.Top} />
    <Icon size={20} className="device-glyph" />
    <div><strong>{data.name}</strong><small>{data.model}</small></div>
    <span className={`device-led ${data.enabled ? 'online' : ''}`} title={data.enabled ? '활성' : '비활성'} />
    <Handle type="source" position={Position.Right} />
    <Handle type="source" id="bottom" position={Position.Bottom} />
  </div>
}

function SignalEdge(props: EdgeProps<StudioEdge>) {
  const [path, labelX, labelY] = getBezierPath(props)
  const pulse = props.data?.pulse
  const reverse = pulse && pulse.from !== props.source
  return <>
    <BaseEdge path={path} markerStart={props.markerStart} markerEnd={props.markerEnd} style={props.style} />
    {props.label && <text x={labelX} y={labelY - 9} className="edge-label" textAnchor="middle">{props.label}</text>}
    {pulse && <circle key={pulse.id} r="4" className="packet-pulse" aria-hidden="true">
      <animateMotion path={path} dur={`${props.data?.duration ?? 420}ms`} keyPoints={reverse ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" fill="freeze" />
    </circle>}
  </>
}

const nodeTypes = { device: DeviceNode }
const edgeTypes = { signal: SignalEdge }

type Props = {
  project: Project
  selection: Selection[]
  connectionEndpoints?: { source: string; target?: string }
  boxSelect: boolean
  plannedEdges: ReadonlySet<string>
  traveledEdges: ReadonlySet<string>
  pulse?: SimulationEvent
  pulseDuration: number
  tapConnect: boolean
  onSelect: (selection?: Selection) => void
  onSelectionChange: (type: Selection['type'], changes: readonly SelectionChange[]) => void
  onConnect: (source: string, target: string) => void
  onMove: (positions: ReadonlyMap<string, XYPosition>) => void
  onAdd: (model: string, kind: Device['kind'], position: XYPosition) => void
  showMap: boolean
  grid: boolean
}

export function Topology({ project, selection, connectionEndpoints, boxSelect, plannedEdges, traveledEdges, pulse, pulseDuration, tapConnect, onSelect, onSelectionChange, onConnect, onMove, onAdd, showMap, grid }: Props) {
  const flow = useReactFlow<StudioNode, StudioEdge>()
  const [positions, setPositions] = useState<ReadonlyMap<string, XYPosition>>(() => new Map())
  const devices = useMemo(() => new Map(project.devices.map(device => [device.id, device])), [project.devices])
  const { nodes, edges } = useMemo(() => {
    const selectedDevices = new Set(selection.filter(item => item.type === 'device').map(item => item.id))
    const selectedLinks = new Set(selection.filter(item => item.type === 'link').map(item => item.id))
    const nodes: StudioNode[] = project.devices.map(device => ({
      id: device.id, type: 'device', data: {
        ...device,
        endpoint: connectionEndpoints?.source === device.id ? 'source' : connectionEndpoints?.target === device.id ? 'target' : undefined,
      }, position: { x: device.x, y: device.y },
      selected: selectedDevices.has(device.id),
      width: nodeWidth, height: nodeHeight, ariaLabel: device.name,
    }))
    const edges: StudioEdge[] = project.links.map(link => {
      const vertical = verticalLink(devices.get(link.source)!, devices.get(link.target)!)
      const selected = selectedLinks.has(link.id)
      const planned = plannedEdges.has(link.id)
      const traveled = traveledEdges.has(link.id)
      const color = selected || traveled ? '#bdeb75' : planned ? '#78bdff' : link.enabled ? '#69736b' : '#444444'
      const marker = { type: MarkerType.ArrowClosed, color, width: 17, height: 17, orient: 'auto-start-reverse' }
      return { id: link.id, type: 'signal', source: link.source, target: link.target,
        sourceHandle: vertical ? 'bottom' : null, targetHandle: vertical ? 'top' : null,
        label: link.name || (link.type === 'physical' ? '물리 연결' : link.protocol), selected,
        markerStart: link.type === 'logical' && link.direction !== 'forward' ? marker : undefined,
        markerEnd: link.type === 'logical' && link.direction !== 'reverse' ? marker : undefined,
        data: { pulse: pulse?.edge === link.id ? pulse : undefined, duration: pulseDuration },
        style: { stroke: color, strokeWidth: selected || traveled ? 2.5 : planned ? 2 : 1.5, strokeDasharray: (planned && !traveled) || link.type === 'physical' || !link.enabled ? '5 5' : undefined },
      }
    })
    return { nodes, edges }
  }, [project, devices, selection, connectionEndpoints, plannedEdges, traveledEdges, pulse, pulseDuration])

  const displayNodes = positions.size ? nodes.map(node => {
    const position = positions.get(node.id)
    return position ? { ...node, position, dragging: true } : node
  }) : nodes

  function connect(connection: Connection) {
    if (connection.source !== connection.target) onConnect(connection.source, connection.target)
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    const model = event.dataTransfer.getData('application/network-studio')
    const kind = Object.keys(deviceIcons).find(key => key === event.dataTransfer.getData('application/network-kind'))
    if (model && kind) onAdd(model.slice(0, 100), kind as Device['kind'], flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
  }

  function commitDrag(dragged: StudioNode[]) {
    const finalPositions = new Map(positions)
    for (const node of dragged) finalPositions.set(node.id, node.position)
    setPositions(new Map())
    if (finalPositions.size) onMove(finalPositions)
  }

  return <ReactFlow nodes={displayNodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
    fitView fitViewOptions={{ padding: '7%', maxZoom: 1 }} minZoom={0.18} maxZoom={2}
    nodeDragThreshold={0} nodesConnectable={!tapConnect} connectOnClick={false}
    deleteKeyCode={null} selectionOnDrag={boxSelect} selectionMode={SelectionMode.Partial}
    panOnDrag={!boxSelect} multiSelectionKeyCode={['Control', 'Meta']}
    onConnect={connect} onNodeClick={(_event, node) => { if (tapConnect) onSelect({ type: 'device', id: node.id }) }}
    onPaneClick={() => onSelect(undefined)}
    onNodesChange={changes => {
      const selectionChanges = [...changes].filter(change => change.type === 'select')
      if (selectionChanges.length && !tapConnect) onSelectionChange('device', selectionChanges)
      const moved = new Map<string, XYPosition>()
      for (const change of changes) {
        if (change.type === 'position' && change.position && change.dragging) moved.set(change.id, change.position)
      }
      if (moved.size) setPositions(previous => new Map([...previous, ...moved]))
    }}
    onEdgesChange={changes => {
      const selectionChanges = [...changes].filter(change => change.type === 'select')
      if (selectionChanges.length && !tapConnect) onSelectionChange('link', selectionChanges)
    }}
    onNodeDragStop={(_event, node, dragged) => commitDrag(dragged.length ? dragged : [node])}
    onSelectionDragStop={(_event, dragged) => commitDrag(dragged)}
    isValidConnection={connection => connection.source !== connection.target}
    onDrop={drop} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
    proOptions={{ hideAttribution: true }} aria-label="토폴로지 캔버스">
    {grid && <Background variant={BackgroundVariant.Lines} gap={24} lineWidth={1} color="#373d40" />}
    <Controls showInteractive={false} position="bottom-left" />
    {showMap && <MiniMap position="bottom-right" nodeColor={node => deviceColor(devices.get(node.id)?.kind ?? 'custom')} maskColor="rgba(12,12,12,.64)" pannable zoomable />}
  </ReactFlow>
}

export const directionLabels: Record<Link['direction'], string> = { forward: 'A → B', reverse: 'A ← B', both: 'A ↔ B' }
