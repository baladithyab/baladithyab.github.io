export type Market = { city: string; state: string }

export const usStates =
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' ',
  )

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

export type DistressRecord = Market & {
  id: string
  name: string
  address: string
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
): DistressRecord {
  const sourceUrl = publicRecordUrl(input.sourceUrl)
  const date = recordDate(input.date)
  const units = nonnegative(input.units)
  const balance = nonnegative(input.balance)
  if (
    !validMarket(market) ||
    !input.address.trim() ||
    !input.recordRef.trim() ||
    !date ||
    !sourceUrl
  )
    throw new Error(
      'Enter a market, property address, record reference, valid date and HTTPS source URL.',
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
    ...market,
    city: market.city.trim(),
    id: JSON.stringify([
      input.kind,
      sourceUrl,
      input.recordRef.trim(),
      fold(input.address),
      date,
    ]),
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

const children = (element: Element, name: string) =>
  Array.from(element.children).filter((child) => child.localName === name)
const field = (element: Element, name: string) =>
  children(element, name)[0]?.textContent?.trim() ?? ''

export const maxTapeBytes = 20 * 1024 * 1024

export function scanCmbsTape(
  xml: string,
  market: Market,
  source: string,
): { records: DistressRecord[]; assets: number; matchingProperties: number } {
  const sourceUrl = publicRecordUrl(source, true)
  if (!sourceUrl)
    throw new Error(
      'Enter the SEC EDGAR filing or EX-102 exhibit URL for this tape.',
    )
  if (!validMarket(market))
    throw new Error('Enter a valid U.S. city and state first.')
  if (xml.length > maxTapeBytes)
    throw new Error('Use a CMBS XML file of 20 MB or less.')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error(
      'XML with a document type or entity declaration is not supported.',
    )
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (
    doc.getElementsByTagName('parsererror').length ||
    root.localName !== 'assetData' ||
    root.namespaceURI !==
      'http://www.sec.gov/edgar/document/absee/cmbs/assetdata'
  )
    throw new Error(
      'Choose a valid SEC CMBS EX-102 asset-data XML file, not an HTML filing or another ABS asset class.',
    )
  const assets = children(root, 'assets')
  if (!assets.length) throw new Error('This CMBS tape contains no loan assets.')
  const records: DistressRecord[] = []
  let matchingProperties = 0
  for (const asset of assets) {
    const assetNumber = field(asset, 'assetNumber')
    const date = recordDate(field(asset, 'reportingPeriodEndDate'))
    const balance = nonnegative(
      field(asset, 'reportPeriodEndActualBalanceAmount'),
    )
    const properties = children(asset, 'property')
    for (const property of properties) {
      const city = field(property, 'propertyCity')
      const state = field(property, 'propertyState').toUpperCase()
      if (
        field(property, 'propertyTypeCode') !== 'MF' ||
        !matchesMarket({ city, state }, market)
      )
        continue
      matchingProperties++
      const occupancy = occupancyPercent(
        field(property, 'mostRecentPhysicalOccupancyPercentage'),
      )
      const classification = classifyLoan({
        paymentCode: field(asset, 'paymentStatusLoanCode'),
        transferDate: field(asset, 'mostRecentSpecialServicerTransferDate'),
        returnDate: field(asset, 'mostRecentMasterServicerReturnDate'),
        occupancy,
        balance,
        asOf: date,
      })
      const address = field(property, 'propertyAddress')
      if (!classification || !assetNumber || !date || !address) continue
      const units = nonnegative(field(property, 'unitsBedsRoomsNumber'))
      if (units !== null && Number.isInteger(units) && units > 0 && units < 5)
        continue
      records.push({
        id: JSON.stringify([sourceUrl, assetNumber, fold(address), date]),
        city,
        state,
        name: field(property, 'propertyName') || address,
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
        originator: field(asset, 'originatorName'),
        servicer: field(asset, 'primaryServicerName'),
        occupancyDate: recordDate(
          field(property, 'mostRecentFinancialsEndDate'),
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
  for (const record of incoming) records.set(record.id, record)
  return Array.from(records.values()).sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.address.localeCompare(b.address),
  )
}

export function marketSources(market: Market) {
  const location = `${market.city.trim()}, ${market.state}`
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
        : 'Find the official county recorder',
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
      'property',
      'address',
      'city',
      'state',
      'date',
      'units',
      'reported_loan_balance',
      'occupancy_percent',
      'occupancy_financials_end',
      'lender',
      'originator',
      'primary_servicer',
      'loan_collateral_count',
      'source_type',
      'record_reference',
      'source_url',
      'signals',
    ],
    ...records.map((r) => [
      distressLabels[r.kind],
      r.name,
      r.address,
      r.city,
      r.state,
      r.date,
      r.units,
      r.balance,
      r.occupancy,
      r.occupancyDate,
      r.lender,
      r.originator,
      r.servicer,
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
