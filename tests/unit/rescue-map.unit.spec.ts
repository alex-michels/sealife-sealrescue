import { describe, expect, it } from 'vitest'
import { fit, maxZoom, pan, pins, viewport, world, type Point } from '@/rescue/mapViewport'

const mobile = { width: 254, height: 256 }
const desktop = { width: 630, height: 384 }

describe('M4-T04 · interactive directory map', () => {
  for (const size of [mobile, desktop]) {
    it(`fits the world and keeps all focus rings within a ${size.width}px map`, () => {
      const corners: Point[] = [
        [-180, 90],
        [180, 90],
        [180, -90],
        [-180, -90],
      ]
      const view = viewport(fit(corners, size), size)
      expect(view.zoom).toBe(1)
      const markers = pins(corners, view)
      expect(markers).toHaveLength(4)
      for (const { x, y } of markers) {
        expect(Math.min(x, size.width - x, y, size.height - y)).toBeGreaterThanOrEqual(25)
      }
      expect(markers[0].x).toBeLessThan(markers[1].x)
      expect(markers[0].y).toBeLessThan(markers[3].y)
      expect(pins([[0, 0]], view)).toEqual([
        { x: size.width / 2, y: size.height / 2, indices: [0] },
      ])
    })

    it(`groups close pins, separates them at higher zoom and keeps duplicates at ${size.width}px`, () => {
      const points: Point[] = [
        [10, 52],
        [10, 52],
        [16, 52],
      ]
      expect(pins(points, viewport(world, size))[0].indices).toEqual([0, 1, 2])
      const view = viewport({ lng: 10, lat: 52, zoom: maxZoom }, size)
      const grouped = pins(points, view, 1)
      expect(grouped[0].indices).toEqual([1, 0])
      expect(pins(points, viewport({ lng: 13, lat: 52, zoom: 16 }, size))).toHaveLength(2)
      expect(
        pins(points, viewport({ lng: 13, lat: 52, zoom: 16 }, size)).flatMap((p) => p.indices),
      ).toEqual([0, 1, 2])
    })
  }

  it('limits zoom and panning, keeping the poles and dateline reachable', () => {
    expect(fit([], desktop)).toEqual(world)
    const close = viewport({ lng: 0, lat: 0, zoom: 100 }, desktop)
    expect(close.zoom).toBe(maxZoom)
    const moved = viewport(pan(close, 1e5, -1e5), desktop)
    expect(moved.lat).toBeGreaterThan(80)
    expect(moved.lng).toBeGreaterThan(170)
    expect(
      pins(
        [
          [0, 0],
          [180, 90],
        ],
        moved,
      ).flatMap((pin) => pin.indices),
    ).toEqual([1])
    expect(viewport({ ...moved, zoom: 0 }, desktop)).toEqual(viewport(world, desktop))
  })

  it('preserves all indices and avoids overlapping controls in a dense view', () => {
    const points: Point[] = Array.from({ length: 500 }, (_, i) => [
      -170 + ((i * 89) % 340),
      80 - ((i * 37) % 160),
    ])
    const markers = pins(points, viewport(world, desktop))
    expect(markers.flatMap((m) => m.indices).sort((a, b) => a - b)).toEqual(points.map((_, i) => i))
    for (const a of markers)
      for (const b of markers) {
        if (a !== b)
          expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(48)
      }
  })
})
