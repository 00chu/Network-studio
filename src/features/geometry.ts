import type { Device } from '../engine/model'

export const nodeWidth = 178
export const nodeHeight = 68

export function verticalLink(source: Device, target: Device) {
  return target.y - source.y > nodeHeight && Math.abs(target.x - source.x) < nodeWidth / 2
}
