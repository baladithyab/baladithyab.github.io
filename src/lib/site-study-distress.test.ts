import { describe, expect, it } from 'vitest'
import {
  boundsContainPoint,
  classifyLoan,
  distressCsv,
  findUsState,
  makeManualRecord,
  marketSources,
  matchesMarket,
  matchesViewport,
  mergeDistressRecords,
  occupancyPercent,
  publicRecordUrl,
  recordDate,
  scanCmbsTape,
  statesInBounds,
  validMarket,
  type ManualRecord,
} from './site-study-distress'
import { matchLocalUsStates } from './site-study-us-geocoder'

const market = { city: 'Houston', state: 'TX' }
const secUrl =
  'https://www.sec.gov/Archives/edgar/data/1776721/000188852426021759/exh_102.xml'
const loan = {
  paymentCode: '0',
  transferDate: '',
  returnDate: '',
  occupancy: 90,
  balance: 1_000_000,
  asOf: '2026-10-31',
}
const manual: ManualRecord = {
  kind: 'foreclosure',
  name: 'Example Apartments',
  address: '100 Example Street',
  sourceUrl: 'https://county.example/notice/1',
  recordRef: 'Notice 1',
  date: '2026-10-01',
  units: '24',
  balance: '',
  lender: '',
}

describe('distress market and all-U.S. geographic selection', () => {
  it('matches exact cities and states without accent or case differences', () => {
    expect(
      matchesMarket(
        { city: ' SAN JOSE ', state: 'CA' },
        { city: 'San José', state: 'CA' },
      ),
    ).toBe(true)
    expect(matchesMarket({ city: 'Houston', state: 'AL' }, market)).toBe(false)
    expect(matchesMarket({ city: 'South Houston', state: 'TX' }, market)).toBe(
      false,
    )
    expect(validMarket({ city: '  ', state: 'CA' })).toBe(false)
    expect(validMarket({ city: 'Houston', state: 'XX' })).toBe(false)
  })

  it('resolves U.S. states, bounds containment, and viewport state overlap', () => {
    expect(findUsState('tx')?.name).toBe('Texas')
    expect(findUsState('California')?.code).toBe('CA')
    expect(findUsState('ZZ')).toBeUndefined()
    expect(matchLocalUsStates('flor')[0]?.state).toBe('FL')

    const txBounds = findUsState('TX')!.bounds
    expect(boundsContainPoint(txBounds, [-95.36, 29.76])).toBe(true)
    expect(boundsContainPoint(txBounds, [-121.88, 37.33])).toBe(false)

    const overlapping = statesInBounds([-96.5, 29.0, -94.5, 30.5]).map(
      (s) => s.code,
    )
    expect(overlapping).toContain('TX')
    expect(overlapping).not.toContain('CA')

    const pinned = makeManualRecord(manual, market, [-95.36, 29.76], 'address')
    expect(matchesViewport(pinned, [-96.0, 29.0, -95.0, 30.5])).toBe(true)
    expect(matchesViewport(pinned, [-123.0, 36.5, -121.0, 38.0])).toBe(false)

    const unpinned = makeManualRecord(manual, market, null, null)
    expect(matchesViewport(unpinned, [-96.0, 29.0, -95.0, 30.5])).toBe(true)
    expect(matchesViewport(unpinned, [-123.0, 36.5, -121.0, 38.0])).toBe(false)
  })

  it('distinguishes known county portals from discovery links', () => {
    expect(marketSources(market).county).toContain('cclerk.hctx.net')
    expect(marketSources({ city: 'San Jose', state: 'CA' }).county).toContain(
      'sccgov.org',
    )
    expect(marketSources({ city: 'Dallas', state: 'TX' }).county).toContain(
      'google.com/search',
    )
  })
})

describe('SEC loan classification and pure-TS XML parsing', () => {
  it.each(['1', '2', '3', '5'])(
    'flags delinquent payment code %s',
    (paymentCode) => {
      expect(classifyLoan({ ...loan, paymentCode })?.kind).toBe('delinquent')
    },
  )
  it.each(['0', '4', '98', ''])(
    'does not treat code %s alone as delinquency',
    (paymentCode) => {
      expect(classifyLoan({ ...loan, paymentCode })).toBeNull()
    },
  )
  it('uses strict 80% occupancy boundary and preserves missing values', () => {
    expect(occupancyPercent('0.799')).toBeCloseTo(79.9)
    expect(occupancyPercent('0')).toBe(0)
    expect(occupancyPercent('1')).toBe(100)
    expect(occupancyPercent('80')).toBeNull()
    expect(occupancyPercent('')).toBeNull()
    expect(occupancyPercent('-0.1')).toBeNull()
    expect(classifyLoan({ ...loan, occupancy: 79.9 })?.kind).toBe('watch')
    expect(classifyLoan({ ...loan, occupancy: 80 })).toBeNull()
    expect(classifyLoan({ ...loan, occupancy: null })).toBeNull()
  })
  it('handles dates, returns and invalid future transfer without inferring current special servicing', () => {
    expect(recordDate('02-29-2024')).toBe('2024-02-29')
    expect(recordDate('02-29-2025')).toBe('')
    expect(classifyLoan({ ...loan, transferDate: '09-30-2026' })?.kind).toBe(
      'watch',
    )
    expect(
      classifyLoan({
        ...loan,
        transferDate: '09-30-2026',
        returnDate: '08-01-2026',
      })?.kind,
    ).toBe('watch')
    expect(
      classifyLoan({
        ...loan,
        transferDate: '09-30-2026',
        returnDate: '10-01-2026',
      }),
    ).toBeNull()
    expect(classifyLoan({ ...loan, transferDate: '11-01-2026' })).toBeNull()
    expect(
      classifyLoan({
        ...loan,
        transferDate: '09-30-2026',
        returnDate: 'bad date',
      }),
    ).toBeNull()
  })
  it('retains all flags and excludes zero balance notes', () => {
    const distressed = {
      ...loan,
      paymentCode: '2',
      transferDate: '10-10-2026',
      occupancy: 72,
    }
    expect(classifyLoan(distressed)).toEqual({
      kind: 'delinquent',
      signals: [
        '60–89 days delinquent',
        'Special-servicer transfer without a later reported return',
        'Reported physical occupancy below 80%',
      ],
    })
    expect(classifyLoan({ ...distressed, balance: 0 })).toBeNull()
  })

  it('parses SEC CMBS EX-102 XML across all U.S. states without DOMParser', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<cmbs:assetData xmlns:cmbs="http://www.sec.gov/edgar/document/absee/cmbs/assetdata">
  <cmbs:assets>
    <cmbs:assetNumber>11</cmbs:assetNumber>
    <cmbs:reportingPeriodEndDate>11-12-2026</cmbs:reportingPeriodEndDate>
    <cmbs:maturityDate>06-01-2027</cmbs:maturityDate>
    <cmbs:originatorName>Bank &amp; Trust</cmbs:originatorName>
    <cmbs:primaryServicerName>Servicer Co</cmbs:primaryServicerName>
    <cmbs:reportPeriodEndActualBalanceAmount>9500000</cmbs:reportPeriodEndActualBalanceAmount>
    <cmbs:paymentStatusLoanCode>3</cmbs:paymentStatusLoanCode>
    <cmbs:property>
      <cmbs:propertyName>Sunset &amp; Palms</cmbs:propertyName>
      <cmbs:propertyAddress>100 Main St</cmbs:propertyAddress>
      <cmbs:propertyCity>Phoenix</cmbs:propertyCity>
      <cmbs:propertyState>AZ</cmbs:propertyState>
      <cmbs:propertyZip>85004-1234</cmbs:propertyZip>
      <cmbs:propertyCounty>Maricopa</cmbs:propertyCounty>
      <cmbs:propertyTypeCode>MF</cmbs:propertyTypeCode>
      <cmbs:unitsBedsRoomsNumber>120</cmbs:unitsBedsRoomsNumber>
      <cmbs:mostRecentPhysicalOccupancyPercentage>0.74</cmbs:mostRecentPhysicalOccupancyPercentage>
    </cmbs:property>
  </cmbs:assets>
  <cmbs:assets>
    <cmbs:assetNumber>12</cmbs:assetNumber>
    <cmbs:reportingPeriodEndDate>11-12-2026</cmbs:reportingPeriodEndDate>
    <cmbs:reportPeriodEndActualBalanceAmount>4000000</cmbs:reportPeriodEndActualBalanceAmount>
    <cmbs:paymentStatusLoanCode>2</cmbs:paymentStatusLoanCode>
    <cmbs:property>
      <cmbs:propertyName>Plaza Retail</cmbs:propertyName>
      <cmbs:propertyAddress>200 Market St</cmbs:propertyAddress>
      <cmbs:propertyCity>Houston</cmbs:propertyCity>
      <cmbs:propertyState>TX</cmbs:propertyState>
      <cmbs:propertyTypeCode>RT</cmbs:propertyTypeCode>
    </cmbs:property>
  </cmbs:assets>
</cmbs:assetData>`

    const mfOnly = scanCmbsTape(xml, null, secUrl, {
      propertyScope: 'mf',
      trustName: 'Example Trust 2026-C1',
    })
    expect(mfOnly.assets).toBe(2)
    expect(mfOnly.records).toHaveLength(1)
    expect(mfOnly.records[0]).toMatchObject({
      name: 'Sunset & Palms',
      city: 'Phoenix',
      state: 'AZ',
      zip: '85004',
      county: 'Maricopa',
      propertyType: 'MF',
      trustName: 'Example Trust 2026-C1',
      maturityDate: '2027-06-01',
      originator: 'Bank & Trust',
      units: 120,
      kind: 'delinquent',
    })

    const allCommercial = scanCmbsTape(xml, null, secUrl, {
      propertyScope: 'all',
    })
    expect(allCommercial.records).toHaveLength(2)

    expect(() =>
      scanCmbsTape('<!DOCTYPE foo><assetData/>', null, secUrl),
    ).toThrow(/entity declaration/i)
    expect(() => scanCmbsTape('<assetData/>', null, secUrl)).toThrow(
      /valid SEC CMBS EX-102/i,
    )
  })
})

describe('record provenance and export', () => {
  it('requires a usable source, dated record and address with no fabricated data', () => {
    const record = makeManualRecord(manual, market)
    expect(record).toMatchObject({
      kind: 'foreclosure',
      source: 'county',
      balance: null,
      lender: '',
      units: 24,
      occupancy: null,
    })
    expect(record.signals[0]).toContain('unconfirmed')
    expect(() =>
      makeManualRecord({ ...manual, sourceUrl: 'javascript:alert(1)' }, market),
    ).toThrow()
    expect(() =>
      makeManualRecord({ ...manual, recordRef: '' }, market),
    ).toThrow()
    expect(() =>
      makeManualRecord({ ...manual, date: '2026-02-30' }, market),
    ).toThrow()
    expect(() => makeManualRecord({ ...manual, units: '4' }, market)).toThrow()
    expect(() =>
      makeManualRecord({ ...manual, balance: '-10' }, market),
    ).toThrow()
    expect(
      makeManualRecord(
        { ...manual, kind: 'reo', units: '', balance: '0' },
        market,
      ),
    ).toMatchObject({ kind: 'reo', source: 'lender', units: null, balance: 0 })
  })
  it('only accepts SEC archive references for tapes', () => {
    expect(
      publicRecordUrl(
        'https://www.sec.gov/Archives/edgar/data/123/123456789012345678/exh_102.xml',
        true,
      ),
    ).toBeTruthy()
    expect(
      publicRecordUrl(
        'https://www.sec.gov.evil.invalid/Archives/edgar/data/123/123/exh_102.xml',
        true,
      ),
    ).toBe('')
    expect(publicRecordUrl('https://www.sec.gov/edgar/search/', true)).toBe('')
    expect(
      publicRecordUrl(
        'https://user:pass@sec.gov/Archives/edgar/data/123/123/ex.xml',
        true,
      ),
    ).toBe('')
  })
  it('merges repeat source records, retains different dated observations and escapes spreadsheet formulas', () => {
    const record = makeManualRecord(
      { ...manual, name: '=1+1', lender: 'Bank, "Example"' },
      market,
      [-95.36, 29.76],
      'address',
    )
    const next = makeManualRecord({ ...manual, date: '2026-10-02' }, market)
    expect(mergeDistressRecords([record], [record, next])).toEqual([
      next,
      record,
    ])
    const csv = distressCsv([record])
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"Bank, ""Example"""')
    expect(csv).toContain('"https://county.example/notice/1"')
    expect(csv).toContain('"29.76","-95.36"')
  })
})
