import { describe, expect, it } from 'vitest'
import { exampleProject, parseProject } from './project'
import { Simulation } from './simulation'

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

  it('bounds forwarding cycles', () => {
    const project = exampleProject()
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
