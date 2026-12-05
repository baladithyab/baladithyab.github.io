import clsx from 'clsx'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from 'react'
import {
  contiguousUsBounds,
  distressCsv,
  distressKinds,
  distressLabels,
  makeManualRecord,
  marketSources,
  matchesViewport,
  maxTapeBytes,
  mergeDistressRecords,
  propertyTypeLabels,
  scanCmbsTape,
  statesInBounds,
  usStates,
  type Bounds,
  type DistressKind,
  type DistressRecord,
  type ManualRecord,
  type Market,
  type PropertyScope,
} from '../lib/site-study-distress'
import type {
  DistressSecPayload,
  ScannedTrust,
} from '../lib/site-study-distress-sec'
import {
  geocodeUsAddress,
  searchUsLocations,
  type UsPlace,
} from '../lib/site-study-us-geocoder'
import DistressUsMap, { type MapFlyTarget } from './DistressUsMap'
import './site-study.css'
import './site-study-distress.css'

type QuickPreset = {
  id: string
  label: string
  bounds: Bounds
  city?: string
  state?: string
  scopeMode: 'viewport' | 'all'
}

const quickPresets: QuickPreset[] = [
  {
    id: 'us',
    label: 'All U.S.',
    bounds: contiguousUsBounds,
    scopeMode: 'all',
  },
  {
    id: 'san-jose',
    label: 'San José, CA',
    bounds: [-122.15, 37.16, -121.65, 37.49],
    city: 'San José',
    state: 'CA',
    scopeMode: 'viewport',
  },
  {
    id: 'houston',
    label: 'Houston, TX',
    bounds: [-95.82, 29.48, -95.0, 30.12],
    city: 'Houston',
    state: 'TX',
    scopeMode: 'viewport',
  },
  {
    id: 'phoenix',
    label: 'Phoenix, AZ',
    bounds: [-112.42, 33.22, -111.78, 33.76],
    city: 'Phoenix',
    state: 'AZ',
    scopeMode: 'viewport',
  },
  {
    id: 'miami',
    label: 'Miami, FL',
    bounds: [-80.46, 25.62, -80.06, 26.0],
    city: 'Miami',
    state: 'FL',
    scopeMode: 'viewport',
  },
  {
    id: 'nyc',
    label: 'New York, NY',
    bounds: [-74.26, 40.5, -73.7, 40.92],
    city: 'New York',
    state: 'NY',
    scopeMode: 'viewport',
  },
]

const blankManual: ManualRecord = {
  kind: 'foreclosure',
  name: '',
  address: '',
  city: '',
  state: 'CA',
  sourceUrl: '',
  recordRef: '',
  date: '',
  units: '',
  balance: '',
  lender: '',
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children} <span aria-hidden="true">↗︎</span>
    </a>
  )
}

function DistressLead({
  record,
  selected,
  onShowOnMap,
  onRemove,
}: {
  record: DistressRecord
  selected: boolean
  onShowOnMap: () => void
  onRemove: () => void
}) {
  const typeLabel = record.propertyType
    ? (propertyTypeLabels[record.propertyType] ?? record.propertyType)
    : null
  return (
    <article
      className={clsx('distress-lead', selected && 'is-selected')}
      data-record-id={record.id}
    >
      <div className="distress-lead-meta">
        <div className="distress-lead-chips">
          <span className="distress-chip" data-kind={record.kind}>
            {distressLabels[record.kind]}
          </span>
          {typeLabel && <span className="distress-type-chip">{typeLabel}</span>}
        </div>
        <span>
          {record.source === 'sec'
            ? 'SEC EDGAR CMBS'
            : 'User-recorded evidence'}{' '}
          · <time dateTime={record.date}>{record.date}</time>
        </span>
      </div>
      <h3>{record.name}</h3>
      <p className="distress-address">
        {record.address === record.name ? '' : `${record.address}, `}
        {record.city}, {record.state}
        {record.zip ? ` ${record.zip}` : ''}
        {record.county ? ` · ${record.county} County` : ''}
      </p>
      {record.trustName && (
        <p className="distress-trust-line">Trust: {record.trustName}</p>
      )}
      <dl className="distress-metrics">
        <div>
          <dt>Units</dt>
          <dd>
            {record.units === null
              ? 'Not reported'
              : whole.format(record.units)}
          </dd>
        </div>
        <div>
          <dt>
            {record.source === 'sec'
              ? 'Filed loan balance'
              : 'Reported loan balance'}
          </dt>
          <dd>
            {record.balance === null
              ? 'Not reported'
              : money.format(record.balance)}
          </dd>
        </div>
        <div>
          <dt>Physical occupancy</dt>
          <dd>
            {record.occupancy === null
              ? 'Not reported'
              : `${Number(record.occupancy.toFixed(2))}%`}
          </dd>
          {record.occupancy !== null && (
            <small>
              Financials end: {record.occupancyDate || 'not reported'}
            </small>
          )}
        </div>
      </dl>
      <div className="distress-loan-party">
        <span>
          <strong>Lender:</strong> {record.lender || 'Not identified'}
        </span>
        {record.originator && (
          <span>
            <strong>Originator:</strong> {record.originator}
          </span>
        )}
        {record.servicer && (
          <span>
            <strong>Primary servicer:</strong> {record.servicer}
          </span>
        )}
        {record.maturityDate && (
          <span>
            <strong>Maturity:</strong> {record.maturityDate}
          </span>
        )}
        {(record.collateralCount ?? 0) > 1 && (
          <span>
            Loan covers {record.collateralCount} reported properties; balance
            and servicing status are loan-level, not allocated to this property.
          </span>
        )}
        {!record.coordinate && (
          <span>Address could not be geocoded; matched by state.</span>
        )}
        {record.geocodePrecision === 'zip' && (
          <span>Map pin placed at 5-digit ZIP centroid.</span>
        )}
      </div>
      <ul className="distress-signals">
        {record.signals.map((signal) => (
          <li key={signal}>{signal}</li>
        ))}
      </ul>
      <footer className="distress-lead-footer">
        <SourceLink href={record.sourceUrl}>
          Source record: {record.recordRef}
        </SourceLink>
        {record.coordinate && (
          <button
            type="button"
            className="distress-pin-btn"
            onClick={onShowOnMap}
          >
            Show on map
          </button>
        )}
        <SourceLink
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${record.address}, ${record.city}, ${record.state}`)}`}
        >
          Google Maps
        </SourceLink>
        <button
          type="button"
          className="distress-remove"
          onClick={onRemove}
          aria-label={`Remove ${record.name} record`}
        >
          Remove
        </button>
      </footer>
    </article>
  )
}

export default function SiteStudyDistress() {
  const [records, setRecords] = useState<DistressRecord[]>([])
  const [scannedTrusts, setScannedTrusts] = useState<ScannedTrust[]>([])
  const [totalAssetsScanned, setTotalAssetsScanned] = useState(0)
  const [totalAvailableTrusts, setTotalAvailableTrusts] = useState(0)
  const [nextBatch, setNextBatch] = useState(0)
  const [hasMoreBatches, setHasMoreBatches] = useState(false)
  const [propertyScope, setPropertyScope] = useState<PropertyScope>('mf')

  // Geographic exploration state (all-U.S. map + search)
  const [viewportBounds, setViewportBounds] =
    useState<Bounds>(contiguousUsBounds)
  const [scopeMode, setScopeMode] = useState<'viewport' | 'all'>('all')
  const [focusedPlace, setFocusedPlace] = useState<{
    label: string
    city?: string
    state?: string
  } | null>(null)
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null)
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null)

  // Location search state
  const [locationInput, setLocationInput] = useState('')
  const [locationResults, setLocationResults] = useState<UsPlace[]>([])
  const [locationBusy, setLocationBusy] = useState(false)
  const [locationError, setLocationError] = useState('')
  const locationAbortRef = useRef<AbortController | null>(null)
  const suppressAutocompleteRef = useRef(false)

  // Filter state
  const [category, setCategory] = useState<DistressKind | 'all'>('all')
  const [query, setQuery] = useState('')

  // Automated SEC collection state
  const [autoBusy, setAutoBusy] = useState(false)
  const [autoMessage, setAutoMessage] = useState('')
  const [autoError, setAutoError] = useState('')
  const autoAbortRef = useRef<AbortController | null>(null)

  // Direct SEC URL import state
  const [directSecUrl, setDirectSecUrl] = useState('')
  const [urlBusy, setUrlBusy] = useState(false)

  // Optional local XML fallback state
  const [localSecUrl, setLocalSecUrl] = useState('')
  const [file, setFile] = useState<File>()
  const [localScanBusy, setLocalScanBusy] = useState(false)
  const [localScanMessage, setLocalScanMessage] = useState('')
  const [localScanError, setLocalScanError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  // Manual foreclosure / REO state
  const [manual, setManual] = useState<ManualRecord>(blankManual)
  const [manualBusy, setManualBusy] = useState(false)
  const [manualError, setManualError] = useState('')
  const [manualMessage, setManualMessage] = useState('')

  const visibleStates = useMemo(
    () => statesInBounds(viewportBounds),
    [viewportBounds],
  )

  const areaLabel = useMemo(() => {
    if (scopeMode === 'all' && !focusedPlace)
      return 'United States (all loaded)'
    if (focusedPlace) return focusedPlace.label
    if (visibleStates.length === 0) return 'Visible map area'
    if (visibleStates.length === 1) return visibleStates[0].name
    if (visibleStates.length <= 4) {
      return `Map area (${visibleStates.map((s) => s.code).join(', ')})`
    }
    return `Map area (${visibleStates.length} U.S. states)`
  }, [scopeMode, focusedPlace, visibleStates])

  // Derive a Market context for dynamic County / REO source links and manual defaults.
  const activeResearchMarket: Market = useMemo(() => {
    if (focusedPlace?.city && focusedPlace?.state) {
      return { city: focusedPlace.city, state: focusedPlace.state }
    }
    if (focusedPlace?.state) {
      return { city: '', state: focusedPlace.state }
    }
    if (visibleStates.length === 1) {
      return { city: '', state: visibleStates[0].code }
    }
    return { city: '', state: '' }
  }, [focusedPlace, visibleStates])

  const sources = useMemo(
    () => marketSources(activeResearchMarket),
    [activeResearchMarket],
  )

  // Filter records by property scope (MF vs All Commercial). Manual county/lender
  // records are always shown alongside SEC records.
  const scopeFilteredRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          propertyScope === 'all' ||
          record.source !== 'sec' ||
          !record.propertyType ||
          record.propertyType === 'MF',
      ),
    [records, propertyScope],
  )

  const viewportRecords = useMemo(
    () =>
      scopeFilteredRecords.filter((record) =>
        matchesViewport(record, viewportBounds),
      ),
    [scopeFilteredRecords, viewportBounds],
  )

  const activeRecords =
    scopeMode === 'viewport' ? viewportRecords : scopeFilteredRecords

  const counts = useMemo(
    () =>
      Object.fromEntries(
        distressKinds.map((kind) => [
          kind,
          activeRecords.filter((record) => record.kind === kind).length,
        ]),
      ),
    [activeRecords],
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return activeRecords.filter(
      (record) =>
        (category === 'all' || record.kind === category) &&
        (!q ||
          `${record.name} ${record.address} ${record.city} ${record.state} ${record.zip ?? ''} ${record.county ?? ''} ${record.lender} ${record.recordRef} ${record.originator ?? ''} ${record.trustName ?? ''}`
            .toLowerCase()
            .includes(q)),
    )
  }, [activeRecords, category, query])

  const fetchSecBatch = useCallback(
    async (options: {
      batch: number
      scope: PropertyScope
      searchQuery?: string
      replaceTrustSummary?: boolean
    }) => {
      autoAbortRef.current?.abort()
      const controller = new AbortController()
      autoAbortRef.current = controller
      setAutoBusy(true)
      setAutoError('')

      const params = new URLSearchParams({
        mode: 'auto',
        batch: String(options.batch),
        propertyTypes: options.scope,
      })
      if (options.searchQuery?.trim()) {
        params.set('query', options.searchQuery.trim())
      }

      try {
        const response = await fetch(
          `/api/lab/real-estate-due-diligence/distress-sec?${params}`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          },
        )
        const payload = (await response.json()) as
          DistressSecPayload | { error?: string }
        if (!response.ok || !('records' in payload)) {
          throw new Error(
            'error' in payload && payload.error
              ? payload.error
              : `SEC collection returned HTTP ${response.status}.`,
          )
        }
        setRecords((previous) =>
          mergeDistressRecords(previous, payload.records),
        )
        setScannedTrusts((previous) => {
          const base = options.replaceTrustSummary ? [] : previous
          const byKey = new Map(base.map((t) => [`${t.cik}:${t.adsh}`, t]))
          for (const trust of payload.scannedTrusts) {
            byKey.set(`${trust.cik}:${trust.adsh}`, trust)
          }
          return Array.from(byKey.values())
        })
        setTotalAssetsScanned((prev) =>
          options.replaceTrustSummary
            ? payload.totalAssets
            : prev + payload.totalAssets,
        )
        setTotalAvailableTrusts(payload.totalTrusts)
        setNextBatch(options.batch + 1)
        setHasMoreBatches(payload.hasMore)

        const okTrusts = payload.scannedTrusts.filter(
          (t) => t.status === 'ok',
        ).length
        const areaNote = options.searchQuery?.trim()
          ? ` prioritized for "${options.searchQuery.trim()}"`
          : ''
        setAutoMessage(
          `Collected ${whole.format(payload.records.length)} qualifying dated records from ${okTrusts} recent SEC CMBS trusts (${whole.format(payload.totalAssets)} loan assets${areaNote}).${payload.cached ? ' Served from edge cache.' : ''}`,
        )
      } catch (error) {
        if (controller.signal.aborted) return
        setAutoError(
          error instanceof Error
            ? error.message
            : 'Automatic SEC collection failed.',
        )
      } finally {
        if (!controller.signal.aborted) setAutoBusy(false)
      }
    },
    [],
  )

  // Automatically collect the latest batch of live SEC CMBS filings on initial load.
  useEffect(() => {
    void fetchSecBatch({
      batch: 0,
      scope: 'mf',
      replaceTrustSummary: true,
    })
    return () => {
      autoAbortRef.current?.abort()
      locationAbortRef.current?.abort()
    }
  }, [fetchSecBatch])

  // Debounced U.S. location autocomplete across all states, counties, cities, ZIPs, and addresses.
  useEffect(() => {
    if (suppressAutocompleteRef.current) {
      suppressAutocompleteRef.current = false
      return
    }
    const trimmed = locationInput.trim()
    setLocationError('')
    if (trimmed.length < 2) {
      setLocationResults([])
      setLocationBusy(false)
      return
    }
    const timer = window.setTimeout(async () => {
      locationAbortRef.current?.abort()
      const controller = new AbortController()
      locationAbortRef.current = controller
      setLocationBusy(true)
      try {
        const results = await searchUsLocations(trimmed, controller.signal)
        if (!controller.signal.aborted) {
          setLocationResults(results)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLocationError(
            error instanceof Error ? error.message : 'Location search failed.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setLocationBusy(false)
      }
    }, 240)
    return () => window.clearTimeout(timer)
  }, [locationInput])

  const handleViewportChange = useCallback(
    (bounds: Bounds, _zoom: number, userInitiated: boolean) => {
      setViewportBounds(bounds)
      if (userInitiated) {
        setFocusedPlace(null)
        setScopeMode('viewport')
      }
    },
    [],
  )

  function flyToPlace(place: UsPlace) {
    setFlyTarget({ bounds: place.bounds, nonce: Date.now() })
    setFocusedPlace({
      label:
        place.state &&
        !place.label.includes(place.state) &&
        place.kind !== 'state'
          ? `${place.label}, ${place.state}`
          : place.label,
      city: place.city,
      state: place.state,
    })
    setScopeMode('viewport')
    suppressAutocompleteRef.current = true
    setLocationInput(place.label)
    setLocationResults([])
    if (place.city || place.state) {
      setManual((prev) => ({
        ...prev,
        city: place.city ?? prev.city,
        state: place.state ?? prev.state,
      }))
    }
  }

  function applyPreset(preset: QuickPreset) {
    setFlyTarget({ bounds: preset.bounds, nonce: Date.now() })
    setScopeMode(preset.scopeMode)
    setFocusedPlace(
      preset.id === 'us'
        ? null
        : { label: preset.label, city: preset.city, state: preset.state },
    )
    suppressAutocompleteRef.current = true
    setLocationInput(preset.id === 'us' ? '' : preset.label)
    setLocationResults([])
    setSelectedRecordId(null)
    if (preset.city || preset.state) {
      setManual((prev) => ({
        ...prev,
        city: preset.city ?? prev.city,
        state: preset.state ?? prev.state,
      }))
    }
  }

  function handlePropertyScopeChange(nextScope: PropertyScope) {
    if (nextScope === propertyScope) return
    setPropertyScope(nextScope)
    setCategory('all')
    void fetchSecBatch({
      batch: 0,
      scope: nextScope,
      searchQuery: focusedPlace?.city ?? focusedPlace?.label,
      replaceTrustSummary: true,
    })
  }

  function handleScanCurrentArea() {
    const areaQuery =
      focusedPlace?.city ||
      (focusedPlace?.label && focusedPlace.label !== 'United States'
        ? focusedPlace.label.split(',')[0]
        : visibleStates.length === 1
          ? visibleStates[0].name
          : '')
    void fetchSecBatch({
      batch: 0,
      scope: propertyScope,
      searchQuery: areaQuery,
      replaceTrustSummary: false,
    })
  }

  async function scanDirectUrl(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!directSecUrl.trim() || urlBusy) return
    setUrlBusy(true)
    setAutoError('')
    setAutoMessage('')
    try {
      const params = new URLSearchParams({
        mode: 'url',
        url: directSecUrl.trim(),
        propertyTypes: propertyScope,
      })
      const response = await fetch(
        `/api/lab/real-estate-due-diligence/distress-sec?${params}`,
        { headers: { Accept: 'application/json' } },
      )
      const payload = (await response.json()) as
        DistressSecPayload | { error?: string }
      if (!response.ok || !('records' in payload)) {
        throw new Error(
          'error' in payload && payload.error
            ? payload.error
            : `SEC URL scan returned HTTP ${response.status}.`,
        )
      }
      setRecords((previous) => mergeDistressRecords(previous, payload.records))
      setScannedTrusts((previous) => {
        const byKey = new Map(previous.map((t) => [`${t.cik}:${t.adsh}`, t]))
        for (const trust of payload.scannedTrusts) {
          byKey.set(`${trust.cik}:${trust.adsh}`, trust)
        }
        return Array.from(byKey.values())
      })
      setTotalAssetsScanned((prev) => prev + payload.totalAssets)
      setAutoMessage(
        `Scanned SEC URL directly (${whole.format(payload.totalAssets)} loan assets): ${whole.format(payload.records.length)} qualifying records added.`,
      )
      setDirectSecUrl('')
    } catch (error) {
      setAutoError(
        error instanceof Error
          ? error.message
          : 'Could not scan that SEC EDGAR URL.',
      )
    } finally {
      setUrlBusy(false)
    }
  }

  async function scanLocalXml(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || localScanBusy) return
    setLocalScanError('')
    setLocalScanMessage('')
    setLocalScanBusy(true)
    try {
      if (file.size > maxTapeBytes)
        throw new Error('Choose an XML file of 20 MB or less.')
      const result = scanCmbsTape(await file.text(), null, localSecUrl, {
        propertyScope,
      })
      setRecords((previous) => mergeDistressRecords(previous, result.records))
      setCategory('all')
      setQuery('')
      setLocalScanMessage(
        `Scanned ${whole.format(result.assets)} loan assets across the U.S. ${whole.format(result.matchingProperties)} matching property entries found; ${whole.format(result.records.length)} qualifying dated evidence records added.`,
      )
      setFile(undefined)
      if (fileInput.current) fileInput.current.value = ''
    } catch (error) {
      setLocalScanError(
        error instanceof Error ? error.message : 'The tape could not be read.',
      )
    } finally {
      setLocalScanBusy(false)
    }
  }

  async function addManual(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (manualBusy) return
    setManualError('')
    setManualMessage('')
    setManualBusy(true)
    try {
      const city = (manual.city || activeResearchMarket.city).trim()
      const state = (manual.state || activeResearchMarket.state || 'CA')
        .trim()
        .toUpperCase()
      // Validate first before firing any geocoder lookup.
      const baseRecord = makeManualRecord(
        { ...manual, city, state },
        { city, state },
      )
      const geo = await geocodeUsAddress(baseRecord.address, city, state)
      const record: DistressRecord = geo
        ? {
            ...baseRecord,
            coordinate: geo.coordinate,
            geocodePrecision: geo.precision,
          }
        : baseRecord
      setRecords((previous) => mergeDistressRecords(previous, [record]))
      setManual({ ...blankManual, city, state })
      setManualMessage(
        geo
          ? 'Evidence recorded and pinned on the map. Review the source before relying on the stated status.'
          : 'Evidence recorded in the ledger. Review the source before relying on the stated status.',
      )
      setCategory('all')
      setQuery('')
      if (geo) {
        setSelectedRecordId(record.id)
        const [lng, lat] = geo.coordinate
        setFlyTarget({
          bounds: [lng - 0.06, lat - 0.04, lng + 0.06, lat + 0.04],
          nonce: Date.now(),
        })
      }
    } catch (error) {
      setManualError(
        error instanceof Error
          ? error.message
          : 'The record could not be added.',
      )
    } finally {
      setManualBusy(false)
    }
  }

  function updateManual<K extends keyof ManualRecord>(
    key: K,
    value: ManualRecord[K],
  ) {
    setManual((previous) => ({ ...previous, [key]: value }))
  }

  function exportRecords() {
    const slug = areaLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    const url = URL.createObjectURL(
      new Blob([distressCsv(shown)], { type: 'text/csv;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `distress-${slug || 'us'}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function showRecordOnMap(record: DistressRecord) {
    if (!record.coordinate) return
    setSelectedRecordId(record.id)
    const [lng, lat] = record.coordinate
    setFlyTarget({
      bounds: [lng - 0.08, lat - 0.05, lng + 0.08, lat + 0.05],
      nonce: Date.now(),
    })
  }

  function focusRecordInLedger(record: DistressRecord) {
    setSelectedRecordId(record.id)
    const el = document.querySelector(
      `[data-record-id="${CSS.escape(record.id)}"]`,
    )
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <section className="site-study distress-workbench">
      <nav className="distress-mode-nav" aria-label="Real estate lab modes">
        <a href="/lab/real-estate-due-diligence/">
          San José map & due diligence
        </a>
        <a href="/lab/real-estate-due-diligence/distress/" aria-current="page">
          All-U.S. distress radar
        </a>
      </nav>
      <div className="distress-workspace">
        <aside
          className="distress-rail"
          id="distress-sources"
          aria-label="U.S. location search and public-record sources"
        >
          <section className="distress-market">
            <h2>Explore any U.S. location</h2>
            <p>
              Pan and zoom across all U.S. land on the map, or search any state,
              county, city, ZIP code, or street address.
            </p>
            <a className="distress-mobile-jump" href="#distress-ledger">
              Jump to map & evidence ledger
            </a>
            <div className="distress-location-search">
              <label>
                Search U.S. location
                <input
                  type="search"
                  value={locationInput}
                  onChange={(event) => setLocationInput(event.target.value)}
                  placeholder="Austin, TX · Maricopa County · 77002 · Florida…"
                  autoComplete="off"
                />
              </label>
              {locationBusy && (
                <p className="distress-search-status" role="status">
                  Searching U.S. places…
                </p>
              )}
              {locationError && (
                <p className="distress-feedback distress-error" role="alert">
                  {locationError}
                </p>
              )}
              {locationResults.length > 0 && (
                <ul
                  className="distress-location-results"
                  role="listbox"
                  aria-label="Matching U.S. locations"
                >
                  {locationResults.map((place) => (
                    <li key={place.id}>
                      <button type="button" onClick={() => flyToPlace(place)}>
                        <strong>{place.label}</strong>
                        <span>{place.subtitle}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="distress-presets" aria-label="Quick U.S. views">
              {quickPresets.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  aria-pressed={
                    preset.id === 'us'
                      ? scopeMode === 'all' && !focusedPlace
                      : focusedPlace?.label === preset.label
                  }
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </section>

          <section className="distress-source">
            <div className="distress-source-heading">
              <span className="distress-step">1</span>
              <div>
                <h2>Automated SEC CMBS collection</h2>
                <span className="distress-source-type">
                  Live EDGAR EX-102 + Census geocoder
                </span>
              </div>
            </div>
            <p>
              Automatically discovers recent SEC EDGAR Form ABS-EE commercial
              mortgage filings, parses EX-102 loan tapes server-side, and pins
              qualifying properties on the U.S. map.
            </p>
            <div
              className="distress-scope-switch"
              role="group"
              aria-label="Property class scope"
            >
              <button
                type="button"
                disabled={autoBusy}
                aria-pressed={propertyScope === 'mf'}
                onClick={() => handlePropertyScopeChange('mf')}
              >
                Multifamily (MF)
              </button>
              <button
                type="button"
                disabled={autoBusy}
                aria-pressed={propertyScope === 'all'}
                onClick={() => handlePropertyScopeChange('all')}
              >
                All commercial
              </button>
            </div>
            <div className="distress-auto-actions">
              <button
                type="button"
                className="distress-primary"
                disabled={autoBusy}
                onClick={() =>
                  void fetchSecBatch({
                    batch: 0,
                    scope: propertyScope,
                    searchQuery: focusedPlace?.city ?? undefined,
                    replaceTrustSummary: false,
                  })
                }
              >
                {autoBusy
                  ? 'Collecting live SEC filings…'
                  : 'Refresh live SEC filings'}
              </button>
              {hasMoreBatches && (
                <button
                  type="button"
                  disabled={autoBusy}
                  onClick={() =>
                    void fetchSecBatch({
                      batch: nextBatch,
                      scope: propertyScope,
                      searchQuery: focusedPlace?.city ?? undefined,
                      replaceTrustSummary: false,
                    })
                  }
                >
                  Scan next batch (+6 trusts)
                </button>
              )}
            </div>
            {autoMessage && (
              <p role="status" className="distress-feedback">
                {autoMessage}
              </p>
            )}
            {autoError && (
              <p role="alert" className="distress-feedback distress-error">
                {autoError}
              </p>
            )}
            {scannedTrusts.length > 0 && (
              <details className="distress-trusts-list">
                <summary>
                  Scanned {scannedTrusts.length} of{' '}
                  {Math.max(totalAvailableTrusts, scannedTrusts.length)} recent
                  CMBS trusts ({whole.format(totalAssetsScanned)} loans)
                </summary>
                <ul>
                  {scannedTrusts.map((trust) => (
                    <li key={`${trust.cik}:${trust.adsh}`}>
                      <SourceLink href={trust.sourceUrl}>
                        {trust.name}
                      </SourceLink>
                      <span>
                        {trust.fileDate || 'Filed'} ·{' '}
                        {trust.status === 'ok'
                          ? `${trust.assets} loans, ${trust.distressedCount} leads`
                          : trust.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <form className="distress-form" onSubmit={scanDirectUrl}>
              <label>
                Or scan any SEC EDGAR filing URL directly
                <input
                  type="url"
                  required
                  disabled={urlBusy}
                  value={directSecUrl}
                  onChange={(event) => setDirectSecUrl(event.target.value)}
                  placeholder="https://www.sec.gov/Archives/edgar/data/…"
                />
              </label>
              <button type="submit" disabled={!directSecUrl.trim() || urlBusy}>
                {urlBusy ? 'Fetching & scanning URL…' : 'Fetch & scan SEC URL'}
              </button>
            </form>

            <details className="distress-local-fallback">
              <summary>Or upload a local EX-102 XML file</summary>
              <form className="distress-form" onSubmit={scanLocalXml}>
                <label>
                  SEC filing or EX-102 URL
                  <input
                    type="url"
                    required
                    disabled={localScanBusy}
                    value={localSecUrl}
                    onChange={(event) => setLocalSecUrl(event.target.value)}
                    placeholder="https://www.sec.gov/Archives/…"
                  />
                </label>
                <label>
                  CMBS asset-data XML
                  <input
                    type="file"
                    accept=".xml,application/xml,text/xml"
                    disabled={localScanBusy}
                    ref={fileInput}
                    onChange={(event) => {
                      setFile(event.target.files?.[0])
                      setLocalScanError('')
                      setLocalScanMessage('')
                    }}
                  />
                </label>
                <button
                  className="distress-primary"
                  disabled={!file || !localSecUrl.trim() || localScanBusy}
                >
                  {localScanBusy ? 'Scanning…' : 'Scan local SEC tape'}
                </button>
                <small>
                  Up to 20 MB. Parsed locally in this tab without uploading.
                </small>
              </form>
              {localScanMessage && (
                <p role="status" className="distress-feedback">
                  {localScanMessage}
                </p>
              )}
              {localScanError && (
                <p role="alert" className="distress-feedback distress-error">
                  {localScanError}
                </p>
              )}
            </details>

            <div className="distress-links">
              <SourceLink href={sources.sec}>Browse SEC EDGAR</SourceLink>
              <SourceLink href={sources.screener}>
                Explore cmbs.news screener
              </SourceLink>
            </div>
          </section>

          <section className="distress-source">
            <div className="distress-source-heading">
              <span className="distress-step">2</span>
              <div>
                <h2>Foreclosure notices</h2>
                <span className="distress-source-type">
                  Official county records
                </span>
              </div>
            </div>
            <p>
              {sources.countyNote} Look for a notice of trustee sale or
              foreclosure filing. A notice does not prove the sale took place.
            </p>
            <SourceLink href={sources.county}>{sources.countyLabel}</SourceLink>
          </section>

          <section className="distress-source">
            <div className="distress-source-heading">
              <span className="distress-step">3</span>
              <div>
                <h2>Bank-owned property</h2>
                <span className="distress-source-type">
                  Lender / deed lookup
                </span>
              </div>
            </div>
            <p>
              Look for lender sale notices or a recorded transfer to the lender.
              HUD has a separate, limited federal inventory. News is a discovery
              lead, not proof of current title.
            </p>
            <div className="distress-links">
              <SourceLink href={sources.hud}>HUD multifamily sales</SourceLink>
              <SourceLink href={sources.lenderSearch}>
                Find lender / local reports
              </SourceLink>
            </div>
          </section>

          <section className="distress-source">
            <h2>Record foreclosure or REO evidence</h2>
            <p>
              Transcribe a property record from any U.S. county or lender source
              above. Addresses are geocoded onto the map automatically when
              available.
            </p>
            <form className="distress-form" onSubmit={addManual}>
              <label>
                Record type
                <select
                  value={manual.kind}
                  onChange={(event) =>
                    updateManual(
                      'kind',
                      event.target.value as ManualRecord['kind'],
                    )
                  }
                >
                  <option value="foreclosure">Foreclosure notice</option>
                  <option value="reo">Bank-owned / REO evidence</option>
                </select>
              </label>
              <label>
                Property name (optional)
                <input
                  value={manual.name}
                  onChange={(event) => updateManual('name', event.target.value)}
                  maxLength={200}
                />
              </label>
              <label>
                Property street address
                <input
                  required
                  value={manual.address}
                  onChange={(event) =>
                    updateManual('address', event.target.value)
                  }
                  maxLength={200}
                />
              </label>
              <div className="distress-market-fields">
                <label>
                  City
                  <input
                    required
                    maxLength={100}
                    value={manual.city ?? ''}
                    onChange={(event) =>
                      updateManual('city', event.target.value)
                    }
                    placeholder="e.g. Houston"
                  />
                </label>
                <label htmlFor="distress-manual-state">
                  State
                  <select
                    id="distress-manual-state"
                    aria-label="Property state"
                    value={manual.state ?? 'CA'}
                    onChange={(event) =>
                      updateManual('state', event.target.value)
                    }
                  >
                    {usStates.map((state) => (
                      <option key={state}>{state}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Record reference
                <input
                  required
                  value={manual.recordRef}
                  onChange={(event) =>
                    updateManual('recordRef', event.target.value)
                  }
                  placeholder="Document ID or deed reference"
                  maxLength={200}
                />
              </label>
              <label>
                Record date
                <input
                  required
                  type="date"
                  value={manual.date}
                  onChange={(event) => updateManual('date', event.target.value)}
                />
              </label>
              <label>
                Public record URL
                <input
                  required
                  type="url"
                  value={manual.sourceUrl}
                  onChange={(event) =>
                    updateManual('sourceUrl', event.target.value)
                  }
                  placeholder="https://…"
                />
              </label>
              <div className="distress-form-pair">
                <label>
                  Units (optional)
                  <input
                    type="number"
                    min="5"
                    step="1"
                    value={manual.units}
                    onChange={(event) =>
                      updateManual('units', event.target.value)
                    }
                  />
                </label>
                <label>
                  Loan balance ($, optional)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={manual.balance}
                    onChange={(event) =>
                      updateManual('balance', event.target.value)
                    }
                  />
                </label>
              </div>
              <label>
                Lender / institution (optional)
                <input
                  value={manual.lender}
                  onChange={(event) =>
                    updateManual('lender', event.target.value)
                  }
                  maxLength={200}
                />
              </label>
              <button className="distress-primary" disabled={manualBusy}>
                {manualBusy ? 'Recording…' : 'Add evidence record'}
              </button>
            </form>
            {manualError && (
              <p role="alert" className="distress-feedback distress-error">
                {manualError}
              </p>
            )}
            {manualMessage && (
              <p role="status" className="distress-feedback">
                {manualMessage}{' '}
                <a className="distress-mobile-jump" href="#distress-ledger">
                  View evidence ledger
                </a>
              </p>
            )}
          </section>
        </aside>

        <div className="distress-ledger" id="distress-ledger" tabIndex={-1}>
          <DistressUsMap
            records={scopeFilteredRecords}
            selectedId={selectedRecordId}
            onSelectRecord={(record) => setSelectedRecordId(record?.id ?? null)}
            onFocusInLedger={focusRecordInLedger}
            flyTarget={flyTarget}
            onViewportChange={handleViewportChange}
            areaLabel={areaLabel}
            scopeMode={scopeMode}
            onScopeModeChange={setScopeMode}
            onScanArea={handleScanCurrentArea}
            scanBusy={autoBusy}
            visibleCount={viewportRecords.length}
            totalCount={scopeFilteredRecords.length}
          />

          <div className="distress-ledger-body">
            <header className="distress-ledger-header">
              <div>
                <p className="distress-kicker">
                  {propertyScope === 'mf'
                    ? 'Multifamily public-record research'
                    : 'All-commercial CMBS & public-record research'}
                </p>
                <h2>{areaLabel}</h2>
                <p>
                  Pan or search anywhere in the United States to inspect live
                  SEC CMBS distress signals and sourced foreclosure or REO
                  records.
                </p>
              </div>
              <div className="distress-ledger-total">
                <strong>{whole.format(activeRecords.length)}</strong>
                <span>
                  {scopeMode === 'viewport'
                    ? 'in map view'
                    : 'loaded nationwide'}
                </span>
              </div>
            </header>
            <a className="distress-mobile-jump" href="#distress-sources">
              Back to location search & sources
            </a>
            <div
              className="distress-counts"
              role="group"
              aria-label="Filter by distress category"
            >
              {distressKinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  data-kind={kind}
                  aria-pressed={category === kind}
                  onClick={() => setCategory(category === kind ? 'all' : kind)}
                >
                  <span>{distressLabels[kind]}</span>
                  <strong>{whole.format(counts[kind] ?? 0)}</strong>
                </button>
              ))}
            </div>
            <div className="distress-disclaimer">
              <strong>Coverage, not a market census.</strong> Automated SEC
              collection scans recent public Form ABS-EE EX-102 filings in
              batches and geocodes addresses via the U.S. Census Geocoder.
              County foreclosure and lender REO records remain source-verified
              manual entries. Records are dated observations, not verified
              current title or buy recommendations.
            </div>
            <div className="distress-toolbar">
              <label>
                Search evidence
                <input
                  type="search"
                  placeholder="Property, city, state, trust, or lender…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                type="button"
                aria-pressed={category === 'all'}
                onClick={() => setCategory('all')}
              >
                All categories
              </button>
              <button
                type="button"
                disabled={!shown.length}
                onClick={exportRecords}
              >
                Export shown CSV
              </button>
            </div>
            <p className="distress-results-count" role="status">
              {shown.length} of {activeRecords.length} records shown
              {scopeMode === 'viewport' &&
              scopeFilteredRecords.length > activeRecords.length
                ? ` (${scopeFilteredRecords.length} loaded across the U.S.)`
                : ''}
              . Multiple filings or notes can refer to the same property; do not
              sum the balances.
            </p>
            {shown.length ? (
              <div className="distress-leads">
                {shown.map((record) => (
                  <DistressLead
                    key={record.id}
                    record={record}
                    selected={record.id === selectedRecordId}
                    onShowOnMap={() => showRecordOnMap(record)}
                    onRemove={() => {
                      setRecords((previous) =>
                        previous.filter((item) => item.id !== record.id),
                      )
                      if (selectedRecordId === record.id) {
                        setSelectedRecordId(null)
                      }
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="distress-empty">
                <h3>
                  {autoBusy
                    ? 'Collecting live SEC CMBS filings…'
                    : scopeFilteredRecords.length && scopeMode === 'viewport'
                      ? 'No loaded records inside this map area.'
                      : activeRecords.length
                        ? 'No records match these filters.'
                        : 'No distress records loaded yet.'}
                </h3>
                <p>
                  {autoBusy
                    ? 'Querying recent Form ABS-EE EX-102 filings and geocoding qualifying properties across the United States.'
                    : scopeFilteredRecords.length && scopeMode === 'viewport'
                      ? 'Zoom out, switch to All U.S., click "Scan SEC for this area", or load another batch of recent SEC CMBS trusts.'
                      : activeRecords.length
                        ? 'Clear the category or search text to see all evidence in this scope.'
                        : 'Click Refresh live SEC filings, paste an SEC EDGAR URL, or record a county foreclosure or REO notice.'}
                </p>
              </div>
            )}
            <details className="distress-method">
              <summary>How automated collection & classification work</summary>
              <ul>
                <li>
                  Automated SEC collection queries EDGAR EFTS for recent Form
                  ABS-EE commercial mortgage filings, fetches each trust’s
                  EX-102 asset-data XML on the Cloudflare Worker (cached up to
                  24 hours), screens qualifying loans, and batch-geocodes
                  addresses with the U.S. Census Geocoder.
                </li>
                <li>
                  Foreclosure notice and bank-owned classifications require
                  user-recorded source evidence. The lab does not infer them
                  from loan delinquency or news.
                </li>
                <li>
                  Delinquent: SEC payment status codes 1, 2, 3 or 5 (30+ days or
                  a non-performing matured balloon).
                </li>
                <li>
                  Watch list: reported special-servicer transfer without a later
                  reported return, or physical occupancy strictly below 80%.
                  Zero-balance notes are excluded.
                </li>
                <li>
                  Save a CSV before leaving this tab. User-recorded manual
                  entries are kept in this browser session only.
                </li>
              </ul>
              <SourceLink href="https://www.sec.gov/files/info/edgar/specifications/absxml.htm">
                SEC XML specification
              </SourceLink>
            </details>
          </div>
        </div>
      </div>
    </section>
  )
}
