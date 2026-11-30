import { projectSchema } from './model'
import type { Device, Link, Project } from './model'

export const categories = [
  ['클라이언트', [['PC', 'host'], ['Browser', 'host'], ['Mobile', 'host'], ['API Client', 'host']]],
  ['네트워크', [['Hub', 'switch'], ['L2 Switch', 'switch'], ['Router', 'router'], ['Firewall', 'firewall'], ['Load Balancer', 'router']]],
  ['애플리케이션', [['Nginx', 'web'], ['Web Server', 'web'], ['Spring Boot', 'app'], ['Node.js', 'app']]],
  ['데이터 · 서비스', [['PostgreSQL', 'database'], ['MariaDB', 'database'], ['Redis', 'cache'], ['Kafka', 'broker'], ['DNS Server', 'service']]],
] as const satisfies ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, Device['kind']]>]>

const defaultPorts: Partial<Record<Device['kind'], [string, number, 'TCP' | 'UDP']>> = {
  web: ['HTTP', 80, 'TCP'], app: ['HTTP', 8080, 'TCP'], database: ['SQL', 5432, 'TCP'],
  cache: ['Cache', 6379, 'TCP'], broker: ['Broker', 9092, 'TCP'], service: ['DNS', 53, 'UDP'],
}

export function makeDevice(model: string, kind: Device['kind'], x: number, y: number, id = crypto.randomUUID() as string): Device {
  const port = model === 'MariaDB' ? ['SQL', 3306, 'TCP'] as const : defaultPorts[kind]
  return {
    id, model, kind, name: model, x, y, ip: '', mac: '', enabled: true,
    delay: kind === 'database' ? 8 : 2, initialState: {}, rules: [],
    ports: port ? [{ name: port[0], number: port[1], transport: port[2] }] : [],
  }
}

export function makeLink(source: string, target: string, id = crypto.randomUUID() as string): Link {
  return {
    id, source, target, name: '', type: 'logical', direction: 'forward',
    pattern: 'request-response', protocol: 'HTTP', format: 'JSON', responseFormat: 'JSON', latency: 16, enabled: true,
  }
}

export function blankProject(): Project {
  return { version: 1, name: '새 프로젝트', devices: [], links: [], request: { from: '', to: '', body: '{}', timeout: 500 } }
}

export function exampleProject(): Project {
  const devices = [
    makeDevice('Browser', 'host', 0, 130, 'client'),
    makeDevice('Nginx', 'web', 245, 130, 'proxy'),
    makeDevice('Spring Boot', 'app', 490, 130, 'app'),
    makeDevice('Redis', 'cache', 490, 300, 'cache'),
    makeDevice('PostgreSQL', 'database', 735, 130, 'db'),
  ]
  const names = ['브라우저', '리버스 프록시', '애플리케이션', '캐시', '데이터베이스']
  devices.forEach((device, index) => {
    device.name = names[index]
    device.ip = `10.0.0.${index + 10}`
  })
  devices[1].rules = [{ id: 'proxy-forward', enabled: true, path: '', equals: '', action: 'forward', value: 'app' }]
  devices[2].rules = [
    { id: 'health-transform', enabled: true, path: 'body.path', equals: '"/health"', action: 'transform', value: '{"status":"healthy"}' },
    { id: 'app-reply', enabled: true, path: '', equals: '', action: 'respond', value: '' },
  ]
  const cacheLink = makeLink('app', 'cache', 'cache-link')
  cacheLink.protocol = 'TCP'
  const databaseLink = makeLink('app', 'db', 'db-link')
  databaseLink.protocol = 'TCP'
  return {
    ...blankProject(), name: '웹 서비스 아키텍처', devices,
    links: [makeLink('client', 'proxy', 'http-in'), makeLink('proxy', 'app', 'http-upstream'), databaseLink, cacheLink],
    request: { from: 'client', to: 'proxy', body: '{\n  "method": "GET",\n  "path": "/health"\n}', timeout: 500 },
  }
}

export function parseProject(source: string): Project {
  if (source.length > 2_000_000) throw new Error('프로젝트 파일은 2MB 이하여야 합니다.')
  const data = projectSchema.parse(JSON.parse(source))
  const ids = new Set(data.devices.map(device => device.id))
  if (ids.size !== data.devices.length || new Set(data.links.map(link => link.id)).size !== data.links.length) {
    throw new Error('장비 또는 연결 ID가 중복되었습니다.')
  }
  for (const link of data.links) {
    if (!ids.has(link.source) || !ids.has(link.target) || link.source === link.target) {
      throw new Error('연결의 출발 또는 목적지 장비가 유효하지 않습니다.')
    }
  }
  if ([data.request.from, data.request.to].some(id => id && !ids.has(id))) {
    throw new Error('요청의 출발 또는 목적지 장비가 존재하지 않습니다.')
  }
  for (const device of data.devices) {
    if (new Set(device.rules.map(rule => rule.id)).size !== device.rules.length) {
      throw new Error('장비 내부에 중복 규칙 ID가 있습니다.')
    }
  }
  return data
}
