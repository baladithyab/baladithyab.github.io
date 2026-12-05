import clsx from 'clsx'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import {
  contiguousUsBounds,
  distressLabels,
  type Bounds,
  type DistressKind,
  type DistressRecord,
  type LngLat,
} from '../lib/site-study-distress'

const TILE_SIZE = 256
const MIN_ZOOM = 3
const MAX_ZOOM = 17
const MAX_LAT = 72
const MIN_LAT = 17
const MIN_LNG = -179.5
const MAX_LNG = -64.5
const CLUSTER_RADIUS_PX = 34

type Camera = {
  lng: number
  lat: number
  zoom: number
}

const DEFAULT_CAMERA: Camera = { lng: -97.5, lat: 38.6, zoom: 4.15 }

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributeFilter: ['class'] })
  return () => observer.disconnect()
}
const getIsDark = () => document.documentElement.classList.contains('dark')
const getServerDark = () => false

// Standard Web Mercator projection helpers (normalized [0, 1] world space).
function lngToX(lng: number): number {
  return (lng + 180) / 360
}

function latToY(lat: number): number {
  const rad = (clamp(lat, -85.05112878, 85.05112878) * Math.PI) / 180
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
}

function xToLng(x: number): number {
  return x * 360 - 180
}

function yToLat(y: number): number {
  const n = Math.PI - 2 * Math.PI * clamp(y, 0, 1)
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
}

function worldSize(zoom: number): number {
  return TILE_SIZE * Math.pow(2, zoom)
}

function cameraToBounds(camera: Camera, width: number, height: number): Bounds {
  const size = worldSize(camera.zoom)
  const cx = lngToX(camera.lng) * size
  const cy = latToY(camera.lat) * size
  const west = clamp(xToLng((cx - width / 2) / size), -180, 180)
  const east = clamp(xToLng((cx + width / 2) / size), -180, 180)
  const north = clamp(yToLat((cy - height / 2) / size), -85, 85)
  const south = clamp(yToLat((cy + height / 2) / size), -85, 85)
  return [west, south, east, north]
}

export function cameraForBounds(
  bounds: Bounds,
  width: number,
  height: number,
  padding = 42,
): Camera {
  const [west, south, east, north] = bounds
  const usableW = Math.max(120, width - padding * 2)
  const usableH = Math.max(120, height - padding * 2)
  const dx = Math.max(1e-6, Math.abs(lngToX(east) - lngToX(west)))
  const dy = Math.max(1e-6, Math.abs(latToY(south) - latToY(north)))
  const zoomX = Math.log2(usableW / (TILE_SIZE * dx))
  const zoomY = Math.log2(usableH / (TILE_SIZE * dy))
  const zoom = clamp(Math.min(zoomX, zoomY), MIN_ZOOM, 15.5)
  const centerX = (lngToX(west) + lngToX(east)) / 2
  const centerY = (latToY(north) + latToY(south)) / 2
  return {
    lng: clamp(xToLng(centerX), MIN_LNG, MAX_LNG),
    lat: clamp(yToLat(centerY), MIN_LAT, MAX_LAT),
    zoom,
  }
}

function projectToScreen(
  [lng, lat]: LngLat,
  camera: Camera,
  width: number,
  height: number,
): [number, number] {
  const size = worldSize(camera.zoom)
  const cx = lngToX(camera.lng) * size
  const cy = latToY(camera.lat) * size
  const px = lngToX(lng) * size
  const py = latToY(lat) * size
  return [width / 2 + (px - cx), height / 2 + (py - cy)]
}

type ClusterNode = {
  id: string
  x: number
  y: number
  lng: number
  lat: number
  records: DistressRecord[]
  dominantKind: DistressKind
}

const kindPriority: Record<DistressKind, number> = {
  foreclosure: 4,
  reo: 3,
  delinquent: 2,
  watch: 1,
}

function buildClusters(
  records: DistressRecord[],
  camera: Camera,
  width: number,
  height: number,
  selectedId: string | null,
): ClusterNode[] {
  const margin = 48
  const visible: Array<{
    record: DistressRecord
    x: number
    y: number
    lng: number
    lat: number
  }> = []

  for (const record of records) {
    if (!record.coordinate) continue
    const [x, y] = projectToScreen(record.coordinate, camera, width, height)
    if (x < -margin || x > width + margin || y < -margin || y > height + margin)
      continue
    visible.push({
      record,
      x,
      y,
      lng: record.coordinate[0],
      lat: record.coordinate[1],
    })
  }

  // At high zoom, show every pin individually so properties in the same
  // neighborhood can be clicked directly.
  const radius = camera.zoom >= 12.5 ? 0 : CLUSTER_RADIUS_PX
  const clusters: ClusterNode[] = []

  for (const item of visible) {
    const forceSolo = item.record.id === selectedId || radius === 0
    let target: ClusterNode | undefined
    if (!forceSolo) {
      for (const existing of clusters) {
        if (existing.records.some((r) => r.id === selectedId)) continue
        const dx = existing.x - item.x
        const dy = existing.y - item.y
        if (dx * dx + dy * dy <= radius * radius) {
          target = existing
          break
        }
      }
    }
    if (target) {
      const n = target.records.length
      target.x = (target.x * n + item.x) / (n + 1)
      target.y = (target.y * n + item.y) / (n + 1)
      target.lng = (target.lng * n + item.lng) / (n + 1)
      target.lat = (target.lat * n + item.lat) / (n + 1)
      target.records.push(item.record)
      if (kindPriority[item.record.kind] > kindPriority[target.dominantKind]) {
        target.dominantKind = item.record.kind
      }
    } else {
      clusters.push({
        id: item.record.id,
        x: item.x,
        y: item.y,
        lng: item.lng,
        lat: item.lat,
        records: [item.record],
        dominantKind: item.record.kind,
      })
    }
  }

  return clusters
}

const SUBDOMAINS = ['a', 'b', 'c', 'd'] as const

function tileUrl(z: number, x: number, y: number, isDark: boolean): string {
  const sub = SUBDOMAINS[Math.abs(x + y) % SUBDOMAINS.length]
  const style = isDark ? 'dark_all' : 'light_all'
  return `https://${sub}.basemaps.cartocdn.com/${style}/${z}/${x}/${y}@2x.png`
}

export type MapFlyTarget = {
  bounds: Bounds
  nonce: number
}

type Props = {
  records: DistressRecord[]
  selectedId: string | null
  onSelectRecord: (record: DistressRecord | null) => void
  onFocusInLedger: (record: DistressRecord) => void
  flyTarget: MapFlyTarget | null
  onViewportChange: (
    bounds: Bounds,
    zoom: number,
    userInitiated: boolean,
  ) => void
  areaLabel: string
  scopeMode: 'viewport' | 'all'
  onScopeModeChange: (mode: 'viewport' | 'all') => void
  onScanArea: () => void
  scanBusy: boolean
  visibleCount: number
  totalCount: number
}

export default function DistressUsMap({
  records,
  selectedId,
  onSelectRecord,
  onFocusInLedger,
  flyTarget,
  onViewportChange,
  areaLabel,
  scopeMode,
  onScopeModeChange,
  onScanArea,
  scanBusy,
  visibleCount,
  totalCount,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const isDark = useSyncExternalStore(
    subscribeToTheme,
    getIsDark,
    getServerDark,
  )
  const [size, setSize] = useState({ width: 800, height: 380 })
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA)
  const [dragging, setDragging] = useState(false)
  const cameraRef = useRef(camera)
  cameraRef.current = camera
  const sizeRef = useRef(size)
  sizeRef.current = size
  const animRef = useRef<number | null>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startCamera: Camera
    moved: boolean
  } | null>(null)
  const pinchRef = useRef<{
    distance: number
    midX: number
    midY: number
    startCamera: Camera
  } | null>(null)

  const emitViewport = useCallback(
    (next: Camera, userInitiated: boolean) => {
      const { width, height } = sizeRef.current
      if (width > 0 && height > 0) {
        onViewportChange(
          cameraToBounds(next, width, height),
          next.zoom,
          userInitiated,
        )
      }
    },
    [onViewportChange],
  )

  const stopAnimation = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
  }, [])

  const animateTo = useCallback(
    (target: Camera, userInitiated: boolean) => {
      stopAnimation()
      const start = cameraRef.current
      const startTime = performance.now()
      const duration = 340
      const step = (now: number) => {
        const raw = clamp((now - startTime) / duration, 0, 1)
        const t = 1 - Math.pow(1 - raw, 3)
        const next: Camera = {
          lng: start.lng + (target.lng - start.lng) * t,
          lat: start.lat + (target.lat - start.lat) * t,
          zoom: start.zoom + (target.zoom - start.zoom) * t,
        }
        setCamera(next)
        if (raw < 1) {
          animRef.current = requestAnimationFrame(step)
        } else {
          animRef.current = null
          emitViewport(target, userInitiated)
        }
      }
      animRef.current = requestAnimationFrame(step)
    },
    [emitViewport, stopAnimation],
  )

  useEffect(() => {
    const node = containerRef.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width)
      const height = Math.round(entry.contentRect.height)
      if (width > 0 && height > 0) {
        setSize({ width, height })
      }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // Fit contiguous US cleanly once container dimensions are measured.
  const initializedRef = useRef(false)
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    if (!initializedRef.current) {
      initializedRef.current = true
      const fitted = cameraForBounds(
        contiguousUsBounds,
        size.width,
        size.height,
        24,
      )
      setCamera(fitted)
      emitViewport(fitted, false)
    } else {
      emitViewport(cameraRef.current, false)
    }
  }, [size.width, size.height, emitViewport])

  useEffect(() => {
    if (!flyTarget || size.width <= 0 || size.height <= 0) return
    const target = cameraForBounds(
      flyTarget.bounds,
      size.width,
      size.height,
      44,
    )
    animateTo(target, false)
  }, [flyTarget, size.width, size.height, animateTo])

  useEffect(() => stopAnimation, [stopAnimation])

  const zoomAt = useCallback(
    (deltaZoom: number, anchorX: number, anchorY: number) => {
      stopAnimation()
      const current = cameraRef.current
      const { width, height } = sizeRef.current
      const nextZoom = clamp(current.zoom + deltaZoom, MIN_ZOOM, MAX_ZOOM)
      if (Math.abs(nextZoom - current.zoom) < 0.001) return

      const oldSize = worldSize(current.zoom)
      const newSize = worldSize(nextZoom)
      const oldCx = lngToX(current.lng) * oldSize
      const oldCy = latToY(current.lat) * oldSize
      const worldX = (oldCx + (anchorX - width / 2)) / oldSize
      const worldY = (oldCy + (anchorY - height / 2)) / oldSize
      const newCx = worldX * newSize - (anchorX - width / 2)
      const newCy = worldY * newSize - (anchorY - height / 2)
      const next: Camera = {
        lng: clamp(xToLng(newCx / newSize), MIN_LNG, MAX_LNG),
        lat: clamp(yToLat(newCy / newSize), MIN_LAT, MAX_LAT),
        zoom: nextZoom,
      }
      setCamera(next)
      emitViewport(next, true)
    },
    [emitViewport, stopAnimation],
  )

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const factor = event.deltaMode === 1 ? 16 : 1
    const delta = clamp((-event.deltaY * factor) / 280, -1.2, 1.2)
    zoomAt(delta, event.clientX - rect.left, event.clientY - rect.top)
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      (event.target as HTMLElement).closest('button, a, .distress-map-popover')
    ) {
      return
    }
    stopAnimation()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values())
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      pinchRef.current = {
        distance: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        midX: (p1.x + p2.x) / 2 - rect.left,
        midY: (p1.y + p2.y) / 2 - rect.top,
        startCamera: cameraRef.current,
      }
      dragRef.current = null
      return
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startCamera: cameraRef.current,
      moved: false,
    }
    setDragging(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    })

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values())
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
      if (pinchRef.current.distance > 10 && dist > 10) {
        const scale = dist / pinchRef.current.distance
        const base = pinchRef.current.startCamera
        const next: Camera = {
          ...base,
          zoom: clamp(base.zoom + Math.log2(scale), MIN_ZOOM, MAX_ZOOM),
        }
        setCamera(next)
      }
      return
    }

    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true
    }
    if (!drag.moved) return

    const sizePx = worldSize(drag.startCamera.zoom)
    const startCx = lngToX(drag.startCamera.lng) * sizePx
    const startCy = latToY(drag.startCamera.lat) * sizePx
    const next: Camera = {
      lng: clamp(xToLng((startCx - dx) / sizePx), MIN_LNG, MAX_LNG),
      lat: clamp(yToLat((startCy - dy) / sizePx), MIN_LAT, MAX_LAT),
      zoom: drag.startCamera.zoom,
    }
    setCamera(next)
  }

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId)
    if (pinchRef.current && pointersRef.current.size < 2) {
      pinchRef.current = null
      emitViewport(cameraRef.current, true)
    }
    const drag = dragRef.current
    if (drag && drag.pointerId === event.pointerId) {
      dragRef.current = null
      setDragging(false)
      if (drag.moved) {
        emitViewport(cameraRef.current, true)
      } else {
        onSelectRecord(null)
      }
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, a, input, select'))
      return
    const panPx = 90
    const sizePx = worldSize(camera.zoom)
    const cx = lngToX(camera.lng) * sizePx
    const cy = latToY(camera.lat) * sizePx
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = {
        ...camera,
        lng: clamp(xToLng((cx - panPx) / sizePx), MIN_LNG, MAX_LNG),
      }
      setCamera(next)
      emitViewport(next, true)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      const next = {
        ...camera,
        lng: clamp(xToLng((cx + panPx) / sizePx), MIN_LNG, MAX_LNG),
      }
      setCamera(next)
      emitViewport(next, true)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const next = {
        ...camera,
        lat: clamp(yToLat((cy - panPx) / sizePx), MIN_LAT, MAX_LAT),
      }
      setCamera(next)
      emitViewport(next, true)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = {
        ...camera,
        lat: clamp(yToLat((cy + panPx) / sizePx), MIN_LAT, MAX_LAT),
      }
      setCamera(next)
      emitViewport(next, true)
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      zoomAt(1, size.width / 2, size.height / 2)
    } else if (event.key === '-') {
      event.preventDefault()
      zoomAt(-1, size.width / 2, size.height / 2)
    } else if (event.key === '0') {
      event.preventDefault()
      animateTo(
        cameraForBounds(contiguousUsBounds, size.width, size.height, 24),
        true,
      )
    }
  }

  // Compute visible slippy map tiles for the integer zoom level closest to camera.zoom.
  const tileLayer = useMemo(() => {
    const z = clamp(Math.round(camera.zoom), MIN_ZOOM, MAX_ZOOM)
    const scale = Math.pow(2, camera.zoom - z)
    const tilePx = TILE_SIZE * scale
    const maxTile = Math.pow(2, z)
    const worldPx = maxTile * tilePx
    const cx = lngToX(camera.lng) * worldPx
    const cy = latToY(camera.lat) * worldPx
    const minTileX = Math.floor((cx - size.width / 2) / tilePx) - 1
    const maxTileX = Math.floor((cx + size.width / 2) / tilePx) + 1
    const minTileY = clamp(
      Math.floor((cy - size.height / 2) / tilePx) - 1,
      0,
      maxTile - 1,
    )
    const maxTileY = clamp(
      Math.floor((cy + size.height / 2) / tilePx) + 1,
      0,
      maxTile - 1,
    )

    const tiles: Array<{
      key: string
      src: string
      left: number
      top: number
      size: number
    }> = []
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile
        tiles.push({
          key: `${isDark ? 'd' : 'l'}-${z}-${tx}-${ty}`,
          src: tileUrl(z, wrappedX, ty, isDark),
          left: Math.round(size.width / 2 + tx * tilePx - cx),
          top: Math.round(size.height / 2 + ty * tilePx - cy),
          size: Math.ceil(tilePx) + 1,
        })
      }
    }
    return tiles
  }, [camera, size.width, size.height, isDark])

  const clusters = useMemo(
    () => buildClusters(records, camera, size.width, size.height, selectedId),
    [records, camera, size.width, size.height, selectedId],
  )

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedId) ?? null,
    [records, selectedId],
  )

  const popoverPos = useMemo(() => {
    if (!selectedRecord?.coordinate) return null
    const [px, py] = projectToScreen(
      selectedRecord.coordinate,
      camera,
      size.width,
      size.height,
    )
    if (px < -20 || px > size.width + 20 || py < -20 || py > size.height + 20) {
      return null
    }
    const cardW = Math.min(280, Math.max(210, size.width - 24))
    const left = clamp(
      px - cardW / 2,
      12,
      Math.max(12, size.width - cardW - 12),
    )
    const showBelow = py < 190
    const top = showBelow
      ? clamp(py + 16, 12, Math.max(12, size.height - 170))
      : clamp(py - 16, 12, Math.max(12, size.height - 12))
    return { left, top, width: cardW, showBelow }
  }, [selectedRecord, camera, size.width, size.height])

  const resetUs = () => {
    animateTo(
      cameraForBounds(contiguousUsBounds, size.width, size.height, 24),
      true,
    )
  }

  return (
    <div className="distress-map-shell">
      <div className="distress-map-hud">
        <div className="distress-map-hud-left">
          <span className="distress-map-area-pill" title={areaLabel}>
            {areaLabel}
          </span>
          <div
            className="distress-scope-toggle"
            role="group"
            aria-label="Ledger geographic scope"
          >
            <button
              type="button"
              aria-pressed={scopeMode === 'viewport'}
              onClick={() => onScopeModeChange('viewport')}
            >
              Map area ({whole.format(visibleCount)})
            </button>
            <button
              type="button"
              aria-pressed={scopeMode === 'all'}
              onClick={() => onScopeModeChange('all')}
            >
              All U.S. ({whole.format(totalCount)})
            </button>
          </div>
        </div>
        <div className="distress-map-hud-right">
          <button
            type="button"
            className="distress-map-scan-btn"
            disabled={scanBusy}
            onClick={onScanArea}
          >
            {scanBusy ? 'Scanning SEC…' : 'Scan SEC for this area'}
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={clsx('distress-map-stage', dragging && 'is-dragging')}
        role="application"
        tabIndex={0}
        aria-label="Interactive United States distress map. Drag to pan, scroll or press plus and minus to zoom."
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onDoubleClick={(event) => {
          const rect = containerRef.current?.getBoundingClientRect()
          if (!rect) return
          zoomAt(1.25, event.clientX - rect.left, event.clientY - rect.top)
        }}
        onKeyDown={handleKeyDown}
      >
        <div className="distress-map-tiles" aria-hidden="true">
          {tileLayer.map((tile) => (
            <img
              key={tile.key}
              src={tile.src}
              alt=""
              draggable={false}
              loading="eager"
              decoding="async"
              style={{
                left: tile.left,
                top: tile.top,
                width: tile.size,
                height: tile.size,
              }}
              onError={(event) => {
                event.currentTarget.style.opacity = '0'
              }}
            />
          ))}
        </div>

        <div className="distress-map-pins">
          {clusters.map((cluster) => {
            if (cluster.records.length > 1) {
              return (
                <button
                  key={cluster.id}
                  type="button"
                  className="distress-map-cluster"
                  data-kind={cluster.dominantKind}
                  style={{ left: cluster.x, top: cluster.y }}
                  aria-label={`Zoom into ${cluster.records.length} properties`}
                  onClick={(event) => {
                    event.stopPropagation()
                    const lngs = cluster.records
                      .map((r) => r.coordinate?.[0])
                      .filter((v): v is number => typeof v === 'number')
                    const lats = cluster.records
                      .map((r) => r.coordinate?.[1])
                      .filter((v): v is number => typeof v === 'number')
                    const spanLng = Math.max(...lngs) - Math.min(...lngs)
                    const spanLat = Math.max(...lats) - Math.min(...lats)
                    if (spanLng > 0.01 || spanLat > 0.01) {
                      animateTo(
                        cameraForBounds(
                          [
                            Math.min(...lngs) - spanLng * 0.15,
                            Math.min(...lats) - spanLat * 0.15,
                            Math.max(...lngs) + spanLng * 0.15,
                            Math.max(...lats) + spanLat * 0.15,
                          ],
                          size.width,
                          size.height,
                          48,
                        ),
                        true,
                      )
                    } else {
                      animateTo(
                        {
                          lng: cluster.lng,
                          lat: cluster.lat,
                          zoom: clamp(camera.zoom + 2.5, MIN_ZOOM, 15),
                        },
                        true,
                      )
                    }
                  }}
                >
                  {cluster.records.length}
                </button>
              )
            }
            const record = cluster.records[0]
            const active = record.id === selectedId
            return (
              <button
                key={record.id}
                type="button"
                className={clsx('distress-map-pin', active && 'is-selected')}
                data-kind={record.kind}
                style={{ left: cluster.x, top: cluster.y }}
                aria-label={`${record.name}, ${record.city}, ${record.state} (${distressLabels[record.kind]})`}
                aria-pressed={active}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelectRecord(active ? null : record)
                }}
              />
            )
          })}
        </div>

        {selectedRecord && popoverPos && (
          <div
            className={clsx(
              'distress-map-popover',
              popoverPos.showBelow && 'is-below',
            )}
            style={{
              left: popoverPos.left,
              top: popoverPos.top,
              width: popoverPos.width,
            }}
            role="dialog"
            aria-label={`${selectedRecord.name} summary`}
          >
            <div className="distress-map-popover-head">
              <span className="distress-chip" data-kind={selectedRecord.kind}>
                {distressLabels[selectedRecord.kind]}
              </span>
              <button
                type="button"
                className="distress-map-popover-close"
                aria-label="Close property preview"
                onClick={() => onSelectRecord(null)}
              >
                ×
              </button>
            </div>
            <h4>{selectedRecord.name}</h4>
            <p className="distress-map-popover-addr">
              {selectedRecord.address}, {selectedRecord.city},{' '}
              {selectedRecord.state}
              {selectedRecord.zip ? ` ${selectedRecord.zip}` : ''}
            </p>
            <div className="distress-map-popover-stats">
              {selectedRecord.balance !== null && (
                <span>{money.format(selectedRecord.balance)}</span>
              )}
              {selectedRecord.units !== null && (
                <span>{whole.format(selectedRecord.units)} units</span>
              )}
              {selectedRecord.occupancy !== null && (
                <span>{Number(selectedRecord.occupancy.toFixed(1))}% occ</span>
              )}
            </div>
            <div className="distress-map-popover-actions">
              <button
                type="button"
                onClick={() => onFocusInLedger(selectedRecord)}
              >
                View in ledger
              </button>
              <a
                href={selectedRecord.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Source ↗︎
              </a>
            </div>
          </div>
        )}

        <div className="distress-map-controls" aria-label="Map zoom controls">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoomAt(1, size.width / 2, size.height / 2)}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => zoomAt(-1, size.width / 2, size.height / 2)}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Reset to all United States"
            onClick={resetUs}
          >
            US
          </button>
        </div>

        <div className="distress-map-legend" aria-hidden="true">
          <span data-kind="foreclosure">Foreclosure</span>
          <span data-kind="reo">REO</span>
          <span data-kind="delinquent">Delinquent</span>
          <span data-kind="watch">Watch</span>
        </div>

        <div className="distress-map-attribution">
          ©{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenStreetMap
          </a>{' '}
          ·{' '}
          <a
            href="https://carto.com/attributions"
            target="_blank"
            rel="noopener noreferrer"
          >
            CARTO
          </a>
        </div>
      </div>
    </div>
  )
}
