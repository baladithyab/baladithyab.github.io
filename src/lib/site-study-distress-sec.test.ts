import { describe, expect, it } from 'vitest'
import {
  handleDistressSecRequest,
  parseCensusBatchResponse,
  type DistressSecPayload,
} from './site-study-distress-sec'

const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<assetData xmlns="http://www.sec.gov/edgar/document/absee/cmbs/assetdata">
  <assets>
    <assetNumber>1</assetNumber>
    <reportingPeriodEndDate>11-12-2026</reportingPeriodEndDate>
    <originatorName>Example Bank</originatorName>
    <primaryServicerName>Example Servicer</primaryServicerName>
    <reportPeriodEndActualBalanceAmount>8500000</reportPeriodEndActualBalanceAmount>
    <paymentStatusLoanCode>2</paymentStatusLoanCode>
    <property>
      <propertyName>Bayou Oaks</propertyName>
      <propertyAddress>8701 South Braeswood</propertyAddress>
      <propertyCity>Houston</propertyCity>
      <propertyState>TX</propertyState>
      <propertyZip>77031</propertyZip>
      <propertyTypeCode>MF</propertyTypeCode>
      <unitsBedsRoomsNumber>96</unitsBedsRoomsNumber>
      <mostRecentPhysicalOccupancyPercentage>0.75</mostRecentPhysicalOccupancyPercentage>
    </property>
  </assets>
  <assets>
    <assetNumber>2</assetNumber>
    <reportingPeriodEndDate>11-12-2026</reportingPeriodEndDate>
    <reportPeriodEndActualBalanceAmount>5000000</reportPeriodEndActualBalanceAmount>
    <paymentStatusLoanCode>3</paymentStatusLoanCode>
    <property>
      <propertyName>Commerce Tower</propertyName>
      <propertyAddress>500 Main St</propertyAddress>
      <propertyCity>Dallas</propertyCity>
      <propertyState>TX</propertyState>
      <propertyZip>75201</propertyZip>
      <propertyTypeCode>OF</propertyTypeCode>
    </property>
  </assets>
</assetData>`

function makeMemoryCache(): Cache {
  const store = new Map<string, Response>()
  return {
    async match(req: RequestInfo | URL) {
      const key = req instanceof Request ? req.url : String(req)
      return store.get(key)?.clone()
    },
    async put(req: RequestInfo | URL, res: Response) {
      const key = req instanceof Request ? req.url : String(req)
      store.set(key, res.clone())
    },
    async delete(req: RequestInfo | URL) {
      const key = req instanceof Request ? req.url : String(req)
      return store.delete(key)
    },
  } as unknown as Cache
}

describe('automated SEC EDGAR CMBS collector', () => {
  it('parses U.S. Census batch geocoder CSV responses', () => {
    const csv = [
      '"0","8701 South Braeswood, Houston, TX, 77031","Match","Exact","8701 S BRAESWOOD BLVD, HOUSTON, TX, 77031","-95.5291,29.6714","123","R"',
      '"1","Various, Dallas, TX, 75201","No_Match"',
    ].join('\n')
    const parsed = parseCensusBatchResponse(csv)
    expect(parsed.get(0)).toEqual([-95.5291, 29.6714])
    expect(parsed.has(1)).toBe(false)
  })

  it('discovers trusts, parses EX-102 XML, geocodes addresses, and serves warm edge cache', async () => {
    let secXmlFetches = 0
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.startsWith('https://efts.sec.gov/LATEST/search-index')) {
        return new Response(
          JSON.stringify({
            hits: {
              hits: [
                {
                  _source: {
                    ciks: ['0001776721'],
                    adsh: '0001888524-26-021759',
                    file_date: '2026-12-01',
                    display_names: [
                      'Example CMBS Trust 2026-C1 (CIK 0001776721)',
                    ],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url.endsWith('/index.json')) {
        return new Response(
          JSON.stringify({
            directory: {
              item: [{ name: 'exh_102.xml', size: '5000' }],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url.endsWith('/exh_102.xml')) {
        secXmlFetches++
        return new Response(sampleXml, {
          status: 200,
          headers: { 'content-type': 'application/xml' },
        })
      }
      if (url.includes('geocoding.geo.census.gov')) {
        return new Response(
          '"0","500 Main St, Dallas, TX, 75201","No_Match"\n' +
            '"1","8701 South Braeswood, Houston, TX, 77031","Match","Exact","8701 S BRAESWOOD BLVD, HOUSTON, TX, 77031","-95.5291,29.6714","123","R"\n',
          { status: 200 },
        )
      }
      if (url.includes('api.zippopotam.us/us/75201')) {
        return new Response(
          JSON.stringify({
            places: [{ longitude: '-96.797', latitude: '32.787' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('not found', { status: 404 })
    }

    const cache = makeMemoryCache()
    const first = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec?mode=auto&batch=0&propertyTypes=mf',
      ),
      undefined,
      cache,
      mockFetch,
    )
    expect(first.status).toBe(200)
    const body = (await first.json()) as DistressSecPayload
    expect(body.cached).toBe(false)
    expect(body.records).toHaveLength(1)
    expect(body.records[0]).toMatchObject({
      name: 'Bayou Oaks',
      coordinate: [-95.5291, 29.6714],
      geocodePrecision: 'address',
      trustName: 'Example CMBS Trust 2026-C1',
    })
    expect(secXmlFetches).toBe(1)

    // Switching to all commercial hits warm cache with 0 extra XML fetches and includes ZIP-geocoded Dallas office.
    const second = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec?mode=auto&batch=0&propertyTypes=all',
      ),
      undefined,
      cache,
      mockFetch,
    )
    const body2 = (await second.json()) as DistressSecPayload
    expect(body2.cached).toBe(true)
    expect(body2.records).toHaveLength(2)
    const dallas = body2.records.find((r) => r.city === 'Dallas')
    expect(dallas?.coordinate).toEqual([-96.797, 32.787])
    expect(dallas?.geocodePrecision).toBe('zip')
    expect(secXmlFetches).toBe(1)
  })

  it('resolves non-XML SEC filing URLs to EX-102 XML and blocks cross-site/non-SEC URLs', async () => {
    const crossSite = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec',
        { headers: { 'sec-fetch-site': 'cross-site' } },
      ),
      undefined,
      null,
    )
    expect(crossSite.status).toBe(403)

    const badUrl = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec?mode=url&url=https://evil.example/ex102.xml',
      ),
      undefined,
      null,
    )
    expect(badUrl.status).toBe(400)

    const limited = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec',
      ),
      { DISTRESS_SEC_REFRESH: { limit: async () => ({ success: false }) } },
      null,
    )
    expect(limited.status).toBe(429)

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/index.json')) {
        return new Response(
          JSON.stringify({
            directory: { item: [{ name: 'exh_102.xml', size: '5000' }] },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/exh_102.xml')) {
        return new Response(sampleXml, { status: 200 })
      }
      return new Response('', { status: 200 })
    }

    const direct = await handleDistressSecRequest(
      new Request(
        'https://codeseys.io/api/lab/real-estate-due-diligence/distress-sec?mode=url&url=' +
          encodeURIComponent(
            'https://www.sec.gov/Archives/edgar/data/1776721/000188852426021759/absee-index.htm',
          ),
      ),
      undefined,
      null,
      mockFetch,
    )
    expect(direct.status).toBe(200)
    const directBody = (await direct.json()) as DistressSecPayload
    expect(directBody.mode).toBe('url')
    expect(directBody.records).toHaveLength(1)
    expect(directBody.records[0].sourceUrl).toContain('exh_102.xml')
  })
})
