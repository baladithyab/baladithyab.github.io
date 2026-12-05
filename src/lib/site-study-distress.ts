export type Market = { city: string; state: string }

export type Bounds = [west: number, south: number, east: number, north: number]
export type LngLat = [lng: number, lat: number]

export type StateMeta = {
  code: string
  name: string
  center: LngLat
  bounds: Bounds
}

// Bounding boxes and centers for all 50 U.S. states + DC (WGS84 lon/lat).
export const usStateMeta: readonly StateMeta[] = [
  {
    code: 'AL',
    name: 'Alabama',
    center: [-86.902, 32.807],
    bounds: [-88.473, 30.144, -84.888, 35.008],
  },
  {
    code: 'AK',
    name: 'Alaska',
    center: [-152.404, 64.201],
    bounds: [-179.148, 51.214, -129.974, 71.39],
  },
  {
    code: 'AZ',
    name: 'Arizona',
    center: [-111.66, 34.274],
    bounds: [-114.818, 31.332, -109.045, 37.004],
  },
  {
    code: 'AR',
    name: 'Arkansas',
    center: [-92.442, 34.894],
    bounds: [-94.618, 33.004, -89.644, 36.499],
  },
  {
    code: 'CA',
    name: 'California',
    center: [-119.418, 36.778],
    bounds: [-124.482, 32.529, -114.131, 42.009],
  },
  {
    code: 'CO',
    name: 'Colorado',
    center: [-105.547, 38.997],
    bounds: [-109.06, 36.992, -102.041, 41.003],
  },
  {
    code: 'CT',
    name: 'Connecticut',
    center: [-72.727, 41.622],
    bounds: [-73.728, 40.98, -71.787, 42.051],
  },
  {
    code: 'DE',
    name: 'Delaware',
    center: [-75.505, 38.989],
    bounds: [-75.789, 38.451, -75.049, 39.839],
  },
  {
    code: 'DC',
    name: 'District of Columbia',
    center: [-77.036, 38.907],
    bounds: [-77.12, 38.791, -76.909, 38.996],
  },
  {
    code: 'FL',
    name: 'Florida',
    center: [-81.516, 27.665],
    bounds: [-87.635, 24.396, -79.974, 31.001],
  },
  {
    code: 'GA',
    name: 'Georgia',
    center: [-83.443, 32.641],
    bounds: [-85.605, 30.356, -80.751, 35.001],
  },
  {
    code: 'HI',
    name: 'Hawaii',
    center: [-156.332, 20.798],
    bounds: [-160.247, 18.911, -154.807, 22.236],
  },
  {
    code: 'ID',
    name: 'Idaho',
    center: [-114.613, 44.351],
    bounds: [-117.243, 41.988, -111.044, 49.001],
  },
  {
    code: 'IL',
    name: 'Illinois',
    center: [-89.197, 40.042],
    bounds: [-91.513, 36.97, -87.02, 42.508],
  },
  {
    code: 'IN',
    name: 'Indiana',
    center: [-86.282, 39.894],
    bounds: [-88.098, 37.772, -84.785, 41.761],
  },
  {
    code: 'IA',
    name: 'Iowa',
    center: [-93.496, 42.075],
    bounds: [-96.639, 40.375, -90.14, 43.501],
  },
  {
    code: 'KS',
    name: 'Kansas',
    center: [-98.38, 38.494],
    bounds: [-102.052, 36.993, -94.588, 40.003],
  },
  {
    code: 'KY',
    name: 'Kentucky',
    center: [-85.302, 37.535],
    bounds: [-89.572, 36.497, -81.965, 39.147],
  },
  {
    code: 'LA',
    name: 'Louisiana',
    center: [-91.997, 31.069],
    bounds: [-94.043, 28.928, -88.817, 33.02],
  },
  {
    code: 'ME',
    name: 'Maine',
    center: [-69.243, 45.369],
    bounds: [-71.084, 42.977, -66.95, 47.46],
  },
  {
    code: 'MD',
    name: 'Maryland',
    center: [-76.79, 39.055],
    bounds: [-79.488, 37.912, -75.049, 39.723],
  },
  {
    code: 'MA',
    name: 'Massachusetts',
    center: [-71.808, 42.259],
    bounds: [-73.508, 41.238, -69.928, 42.887],
  },
  {
    code: 'MI',
    name: 'Michigan',
    center: [-85.411, 44.347],
    bounds: [-90.418, 41.696, -82.123, 48.306],
  },
  {
    code: 'MN',
    name: 'Minnesota',
    center: [-94.305, 46.281],
    bounds: [-97.239, 43.499, -89.489, 49.384],
  },
  {
    code: 'MS',
    name: 'Mississippi',
    center: [-89.668, 32.736],
    bounds: [-91.655, 30.174, -88.098, 34.996],
  },
  {
    code: 'MO',
    name: 'Missouri',
    center: [-92.458, 38.357],
    bounds: [-95.775, 35.996, -89.099, 40.614],
  },
  {
    code: 'MT',
    name: 'Montana',
    center: [-109.633, 47.053],
    bounds: [-116.05, 44.358, -104.039, 49.001],
  },
  {
    code: 'NE',
    name: 'Nebraska',
    center: [-99.795, 41.538],
    bounds: [-104.054, 40.0, -95.308, 43.002],
  },
  {
    code: 'NV',
    name: 'Nevada',
    center: [-116.631, 39.329],
    bounds: [-120.006, 35.002, -114.04, 42.002],
  },
  {
    code: 'NH',
    name: 'New Hampshire',
    center: [-71.581, 43.68],
    bounds: [-72.557, 42.697, -70.611, 45.305],
  },
  {
    code: 'NJ',
    name: 'New Jersey',
    center: [-74.673, 40.191],
    bounds: [-75.56, 38.928, -73.894, 41.357],
  },
  {
    code: 'NM',
    name: 'New Mexico',
    center: [-106.113, 34.407],
    bounds: [-109.05, 31.332, -103.002, 37.0],
  },
  {
    code: 'NY',
    name: 'New York',
    center: [-75.526, 42.954],
    bounds: [-79.763, 40.477, -71.856, 45.016],
  },
  {
    code: 'NC',
    name: 'North Carolina',
    center: [-79.388, 35.556],
    bounds: [-84.322, 33.842, -75.46, 36.588],
  },
  {
    code: 'ND',
    name: 'North Dakota',
    center: [-100.466, 47.45],
    bounds: [-104.049, 45.935, -96.555, 49.001],
  },
  {
    code: 'OH',
    name: 'Ohio',
    center: [-82.794, 40.286],
    bounds: [-84.82, 38.403, -80.519, 42.327],
  },
  {
    code: 'OK',
    name: 'Oklahoma',
    center: [-97.494, 35.589],
    bounds: [-103.003, 33.616, -94.431, 37.002],
  },
  {
    code: 'OR',
    name: 'Oregon',
    center: [-120.558, 43.934],
    bounds: [-124.566, 41.992, -116.464, 46.292],
  },
  {
    code: 'PA',
    name: 'Pennsylvania',
    center: [-77.799, 40.878],
    bounds: [-80.52, 39.72, -74.689, 42.269],
  },
  {
    code: 'RI',
    name: 'Rhode Island',
    center: [-71.556, 41.676],
    bounds: [-71.863, 41.146, -71.121, 42.019],
  },
  {
    code: 'SC',
    name: 'South Carolina',
    center: [-80.896, 33.917],
    bounds: [-83.354, 32.035, -78.541, 35.216],
  },
  {
    code: 'SD',
    name: 'South Dakota',
    center: [-100.226, 44.444],
    bounds: [-104.058, 42.479, -96.436, 45.945],
  },
  {
    code: 'TN',
    name: 'Tennessee',
    center: [-86.35, 35.858],
    bounds: [-90.31, 34.983, -81.647, 36.678],
  },
  {
    code: 'TX',
    name: 'Texas',
    center: [-99.331, 31.476],
    bounds: [-106.646, 25.837, -93.508, 36.501],
  },
  {
    code: 'UT',
    name: 'Utah',
    center: [-111.67, 39.306],
    bounds: [-114.053, 36.998, -109.041, 42.002],
  },
  {
    code: 'VT',
    name: 'Vermont',
    center: [-72.666, 44.069],
    bounds: [-73.438, 42.727, -71.465, 45.017],
  },
  {
    code: 'VA',
    name: 'Virginia',
    center: [-78.854, 37.522],
    bounds: [-83.675, 36.541, -75.242, 39.466],
  },
  {
    code: 'WA',
    name: 'Washington',
    center: [-120.447, 47.383],
    bounds: [-124.763, 45.544, -116.916, 49.002],
  },
  {
    code: 'WV',
    name: 'West Virginia',
    center: [-80.623, 38.641],
    bounds: [-82.645, 37.202, -77.719, 40.639],
  },
  {
    code: 'WI',
    name: 'Wisconsin',
    center: [-89.994, 44.624],
    bounds: [-92.889, 42.492, -86.25, 47.081],
  },
  {
    code: 'WY',
    name: 'Wyoming',
    center: [-107.551, 42.996],
    bounds: [-111.057, 40.995, -104.052, 45.006],
  },
]

export const contiguousUsBounds: Bounds = [-125.5, 24.2, -66.5, 49.6]
export const allUsBounds: Bounds = [-179.2, 18.8, -66.5, 71.5]

export const usStates = usStateMeta.map((s) => s.code)

const stateByCode = new Map(usStateMeta.map((s) => [s.code, s]))
const stateByName = new Map(usStateMeta.map((s) => [s.name.toLowerCase(), s]))

export function findUsState(input: string): StateMeta | undefined {
  const cleaned = input.trim()
  if (!cleaned) return undefined
  return (
    stateByCode.get(cleaned.toUpperCase()) ??
    stateByName.get(cleaned.toLowerCase())
  )
}

export function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]
}

export function boundsContainPoint(bounds: Bounds, point: LngLat): boolean {
  const [west, south, east, north] = bounds
  const [lng, lat] = point
  return lng >= west && lng <= east && lat >= south && lat <= north
}

export function statesInBounds(bounds: Bounds): StateMeta[] {
  return usStateMeta.filter((s) => boundsOverlap(s.bounds, bounds))
}

export const distressKinds = [
  'foreclosure',
  'reo',
  'delinquent',
  'watch',
] as const
export type DistressKind = (typeof distressKinds)[number]
export const distressLabels: Record<DistressKind, string> = {
  foreclosure: 'Foreclosure notice',
  reo: 'Bank-owned / REO',
  delinquent: 'Delinquent loan',
  watch: 'Watch list',
}

export type PropertyScope = 'mf' | 'all'

export const propertyTypeLabels: Record<string, string> = {
  MF: 'Multifamily',
  OF: 'Office',
  RT: 'Retail',
  IN: 'Industrial',
  LO: 'Lodging',
  MU: 'Mixed-use',
  MH: 'Mobile home park',
  SS: 'Self storage',
  WH: 'Warehouse',
  HC: 'Healthcare',
  CH: 'Co-op housing',
  OT: 'Other commercial',
}

export type GeocodePrecision = 'address' | 'zip' | 'city' | null

export type DistressRecord = Market & {
  id: string
  name: string
  address: string
  zip?: string
  county?: string
  propertyType?: string
  trustName?: string
  maturityDate?: string
  coordinate?: LngLat | null
  geocodePrecision?: GeocodePrecision
  kind: DistressKind
  source: 'sec' | 'county' | 'lender'
  sourceUrl: string
  recordRef: string
  date: string
  units: number | null
  balance: number | null
  occupancy: number | null
  occupancyDate?: string
  lender: string
  originator?: string
  servicer?: string
  collateralCount?: number
  signals: string[]
}

const fold = (value: string) =>
  value
    .trim()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()

export function validMarket(market: Market) {
  return (
    !!market.city.trim() &&
    market.city.length <= 100 &&
    usStates.includes(market.state)
  )
}

export function matchesMarket(record: Market, market: Market) {
  return (
    fold(record.city) === fold(market.city) &&
    record.state.toUpperCase() === market.state.toUpperCase()
  )
}

export function matchesViewport(
  record: DistressRecord,
  bounds: Bounds,
): boolean {
  if (record.coordinate) return boundsContainPoint(bounds, record.coordinate)
  const meta = stateByCode.get(record.state.toUpperCase())
  return meta ? boundsOverlap(meta.bounds, bounds) : false
}

export function recordDate(value: string): string {
  const us = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value)
  const iso = us ? `${us[3]}-${us[1]}-${us[2]}` : value
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const parsed = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === iso
    ? iso
    : ''
}

function nonnegative(value: string): number | null {
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

export function occupancyPercent(value: string): number | null {
  const fraction = nonnegative(value)
  return fraction !== null && fraction <= 1 ? fraction * 100 : null
}

export function classifyLoan(input: {
  paymentCode: string
  transferDate: string
  returnDate: string
  occupancy: number | null
  balance: number | null
  asOf: string
}): { kind: 'delinquent' | 'watch'; signals: string[] } | null {
  if (input.balance === 0) return null // A zero-balance note is not an outstanding distress lead.
  const signals: string[] = []
  const payments: Record<string, string> = {
    '1': '30–59 days delinquent',
    '2': '60–89 days delinquent',
    '3': '90+ days delinquent',
    '5': 'Non-performing matured balloon',
  }
  const delinquency = payments[input.paymentCode]
  if (delinquency) signals.push(delinquency)
  const transfer = recordDate(input.transferDate)
  const returned = recordDate(input.returnDate)
  if (
    transfer &&
    transfer <= input.asOf &&
    (!input.returnDate || (returned && returned < transfer))
  )
    signals.push('Special-servicer transfer without a later reported return')
  if (input.occupancy !== null && input.occupancy >= 0 && input.occupancy < 80)
    signals.push('Reported physical occupancy below 80%')
  return signals.length
    ? { kind: delinquency ? 'delinquent' : 'watch', signals }
    : null
}

export function publicRecordUrl(value: string, secOnly = false): string {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password) return ''
    if (
      secOnly &&
      (!['www.sec.gov', 'sec.gov'].includes(url.hostname) ||
        url.port ||
        !/^\/Archives\/edgar\/data\/\d+\/\d+\//i.test(url.pathname))
    )
      return ''
    return url.href
  } catch {
    return ''
  }
}

export type ManualRecord = {
  kind: 'foreclosure' | 'reo'
  name: string
  address: string
  city?: string
  state?: string
  sourceUrl: string
  recordRef: string
  date: string
  units: string
  balance: string
  lender: string
}

export function makeManualRecord(
  input: ManualRecord,
  market: Market,
  coordinate?: LngLat | null,
  geocodePrecision?: GeocodePrecision,
): DistressRecord {
  const effectiveMarket: Market = {
    city: (input.city ?? market.city).trim(),
    state: (input.state ?? market.state).trim().toUpperCase(),
  }
  const sourceUrl = publicRecordUrl(input.sourceUrl)
  const date = recordDate(input.date)
  const units = nonnegative(input.units)
  const balance = nonnegative(input.balance)
  if (
    !validMarket(effectiveMarket) ||
    !input.address.trim() ||
    !input.recordRef.trim() ||
    !date ||
    !sourceUrl
  )
    throw new Error(
      'Enter a city, state, property address, record reference, valid date and HTTPS source URL.',
    )
  if (
    input.units &&
    (units === null || !Number.isSafeInteger(units) || units < 5)
  )
    throw new Error(
      'Multifamily unit count must be a whole number of at least five, or left blank.',
    )
  if (input.balance && balance === null)
    throw new Error('Enter a nonnegative loan balance or leave it blank.')
  if (input.kind !== 'foreclosure' && input.kind !== 'reo')
    throw new Error('Select a record type.')
  return {
    ...effectiveMarket,
    id: JSON.stringify([
      input.kind,
      sourceUrl,
      input.recordRef.trim(),
      fold(input.address),
      date,
    ]),
    propertyType: 'MF',
    coordinate: coordinate ?? null,
    geocodePrecision: geocodePrecision ?? null,
    kind: input.kind,
    source: input.kind === 'foreclosure' ? 'county' : 'lender',
    name: input.name.trim() || input.address.trim(),
    address: input.address.trim(),
    date,
    sourceUrl,
    recordRef: input.recordRef.trim(),
    units,
    balance,
    occupancy: null,
    lender: input.lender.trim(),
    signals: [
      input.kind === 'foreclosure'
        ? 'User-recorded notice; sale and current status unconfirmed'
        : 'User-recorded ownership evidence; current title unconfirmed',
    ],
  }
}

export const maxTapeBytes = 20 * 1024 * 1024

const CMBS_NAMESPACE = 'http://www.sec.gov/edgar/document/absee/cmbs/assetdata'

function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(
    /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g,
    (match, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&'
        case 'lt':
          return '<'
        case 'gt':
          return '>'
        case 'quot':
          return '"'
        case 'apos':
          return "'"
        default: {
          const code = entity.startsWith('#x')
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10)
          return Number.isFinite(code) && code > 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : match
        }
      }
    },
  )
}

function extractXmlBlocks(xml: string, localName: string): string[] {
  const blocks: string[] = []
  const openRe = new RegExp(
    `<(?:[A-Za-z_][\\w.-]*:)?${localName}(?:\\s[^>]*)?>`,
    'g',
  )
  const closeRe = new RegExp(`</(?:[A-Za-z_][\\w.-]*:)?${localName}\\s*>`, 'g')
  let match: RegExpExecArray | null
  while ((match = openRe.exec(xml))) {
    if (match[0].endsWith('/>')) continue
    closeRe.lastIndex = openRe.lastIndex
    const end = closeRe.exec(xml)
    if (!end) break
    blocks.push(xml.slice(openRe.lastIndex, end.index))
    openRe.lastIndex = closeRe.lastIndex
  }
  return blocks
}

function xmlField(block: string, localName: string): string {
  const re = new RegExp(
    `<(?:[A-Za-z_][\\w.-]*:)?${localName}(?:\\s[^>]*)?>([^<]*)</(?:[A-Za-z_][\\w.-]*:)?${localName}\\s*>`,
  )
  const match = re.exec(block)
  return match ? decodeXmlEntities(match[1]).trim() : ''
}

function hasValidCmbsRoot(xml: string): boolean {
  const rootMatch = /<(?:([A-Za-z_][\w.-]*):)?assetData\b([^>]*)>/.exec(xml)
  if (!rootMatch) return false
  const prefix = rootMatch[1]
  const attrs = rootMatch[2]
  if (prefix) {
    const nsAttr = new RegExp(
      `\\bxmlns:${prefix}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    ).exec(attrs)
    return (nsAttr?.[1] ?? nsAttr?.[2]) === CMBS_NAMESPACE
  }
  const nsAttr = /\bxmlns\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attrs)
  return (nsAttr?.[1] ?? nsAttr?.[2]) === CMBS_NAMESPACE
}

export type ScanTapeOptions = {
  propertyScope?: PropertyScope
  trustName?: string
}

/**
 * Pure-TypeScript SEC CMBS EX-102 asset-data XML scanner that runs identically
 * in Cloudflare Workers, Node/Vitest, and the browser without DOMParser.
 * Pass `market = null` to screen qualifying collateral across all U.S. states.
 */
export function scanCmbsTape(
  xml: string,
  market: Market | null,
  source: string,
  options: ScanTapeOptions = {},
): { records: DistressRecord[]; assets: number; matchingProperties: number } {
  const sourceUrl = publicRecordUrl(source, true)
  if (!sourceUrl)
    throw new Error(
      'Enter the SEC EDGAR filing or EX-102 exhibit URL for this tape.',
    )
  if (market && !validMarket(market))
    throw new Error('Enter a valid U.S. city and state first.')
  if (xml.length > maxTapeBytes)
    throw new Error('Use a CMBS XML file of 20 MB or less.')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error(
      'XML with a document type or entity declaration is not supported.',
    )
  if (!hasValidCmbsRoot(xml))
    throw new Error(
      'Choose a valid SEC CMBS EX-102 asset-data XML file, not an HTML filing or another ABS asset class.',
    )
  const assets = extractXmlBlocks(xml, 'assets')
  if (!assets.length) throw new Error('This CMBS tape contains no loan assets.')

  const propertyScope = options.propertyScope ?? 'mf'
  const trustName = options.trustName?.trim() || undefined
  const records: DistressRecord[] = []
  let matchingProperties = 0

  for (const asset of assets) {
    // Strip property blocks before reading loan-level fields to guarantee
    // nested property tags never shadow loan-level tags.
    const properties = extractXmlBlocks(asset, 'property')
    const loanOnly = asset.replace(
      /<(?:[A-Za-z_][\w.-]*:)?property(?:\s[^>]*)?>[\s\S]*?<\/(?:[A-Za-z_][\w.-]*:)?property\s*>/g,
      '',
    )
    const assetNumber = xmlField(loanOnly, 'assetNumber')
    const date = recordDate(xmlField(loanOnly, 'reportingPeriodEndDate'))
    const balance = nonnegative(
      xmlField(loanOnly, 'reportPeriodEndActualBalanceAmount'),
    )
    const paymentCode = xmlField(loanOnly, 'paymentStatusLoanCode')
    const transferDate = xmlField(
      loanOnly,
      'mostRecentSpecialServicerTransferDate',
    )
    const returnDate = xmlField(loanOnly, 'mostRecentMasterServicerReturnDate')
    const originator = xmlField(loanOnly, 'originatorName')
    const servicer = xmlField(loanOnly, 'primaryServicerName')
    const maturityDate = recordDate(xmlField(loanOnly, 'maturityDate'))

    for (const property of properties) {
      const propertyType = xmlField(property, 'propertyTypeCode').toUpperCase()
      if (propertyScope === 'mf' && propertyType !== 'MF') continue
      const city = xmlField(property, 'propertyCity')
      const state = xmlField(property, 'propertyState').toUpperCase()
      if (!city || !usStates.includes(state)) continue
      if (market && !matchesMarket({ city, state }, market)) continue
      matchingProperties++
      const occupancy = occupancyPercent(
        xmlField(property, 'mostRecentPhysicalOccupancyPercentage'),
      )
      const classification = classifyLoan({
        paymentCode,
        transferDate,
        returnDate,
        occupancy,
        balance,
        asOf: date,
      })
      const address = xmlField(property, 'propertyAddress')
      if (!classification || !assetNumber || !date || !address) continue
      const units = nonnegative(xmlField(property, 'unitsBedsRoomsNumber'))
      if (
        propertyType === 'MF' &&
        units !== null &&
        Number.isInteger(units) &&
        units > 0 &&
        units < 5
      )
        continue
      const zipRaw = xmlField(property, 'propertyZip')
      const zip = /^\d{5}/.exec(zipRaw)?.[0] || undefined
      const county = xmlField(property, 'propertyCounty') || undefined
      records.push({
        id: JSON.stringify([sourceUrl, assetNumber, fold(address), date]),
        city,
        state,
        zip,
        county,
        propertyType: propertyType || undefined,
        trustName,
        maturityDate: maturityDate || undefined,
        name: xmlField(property, 'propertyName') || address,
        address,
        ...classification,
        source: 'sec',
        sourceUrl,
        recordRef: `Loan ${assetNumber}`,
        date,
        balance,
        occupancy,
        units:
          units !== null && Number.isSafeInteger(units) && units >= 5
            ? units
            : null,
        lender: '',
        originator,
        servicer,
        occupancyDate: recordDate(
          xmlField(property, 'mostRecentFinancialsEndDate'),
        ),
        collateralCount: properties.length,
      })
    }
  }
  return {
    records: mergeDistressRecords([], records),
    assets: assets.length,
    matchingProperties,
  }
}

export function mergeDistressRecords(
  existing: DistressRecord[],
  incoming: DistressRecord[],
) {
  const records = new Map(existing.map((record) => [record.id, record]))
  for (const record of incoming) {
    const prev = records.get(record.id)
    records.set(
      record.id,
      prev && !record.coordinate && prev.coordinate
        ? {
            ...record,
            coordinate: prev.coordinate,
            geocodePrecision: prev.geocodePrecision,
          }
        : record,
    )
  }
  return Array.from(records.values()).sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.address.localeCompare(b.address),
  )
}

export function marketSources(market: Market) {
  const location = market.city.trim()
    ? `${market.city.trim()}, ${market.state}`
    : market.state || 'United States'
  const houston = matchesMarket(market, { city: 'Houston', state: 'TX' })
  const sanJose = matchesMarket(market, { city: 'San José', state: 'CA' })
  return {
    sec: 'https://www.sec.gov/edgar/search/',
    screener: 'https://cmbs.news/screener/',
    county: houston
      ? 'https://www.cclerk.hctx.net/Applications/WebSearch/FRCL_R.aspx'
      : sanJose
        ? 'https://clerkrecorder.sccgov.org/home'
        : `https://www.google.com/search?q=${encodeURIComponent(`${location} county official recorder foreclosure notice trustee sale`)}`,
    countyLabel: houston
      ? 'Harris County foreclosure notices'
      : sanJose
        ? 'Santa Clara County Clerk-Recorder'
        : `Find official county recorder (${location})`,
    countyNote: houston
      ? 'Harris County only; verify the parcel county for greater Houston.'
      : sanJose
        ? 'Ask the recorder for recorded notices; online document availability varies.'
        : 'Discovery search, not an official record. Confirm the property’s county and use its recorder or court site.',
    hud: 'https://www.hud.gov/helping-americans/mf-properties-list',
    lenderSearch: `https://www.google.com/search?q=${encodeURIComponent(`${location} multifamily bank owned REO lender foreclosure deed`)}`,
  }
}

export function distressCsv(records: DistressRecord[]) {
  // Protect untrusted text when opened in spreadsheet software.
  const cell = (value: string | number | null | undefined) => {
    const raw = String(value ?? '')
    const safe =
      typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(raw)
        ? `'${raw}`
        : raw
    return `"${safe.replaceAll('"', '""')}"`
  }
  return [
    [
      'category',
      'property_type',
      'property',
      'address',
      'city',
      'state',
      'zip',
      'county',
      'latitude',
      'longitude',
      'date',
      'maturity_date',
      'units',
      'reported_loan_balance',
      'occupancy_percent',
      'occupancy_financials_end',
      'lender',
      'originator',
      'primary_servicer',
      'trust_name',
      'loan_collateral_count',
      'source_type',
      'record_reference',
      'source_url',
      'signals',
    ],
    ...records.map((r) => [
      distressLabels[r.kind],
      r.propertyType
        ? (propertyTypeLabels[r.propertyType] ?? r.propertyType)
        : '',
      r.name,
      r.address,
      r.city,
      r.state,
      r.zip,
      r.county,
      r.coordinate ? r.coordinate[1] : '',
      r.coordinate ? r.coordinate[0] : '',
      r.date,
      r.maturityDate,
      r.units,
      r.balance,
      r.occupancy,
      r.occupancyDate,
      r.lender,
      r.originator,
      r.servicer,
      r.trustName,
      r.collateralCount,
      r.source,
      r.recordRef,
      r.sourceUrl,
      r.signals.join('; '),
    ]),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n')
}
