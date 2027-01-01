export type Cove = {
  elapsed: number
  quiet: number
  visitors: number
  levels: number[]
  sinceArrival: number
  paused: boolean
}
export const projects: { id: string; cost: number[] }[]
export const goal: number
export function initial(): Cove
export function capacity(s: Cove): number
export function won(s: Cove): boolean
export function ebb(s: Cove): boolean
export function perSecond(s: Cove): number
export function arrivalTime(s: Cove): number
export function tapValue(s: Cove): number
export function price(s: Cove, i: number): number | null
export function canBuild(s: Cove, i: number): boolean
export function build(s: Cove, i: number): Cove
export function help(s: Cove): Cove
export function tick(s: Cove): Cove
