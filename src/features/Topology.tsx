import { useMemo, useRef } from 'react'
import type { DragEvent } from 'react'
import {
  Background, BaseEdge, Controls, Handle, MiniMap, Position, ReactFlow, MarkerType, getBezierPath,
  useReactFlow,
} from '@xyflow/react'
import type { Connection, Edge, EdgeProps, Node, NodeProps, XYPosition } from '@xyflow/react'
import { ArrowsLeftRightIcon, BracketsCurlyIcon, CellTowerIcon, DatabaseIcon, DesktopIcon, GlobeIcon, HardDriveIcon, PlugsConnectedIcon, ShieldIcon, StackIcon, SwapIcon } from '@phosphor-icons/react'
import type { Device, Link, Project } from '../engine/model'
import type { SimulationEvent } from '../engine/simulation'
import { nodeHeight, nodeWidth, verticalLink } from './geometry'

export const deviceIcons = {
  host: DesktopIcon, switch: SwapIcon, router: ArrowsLeftRightIcon, firewall: ShieldIcon, web: GlobeIcon,
  app: StackIcon, database: DatabaseIcon, cache: HardDriveIcon, broker: PlugsConnectedIcon, service: CellTowerIcon, custom: BracketsCurlyIcon,
}

type StudioNode = Node<Device, 'device'>
type StudioEdge = Edge<{ pulse?: SimulationEvent; duration: number }, 'signal'>
export type Selection = { type: 'device' | 'link'; id: string }

function DeviceNode({ data, selected }: NodeProps<StudioNode>) {
  const Icon = deviceIcons[data.kind]
  return <div className={`device-node ${selected ? 'selected' : ''}`}>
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
  selection?: Selection
  pulse?: SimulationEvent
  pulseDuration: number
  tapConnect: boolean
  onSelect: (selection?: Selection) => void
  onConnect: (source: string, target: string) => void
  onMove: (positions: ReadonlyMap<string, XYPosition>) => void
  onAdd: (model: string, kind: Device['kind'], position: XYPosition) => void
  onDelete: (devices: string[], links: string[]) => void
  showMap: boolean
  grid: boolean
}

export function Topology({ project, selection, pulse, pulseDuration, tapConnect, onSelect, onConnect, onMove, onAdd, onDelete, showMap, grid }: Props) {
  const flow = useReactFlow<StudioNode, StudioEdge>()
  const positions = useRef(new Map<string, XYPosition>())
  const devices = useMemo(() => new Map(project.devices.map(device => [device.id, device])), [project.devices])
  const nodes: StudioNode[] = project.devices.map(device => ({
    id: device.id, type: 'device', data: device, position: positions.current.get(device.id) ?? { x: device.x, y: device.y },
    selected: selection?.type === 'device' && selection.id === device.id,
    width: nodeWidth, height: nodeHeight, ariaLabel: device.name,
  }))
  const edges: StudioEdge[] = project.links.map(link => {
    const vertical = verticalLink(devices.get(link.source)!, devices.get(link.target)!)
    const selected = selection?.type === 'link' && selection.id === link.id
    const color = selected ? '#bdeb75' : link.enabled ? '#69736b' : '#444444'
    const marker = { type: MarkerType.ArrowClosed, color, width: 17, height: 17, orient: 'auto-start-reverse' }
    return { id: link.id, type: 'signal', source: link.source, target: link.target,
      sourceHandle: vertical ? 'bottom' : null, targetHandle: vertical ? 'top' : null,
      label: link.name || (link.type === 'physical' ? '물리 연결' : link.protocol), selected,
      markerStart: link.type === 'logical' && link.direction !== 'forward' ? marker : undefined,
      markerEnd: link.type === 'logical' && link.direction !== 'reverse' ? marker : undefined,
      data: { pulse: pulse?.edge === link.id ? pulse : undefined, duration: pulseDuration },
      style: { stroke: color, strokeWidth: selected ? 2 : 1.5, strokeDasharray: link.type === 'physical' || !link.enabled ? '5 5' : undefined },
    }
  })

  function connect(connection: Connection) {
    if (connection.source !== connection.target) onConnect(connection.source, connection.target)
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    const model = event.dataTransfer.getData('application/network-studio')
    const kind = Object.keys(deviceIcons).find(key => key === event.dataTransfer.getData('application/network-kind'))
    if (model && kind) onAdd(model.slice(0, 100), kind as Device['kind'], flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }))
  }

  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
    fitView fitViewOptions={{ padding: '7%', maxZoom: 1 }} minZoom={0.18} maxZoom={2}
    nodesConnectable={!tapConnect} connectOnClick={false}
    onConnect={connect} onNodeClick={(_event, node) => onSelect({ type: 'device', id: node.id })}
    onEdgeClick={(_event, edge) => onSelect({ type: 'link', id: edge.id })}
    onPaneClick={() => onSelect(undefined)}
    onNodesChange={changes => {
      for (const change of changes) {
        if (change.type !== 'position' || !change.position) continue
        if (change.dragging) positions.current.set(change.id, change.position)
        else if (!positions.current.has(change.id)) onMove(new Map([[change.id, change.position]]))
      }
    }}
    onNodeDragStop={(_event, node) => {
      const finalPositions = new Map(positions.current)
      finalPositions.set(node.id, node.position)
      positions.current.clear()
      onMove(finalPositions)
    }}
    onDelete={({ nodes, edges }) => onDelete(nodes.map(node => node.id), edges.map(edge => edge.id))}
    isValidConnection={connection => connection.source !== connection.target}
    onDrop={drop} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
    proOptions={{ hideAttribution: true }} aria-label="토폴로지 캔버스">
    {grid && <Background gap={20} size={1.15} color="#383b36" />}
    <Controls showInteractive={false} position="bottom-left" />
    {showMap && <MiniMap position="bottom-right" nodeColor="#62714f" maskColor="rgba(12,12,12,.64)" pannable zoomable />}
  </ReactFlow>
}

export const directionLabels: Record<Link['direction'], string> = { forward: 'A → B', reverse: 'A ← B', both: 'A ↔ B' }
