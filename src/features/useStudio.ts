import { useCallback, useEffect, useRef, useState } from 'react'
import type { Project } from '../engine/model'
import { exampleProject, parseProject } from '../engine/project'
import { Simulation } from '../engine/simulation'
import type { SimulationEvent } from '../engine/simulation'

const storageKey = 'network-studio.project.v1'
const emptyEvents: SimulationEvent[] = []
type Status = '대기' | '실행 중' | '일시정지' | '완료' | '실패' | '정지'

function restore() {
  try {
    const saved = localStorage.getItem(storageKey)
    return { project: saved ? parseProject(saved) : exampleProject(), issue: '' }
  } catch {
    return { project: exampleProject(), issue: '저장된 프로젝트를 읽지 못해 예제를 열었습니다.' }
  }
}

export function useProject() {
  const [initial] = useState(restore)
  const [history, setHistory] = useState({ past: [] as Project[], current: initial.project, future: [] as Project[] })
  const [issue, setIssue] = useState(initial.issue)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { localStorage.setItem(storageKey, JSON.stringify(history.current)) }
      catch { setIssue('자동 저장 공간이 부족합니다. 프로젝트를 JSON으로 저장하세요.') }
    }, 200)
    return () => window.clearTimeout(timer)
  }, [history.current])

  const update = useCallback((fn: (current: Project) => Project) => {
    setHistory(({ past, current, future }) => {
      const next = fn(current)
      return next === current ? { past, current, future } : { past: [...past.slice(-39), current], current: next, future: [] }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory(history => {
      const current = history.past.at(-1)
      return current ? { past: history.past.slice(0, -1), current, future: [history.current, ...history.future] } : history
    })
  }, [])
  const redo = useCallback(() => {
    setHistory(history => {
      const current = history.future[0]
      return current ? { past: [...history.past, history.current], current, future: history.future.slice(1) } : history
    })
  }, [])
  return { ...history, update, undo, redo, issue }
}

export function useSimulation() {
  const engine = useRef<Simulation | null>(null)
  const [status, setStatus] = useState<Status>('대기')
  const [events, setEvents] = useState(emptyEvents)
  const [runtime, setRuntime] = useState<object>({})
  const [pulse, setPulse] = useState<SimulationEvent>()
  const [speed, setSpeed] = useState(1)

  const step = useCallback(() => {
    const current = engine.current
    if (!current?.pending) return
    const previous = current.events.length
    current.step()
    const latest = current.events.slice(previous).reverse().find(event => event.kind === 'send')
    if (latest) setPulse(latest)
    setEvents([...current.events])
    setRuntime({ ...current.state })
    if (!current.pending) {
      setPulse(undefined)
      setStatus(current.events.some(event => event.kind === 'error' || event.kind === 'timeout' || event.kind === 'drop') ? '실패' : '완료')
    }
  }, [])

  useEffect(() => {
    if (status !== '실행 중') return
    const timer = window.setInterval(step, 420 / speed)
    return () => window.clearInterval(timer)
  }, [speed, status, step])

  function reset() {
    engine.current = null
    setEvents(emptyEvents)
    setRuntime({})
    setPulse(undefined)
    setStatus('대기')
  }

  function start(project: Project, single = false) {
    reset()
    engine.current = new Simulation(project)
    setStatus(single ? '일시정지' : '실행 중')
    if (single) step()
  }

  function stop() {
    engine.current = null
    setPulse(undefined)
    setStatus('정지')
  }

  return { status, events, runtime, pulse, speed, setSpeed, start, stop, reset, step,
    pause: () => setStatus('일시정지'), resume: () => setStatus('실행 중') }
}
