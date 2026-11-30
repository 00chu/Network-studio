import { describe, expect, it } from 'vitest'
import { exampleProject } from '../engine/project'
import { Simulation } from '../engine/simulation'
import { renderDiagram } from './exportDiagram'
import { sequenceDiagram } from './sequence'

describe('diagram export', () => {
  it('includes every device and link and escapes user text', () => {
    const project = exampleProject()
    project.devices[0].name = '한글 <script>'
    project.links[0].direction = 'both'
    const { width, svg } = renderDiagram(project)
    expect(width).toBeGreaterThan(project.devices[4].x)
    expect(svg.match(/<g transform="translate/g)).toHaveLength(project.devices.length)
    expect(svg.match(/<g><path d="M /g)).toHaveLength(project.links.length)
    expect(svg).toContain('한글 &lt;script&gt;')
    expect(svg).toContain('marker-start="url(#arrow)" marker-end="url(#arrow)"')
    expect(svg).not.toContain('<script>')
  })

  it('generates request and response arrows from actual events', () => {
    const project = exampleProject()
    const engine = new Simulation(project)
    while (engine.pending) engine.step()
    const text = sequenceDiagram(project, engine.events)
    expect(text).toContain('D1->>D2')
    expect(text).toContain('D2-->>D1')
    expect(text).not.toContain('PostgreSQL')
  })
})
