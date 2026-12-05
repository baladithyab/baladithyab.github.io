import {
  allUsBounds,
  findUsState,
  usStateMeta,
  type Bounds,
  type LngLat,
} from './site-study-distress'

export type UsPlaceKind = 'state' | 'county' | 'city' | 'address' | 'place'

export type UsPlace = {
  id: string
  label: string
  subtitle: string
  kind: UsPlaceKind
  center: LngLat
  bounds: Bounds
  city?: string
  county?: string
  state?: string
}

const PHOTON_URL = 'https://photon.komoot.io/api/'
const CACHE_TTL_MS = 5 * 60 * 1000
const CACHE_LIMIT = 48
const cache = new Map<string, { expires: number; places: UsPlace[] }>()

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeStateCode(value: string): string | undefined {
  return findUsState(value)?.code
}

function fallbackBoundsForPoint([lng, lat]: LngLat, kind: UsPlaceKind): Bounds {
  const delta =
    kind === 'state'
      ? 2.8
      : kind === 'county'
        ? 0.45
        : kind === 'city'
          ? 0.16
          : kind === 'address'
            ? 0.012
            : 0.06
  const lngDelta = delta / Math.max(0.35, Math.cos((lat * Math.PI) / 180))
  return [
    Math.max(-179.5, lng - lngDelta),
    Math.max(17.5, lat - delta),
    Math.min(-64.5, lng + lngDelta),
    Math.min(72.0, lat + delta),
  ]
}

function parseExtent(raw: unknown): Bounds | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null
  // Photon returns extent as [west, north, east, south] (or [minLon, maxLat, maxLon, minLat])
  const nums = raw.map(Number)
  if (!nums.every(Number.isFinite)) return null
  const west = Math.min(nums[0], nums[2])
  const east = Math.max(nums[0], nums[2])
  const south = Math.min(nums[1], nums[3])
  const north = Math.max(nums[1], nums[3])
  if (west < -180 || east > 180 || south < -90 || north > 90) return null
  if (east - west < 0.0005 || north - south < 0.0005) return null
  return [west, south, east, north]
}

function parsePhotonFeature(feature: unknown): UsPlace | null {
  if (
    typeof feature !== 'object' ||
    feature === null ||
    !('geometry' in feature) ||
    !('properties' in feature)
  )
    return null
  const geom = feature.geometry as Record<string, unknown> | null
  const props = feature.properties as Record<string, unknown> | null
  if (
    !geom ||
    geom.type !== 'Point' ||
    !Array.isArray(geom.coordinates) ||
    !props
  )
    return null

  const countryCode = text(props.countrycode).toUpperCase()
  const country = text(props.country).toLowerCase()
  if (
    countryCode &&
    countryCode !== 'US' &&
    countryCode !== 'PR' &&
    !country.includes('united states')
  )
    return null

  const lng = Number(geom.coordinates[0])
  const lat = Number(geom.coordinates[1])
  if (
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    lng < -180 ||
    lng > -64 ||
    lat < 17 ||
    lat > 72
  )
    return null

  const rawType = text(props.type).toLowerCase()
  const osmValue = text(props.osm_value).toLowerCase()
  const name = text(props.name)
  const street = text(props.street)
  const house = text(props.housenumber)
  const address = street ? [house, street].filter(Boolean).join(' ') : ''
  const city = text(props.city) || text(props.locality)
  const county = text(props.county)
  const stateName = text(props.state)
  const stateCode = normalizeStateCode(stateName)
  const postcode = text(props.postcode)

  let kind: UsPlaceKind = 'place'
  if (rawType === 'state' || osmValue === 'state') kind = 'state'
  else if (rawType === 'county' || osmValue === 'county') kind = 'county'
  else if (
    rawType === 'city' ||
    rawType === 'locality' ||
    osmValue === 'city' ||
    osmValue === 'town' ||
    osmValue === 'village'
  )
    kind = 'city'
  else if (rawType === 'house' || rawType === 'street' || address)
    kind = 'address'

  const label =
    kind === 'address'
      ? address || name
      : name || city || county || stateName || postcode
  if (!label) return null

  const subtitleParts: string[] = []
  if (kind === 'address' && city) subtitleParts.push(city)
  if (
    kind !== 'county' &&
    county &&
    county.toLowerCase() !== label.toLowerCase()
  )
    subtitleParts.push(county.endsWith('County') ? county : `${county} County`)
  if (kind !== 'state' && (stateCode || stateName))
    subtitleParts.push(stateCode || stateName)
  if (postcode && !label.includes(postcode)) subtitleParts.push(postcode)
  if (kind === 'state') subtitleParts.push('U.S. State')

  const center: LngLat = [Number(lng.toFixed(6)), Number(lat.toFixed(6))]
  const extent = parseExtent(props.extent)
  const bounds = extent ?? fallbackBoundsForPoint(center, kind)

  const osmId = props.osm_id ? `${text(props.osm_type)}:${props.osm_id}` : label
  return {
    id: `us:${osmId}:${center[0]},${center[1]}`,
    label,
    subtitle: subtitleParts.join(', ') || 'United States',
    kind,
    center,
    bounds,
    city: kind === 'city' ? label : city || undefined,
    county: kind === 'county' ? label : county || undefined,
    state: stateCode,
  }
}

/**
 * Instant offline state matching for U.S. state names and 2-letter codes.
 */
export function matchLocalUsStates(query: string): UsPlace[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  return usStateMeta
    .filter(
      (s) =>
        s.code.toLowerCase() === q ||
        s.name.toLowerCase().startsWith(q) ||
        (q.length >= 4 && s.name.toLowerCase().includes(q)),
    )
    .slice(0, 4)
    .map((s) => ({
      id: `state:${s.code}`,
      label: s.name,
      subtitle: `${s.code} · U.S. State`,
      kind: 'state',
      center: s.center,
      bounds: s.bounds,
      state: s.code,
    }))
}

/**
 * Search any U.S. location (state, county, city, ZIP, neighborhood, or street address)
 * using instant local state lookup + Photon constrained to U.S. bounds.
 */
export async function searchUsLocations(
  query: string,
  signal: AbortSignal,
): Promise<UsPlace[]> {
  signal.throwIfAborted()
  const normalized = query.trim()
  if (normalized.length < 2) return []

  const localStates = matchLocalUsStates(normalized)
  if (normalized.length < 3) return localStates

  const key = normalized.toLowerCase()
  const cached = cache.get(key)
  if (cached && cached.expires > Date.now()) {
    return cached.places
  }

  const endpoint: unknown = import.meta.env.PUBLIC_MEETING_GEOCODER_URL
  const url = new URL(
    typeof endpoint === 'string' && endpoint.trim()
      ? endpoint.trim()
      : PHOTON_URL,
  )
  url.searchParams.set('q', normalized)
  url.searchParams.set('limit', '8')
  url.searchParams.set('lang', 'en')
  url.searchParams.set('bbox', allUsBounds.join(','))

  let places: UsPlace[] = [...localStates]
  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
      headers: { Accept: 'application/json' },
    })
    if (response.ok) {
      const payload = (await response.json()) as { features?: unknown[] }
      const seen = new Set(
        places.map((p) => `${p.label.toLowerCase()}|${p.state ?? ''}`),
      )
      for (const feature of (payload.features ?? []).slice(0, 20)) {
        const place = parsePhotonFeature(feature)
        if (!place) continue
        const dedupeKey = `${place.label.toLowerCase()}|${place.state ?? ''}|${place.kind}`
        if (seen.has(dedupeKey)) continue
        seen.add(dedupeKey)
        places.push(place)
        if (places.length >= 8) break
      }
    }
  } catch (error) {
    signal.throwIfAborted()
    if (!places.length) {
      throw new Error(
        'Location search could not connect. Check your connection or pan the map directly.',
        { cause: error },
      )
    }
  }

  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, places })
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next()
    if (oldest.done) break
    cache.delete(oldest.value)
  }
  return places
}

/**
 * Best-effort single-address geocoding for user-entered manual foreclosure / REO records.
 */
export async function geocodeUsAddress(
  address: string,
  city: string,
  state: string,
): Promise<{ coordinate: LngLat; precision: 'address' | 'city' } | null> {
  const controller = new AbortController()
  try {
    const exact = await searchUsLocations(
      `${address}, ${city}, ${state}`,
      controller.signal,
    )
    if (exact[0]) {
      return {
        coordinate: exact[0].center,
        precision: exact[0].kind === 'address' ? 'address' : 'city',
      }
    }
    const cityMatch = await searchUsLocations(
      `${city}, ${state}`,
      controller.signal,
    )
    if (cityMatch[0]) {
      return { coordinate: cityMatch[0].center, precision: 'city' }
    }
  } catch {
    // Best-effort only.
  }
  return null
}
