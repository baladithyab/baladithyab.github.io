import { isSameSiteRequest } from './meeting-live-server'
import {
  mergeDistressRecords,
  publicRecordUrl,
  scanCmbsTape,
  type DistressRecord,
  type LngLat,
  type PropertyScope,
} from './site-study-distress'

export type DistressRateLimit = {
  limit: (input: { key: string }) => Promise<{ success: boolean }>
}

export type DistressSecEnv = {
  DISTRESS_SEC_REFRESH?: DistressRateLimit
}

export type ScannedTrust = {
  cik: string
  adsh: string
  name: string
  fileDate: string
  sourceUrl: string
  assets: number
  distressedCount: number
  status: 'ok' | 'skipped' | 'error'
}

export type DistressSecPayload = {
  mode: 'auto' | 'url'
  batch: number
  batchSize: number
  totalTrusts: number
  hasMore: boolean
  query: string
  propertyScope: PropertyScope
  scannedTrusts: ScannedTrust[]
  totalAssets: number
  records: DistressRecord[]
  fetchedAt: string
  cached: boolean
}

const SEC_USER_AGENT = 'codeseys.io real-estate-lab (admin@codeseys.io)'
const EFTS_URL = 'https://efts.sec.gov/LATEST/search-index'
const CENSUS_BATCH_URL =
  'https://geocoding.geo.census.gov/geocoder/locations/addressbatch'
const ZIPPOPOTAM_BASE = 'https://api.zippopotam.us/us/'

const DIRECTORY_CACHE_SECONDS = 6 * 60 * 60
const TRUST_CACHE_SECONDS = 24 * 60 * 60
const MAX_BATCH = 9
const DEFAULT_BATCH_SIZE = 6
const MAX_BATCH_SIZE = 8
const MAX_AUTO_XML_BYTES = 6 * 1024 * 1024
const MAX_DIRECT_XML_BYTES = 12 * 1024 * 1024
const MAX_ZIP_FALLBACKS = 5
const FETCH_TIMEOUT_MS = 12_000
const CENSUS_TIMEOUT_MS = 10_000
const TRUST_CONCURRENCY = 3

type TrustCandidate = {
  cik: string
  adsh: string
  name: string
  fileDate: string
}

type CachedTrustScan = {
  trust: ScannedTrust
  records: DistressRecord[]
}

function json(body: unknown, status = 200, maxAge = 0): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
  }
  return new Response(JSON.stringify(body), { status, headers })
}

async function readCache<T>(
  cache: Cache | null,
  key: Request,
): Promise<T | null> {
  if (!cache) return null
  try {
    const hit = await cache.match(key)
    if (!hit) return null
    return (await hit.json()) as T
  } catch {
    return null
  }
}

async function writeCache(
  cache: Cache | null,
  key: Request,
  value: unknown,
  maxAgeSeconds: number,
): Promise<void> {
  if (!cache) return
  try {
    await cache.put(
      key,
      new Response(JSON.stringify(value), {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': `public, max-age=${maxAgeSeconds}`,
        },
      }),
    )
  } catch {
    // Ignore edge cache write failures in dev or restricted environments.
  }
}

function isoDateOffset(daysOffset: number): string {
  const date = new Date(Date.now() + daysOffset * 86_400_000)
  return date.toISOString().slice(0, 10)
}

function clientKey(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'local'
  )
}

function parseTrustCandidates(payload: unknown): TrustCandidate[] {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('hits' in payload) ||
    typeof payload.hits !== 'object' ||
    payload.hits === null ||
    !('hits' in payload.hits) ||
    !Array.isArray(payload.hits.hits)
  )
    return []

  const byCik = new Map<string, TrustCandidate>()
  for (const hit of payload.hits.hits) {
    const src =
      typeof hit === 'object' && hit !== null && '_source' in hit
        ? (hit._source as Record<string, unknown>)
        : null
    if (!src) continue
    const ciks = Array.isArray(src.ciks) ? src.ciks : []
    const rawCik = typeof ciks[0] === 'string' ? ciks[0] : ''
    const cikNum = Number.parseInt(rawCik, 10)
    const adsh = typeof src.adsh === 'string' ? src.adsh.trim() : ''
    const fileDate =
      typeof src.file_date === 'string' ? src.file_date.trim() : ''
    if (!Number.isSafeInteger(cikNum) || cikNum <= 0 || !adsh || !fileDate)
      continue
    const cik = String(cikNum)
    const names = Array.isArray(src.display_names) ? src.display_names : []
    const rawName = typeof names[0] === 'string' ? names[0] : `Trust CIK ${cik}`
    const name = rawName.replace(/\s*\(CIK[^)]*\)\s*$/i, '').trim() || rawName
    const existing = byCik.get(cik)
    if (!existing || fileDate > existing.fileDate) {
      byCik.set(cik, { cik, adsh, name, fileDate })
    }
  }
  return Array.from(byCik.values()).sort((a, b) =>
    b.fileDate.localeCompare(a.fileDate),
  )
}

async function discoverCmbsTrusts(
  query: string,
  cache: Cache | null,
  originUrl: URL,
  fetchImpl: typeof fetch,
): Promise<TrustCandidate[]> {
  const normalizedQuery = query.trim().slice(0, 80)
  const cacheKey = new Request(
    new URL(
      `/_internal/distress-sec/v1/dir?q=${encodeURIComponent(normalizedQuery.toLowerCase())}`,
      originUrl,
    ),
  )
  const cached = await readCache<TrustCandidate[]>(cache, cacheKey)
  if (cached && cached.length) return cached

  const startdt = isoDateOffset(-120)
  const enddt = isoDateOffset(1)
  const runEfts = async (q: string, size: number, daysBack = 120) => {
    const params = new URLSearchParams({
      q,
      forms: 'ABS-EE',
      dateRange: 'custom',
      startdt: daysBack === 120 ? startdt : isoDateOffset(-daysBack),
      enddt,
      from: '0',
      size: String(size),
    })
    const response = await fetchImpl(`${EFTS_URL}?${params}`, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!response.ok) {
      throw new Error(`SEC EFTS returned HTTP ${response.status}`)
    }
    return parseTrustCandidates(await response.json())
  }

  const combined = new Map<string, TrustCandidate>()
  if (normalizedQuery) {
    const safePhrase = normalizedQuery.replace(/["\\]/g, ' ').trim()
    if (safePhrase) {
      const targeted = await runEfts(`"${safePhrase}"`, 40, 365).catch(() => [])
      for (const trust of targeted) combined.set(trust.cik, trust)
    }
  }

  const general = await runEfts(
    '"Commercial Mortgage" OR "Mortgage Trust" OR "BNK"',
    100,
    120,
  )
  for (const trust of general) {
    if (!combined.has(trust.cik)) combined.set(trust.cik, trust)
  }

  const list = Array.from(combined.values())
  if (list.length) {
    await writeCache(cache, cacheKey, list, DIRECTORY_CACHE_SECONDS)
  }
  return list
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      out.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  out.push(current)
  return out
}

export function parseCensusBatchResponse(csvText: string): Map<number, LngLat> {
  const coords = new Map<number, LngLat>()
  for (const rawLine of csvText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const cols = parseCsvLine(line)
    const id = Number.parseInt(cols[0] ?? '', 10)
    const status = (cols[2] ?? '').trim()
    const coordStr = (cols[5] ?? '').trim()
    if (!Number.isSafeInteger(id) || status !== 'Match' || !coordStr) continue
    const [lngStr, latStr] = coordStr.split(',')
    const lng = Number(lngStr)
    const lat = Number(latStr)
    if (
      Number.isFinite(lng) &&
      Number.isFinite(lat) &&
      lng >= -180 &&
      lng <= -64 &&
      lat >= 17 &&
      lat <= 72
    ) {
      coords.set(id, [Number(lng.toFixed(6)), Number(lat.toFixed(6))])
    }
  }
  return coords
}

async function geocodeRecords(
  records: DistressRecord[],
  fetchImpl: typeof fetch,
): Promise<DistressRecord[]> {
  if (!records.length) return records

  const next = records.map((record) => ({ ...record }))
  const clean = (value: string) => value.replace(/["\r\n,]+/g, ' ').trim()
  const csvRows = next.map(
    (record, index) =>
      `${index},"${clean(record.address)}","${clean(record.city)}","${clean(record.state)}","${clean(record.zip ?? '')}"`,
  )

  try {
    const form = new FormData()
    form.append(
      'addressFile',
      new Blob([csvRows.join('\n')], { type: 'text/csv' }),
      'addresses.csv',
    )
    form.append('benchmark', 'Public_AR_Current')
    const response = await fetchImpl(CENSUS_BATCH_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(CENSUS_TIMEOUT_MS),
    })
    if (response.ok) {
      const matched = parseCensusBatchResponse(await response.text())
      for (const [idx, coord] of matched) {
        if (next[idx]) {
          next[idx].coordinate = coord
          next[idx].geocodePrecision = 'address'
        }
      }
    }
  } catch {
    // Geocoding is best-effort; records remain available in the ledger even if
    // the Census geocoder is slow or unreachable.
  }

  // Fallback to ZIP centroid for unmatched records that carry a 5-digit ZIP.
  const unmatchedZips = Array.from(
    new Set(
      next
        .filter(
          (record) =>
            !record.coordinate && record.zip && /^\d{5}$/.test(record.zip),
        )
        .map((record) => record.zip!),
    ),
  ).slice(0, MAX_ZIP_FALLBACKS)

  if (unmatchedZips.length) {
    const zipCoords = new Map<string, LngLat>()
    await Promise.all(
      unmatchedZips.map(async (zip) => {
        try {
          const response = await fetchImpl(`${ZIPPOPOTAM_BASE}${zip}`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(4_000),
          })
          if (!response.ok) return
          const data = (await response.json()) as {
            places?: Array<{ longitude?: string; latitude?: string }>
          }
          const place = data.places?.[0]
          const lng = Number(place?.longitude)
          const lat = Number(place?.latitude)
          if (Number.isFinite(lng) && Number.isFinite(lat)) {
            zipCoords.set(zip, [Number(lng.toFixed(5)), Number(lat.toFixed(5))])
          }
        } catch {
          // Ignore individual ZIP lookup errors.
        }
      }),
    )
    for (const record of next) {
      if (!record.coordinate && record.zip && zipCoords.has(record.zip)) {
        record.coordinate = zipCoords.get(record.zip)!
        record.geocodePrecision = 'zip'
      }
    }
  }

  return next
}

async function resolveEx102Url(
  cik: string,
  adsh: string,
  maxBytes: number,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const acc = adsh.replace(/-/g, '')
  const idxUrl = `https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/index.json`
  const response = await fetchImpl(idxUrl, {
    headers: { 'User-Agent': SEC_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!response.ok) return null
  const data = (await response.json()) as {
    directory?: { item?: Array<{ name?: string; size?: string | number }> }
  }
  const items = data.directory?.item ?? []
  const candidates = items.filter(
    (item) =>
      typeof item.name === 'string' &&
      /102.*\.xml$/i.test(item.name) &&
      (!item.size || Number(item.size) <= maxBytes),
  )
  const chosen = candidates[0]
  if (!chosen?.name) return null
  return `https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/${chosen.name}`
}

async function scanSingleTrust(
  candidate: TrustCandidate,
  cache: Cache | null,
  originUrl: URL,
  fetchImpl: typeof fetch,
): Promise<{ scan: CachedTrustScan; fromCache: boolean }> {
  const cacheKey = new Request(
    new URL(
      `/_internal/distress-sec/v1/trust/${candidate.cik}/${candidate.adsh}`,
      originUrl,
    ),
  )
  const cached = await readCache<CachedTrustScan>(cache, cacheKey)
  if (cached) return { scan: cached, fromCache: true }

  const acc = candidate.adsh.replace(/-/g, '')
  const fallbackUrl = `https://www.sec.gov/Archives/edgar/data/${candidate.cik}/${acc}/`

  try {
    const xmlUrl = await resolveEx102Url(
      candidate.cik,
      candidate.adsh,
      MAX_AUTO_XML_BYTES,
      fetchImpl,
    )
    if (!xmlUrl) {
      const skipped: CachedTrustScan = {
        trust: {
          ...candidate,
          sourceUrl: fallbackUrl,
          assets: 0,
          distressedCount: 0,
          status: 'skipped',
        },
        records: [],
      }
      await writeCache(cache, cacheKey, skipped, TRUST_CACHE_SECONDS)
      return { scan: skipped, fromCache: false }
    }

    const xmlResponse = await fetchImpl(xmlUrl, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/xml,text/xml',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!xmlResponse.ok) {
      return {
        scan: {
          trust: {
            ...candidate,
            sourceUrl: xmlUrl,
            assets: 0,
            distressedCount: 0,
            status: 'error',
          },
          records: [],
        },
        fromCache: false,
      }
    }

    const contentLength = Number(xmlResponse.headers.get('content-length') ?? 0)
    if (contentLength > MAX_AUTO_XML_BYTES) {
      return {
        scan: {
          trust: {
            ...candidate,
            sourceUrl: xmlUrl,
            assets: 0,
            distressedCount: 0,
            status: 'skipped',
          },
          records: [],
        },
        fromCache: false,
      }
    }

    const xml = await xmlResponse.text()
    if (xml.length > MAX_AUTO_XML_BYTES) {
      return {
        scan: {
          trust: {
            ...candidate,
            sourceUrl: xmlUrl,
            assets: 0,
            distressedCount: 0,
            status: 'skipped',
          },
          records: [],
        },
        fromCache: false,
      }
    }

    // Parse all commercial property types once and cache them so toggling
    // Multifamily vs All Commercial never needs a re-fetch.
    const parsed = scanCmbsTape(xml, null, xmlUrl, {
      propertyScope: 'all',
      trustName: candidate.name,
    })
    const result: CachedTrustScan = {
      trust: {
        ...candidate,
        sourceUrl: xmlUrl,
        assets: parsed.assets,
        distressedCount: parsed.records.length,
        status: 'ok',
      },
      records: parsed.records,
    }
    return { scan: result, fromCache: false }
  } catch {
    return {
      scan: {
        trust: {
          ...candidate,
          sourceUrl: fallbackUrl,
          assets: 0,
          distressedCount: 0,
          status: 'error',
        },
        records: [],
      },
      fromCache: false,
    }
  }
}

async function handleDirectUrl(
  rawUrl: string,
  propertyScope: PropertyScope,
  cache: Cache | null,
  originUrl: URL,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const validated = publicRecordUrl(rawUrl, true)
  if (!validated) {
    return json(
      {
        error:
          'Enter a valid SEC EDGAR archive URL (https://www.sec.gov/Archives/edgar/data/...).',
      },
      400,
    )
  }

  const parsedUrl = new URL(validated)
  const parts = /^\/Archives\/edgar\/data\/(\d+)\/(\d+)\/(.*)$/i.exec(
    parsedUrl.pathname,
  )
  if (!parts) {
    return json({ error: 'Invalid SEC EDGAR archive path.' }, 400)
  }
  const [, cik, acc, remainder] = parts
  const cacheKey = new Request(
    new URL(
      `/_internal/distress-sec/v1/url/${cik}/${acc}/${encodeURIComponent(remainder || 'index')}`,
      originUrl,
    ),
  )

  const cached = await readCache<CachedTrustScan>(cache, cacheKey)
  if (cached) {
    const filtered =
      propertyScope === 'mf'
        ? cached.records.filter((r) => r.propertyType === 'MF')
        : cached.records
    return json(
      {
        mode: 'url',
        batch: 0,
        batchSize: 1,
        totalTrusts: 1,
        hasMore: false,
        query: '',
        propertyScope,
        scannedTrusts: [cached.trust],
        totalAssets: cached.trust.assets,
        records: filtered,
        fetchedAt: new Date().toISOString(),
        cached: true,
      } satisfies DistressSecPayload,
      200,
      300,
    )
  }

  let targetXmlUrl = validated
  if (!/\.xml$/i.test(parsedUrl.pathname)) {
    const resolved = await resolveEx102Url(
      cik,
      acc,
      MAX_DIRECT_XML_BYTES,
      fetchImpl,
    )
    if (!resolved) {
      return json(
        {
          error:
            'Could not locate a CMBS EX-102 XML exhibit inside that SEC EDGAR filing directory.',
        },
        404,
      )
    }
    targetXmlUrl = resolved
  }

  let xmlResponse: Response
  try {
    xmlResponse = await fetchImpl(targetXmlUrl, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/xml,text/xml',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
  } catch {
    return json(
      { error: 'SEC EDGAR did not respond in time. Try again in a moment.' },
      504,
    )
  }

  if (!xmlResponse.ok) {
    return json(
      {
        error: `SEC EDGAR returned HTTP ${xmlResponse.status} for that filing URL.`,
      },
      xmlResponse.status === 404 ? 404 : 502,
    )
  }

  const xml = await xmlResponse.text()
  if (xml.length > MAX_DIRECT_XML_BYTES) {
    return json(
      {
        error:
          'This SEC filing exceeds the 12 MB live scan limit. Download it and use the local XML scanner instead.',
      },
      413,
    )
  }

  let parsed: ReturnType<typeof scanCmbsTape>
  try {
    parsed = scanCmbsTape(xml, null, targetXmlUrl, { propertyScope: 'all' })
  } catch (error) {
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'The SEC filing could not be parsed as CMBS EX-102 XML.',
      },
      422,
    )
  }

  const geocoded = await geocodeRecords(parsed.records, fetchImpl)
  const scan: CachedTrustScan = {
    trust: {
      cik,
      adsh: acc,
      name: `SEC EDGAR Filing CIK ${cik}`,
      fileDate: geocoded[0]?.date ?? '',
      sourceUrl: targetXmlUrl,
      assets: parsed.assets,
      distressedCount: geocoded.length,
      status: 'ok',
    },
    records: geocoded,
  }
  await writeCache(cache, cacheKey, scan, TRUST_CACHE_SECONDS)

  const filtered =
    propertyScope === 'mf'
      ? geocoded.filter((r) => r.propertyType === 'MF')
      : geocoded

  return json(
    {
      mode: 'url',
      batch: 0,
      batchSize: 1,
      totalTrusts: 1,
      hasMore: false,
      query: '',
      propertyScope,
      scannedTrusts: [scan.trust],
      totalAssets: parsed.assets,
      records: filtered,
      fetchedAt: new Date().toISOString(),
      cached: false,
    } satisfies DistressSecPayload,
    200,
    300,
  )
}

export async function handleDistressSecRequest(
  request: Request,
  env: DistressSecEnv | undefined,
  cache: Cache | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const safeCache = cache ?? null
  if (!isSameSiteRequest(request)) {
    return json({ error: 'Cross-site requests are not allowed.' }, 403)
  }

  const url = new URL(request.url)
  const mode = url.searchParams.get('mode') === 'url' ? 'url' : 'auto'
  const propertyScope: PropertyScope =
    url.searchParams.get('propertyTypes') === 'all' ? 'all' : 'mf'

  if (env?.DISTRESS_SEC_REFRESH) {
    const rate = await env.DISTRESS_SEC_REFRESH.limit({
      key: clientKey(request),
    })
    if (!rate.success) {
      return json(
        {
          error:
            'SEC scan rate limit reached. Wait a few seconds before scanning another batch.',
        },
        429,
      )
    }
  }

  if (mode === 'url') {
    const rawUrl = url.searchParams.get('url') ?? ''
    return handleDirectUrl(rawUrl, propertyScope, safeCache, url, fetchImpl)
  }

  const batchRaw = Number.parseInt(url.searchParams.get('batch') ?? '0', 10)
  const batchSizeRaw = Number.parseInt(
    url.searchParams.get('batchSize') ?? String(DEFAULT_BATCH_SIZE),
    10,
  )
  const batch = Number.isFinite(batchRaw)
    ? Math.max(0, Math.min(MAX_BATCH, batchRaw))
    : 0
  const batchSize = Number.isFinite(batchSizeRaw)
    ? Math.max(1, Math.min(MAX_BATCH_SIZE, batchSizeRaw))
    : DEFAULT_BATCH_SIZE
  const query = (url.searchParams.get('query') ?? '').trim().slice(0, 80)

  let directory: TrustCandidate[]
  try {
    directory = await discoverCmbsTrusts(query, safeCache, url, fetchImpl)
  } catch (error) {
    console.error('[distress-sec] discovery failed:', error)
    return json(
      {
        error:
          'SEC EDGAR search is temporarily unavailable. Try again in a moment or scan a local EX-102 XML.',
      },
      502,
    )
  }

  if (!directory.length) {
    return json(
      {
        mode: 'auto',
        batch,
        batchSize,
        totalTrusts: 0,
        hasMore: false,
        query,
        propertyScope,
        scannedTrusts: [],
        totalAssets: 0,
        records: [],
        fetchedAt: new Date().toISOString(),
        cached: false,
      } satisfies DistressSecPayload,
      200,
      60,
    )
  }

  const start = batch * batchSize
  const slice = directory.slice(start, start + batchSize)
  const scans: Array<{
    candidate: TrustCandidate
    scan: CachedTrustScan
    fromCache: boolean
  }> = []

  for (let i = 0; i < slice.length; i += TRUST_CONCURRENCY) {
    const chunk = slice.slice(i, i + TRUST_CONCURRENCY)
    const results = await Promise.all(
      chunk.map(async (candidate) => {
        const result = await scanSingleTrust(
          candidate,
          safeCache,
          url,
          fetchImpl,
        )
        return { candidate, ...result }
      }),
    )
    scans.push(...results)
  }

  // Batch-geocode all newly parsed (uncached) trust records in a single Census
  // POST request, then persist each trust's geocoded result into Edge Cache.
  const uncachedScans = scans.filter(
    (item) => !item.fromCache && item.scan.trust.status === 'ok',
  )
  if (uncachedScans.length) {
    const flatRecords: Array<{
      scanIndex: number
      recordIndex: number
      record: DistressRecord
    }> = []
    uncachedScans.forEach((item, scanIndex) => {
      item.scan.records.forEach((record, recordIndex) => {
        flatRecords.push({ scanIndex, recordIndex, record })
      })
    })
    const geocodedFlat = await geocodeRecords(
      flatRecords.map((entry) => entry.record),
      fetchImpl,
    )
    flatRecords.forEach((entry, idx) => {
      uncachedScans[entry.scanIndex].scan.records[entry.recordIndex] =
        geocodedFlat[idx]
    })
    await Promise.all(
      uncachedScans.map((item) => {
        const cacheKey = new Request(
          new URL(
            `/_internal/distress-sec/v1/trust/${item.candidate.cik}/${item.candidate.adsh}`,
            url,
          ),
        )
        return writeCache(safeCache, cacheKey, item.scan, TRUST_CACHE_SECONDS)
      }),
    )
  }

  let combinedRecords: DistressRecord[] = []
  let totalAssets = 0
  const scannedTrusts: ScannedTrust[] = []
  let allCached = scans.length > 0

  for (const item of scans) {
    if (!item.fromCache) allCached = false
    totalAssets += item.scan.trust.assets
    const trustRecords =
      propertyScope === 'mf'
        ? item.scan.records.filter((r) => r.propertyType === 'MF')
        : item.scan.records
    scannedTrusts.push({
      ...item.scan.trust,
      distressedCount: trustRecords.length,
    })
    combinedRecords = mergeDistressRecords(combinedRecords, trustRecords)
  }

  return json(
    {
      mode: 'auto',
      batch,
      batchSize,
      totalTrusts: directory.length,
      hasMore: start + slice.length < directory.length && batch < MAX_BATCH,
      query,
      propertyScope,
      scannedTrusts,
      totalAssets,
      records: combinedRecords,
      fetchedAt: new Date().toISOString(),
      cached: allCached,
    } satisfies DistressSecPayload,
    200,
    allCached ? 300 : 60,
  )
}
