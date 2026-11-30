import { useState } from 'react'
import type { ReactNode } from 'react'
import { CaretDownIcon, CodeIcon, ListBulletsIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { actions, directions, formats, patterns, protocols } from '../engine/model'
import type { Device, Link, Project, Rule } from '../engine/model'
import { categories } from '../engine/project'
import type { SimulationEvent } from '../engine/simulation'
import { downloadFile, filename } from './exportDiagram'
import { sequenceDiagram } from './sequence'
import { deviceIcons, directionLabels } from './Topology'

export function Library({ add }: { add: (model: string, kind: Device['kind']) => void }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  return <>
    <div className="library-search">
      <MagnifyingGlassIcon size={15} />
      <input type="search" aria-label="장비 검색" placeholder="장비 검색…" value={search} onChange={event => setSearch(event.target.value)} />
    </div>
    <div className="library-content">
      {categories.map(([category, models]) => {
        const visible = models.filter(([name]) => name.toLowerCase().includes(query) || category.includes(query))
        return visible.length > 0 && <details key={category} open>
          <summary><CaretDownIcon size={12} />{category}</summary>
          {visible.map(([name, kind]) => {
            const Icon = deviceIcons[kind]
            return <button key={name} className="library-item" draggable
              onDragStart={event => {
                event.dataTransfer.setData('application/network-studio', name)
                event.dataTransfer.setData('application/network-kind', kind)
                event.dataTransfer.effectAllowed = 'copy'
              }} onClick={() => add(name, kind)}>
              <Icon size={16} /><span>{name}</span><PlusIcon className="item-add" size={13} />
            </button>
          })}
        </details>
      })}
    </div>
    <button className="custom-add" onClick={() => add('사용자 정의 장비', 'custom')}><PlusIcon size={16} /> 사용자 정의 장비</button>
  </>
}

export function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="field"><span>{name}</span>{children}</label>
}

function Options<T extends string>({ value, choices, onChange, labels }: {
  value: T; choices: readonly T[]; onChange: (value: T) => void; labels?: Partial<Record<T, string>>
}) {
  return <select value={value} onChange={event => onChange(event.target.value as T)}>
    {choices.map(choice => <option key={choice} value={choice}>{labels?.[choice] ?? choice}</option>)}
  </select>
}

const actionLabels: Record<Rule['action'], string> = {
  transform: '데이터 교체', state: '상태 갱신', forward: '전달', respond: '응답', delay: '지연', log: '로그 기록', drop: '폐기',
}
const patternLabels: Record<Link['pattern'], string> = {
  'one-way': '단일 전송', 'request-response': '요청 / 응답', 'bidirectional-message': '양방향 메시지',
}

export function RuleEditor({ rules, devices, update }: { rules: Rule[]; devices: Device[]; update: (rules: Rule[]) => void }) {
  function change(id: string, patch: Partial<Rule>) {
    update(rules.map(rule => rule.id === id ? { ...rule, ...patch } : rule))
  }
  function move(index: number, offset: number) {
    const next = [...rules]
    const destination = index + offset
    ;[next[index], next[destination]] = [next[destination], next[index]]
    update(next)
  }
  return <section className="form-section">
    <div className="section-title"><h3>처리 규칙</h3>
      <button disabled={rules.length >= 32} className="icon-button" title="규칙 추가" aria-label="규칙 추가"
        onClick={() => update([...rules, { id: crypto.randomUUID(), enabled: true, path: '', equals: '', action: 'log', value: '' }])}><PlusIcon size={15} /></button>
    </div>
    {rules.length === 0 && <p className="muted">수신 후 실행할 규칙을 추가하세요.</p>}
    {rules.map((rule, index) => <details className="rule" key={rule.id}>
      <summary><span className="mono">{String(index + 1).padStart(2, '0')}</span>{actionLabels[rule.action]}<CaretDownIcon size={13} /></summary>
      <div className="rule-fields">
        <label className="check"><input type="checkbox" checked={rule.enabled} onChange={event => change(rule.id, { enabled: event.target.checked })} /> 활성</label>
        <Field name="동작"><Options value={rule.action} choices={actions} labels={actionLabels} onChange={action => change(rule.id, { action, value: '' })} /></Field>
        <Field name="조건 경로"><input className="mono" maxLength={256} placeholder="body.path (선택)" value={rule.path} onChange={event => change(rule.id, { path: event.target.value })} /></Field>
        {rule.path.trim() && <Field name="같은 값"><input className="mono" maxLength={64000} value={rule.equals} onChange={event => change(rule.id, { equals: event.target.value })} /></Field>}
        {rule.action === 'forward'
          ? <Field name="전달 대상"><select value={rule.value} onChange={event => change(rule.id, { value: event.target.value })}>
            <option value="">선택</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
          </select></Field>
          : <Field name={rule.action === 'delay' ? '가상 지연 (ms)' : '값'}>
            <textarea className="mono" maxLength={64000} rows={2} value={rule.value} placeholder={rule.action === 'respond' ? '비워 두면 처리된 데이터를 응답' : undefined} onChange={event => change(rule.id, { value: event.target.value })} />
          </Field>}
        <div className="form-actions">
          <button disabled={index === 0} onClick={() => move(index, -1)}>위로</button>
          <button disabled={index === rules.length - 1} onClick={() => move(index, 1)}>아래로</button>
          <button aria-label="규칙 삭제" title="규칙 삭제" className="icon-button" onClick={() => update(rules.filter(item => item.id !== rule.id))}><TrashIcon size={15} /></button>
        </div>
      </div>
    </details>)}
  </section>
}

export function DeviceInspector({ device, devices, update, duplicate, remove }: {
  device: Device; devices: Device[]; update: (patch: Partial<Device>) => void; duplicate: () => void; remove: () => void
}) {
  const Icon = deviceIcons[device.kind]
  const [stateText, setStateText] = useState(() => JSON.stringify(device.initialState, null, 2))
  const [error, setError] = useState('')
  return <>
    <div className="inspector-identity"><span className="identity-icon"><Icon size={23} /></span><div><strong>{device.name}</strong><small>{device.model} <span className="identity-dot">·</span> {device.enabled ? '활성' : '비활성'}</small></div></div>
    <section className="form-section">
      <h3>기본 정보</h3>
      <Field name="장비 이름"><input maxLength={100} value={device.name} onChange={event => update({ name: event.target.value })} /></Field>
      <div className="pair">
        <Field name="처리 지연 (ms)"><input type="number" min="0" max="60000" value={device.delay} onChange={event => update({ delay: Math.max(0, Math.min(60000, +event.target.value)) })} /></Field>
        <label className="check"><input type="checkbox" checked={device.enabled} onChange={event => update({ enabled: event.target.checked })} /> 활성</label>
      </div>
    </section>
    <section className="form-section">
      <h3>네트워크 설정</h3>
      <Field name="IP 주소"><input className="mono" maxLength={80} value={device.ip} placeholder="10.0.0.1" onChange={event => update({ ip: event.target.value })} /></Field>
      <Field name="MAC 주소"><input className="mono" maxLength={80} value={device.mac} placeholder="00:00:00:00:00:00" onChange={event => update({ mac: event.target.value })} /></Field>
      <div className="section-title"><h3>서비스 포트</h3>
        <button className="icon-button" disabled={device.ports.length >= 32} aria-label="포트 추가" title="포트 추가" onClick={() => update({ ports: [...device.ports, { name: '', number: 80, transport: 'TCP' }] })}><PlusIcon size={15} /></button>
      </div>
      {device.ports.map((port, index) => <div className="port-row" key={index}>
        <input aria-label={`포트 ${index + 1} 이름`} maxLength={80} value={port.name} onChange={event => update({ ports: device.ports.map((item, i) => i === index ? { ...item, name: event.target.value } : item) })} />
        <input className="mono" aria-label={`포트 ${index + 1} 번호`} type="number" min="1" max="65535" value={port.number}
          onChange={event => update({ ports: device.ports.map((item, i) => i === index ? { ...item, number: Math.max(1, Math.min(65535, Math.trunc(+event.target.value))) } : item) })} />
        <label className="visually-hidden" htmlFor={`transport-${index}`}>포트 {index + 1} 프로토콜</label>
        <select id={`transport-${index}`} value={port.transport} onChange={event => update({ ports: device.ports.map((item, i) => i === index ? { ...item, transport: event.target.value === 'UDP' ? 'UDP' : 'TCP' } : item) })}><option>TCP</option><option>UDP</option></select>
        <button title="포트 삭제" aria-label={`포트 ${index + 1} 삭제`} className="icon-button" onClick={() => update({ ports: device.ports.filter((_, i) => i !== index) })}><TrashIcon size={13} /></button>
      </div>)}
    </section>
    <RuleEditor rules={device.rules} devices={devices.filter(item => item.id !== device.id)} update={rules => update({ rules })} />
    <section className="form-section">
      <Field name="초기 상태 (JSON)"><textarea className="mono" rows={3} value={stateText} onChange={event => setStateText(event.target.value)} /></Field>
      <button onClick={() => {
        try {
          const value = JSON.parse(stateText)
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
          update({ initialState: value })
          setError('')
        } catch { setError('JSON 객체를 입력하세요.') }
      }}>상태 적용</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    <div className="form-actions inspector-actions"><button onClick={duplicate}>복제</button><button onClick={remove}>장비 삭제</button></div>
  </>
}

export function LinkInspector({ link, devices, update, remove }: {
  link: Link; devices: Device[]; update: (patch: Partial<Link>) => void; remove: () => void
}) {
  const name = (id: string) => devices.find(device => device.id === id)?.name ?? id
  return <section className="form-section">
    <h3>{name(link.source)} <span className="mono">{directionLabels[link.direction]}</span> {name(link.target)}</h3>
    <Field name="연결 이름"><input maxLength={100} value={link.name} onChange={event => update({ name: event.target.value })} /></Field>
    <Field name="연결 유형"><Options value={link.type} choices={['logical', 'physical']} labels={{ logical: '논리 연결', physical: '물리 연결 (구조도 전용)' }} onChange={type => update({ type })} /></Field>
    {link.type === 'logical' && <>
      <Field name="통신 방향"><Options value={link.direction} choices={directions} labels={directionLabels} onChange={direction => update({ direction, ...(direction !== 'both' && link.pattern === 'bidirectional-message' ? { pattern: 'one-way' } : {}) })} /></Field>
      <Field name="통신 패턴"><Options value={link.pattern} choices={patterns} labels={patternLabels} onChange={pattern => update({ pattern, ...(pattern === 'bidirectional-message' ? { direction: 'both' } : {}) })} /></Field>
      <Field name="논리 프로토콜"><Options value={link.protocol} choices={protocols} onChange={protocol => update({ protocol })} /></Field>
      <div className="pair">
        <Field name="요청 형식"><Options value={link.format} choices={formats} onChange={format => update({ format })} /></Field>
        <Field name="응답 형식"><Options value={link.responseFormat} choices={formats} onChange={responseFormat => update({ responseFormat })} /></Field>
      </div>
      {link.pattern === 'request-response' && <p className="muted">응답은 요청이 지나간 경로를 되돌아갑니다.</p>}
      <Field name="전송 지연 (ms)"><input type="number" min="0" max="60000" value={link.latency} onChange={event => update({ latency: Math.max(0, Math.min(60000, +event.target.value)) })} /></Field>
    </>}
    <label className="check"><input type="checkbox" checked={link.enabled} onChange={event => update({ enabled: event.target.checked })} /> 활성</label>
    <button onClick={remove}>연결 삭제</button>
  </section>
}

export function RequestEditor({ project, patch }: { project: Project; patch: (patch: Partial<Project['request']>) => void }) {
  const { request, devices } = project
  return <section className="form-section">
    <h3>요청 생성기</h3>
    <Field name="출발 장비"><select value={request.from} onChange={event => patch({ from: event.target.value })}>
      <option value="">선택</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
    </select></Field>
    <Field name="목적지 장비"><select value={request.to} onChange={event => patch({ to: event.target.value })}>
      <option value="">선택</option>{devices.map(device => <option key={device.id} value={device.id}>{device.name}</option>)}
    </select></Field>
    <Field name="메시지 본문"><textarea rows={8} className="mono" maxLength={64000} value={request.body} onChange={event => patch({ body: event.target.value })} /></Field>
    <Field name="응답 제한 시간 (ms)"><input type="number" min="0" max="60000" value={request.timeout} onChange={event => patch({ timeout: Math.max(0, Math.min(60000, +event.target.value)) })} /></Field>
    <p className="muted">프로토콜과 데이터 형식은 연결에서 설정합니다.</p>
  </section>
}

const kinds: Record<SimulationEvent['kind'], string> = {
  send: '전송', receive: '수신', rule: '규칙', reply: '응답', error: '오류', drop: '폐기', timeout: '시간 초과',
}

export function Analysis({ events, project, runtime }: { events: SimulationEvent[]; project: Project; runtime: object }) {
  const [tab, setTab] = useState('log')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<SimulationEvent>()
  const name = (id: string) => project.devices.find(device => device.id === id)?.name ?? (id || '—')
  const visible = events.filter(event => [kinds[event.kind], name(event.from), name(event.to), event.detail, event.protocol, event.trace].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const event = selected && events.includes(selected) ? selected : events.at(-1)
  const received = event?.kind === 'rule' ? events.slice(0, event.id - 1).reverse().find(item =>
    item.kind === 'receive' && item.to === event.to && !item.response) : undefined
  return <>
    <div className="analysis-tabs">
      <button aria-pressed={tab === 'log'} onClick={() => setTab('log')}><ListBulletsIcon size={15} /> Event Log <span className="log-count">{events.length}</span></button>
      <button aria-pressed={tab === 'data'} onClick={() => setTab('data')}><CodeIcon size={15} /> 데이터 검사</button>
      <button aria-pressed={tab === 'timeline'} onClick={() => setTab('timeline')}>타임라인</button>
      <button aria-pressed={tab === 'state'} onClick={() => setTab('state')}>장비 상태</button>
      {tab === 'log' && <input type="search" aria-label="로그 검색" placeholder="로그 검색" value={query} onChange={e => setQuery(e.target.value)} />}
    </div>
    <div className="analysis-body">
      {tab === 'log' && <table><thead><tr><th>시간</th><th>이벤트</th><th>출발</th><th>목적지</th><th>프로토콜</th><th>내용</th></tr></thead>
        <tbody>{visible.map(item => <tr key={item.id}>
          <td>{item.at} ms</td><td><button className={`log-link ${['error', 'timeout', 'drop'].includes(item.kind) ? 'error' : ''}`}
            onClick={() => { setSelected(item); setTab('data') }}>{kinds[item.kind]}</button></td>
          <td>{name(item.from)}</td><td>{name(item.to)}</td><td>{item.protocol || '—'}</td><td>{item.detail}</td>
        </tr>)}</tbody>
      </table>}
      {tab === 'log' && visible.length === 0 && <p className="analysis-empty">{events.length ? '검색 결과가 없습니다.' : '시뮬레이션을 실행하면 이벤트가 표시됩니다.'}</p>}
      {tab === 'data' && (event ? <div className="data-inspect">
        <p>{event.trace} · #{event.id} · {event.at} ms · {name(event.from)} → {name(event.to)} · {kinds[event.kind]}</p>
        <p>{event.detail}</p>
        {received && received.body !== event.body && <><h3>수신 데이터</h3><pre>{received.body || '—'}</pre><h3>규칙 적용 후</h3></>}
        <pre>{event.body || '—'}</pre>
      </div> : <p className="analysis-empty">검사할 이벤트가 없습니다.</p>)}
      {tab === 'timeline' && (events.length ? <div className="timeline-view">
        <button onClick={() => downloadFile(new Blob([sequenceDiagram(project, events)], { type: 'text/plain;charset=utf-8' }), filename(project, 'mmd'))}>Mermaid 시퀀스 저장</button>
        <ol className="timeline">{events.map(item => <li key={item.id}><code>{item.at} ms</code> {name(item.from)} → {name(item.to)} · {item.detail}</li>)}</ol>
      </div> : <p className="analysis-empty">실행된 통신이 없습니다.</p>)}
      {tab === 'state' && <pre className="runtime-state">{JSON.stringify(runtime, null, 2)}</pre>}
    </div>
  </>
}
