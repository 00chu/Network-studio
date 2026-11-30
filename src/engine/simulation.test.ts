import { describe, expect, it } from 'vitest'
import { exampleProject, parseProject } from './project'
import { Simulation } from './simulation'
import { planRoute } from './routing'

function execute(project = exampleProject()) {
  const engine = new Simulation(project)
  while (engine.pending) engine.step()
  return engine
}

describe('logical simulation', () => {
  it('forwards a request and matches a transformed response in virtual time', () => {
    const engine = execute()
    const reply = engine.events.find(event => event.kind === 'reply')
    expect(reply?.to).toBe('client')
    expect(reply?.body).toContain('healthy')
    expect(engine.events.map(event => event.at)).toEqual(engine.events.map(event => event.at).sort((a, b) => a - b))
  })

  it('rejects reversed initiation unless the direction is changed', () => {
    const project = exampleProject()
    project.request.from = 'proxy'
    project.request.to = 'client'
    expect(execute(project).events.at(-1)?.detail).toContain('방향')
    project.links[0].direction = 'both'
    project.links[0].pattern = 'one-way'
    expect(execute(project).events.some(event => event.kind === 'receive')).toBe(true)
  })

  it('rejects unreachable, inactive, and invalid JSON requests', () => {
    const project = exampleProject()
    project.links = []
    expect(execute(project).events.at(-1)?.kind).toBe('error')
    const inactive = exampleProject()
    inactive.devices[1].enabled = false
    expect(execute(inactive).events.at(-1)?.detail).toContain('비활성')
    const invalid = exampleProject()
    invalid.request.body = '{'
    expect(execute(invalid).events.at(-1)?.detail).toContain('JSON')
  })

  it('runs conditional state changes and times out dropped requests', () => {
    const project = exampleProject()
    project.devices[1].rules = [
      { id: 'r1', enabled: true, path: 'body.method', equals: '"GET"', action: 'state', value: '{"seen":true}' },
      { id: 'r2', enabled: true, path: '', equals: '', action: 'drop', value: 'Filtered' },
    ]
    const engine = execute(project)
    expect(engine.state.proxy).toEqual({ seen: true })
    expect(engine.events.at(-1)?.kind).toBe('timeout')
  })

  it('delivers to a distant destination without a manual forwarding rule', () => {
    const project = exampleProject()
    project.request.to = 'app'
    project.devices[1].rules = []
    expect(planRoute(project)).toMatchObject({ ok: true, hops: [{ from: 'client', to: 'proxy' }, { from: 'proxy', to: 'app' }] })
    const engine = execute(project)
    expect(engine.events.filter(event => event.kind === 'send').map(event => [event.from, event.to]))
      .toEqual([['client', 'proxy'], ['proxy', 'app'], ['app', 'proxy'], ['proxy', 'client']])
    expect(engine.events.at(-1)?.body).toContain('healthy')
  })

  it.each(['reversed', 'physical', 'disabled'] as const)('excludes %s transit links', (reason) => {
    const project = exampleProject()
    project.request.to = 'app'
    const transit = project.links[1]
    if (reason === 'reversed') transit.direction = 'reverse'
    if (reason === 'physical') transit.type = 'physical'
    if (reason === 'disabled') transit.enabled = false
    expect(planRoute(project).ok).toBe(false)
    expect(execute(project).events.map(event => event.kind)).toEqual(['error'])
  })

  it('does not claim a distant destination was reached when a gateway drops the request', () => {
    const project = exampleProject()
    project.request.to = 'app'
    project.devices[1].rules = [{ id: 'drop', enabled: true, path: '', equals: '', action: 'drop', value: 'Denied' }]
    const engine = execute(project)
    expect(engine.events.some(event => event.kind === 'receive' && event.to === 'app')).toBe(false)
    expect(engine.events.at(-1)?.kind).toBe('timeout')
  })

  it('bounds forwarding cycles', () => {
    const project = exampleProject()
    project.request.to = 'proxy'
    project.links[0].direction = 'both'
    project.links[0].pattern = 'one-way'
    project.devices[0].rules = [{ id: 'r1', enabled: true, path: '', equals: '', action: 'forward', value: 'proxy' }]
    project.devices[1].rules = [{ id: 'r2', enabled: true, path: '', equals: '', action: 'forward', value: 'client' }]
    expect(execute(project).events.at(-1)?.detail).toContain('홉')
  })
})

describe('project files', () => {
  it('round-trips and rejects bad JSON and dangling connections', () => {
    const project = exampleProject()
    expect(parseProject(JSON.stringify(project))).toEqual(project)
    expect(() => parseProject('{')).toThrow()
    project.devices.pop()
    expect(() => parseProject(JSON.stringify(project))).toThrow()
  })
})
