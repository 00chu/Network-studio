import type { Project } from '../engine/model'
import { nodeHeight, nodeWidth, verticalLink } from './geometry'

function escapeXml(text: string) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g, character => entities[character])
}

export function renderDiagram(project: Project) {
  const devices = new Map(project.devices.map(device => [device.id, device]))
  const xs = project.devices.map(device => device.x)
  const ys = project.devices.map(device => device.y)
  const minX = Math.min(...xs, ...(xs.length ? [] : [0])) - 32
  const minY = Math.min(...ys, ...(ys.length ? [] : [0])) - 32
  const width = Math.max(...xs, ...(xs.length ? [] : [0])) + nodeWidth + 32 - minX
  const height = Math.max(...ys, ...(ys.length ? [] : [0])) + nodeHeight + 32 - minY
  const links = project.links.map(link => {
    const source = devices.get(link.source)
    const target = devices.get(link.target)
    if (!source || !target) return ''
    const vertical = verticalLink(source, target)
    const x1 = source.x + (vertical ? nodeWidth / 2 : nodeWidth)
    const y1 = source.y + (vertical ? nodeHeight : nodeHeight / 2)
    const x2 = target.x + (vertical ? nodeWidth / 2 : 0)
    const y2 = target.y + (vertical ? 0 : nodeHeight / 2)
    const midX = (x1 + x2) / 2
    const midY = (y1 + y2) / 2
    const curve = vertical ? `${x1} ${midY} ${x2} ${midY}` : `${midX} ${y1} ${midX} ${y2}`
    const start = link.type === 'logical' && link.direction !== 'forward' ? ' marker-start="url(#arrow)"' : ''
    const end = link.type === 'logical' && link.direction !== 'reverse' ? ' marker-end="url(#arrow)"' : ''
    const dashed = link.type === 'physical' || !link.enabled ? ' stroke-dasharray="5 5"' : ''
    return `<g><path d="M ${x1} ${y1} C ${curve} ${x2} ${y2}" fill="none" stroke="#8d9a88"${start}${end}${dashed}/><text x="${midX}" y="${midY - 8}" text-anchor="middle" font-size="10">${escapeXml(link.name || (link.type === 'physical' ? '물리 연결' : link.protocol))}</text></g>`
  })
  const nodes = project.devices.map(device => `<g transform="translate(${device.x} ${device.y})"><rect width="${nodeWidth}" height="${nodeHeight}" rx="6" fill="#171717" stroke="#444"/><circle cx="13" cy="22" r="3" fill="${device.enabled ? '#bdeb75' : '#777'}"/>
    <text x="23" y="26" font-size="13">${escapeXml(device.name.slice(0, 20))}</text><text x="23" y="47" font-size="11" fill="#a0a0a0">${escapeXml((device.ip || device.model).slice(0, 22))}</text></g>`)
  return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}">
    <defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L8 4 L0 8 Z" fill="#8d9a88"/></marker></defs>
    <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#0c0c0c"/>
    <g font-family="system-ui, sans-serif" fill="#e5e5e5">${links.join('')}${nodes.join('')}</g></svg>` }
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function filename(project: Project, extension: string) {
  return `${project.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'network-studio'}.${extension}`
}

export async function exportDiagram(project: Project, format: 'svg' | 'png') {
  const { svg, width, height } = renderDiagram(project)
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  if (format === 'svg') {
    downloadFile(blob, filename(project, format))
    return
  }

  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(2, 4096 / width, 4096 / height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('PNG 캔버스를 만들 수 없습니다.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('PNG 인코딩에 실패했습니다.')
    downloadFile(png, filename(project, format))
  } finally {
    URL.revokeObjectURL(url)
  }
}
