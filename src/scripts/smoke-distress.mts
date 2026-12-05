import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { preview } from 'astro'
import { chromium } from 'playwright'

// Synthetic records exercise the real browser DOMParser against SEC's CMBS
// EX-102 element names; none of these properties or sources are authentic leads.
const property = (
  name: string,
  address: string,
  occupancy: string,
  city = 'Houston',
  type = 'MF',
) => `
  <property><propertyName>${name}</propertyName><propertyAddress>${address}</propertyAddress><propertyCity>${city}</propertyCity><propertyState>TX</propertyState><propertyTypeCode>${type}</propertyTypeCode><unitsBedsRoomsNumber>48</unitsBedsRoomsNumber><mostRecentPhysicalOccupancyPercentage>${occupancy}</mostRecentPhysicalOccupancyPercentage><mostRecentFinancialsEndDate>09-30-2026</mostRecentFinancialsEndDate></property>`
const asset = (
  number: number,
  payment: string,
  balance: number,
  properties: string,
  extra = '',
) => `
  <assets><assetTypeNumber>Prospectus Loan ID</assetTypeNumber><assetNumber>${number}</assetNumber><reportingPeriodEndDate>10-31-2026</reportingPeriodEndDate><originatorName>Example Originator</originatorName>${properties}<reportPeriodEndActualBalanceAmount>${balance}</reportPeriodEndActualBalanceAmount><paymentStatusLoanCode>${payment}</paymentStatusLoanCode><primaryServicerName>Example Servicer</primaryServicerName>${extra}</assets>`
const tape = `<?xml version="1.0" encoding="UTF-8"?><assetData xmlns="http://www.sec.gov/edgar/document/absee/cmbs/assetdata">${[
  asset(
    1,
    '2',
    12000000,
    property('Fixture Delinquent', '100 Test Way', '0.75') +
      property('Other City', '200 Test Way', '0.79', 'Dallas'),
  ),
  asset(2, '0', 5000000, property('Fixture Watch', '300 Test Way', '0.799')),
  asset(3, '0', 2000000, property('Healthy threshold', '400 Test Way', '0.8')),
  asset(4, '3', 0, property('Paid note', '500 Test Way', '0.7')),
  asset(
    5,
    '3',
    1000000,
    property('Office collateral', '600 Test Way', '0.7', 'Houston', 'OF'),
  ),
  asset(
    6,
    '0',
    1000000,
    property('Returned servicing', '700 Test Way', '0.9'),
    '<mostRecentSpecialServicerTransferDate>06-01-2026</mostRecentSpecialServicerTransferDate><mostRecentMasterServicerReturnDate>09-01-2026</mostRecentMasterServicerReturnDate>',
  ),
].join('')}</assetData>`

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
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`${origin}/lab/real-estate-due-diligence/`)
    await page.getByRole('link', { name: 'Distress radar' }).click()
    await page.waitForURL('**/distress/')
    await page.waitForFunction(
      () => !document.querySelector('astro-island[ssr]'),
    )
    await page.getByRole('button', { name: 'Houston, TX' }).click()
    const file = page.getByLabel('CMBS asset-data XML')
    const scan = page.getByRole('button', { name: 'Scan SEC tape' })
    await page
      .getByLabel('SEC filing or EX-102 URL')
      .fill(
        'https://www.sec.gov/Archives/edgar/data/123/123456789012345678/exh_102.xml',
      )
    await file.setInputFiles({
      name: 'not-cmbs.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from('<assetData/>'),
    })
    await scan.click()
    await page
      .getByRole('alert')
      .filter({ hasText: 'valid SEC CMBS EX-102' })
      .waitFor()
    await file.setInputFiles({
      name: 'synthetic-cmbs.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from(tape),
    })
    await scan.click()
    await page
      .getByText('2 qualifying dated evidence records found', { exact: false })
      .waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 2)
    const delinquent = page
      .locator('.distress-lead')
      .filter({ hasText: 'Fixture Delinquent' })
    assert.match(await delinquent.innerText(), /60–89 days delinquent/)
    assert.match(await delinquent.innerText(), /75%/)
    assert.match(await delinquent.innerText(), /\$12,000,000/)
    assert.match(
      await delinquent.innerText(),
      /Loan covers 2 reported properties/,
    )
    assert.match(await delinquent.innerText(), /Lender: Not identified/)
    assert.match(await delinquent.innerText(), /Originator: Example Originator/)
    assert.equal(await page.getByText('Other City', { exact: true }).count(), 0)

    // Re-importing the exact same record should not grow the ledger.
    await file.setInputFiles({
      name: 'synthetic-cmbs.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from(tape),
    })
    await scan.click()
    await page
      .getByText('2 qualifying dated evidence records found', { exact: false })
      .waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 2)

    await page
      .getByLabel('Property name (optional)')
      .fill('Fixture Foreclosure')
    await page.getByLabel('Property street address').fill('800 Test Way')
    await page.getByLabel('Record reference').fill('synthetic notice')
    await page.getByLabel('Record date').fill('2026-11-01')
    await page
      .getByLabel('Public record URL')
      .fill('https://example.invalid/not-a-real-notice')
    await page.getByLabel('Units (optional)').fill('80')
    await page.getByRole('button', { name: 'Add evidence record' }).click()
    await page.getByText('Evidence recorded.', { exact: false }).waitFor()
    assert.equal(await page.locator('.distress-lead').count(), 3)

    await page.getByRole('button', { name: 'Watch list 1' }).click()
    assert.equal(await page.locator('.distress-lead').count(), 1)
    assert.match(
      await page.locator('.distress-lead').innerText(),
      /Fixture Watch/,
    )
    const downloadEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export shown CSV' }).click()
    const download = await downloadEvent
    assert.equal(download.suggestedFilename(), 'distress-houston-tx.csv')
    const stream = await download.createReadStream()
    assert(stream)
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
    const csv = Buffer.concat(chunks).toString('utf8')
    assert.match(csv, /Fixture Watch/)
    assert.doesNotMatch(csv, /Fixture Delinquent/)
    await page.getByRole('button', { name: 'San José, CA' }).click()
    assert.equal(await page.locator('.distress-lead').count(), 0)
    await page.getByRole('button', { name: 'Houston, TX' }).click()
    assert.equal(await page.locator('.distress-lead').count(), 3)

    if (process.env.DISTRESS_SCREENSHOT_DIR)
      await page.screenshot({
        path: join(process.env.DISTRESS_SCREENSHOT_DIR, 'distress-desktop.png'),
      })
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
    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByRole('link', { name: 'Jump to evidence ledger' }).click()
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
    const mobileHeader = await page
      .locator('.distress-ledger-header')
      .boundingBox()
    assert(
      mobileHeader && mobileHeader.y >= 0 && mobileHeader.y < 812,
      'The mobile jump should reveal the ledger',
    )
    if (process.env.DISTRESS_SCREENSHOT_DIR)
      await page.screenshot({
        path: join(process.env.DISTRESS_SCREENSHOT_DIR, 'distress-mobile.png'),
      })
    await page
      .getByRole('button', { name: 'Remove Fixture Foreclosure record' })
      .click()
    assert.equal(await page.locator('.distress-lead').count(), 2)
    assert.deepEqual(errors, [])
    console.log(
      'Distress radar smoke passed: navigation, market scope, browser XML parsing, rejected asset class, duplicate handling, source-led manual entry, filtered CSV, mobile width and removal',
    )
  } finally {
    await browser.close()
  }
} finally {
  const closed = server.closed()
  await server.stop()
  await closed
}
