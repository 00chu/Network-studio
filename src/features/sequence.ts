import type { Project } from '../engine/model'
import type { SimulationEvent } from '../engine/simulation'

function mermaidText(value: string) {
  return value.replace(/[\r\n]/g, ' ').replace(/[^\p{L}\p{N} .:_()/→-]/gu, ' ').trim()
}

export function sequenceDiagram(project: Project, events: readonly SimulationEvent[]) {
  const ids = new Map(project.devices.map((device, index) => [device.id, `D${index + 1}`]))
  const used = new Set(events.flatMap(event => [event.from, event.to]))
  const participants = project.devices.filter(device => used.has(device.id)).map(device =>
    `    participant ${ids.get(device.id)} as ${mermaidText(device.name) || ids.get(device.id)}`)
  const lines = events.flatMap(event => {
    const from = ids.get(event.from)
    const to = ids.get(event.to)
    const detail = `${event.at} ms · ${mermaidText(event.detail)}`
    if (event.kind === 'send' && from && to) return [`    ${from}${event.response ? '-->>' : '->>'}${to}: ${detail}`]
    if (['rule', 'error', 'drop', 'timeout'].includes(event.kind) && (to || from)) return [`    Note over ${to || from}: ${detail}`]
    return []
  })
  return ['sequenceDiagram', ...participants, ...lines, ''].join('\n')
}
