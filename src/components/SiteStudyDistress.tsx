import {
  useMemo,
  useRef,
  useState,
  type SubmitEvent,
  type ReactNode,
} from 'react'
import {
  distressCsv,
  distressKinds,
  distressLabels,
  makeManualRecord,
  marketSources,
  matchesMarket,
  maxTapeBytes,
  mergeDistressRecords,
  scanCmbsTape,
  usStates,
  validMarket,
  type DistressKind,
  type DistressRecord,
  type ManualRecord,
  type Market,
} from '../lib/site-study-distress'
import './site-study.css'
import './site-study-distress.css'

const defaultMarket = { city: 'San José', state: 'CA' }
const presets = [defaultMarket, { city: 'Houston', state: 'TX' }]
const blankManual: ManualRecord = {
  kind: 'foreclosure',
  name: '',
  address: '',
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
  onRemove,
}: {
  record: DistressRecord
  onRemove: () => void
}) {
  return (
    <article className="distress-lead">
      <div className="distress-lead-meta">
        <span className="distress-chip" data-kind={record.kind}>
          {distressLabels[record.kind]}
        </span>
        <span>
          {record.source === 'sec'
            ? 'SEC tape import'
            : 'User-recorded evidence'}{' '}
          · <time dateTime={record.date}>{record.date}</time>
        </span>
      </div>
      <h3>{record.name}</h3>
      <p className="distress-address">
        {record.address === record.name ? '' : `${record.address}, `}
        {record.city}, {record.state}
      </p>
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
        {(record.collateralCount ?? 0) > 1 && (
          <span>
            Loan covers {record.collateralCount} reported properties; balance
            and servicing status are loan-level, not allocated to this property.
          </span>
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
        <SourceLink
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${record.address}, ${record.city}, ${record.state}`)}`}
        >
          Map address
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
  const [market, setMarket] = useState<Market>(defaultMarket)
  const [marketDraft, setMarketDraft] = useState<Market>(defaultMarket)
  const [records, setRecords] = useState<DistressRecord[]>([])
  const [category, setCategory] = useState<DistressKind | 'all'>('all')
  const [query, setQuery] = useState('')
  const [secUrl, setSecUrl] = useState('')
  const [file, setFile] = useState<File>()
  const [scanBusy, setScanBusy] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const [scanError, setScanError] = useState('')
  const [manual, setManual] = useState<ManualRecord>(blankManual)
  const [manualError, setManualError] = useState('')
  const [manualMessage, setManualMessage] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const sources = marketSources(market)
  const marketRecords = useMemo(
    () => records.filter((record) => matchesMarket(record, market)),
    [records, market],
  )
  const counts = useMemo(
    () =>
      Object.fromEntries(
        distressKinds.map((kind) => [
          kind,
          marketRecords.filter((record) => record.kind === kind).length,
        ]),
      ),
    [marketRecords],
  )
  const shown = marketRecords.filter(
    (record) =>
      (category === 'all' || record.kind === category) &&
      `${record.name} ${record.address} ${record.lender} ${record.recordRef} ${record.originator ?? ''}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )

  function chooseMarket(next: Market) {
    setMarket({ ...next, city: next.city.trim() })
    setMarketDraft(next)
    setCategory('all')
    setQuery('')
    setScanMessage('')
    setScanError('')
    setManual(blankManual)
    setManualError('')
    setManualMessage('')
  }

  async function scan(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || scanBusy) return
    setScanError('')
    setScanMessage('')
    setScanBusy(true)
    const scope = market
    try {
      if (file.size > maxTapeBytes)
        throw new Error('Choose an XML file of 20 MB or less.')
      const result = scanCmbsTape(await file.text(), scope, secUrl)
      setRecords((previous) => mergeDistressRecords(previous, result.records))
      setCategory('all')
      setQuery('')
      setScanMessage(
        `Scanned ${whole.format(result.assets)} loan assets for ${scope.city}, ${scope.state}. ${whole.format(result.matchingProperties)} multifamily property entries matched; ${whole.format(result.records.length)} qualifying dated evidence records found. This covers only the supplied tape.`,
      )
      setFile(undefined)
      if (fileInput.current) fileInput.current.value = ''
    } catch (error) {
      setScanError(
        error instanceof Error ? error.message : 'The tape could not be read.',
      )
    } finally {
      setScanBusy(false)
    }
  }

  function addManual(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setManualError('')
    setManualMessage('')
    try {
      const record = makeManualRecord(manual, market)
      setRecords((previous) => mergeDistressRecords(previous, [record]))
      setManual(blankManual)
      setManualMessage(
        'Evidence recorded. Review the source before relying on the stated status.',
      )
      setCategory('all')
      setQuery('')
    } catch (error) {
      setManualError(
        error instanceof Error
          ? error.message
          : 'The record could not be added.',
      )
    }
  }

  function updateManual<K extends keyof ManualRecord>(
    key: K,
    value: ManualRecord[K],
  ) {
    setManual((previous) => ({ ...previous, [key]: value }))
  }

  function exportRecords() {
    const url = URL.createObjectURL(
      new Blob([distressCsv(shown)], { type: 'text/csv;charset=utf-8' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `distress-${market.city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${market.state.toLowerCase()}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="site-study distress-workbench">
      <nav className="distress-mode-nav" aria-label="Real estate lab modes">
        <a href="/lab/real-estate-due-diligence/">
          San José map & due diligence
        </a>
        <a href="/lab/real-estate-due-diligence/distress/" aria-current="page">
          Distress radar
        </a>
      </nav>
      <div className="distress-workspace">
        <aside
          className="distress-rail"
          id="distress-sources"
          aria-label="Market and public-record sources"
        >
          <section className="distress-market">
            <h2>Set up your market</h2>
            <p>
              Choose a U.S. city and state. The ledger screens records for that
              city, not its entire metro.
            </p>
            <a className="distress-mobile-jump" href="#distress-ledger">
              Jump to evidence ledger
            </a>
            <div className="distress-presets" aria-label="Market presets">
              {presets.map((preset) => (
                <button
                  type="button"
                  key={preset.state}
                  disabled={scanBusy}
                  aria-pressed={matchesMarket(market, preset)}
                  onClick={() => chooseMarket(preset)}
                >
                  {preset.city}, {preset.state}
                </button>
              ))}
            </div>
            <form
              className="distress-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (validMarket(marketDraft)) chooseMarket(marketDraft)
              }}
            >
              <div className="distress-market-fields">
                <label>
                  City
                  <input
                    required
                    maxLength={100}
                    value={marketDraft.city}
                    onChange={(event) =>
                      setMarketDraft((previous) => ({
                        ...previous,
                        city: event.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  State
                  <select
                    value={marketDraft.state}
                    onChange={(event) =>
                      setMarketDraft((previous) => ({
                        ...previous,
                        state: event.target.value,
                      }))
                    }
                  >
                    {usStates.map((state) => (
                      <option key={state}>{state}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                className="distress-primary"
                disabled={!validMarket(marketDraft) || scanBusy}
              >
                Apply market
              </button>
            </form>
          </section>

          <section className="distress-source">
            <div className="distress-source-heading">
              <span className="distress-step">1</span>
              <div>
                <h2>CMBS loan reports</h2>
                <span className="distress-source-type">Local XML scan</span>
              </div>
            </div>
            <p>
              Find recent ABS-EE (or amended) filings in EDGAR. Download the
              commercial mortgage EX-102 asset-data XML, then scan it here.
            </p>
            <div className="distress-links">
              <SourceLink href={sources.sec}>Search SEC EDGAR</SourceLink>
              <SourceLink href={sources.screener}>
                Explore cmbs.news screener
              </SourceLink>
            </div>
            <form className="distress-form" onSubmit={scan}>
              <label>
                SEC filing or EX-102 URL
                <input
                  type="url"
                  required
                  disabled={scanBusy}
                  value={secUrl}
                  onChange={(event) => setSecUrl(event.target.value)}
                  placeholder="https://www.sec.gov/Archives/…"
                />
              </label>
              <label>
                CMBS asset-data XML
                <input
                  type="file"
                  accept=".xml,application/xml,text/xml"
                  disabled={scanBusy}
                  ref={fileInput}
                  onChange={(event) => {
                    setFile(event.target.files?.[0])
                    setScanError('')
                    setScanMessage('')
                  }}
                />
              </label>
              <button
                className="distress-primary"
                disabled={!file || !secUrl.trim() || scanBusy}
              >
                {scanBusy ? 'Scanning…' : 'Scan SEC tape'}
              </button>
              <small>
                Up to 20 MB. The file and results stay in this tab; URL is a
                user-supplied reference.
              </small>
            </form>
            {scanMessage && (
              <p role="status" className="distress-feedback">
                {scanMessage}{' '}
                <a className="distress-mobile-jump" href="#distress-ledger">
                  View evidence ledger
                </a>
              </p>
            )}
            {scanError && (
              <p role="alert" className="distress-feedback distress-error">
                {scanError}
              </p>
            )}
          </section>

          <section className="distress-source">
            <div className="distress-source-heading">
              <span className="distress-step">2</span>
              <div>
                <h2>Foreclosure notices</h2>
                <span className="distress-source-type">
                  Official records lookup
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
              Transcribe a multifamily property record from a source above.
              Include the actual document reference and date. Leave unknown
              facts blank; omit personal names and contact details.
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
              <button className="distress-primary">Add evidence record</button>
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
          <header className="distress-ledger-header">
            <div>
              <p className="distress-kicker">
                Multifamily public-record research
              </p>
              <h2>
                {market.city}, {market.state}
              </h2>
              <p>
                Track documented events and early loan distress signals before
                investigating a property further.
              </p>
            </div>
            <div className="distress-ledger-total">
              <strong>{whole.format(marketRecords.length)}</strong>
              <span>evidence records</span>
            </div>
          </header>
          <a className="distress-mobile-jump" href="#distress-sources">
            Back to market and sources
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
            <strong>Coverage, not a market census.</strong> Only imported SEC
            tapes and user-recorded evidence are included. No automatic county
            or lender scraping; no result is a completeness claim. Records are
            dated observations, not verified current ownership, availability, or
            a buy recommendation.
          </div>
          <div className="distress-toolbar">
            <label>
              Search evidence
              <input
                type="search"
                placeholder="Property, address or lender…"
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
            {shown.length} of {marketRecords.length} records shown. Multiple
            filings or notes can refer to the same property; do not sum the
            balances.
          </p>
          {shown.length ? (
            <div className="distress-leads">
              {shown.map((record) => (
                <DistressLead
                  key={record.id}
                  record={record}
                  onRemove={() =>
                    setRecords((previous) =>
                      previous.filter((item) => item.id !== record.id),
                    )
                  }
                />
              ))}
            </div>
          ) : (
            <div className="distress-empty">
              <h3>
                {marketRecords.length
                  ? 'No records match these filters.'
                  : 'Your market ledger is empty.'}
              </h3>
              <p>
                {marketRecords.length
                  ? 'Clear the category or search to see all imported evidence.'
                  : 'Start with a SEC asset-data file or record a county notice or lender transfer. Imported records will appear here with what is reported, what is missing, and a link to the record.'}
              </p>
            </div>
          )}
          <details className="distress-method">
            <summary>How records are classified</summary>
            <ul>
              <li>
                Foreclosure notice and bank-owned classifications require
                user-recorded source evidence. The lab does not infer them from
                loan distress or news.
              </li>
              <li>
                Delinquent: SEC payment status codes 1, 2, 3 or 5 (30+ days or a
                non-performing matured balloon).
              </li>
              <li>
                Watch list: reported special-servicer transfer without a later
                reported return, or physical occupancy strictly below 80%. These
                signals may overlap delinquency and do not establish a default.
              </li>
              <li>
                CMBS counts refer to imported multifamily collateral in the
                exact city/state, excluding zero-balance notes. Missing values
                stay unknown. Occupancy may reflect an older reporting period;
                originator and servicer are not the current lender.
              </li>
              <li>
                Save a CSV before leaving this tab. Records are not uploaded or
                retained by the app after navigation or reload.
              </li>
            </ul>
            <SourceLink href="https://www.sec.gov/files/info/edgar/specifications/absxml.htm">
              SEC XML specification
            </SourceLink>
          </details>
        </div>
      </div>
    </section>
  )
}
