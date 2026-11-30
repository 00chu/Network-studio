import { useState } from 'react'
import type { CSSProperties } from 'react'
import { CaretDownIcon, MagnifyingGlassIcon, PlusIcon } from '@phosphor-icons/react'
import type { Device } from '../engine/model'
import { catalog } from './catalog'
import { deviceIcons } from './Topology'

type AddDevice = (model: string, kind: Device['kind']) => void
const direct = '__direct__'

function DevicePicker({ kind, label, models, add }: {
  kind: Device['kind']; label: string; models: readonly string[]; add: AddDevice
}) {
  const [choice, setChoice] = useState('')
  const [name, setName] = useState('')
  const value = models.length ? choice : direct
  const model = value === direct ? name.trim() : value
  const Icon = deviceIcons[kind]
  return <form className="device-picker" onSubmit={event => {
    event.preventDefault()
    if (model) add(model, kind)
  }}>
    <label className="picker-label" htmlFor={`model-${kind}`}><Icon size={15} />{label}</label>
    <div className="picker-controls">
      <select id={`model-${kind}`} value={value} onChange={event => setChoice(event.target.value)}>
        {models.length > 0 && <option value="">종류 선택</option>}
        {models.map(item => <option key={item}>{item}</option>)}
        <option value={direct}>직접 입력</option>
      </select>
      <button type="submit" className="icon-button picker-add" disabled={!model} draggable={!!model}
        title={`${label} 추가`} aria-label={`${label} 추가`}
        onDragStart={event => {
          event.dataTransfer.setData('application/network-studio', model)
          event.dataTransfer.setData('application/network-kind', kind)
          event.dataTransfer.effectAllowed = 'copy'
        }}><PlusIcon size={15} /></button>
    </div>
    {value === direct && <input aria-label={`${label} 이름 직접 입력`} maxLength={100} placeholder="모델 이름 입력" value={name} onChange={event => setName(event.target.value)} />}
  </form>
}

export function Library({ add }: { add: AddDevice }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = catalog.map(group => ({
    ...group,
    entries: group.entries.filter(([, label, models]) => group.label.includes(query) || label.includes(query) ||
      models.some(model => model.toLowerCase().includes(query))),
  })).filter(group => group.entries.length > 0)
  return <>
    <div className="library-search">
      <MagnifyingGlassIcon size={15} />
      <input type="search" aria-label="장비 검색" placeholder="장비 검색…" value={search} onChange={event => setSearch(event.target.value)} />
    </div>
    <div className="library-content">
      {visible.map(group => <details key={group.label} open style={{ '--device-color': group.color } as CSSProperties}>
        <summary><CaretDownIcon size={12} /><span className="category-color" />{group.label}</summary>
        {group.entries.map(([kind, label, models]) => <DevicePicker key={kind} kind={kind} label={label} models={models} add={add} />)}
      </details>)}
      {visible.length === 0 && <p className="muted">일치하는 장비가 없습니다.</p>}
    </div>
  </>
}
