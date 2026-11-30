import { z } from 'zod'

export const kinds = ['host', 'switch', 'router', 'firewall', 'web', 'app', 'database', 'cache', 'broker', 'service', 'custom'] as const
export const protocols = ['HTTP', 'TCP', 'UDP', 'Custom'] as const
export const formats = ['JSON', 'Text', 'XML', 'SQL', 'Hex'] as const
export const actions = ['transform', 'state', 'forward', 'respond', 'delay', 'log', 'drop'] as const
export const directions = ['forward', 'reverse', 'both'] as const
export const patterns = ['one-way', 'request-response', 'bidirectional-message'] as const
const text = z.string().max(64_000)
const id = z.string().min(1).max(100).regex(/^[\w-]+$/)
const latency = z.number().min(0).max(60_000)

const ruleSchema = z.object({
  id, enabled: z.boolean(), path: z.string().max(256), equals: text,
  action: z.enum(actions), value: text,
})

const deviceSchema = z.object({
  id, name: z.string().max(100), model: z.string().max(100), kind: z.enum(kinds),
  x: z.number().min(-1_000_000).max(1_000_000), y: z.number().min(-1_000_000).max(1_000_000),
  ip: z.string().max(80), mac: z.string().max(80),
  ports: z.array(z.object({ name: z.string().max(80), number: z.number().int().min(1).max(65535), transport: z.enum(['TCP', 'UDP']) })).max(32),
  enabled: z.boolean(), delay: latency, initialState: z.record(z.string(), z.json()),
  rules: z.array(ruleSchema).max(32),
})

const linkSchema = z.object({
  id, source: id, target: id, name: z.string().max(100),
  type: z.enum(['logical', 'physical']), direction: z.enum(directions), pattern: z.enum(patterns),
  protocol: z.enum(protocols), format: z.enum(formats), responseFormat: z.enum(formats),
  latency, enabled: z.boolean(),
}).refine(link => link.type === 'physical' || link.pattern !== 'bidirectional-message' || link.direction === 'both', {
  path: ['direction'], message: '양방향 메시지에는 양방향 연결이 필요합니다.',
})

export const projectSchema = z.object({
  version: z.literal(1), name: z.string().max(100),
  devices: z.array(deviceSchema).max(200), links: z.array(linkSchema).max(800),
  request: z.object({ from: z.union([id, z.literal('')]), to: z.union([id, z.literal('')]), body: text, timeout: latency }),
})

export type Project = z.infer<typeof projectSchema>
export type Device = z.infer<typeof deviceSchema>
export type Link = z.infer<typeof linkSchema>
export type Rule = z.infer<typeof ruleSchema>
export type Format = Link['format']
export type Json = z.infer<ReturnType<typeof z.json>>
