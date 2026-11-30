import type { Device, Format, Link, Project, Rule } from './model'
import { maxHops, permits, planRoute } from './routing'
import type { Hop } from './routing'

type EventKind = 'send' | 'receive' | 'rule' | 'reply' | 'drop' | 'error' | 'timeout'
export interface SimulationEvent {
  id: number
  trace: string
  at: number
  kind: EventKind
  from: string
  to: string
  edge?: string
  protocol?: string
  body: string
  detail: string
  response?: boolean
}

interface Message { body: string; path: Hop[]; remaining: Hop[]; response: boolean }
interface Task { at: number; run: () => void }

function decode(body: string, format: Format): unknown {
  if (format === 'JSON') {
    try { return JSON.parse(body) } catch { throw new Error('JSON 데이터 형식 오류') }
  }
  if (format === 'Hex' && !/^(?:[\da-f]{2}\s*)*$/i.test(body.trim())) throw new Error('Hex 데이터 형식 오류')
  return body
}

function matches(rule: Rule, context: unknown) {
  if (!rule.path.trim()) return true
  let value = context
  for (const part of rule.path.split('.')) {
    if (['__proto__', 'prototype', 'constructor'].includes(part)) return false
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return false
    value = (value as Record<string, unknown>)[part]
  }
  let expected: unknown = rule.equals
  try { expected = JSON.parse(rule.equals) } catch { /* Compare a literal string. */ }
  return JSON.stringify(value) === JSON.stringify(expected)
}

export class Simulation {
  readonly events: SimulationEvent[] = []
  readonly state: Record<string, unknown> = Object.create(null)
  private readonly project: Project
  private readonly devices: Map<string, Device>
  private readonly tasks: Task[] = []
  private awaitingReply = false
  private processed = 0
  private clock = 0

  constructor(project: Project) {
    this.project = structuredClone(project)
    this.devices = new Map(this.project.devices.map(device => [device.id, device]))
    for (const device of this.project.devices) this.state[device.id] = device.initialState
    const { from, to, body, timeout } = this.project.request
    this.schedule(0, () => {
      const plan = planRoute(this.project)
      if (!plan.ok) {
        this.emit('error', from, to, body, plan.reason)
        return
      }
      const [first, ...remaining] = plan.hops
      this.awaitingReply = this.send({ body, path: [], remaining, response: false }, from, first.to, first.link)?.pattern === 'request-response'
      if (this.awaitingReply) this.schedule(timeout, () => {
        this.awaitingReply = false
        this.tasks.length = 0
        this.emit('timeout', from, to, body, '가상 응답 대기 시간이 만료되었습니다.')
      })
    })
  }

  get pending() { return this.tasks.length > 0 }

  step() {
    const task = this.tasks.shift()
    if (!task) return
    this.clock = task.at
    if (++this.processed > 512 || this.clock > 60_000) {
      this.tasks.length = 0
      this.emit('error', '', '', '', '이벤트 또는 가상 시간 한도에 도달했습니다.')
      return
    }
    task.run()
  }

  private schedule(delay: number, run: () => void) {
    const at = this.clock + delay
    const index = this.tasks.findIndex(task => task.at > at)
    this.tasks.splice(index === -1 ? this.tasks.length : index, 0, { at, run })
  }

  private emit(kind: EventKind, from: string, to: string, body: string, detail: string, link?: Link, response = false) {
    this.events.push({ id: this.events.length + 1, trace: 'TRACE-001', at: this.clock, kind, from, to, body, detail, edge: link?.id, protocol: link?.protocol, response })
  }

  private send(message: Message, from: string, to: string, selectedLink?: Link): Link | undefined {
    const { body, path, response } = message
    const source = this.devices.get(from)
    const target = this.devices.get(to)
    const fail = (reason: string, link?: Link) => this.emit('error', from, to, body, reason, link, response)
    if (!source || !target || from === to) { fail('유효한 출발·목적지 장비를 선택하세요.'); return }
    if (!source.enabled || !target.enabled) { fail('출발 또는 목적지 장비가 비활성 상태입니다.'); return }
    if (path.length >= maxHops && !response) { fail('최대 전달 홉을 초과했습니다.'); return }
    const candidates = this.project.links.filter(link =>
      (link.source === from && link.target === to) || (link.target === from && link.source === to))
    const link = selectedLink ?? candidates.find(link => permits(link, from))
    if (!link) {
      fail(candidates.length ? '연결의 방향, 유형 또는 활성화 설정이 전송을 허용하지 않습니다.' : '두 장비 사이에 직접 연결이 없습니다.')
      return
    }
    const format = response ? link.responseFormat : link.format
    try { decode(body, format) } catch (error) { fail((error as Error).message, link); return }
    this.emit('send', from, to, body, response ? '응답 전송' : '메시지 전송', link, response)
    const nextPath = response ? path : [...path, { link, from, to }]
    this.schedule(link.latency, () => {
      this.emit('receive', from, to, body, response ? '응답 수신' : '메시지 수신', link, response)
      if (response) {
        if (nextPath.length) this.answer(body, nextPath)
        else {
          this.awaitingReply = false
          this.tasks.length = 0
          this.emit('reply', from, to, body, '요청과 응답이 연결되었습니다.', link, true)
        }
        return
      }
      this.schedule(target.delay, () => this.process(target, link, { ...message, path: nextPath }))
    })
    return link
  }

  private answer(body: string, path: Hop[]) {
    const hop = path.at(-1)
    if (!hop) return
    const { link, from, to } = hop
    if (link.pattern !== 'request-response') {
      this.emit('error', to, from, body, '요청·응답 연결에서만 응답을 전송할 수 있습니다.', link, true)
      return
    }
    this.send({ body, path: path.slice(0, -1), remaining: [], response: true }, to, from, link)
  }

  private process(device: Device, link: Link, message: Message, start = 0) {
    let body = message.body
    try {
      for (let index = start; index < device.rules.length; index++) {
        const rule = device.rules[index]
        if (!rule.enabled || !matches(rule, { body: decode(body, link.format), state: this.state[device.id], device })) continue
        switch (rule.action) {
          case 'transform':
            decode(rule.value, link.format)
            body = rule.value
            break
          case 'state':
            this.state[device.id] = decode(rule.value, 'JSON')
            break
          case 'forward': {
            const peer = rule.value.trim()
            const [next, ...remaining] = message.remaining
            if (next?.to === peer) {
              this.send({ ...message, body, remaining }, device.id, peer, next.link)
              return
            }
            const destination = message.remaining.at(-1)?.to
            if (destination && peer !== destination) {
              const reroute = planRoute(this.project, peer, destination)
              if (!reroute.ok) throw new Error('전달 규칙을 적용한 뒤 목적지에 도달할 수 없습니다.')
              this.send({ ...message, body, remaining: reroute.hops }, device.id, peer)
            } else {
              this.send({ ...message, body, remaining: [] }, device.id, peer)
            }
            return
          }
          case 'respond':
            if (message.remaining.length) throw new Error('중간 장비의 응답으로 목적지에 도달하지 못했습니다.')
            this.answer(rule.value || body, message.path)
            return
          case 'drop':
            this.emit('drop', device.id, device.id, body, rule.value || '규칙이 메시지를 폐기했습니다.', link)
            return
          case 'delay': {
            const delay = Number(rule.value)
            if (!Number.isFinite(delay) || delay < 0 || delay > 60_000) throw new Error('지연은 0–60000ms 범위여야 합니다.')
            this.emit('rule', device.id, device.id, body, `처리 지연 ${delay}ms`, link)
            this.schedule(delay, () => this.process(device, link, { ...message, body }, index + 1))
            return
          }
          case 'log':
            break
        }
        this.emit('rule', device.id, device.id, body, rule.action === 'log' ? rule.value : rule.action, link)
      }
      const [next, ...remaining] = message.remaining
      if (next) this.send({ ...message, body, remaining }, device.id, next.to, next.link)
    } catch (error) {
      this.emit('error', device.id, device.id, body, (error as Error).message, link)
    }
  }
}
