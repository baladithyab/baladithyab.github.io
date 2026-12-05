import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { preview } from 'astro'
import { chromium } from 'playwright'

// Synthetic records exercise the built Cloudflare Worker, React UI, slippy US map,
// automated SEC API flow, local XML fallback, and manual evidence without hitting external networks.
const fixtureAutoPayload = {
  mode: 'auto',
  batch: 0,
  batchSize: 6,
  totalTrusts: 12,
  hasMore: true,
  query: '',
  propertyScope: 'mf',
  scannedTrusts: [
    {
      cik: '1776721',
      adsh: '0001888524-26-021759',
      name: 'Fixture CMBS Trust 2026-C1',
      fileDate: '2026-12-01',
      sourceUrl:
        'https://www.sec.gov/Archives/edgar/data/1776721/000188852426021759/exh_102.xml',
      assets: 42,
      distressedCount: 2,
      status: 'ok',
    },
  ],
  totalAssets: 42,
  records: [
    {
      id: 'sec-houston-1',
      city: 'Houston',
      state: 'TX',
      zip: '77031',
      county: 'Harris',
      propertyType: 'MF',
      trustName: 'Fixture CMBS Trust 2026-C1',
      coordinate: [-95.5291, 29.6714],
      geocodePrecision: 'address',
      name: 'Fixture Bayou Apartments',
      address: '8701 South Braeswood',
      kind: 'delinquent',
      source: 'sec',
      sourceUrl:
        'https://www.sec.gov/Archives/edgar/data/1776721/000188852426021759/exh_102.xml',
      recordRef: 'Loan 1',
      date: '2026-11-12',
      units: 96,
      balance: 12000000,
      occupancy: 75,
      occupancyDate: '2026-09-30',
      lender: '',
      originator: 'Fixture Originator',
      servicer: 'Fixture Servicer',
      collateralCount: 2,
      signals: [
        '60–89 days delinquent',
        'Reported physical occupancy below 80%',
      ],
    },
    {
      id: 'sec-phoenix-2',
      city: 'Phoenix',
      state: 'AZ',
      zip: '85004',
      county: 'Maricopa',
      propertyType: 'MF',
      trustName: 'Fixture CMBS Trust 2026-C1',
      coordinate: [-112.074, 33.4484],
      geocodePrecision: 'address',
      name: 'Fixture Desert Palms',
      address: '400 N Central Ave',
      kind: 'watch',
      source: 'sec',
      sourceUrl:
        'https://www.sec.gov/Archives/edgar/data/1776721/000188852426021759/exh_102.xml',
      recordRef: 'Loan 2',
      date: '2026-11-12',
      units: 64,
      balance: 5400000,
      occupancy: 78.5,
      occupancyDate: '2026-09-30',
      lender: '',
      originator: 'Fixture Originator',
      servicer: 'Fixture Servicer',
      collateralCount: 1,
      signals: ['Reported physical occupancy below 80%'],
    },
  ],
  fetchedAt: '2026-12-05T10:00:00.000Z',
  cached: false,
}

const localTape = `<?xml version="1.0" encoding="UTF-8"?><assetData xmlns="http://www.sec.gov/edgar/document/absee/cmbs/assetdata"><assets><assetNumber>99</assetNumber><reportingPeriodEndDate>10-31-2026</reportingPeriodEndDate><originatorName>Local Originator</originatorName><property><propertyName>Local Tape Flats</propertyName><propertyAddress>100 Local Way</propertyAddress><propertyCity>Austin</propertyCity><propertyState>TX</propertyState><propertyTypeCode>MF</propertyTypeCode><unitsBedsRoomsNumber>40</unitsBedsRoomsNumber><mostRecentPhysicalOccupancyPercentage>0.72</mostRecentPhysicalOccupancyPercentage></property><reportPeriodEndActualBalanceAmount>4200000</reportPeriodEndActualBalanceAmount><paymentStatusLoanCode>1</paymentStatusLoanCode></assets></assetData>`

process.env.WRANGLER_SEND_METRICS = 'false'
const reservation = createServer()
reservation.listen(0, '127.0.0.1')
await once(reservation, 'listening')
const address = reservation.address()
assert(address && typeof address !== 'string')
const released = once(reservation, 'close')
reservation.close()
await released
const server = await preview({
  server: { host: '127.0.0.1', port: address.port },
})
const origin = `http://127.0.0.1:${server.port}`

try {
  // Verify the Worker API endpoint itself is mounted and enforces URL validation.
  const badApi = await fetch(
    `${origin}/api/lab/real-estate-due-diligence/distress-sec?mode=url&url=https://example.invalid/bad.xml`,
  )
  assert.equal(badApi.status, 400)

  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    // Stub external map tiles and Photon so headless CI stays fast and deterministic.
    await page.route('https://*.basemaps.cartocdn.com/**', (route) =>
      route.abort(),
    )
    await page.route('https://photon.komoot.io/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-112.074, 33.4484] },
              properties: {
                countrycode: 'US',
                type: 'city',
                name: 'Phoenix',
                county: 'Maricopa',
                state: 'Arizona',
                extent: [-112.35, 33.75, -111.8, 33.25],
              },
            },
          ],
        }),
      }),
    )
    await page.route(
      '**/api/lab/real-estate-due-diligence/distress-sec*',
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fixtureAutoPayload),
        }),
    )

    await page.goto(`${origin}/lab/real-estate-due-diligence/`)
    await page.getByRole('link', { name: 'All-U.S. distress radar' }).click()
    await page.waitForURL('**/distress/')
    await page.waitForFunction(
      () => !document.querySelector('astro-island[ssr]'),
    )

    // 1. Automated SEC collection populates the U.S. map and ledger on load.
    await page
      .getByText('Collected 2 qualifying dated records', { exact: false })
      .waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 2)
    assert.equal(await page.locator('.distress-map-pin').count(), 2)

    // 2. Clicking a map pin opens the anchored popover.
    await page
      .getByRole('button', { name: /^Fixture Bayou Apartments,/ })
      .click()
    await page.locator('.distress-map-popover').waitFor()
    assert.match(
      await page.locator('.distress-map-popover').innerText(),
      /\$12,000,000/,
    )

    // 3. Searching any U.S. location flies the map and scopes the ledger to that viewport.
    await page.getByLabel('Search U.S. location').fill('Phoenix')
    await page
      .locator('.distress-location-results button')
      .filter({ hasText: 'Phoenix' })
      .first()
      .click()
    await page.waitForTimeout(450)
    assert.equal(await page.locator('.distress-lead').count(), 1)
    assert.match(
      await page.locator('.distress-lead').innerText(),
      /Fixture Desert Palms/,
    )

    // 4. Panning the map keeps viewport mode active and switching to All U.S. restores all leads.
    const mapStage = page.locator('.distress-map-stage')
    const box = await mapStage.boundingBox()
    assert(box)
    await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 170, box.y + box.height / 2)
    await page.mouse.up()
    await page.getByRole('button', { name: /All U\.S\. \(2\)/ }).click()
    await page.getByText('2 of 2 records shown', { exact: false }).waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 2)

    // 5. Local XML fallback still scans offline files across any U.S. state.
    await page.getByText('Or upload a local EX-102 XML file').click()
    await page
      .getByLabel('SEC filing or EX-102 URL')
      .fill(
        'https://www.sec.gov/Archives/edgar/data/123/123456789012345678/exh_102.xml',
      )
    await page.getByLabel('CMBS asset-data XML').setInputFiles({
      name: 'local-cmbs.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from(localTape),
    })
    await page.getByRole('button', { name: 'Scan local SEC tape' }).click()
    await page
      .getByText('1 qualifying dated evidence records added', { exact: false })
      .waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 3)

    // 6. Manual foreclosure entry works for any U.S. city/state and exports CSV.
    await page
      .getByLabel('Property name (optional)')
      .fill('Fixture Foreclosure')
    await page.getByLabel('Property street address').fill('800 Test Way')
    await page.getByLabel('City', { exact: true }).fill('Phoenix')
    await page.getByLabel('Property state').selectOption('AZ')
    await page.getByLabel('Record reference').fill('synthetic notice')
    await page.getByLabel('Record date').fill('2026-11-01')
    await page
      .getByLabel('Public record URL')
      .fill('https://example.invalid/not-a-real-notice')
    await page.getByLabel('Units (optional)').fill('80')
    await page.getByRole('button', { name: 'Add evidence record' }).click()
    await page.getByText('Evidence recorded', { exact: false }).waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 4)

    const downloadEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export shown CSV' }).click()
    const download = await downloadEvent
    assert.match(download.suggestedFilename(), /^distress-.*\.csv$/)
    const stream = await download.createReadStream()
    assert(stream)
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
    const csv = Buffer.concat(chunks).toString('utf8')
    assert.match(csv, /Fixture Bayou Apartments/)
    assert.match(csv, /Fixture Foreclosure/)

    if (process.env.DISTRESS_SCREENSHOT_DIR)
      await page.screenshot({
        path: join(process.env.DISTRESS_SCREENSHOT_DIR, 'distress-desktop.png'),
      })

    // Dark mode check
    await page.getByRole('button', { name: 'Toggle theme' }).click()
    assert(
      await page
        .locator('html')
        .evaluate((element) => element.classList.contains('dark')),
    )
    if (process.env.DISTRESS_SCREENSHOT_DIR)
      await page.screenshot({
        path: join(process.env.DISTRESS_SCREENSHOT_DIR, 'distress-dark.png'),
      })
    await page.getByRole('button', { name: 'Toggle theme' }).click()

    // Mobile layout check (375px wide, zero horizontal overflow)
    await page.setViewportSize({ width: 375, height: 812 })
    const layout = await page
      .locator('.distress-workspace')
      .evaluate((element) => ({
        scroll: element.scrollWidth,
        width: element.clientWidth,
      }))
    assert(
      layout.scroll <= layout.width + 1,
      'The mobile workspace must not scroll horizontally',
    )
    if (process.env.DISTRESS_SCREENSHOT_DIR)
      await page.screenshot({
        path: join(process.env.DISTRESS_SCREENSHOT_DIR, 'distress-mobile.png'),
      })

    // Removal check
    await page
      .getByRole('button', { name: 'Remove Fixture Foreclosure record' })
      .click()
    assert.equal(await page.locator('.distress-lead').count(), 3)
    assert.deepEqual(errors, [])
    console.log(
      'All-U.S. distress radar smoke passed: auto SEC API, US slippy map pan/zoom/popover, location search, local XML fallback, manual entry, CSV export, dark mode and mobile width',
    )
  } finally {
    await browser.close()
  }
} finally {
  const closed = server.closed()
  await server.stop()
  await closed
}
