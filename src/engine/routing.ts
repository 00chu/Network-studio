import type { Link, Project } from './model'

export interface Hop { link: Link; from: string; to: string }
export type RoutePlan = { ok: true; hops: Hop[] } | { ok: false; reason: string }
export const maxHops = 24

export function permits(link: Link, from: string) {
  return link.type === 'logical' && link.enabled && (
    (link.source === from && link.direction !== 'reverse') ||
    (link.target === from && link.direction !== 'forward')
  )
}

export function planRoute(project: Project, from = project.request.from, to = project.request.to): RoutePlan {
  const devices = new Map(project.devices.map(device => [device.id, device]))
  if (!devices.has(from) || !devices.has(to) || from === to) {
    return { ok: false, reason: '서로 다른 출발·목적지 장비를 선택하세요.' }
  }
  if (!devices.get(from)?.enabled || !devices.get(to)?.enabled) {
    return { ok: false, reason: '출발 또는 목적지 장비가 비활성 상태입니다.' }
  }

  const graph = new Map<string, Hop[]>()
  for (const link of project.links) {
    for (const [start, end] of [[link.source, link.target], [link.target, link.source]]) {
      if (!devices.get(start)?.enabled || !devices.get(end)?.enabled || !permits(link, start)) continue
      const adjacent = graph.get(start) ?? []
      adjacent.push({ link, from: start, to: end })
      graph.set(start, adjacent)
    }
  }

  const queue = [{ id: from, hops: [] as Hop[] }]
  const visited = new Set([from])
  for (const { id, hops } of queue) {
    if (id === to) return { ok: true, hops }
    if (hops.length >= maxHops) continue
    for (const hop of graph.get(id) ?? []) {
      if (visited.has(hop.to)) continue
      visited.add(hop.to)
      queue.push({ id: hop.to, hops: [...hops, hop] })
    }
  }
  return { ok: false, reason: '목적지까지 이용 가능한 논리 경로가 없습니다. 연결 방향, 비활성 장비와 최대 홉 수를 확인하세요.' }
}
