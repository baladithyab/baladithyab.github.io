import { describe, expect, it } from 'vitest'
import {
  classifyLoan,
  distressCsv,
  makeManualRecord,
  marketSources,
  matchesMarket,
  mergeDistressRecords,
  occupancyPercent,
  publicRecordUrl,
  recordDate,
  validMarket,
  type ManualRecord,
} from './site-study-distress'

const market = { city: 'Houston', state: 'TX' }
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

describe('distress market selection', () => {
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

describe('SEC loan classification', () => {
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
  })
})
