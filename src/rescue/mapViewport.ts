/** Angles in degrees, screen distances in CSS pixels. Source is the local 2:1 land.svg. */
export type Point = [longitude: number, latitude: number]
export type View = { lng: number; lat: number; zoom: number }
export type Size = { width: number; height: number }
type Pin = { x: number; y: number; indices: number[] }

export const maxZoom = 32
export const world: View = { lng: 0, lat: 0, zoom: 1 }
const clamp = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n))

// Leave a margin for the 40px controls and focus rings even at the poles and dateline.
const margin = 26
function dimensions({ width, height }: Size) {
  const w = Math.max(1, width - margin * 2)
  const h = Math.max(1, height - margin * 2)
  return { w, h, unit: Math.min(w / 360, h / 180) }
}

export function fit(points: Point[], size: Size): View {
  if (!points.length) return world
  let west = 180,
    east = -180,
    south = 90,
    north = -90
  for (const [x, y] of points) {
    west = Math.min(west, x)
    east = Math.max(east, x)
    south = Math.min(south, y)
    north = Math.max(north, y)
  }
  const { w, h, unit } = dimensions(size)
  let zoom = 1
  // Leave context for a single center or a tightly grouped set. Users can inspect further.
  while (zoom < 8 && (east - west) * unit * zoom * 2 <= w && (north - south) * unit * zoom * 2 <= h)
    zoom *= 2
  return { lng: (west + east) / 2, lat: (north + south) / 2, zoom }
}

export function viewport(input: View, size: Size) {
  const { w, h, unit } = dimensions(size)
  const zoom = Math.max(1, Math.min(maxZoom, input.zoom))
  const scale = unit * zoom
  const lng = clamp(input.lng, Math.max(0, 180 - w / scale / 2))
  const lat = clamp(input.lat, Math.max(0, 90 - h / scale / 2))
  const width = size.width / scale
  const height = size.height / scale
  // SVG coordinates in degrees relative to the upper left corner of the world.
  const viewBox = [lng + 180 - width / 2, 90 - lat - height / 2, width, height].join(' ')
  return { lng, lat, zoom, scale, size, viewBox }
}

export function pan(view: ReturnType<typeof viewport>, dx: number, dy: number): View {
  return {
    zoom: view.zoom,
    lng: view.lng + dx / view.scale,
    lat: view.lat - dy / view.scale,
  }
}

export function pins(points: Point[], view: ReturnType<typeof viewport>, selected?: number) {
  const { lng, lat, scale, size } = view
  const result: Pin[] = []
  // Anchor groups to real coordinates. The selected center takes priority even when
  // several points fall under one control. The number of anchors is bounded by the screen.
  const add = (index: number) => {
    const [lon, latitude] = points[index]
    const x = size.width / 2 + (lon - lng) * scale
    const y = size.height / 2 + (lat - latitude) * scale
    if (Math.min(x, size.width - x, y, size.height - y) < margin - 0.001) return
    const near = result.find((pin) => Math.abs(pin.x - x) < 48 && Math.abs(pin.y - y) < 48)
    if (near) near.indices.push(index)
    else result.push({ x, y, indices: [index] })
  }
  if (selected !== undefined && points[selected]) add(selected)
  points.forEach((_, i) => {
    if (i !== selected) add(i)
  })
  return result
}
