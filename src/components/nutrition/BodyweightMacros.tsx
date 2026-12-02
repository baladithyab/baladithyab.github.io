import { useRef, useState, type SubmitEvent } from 'react'
import {
  activityLevels,
  calculateNutritionTargets,
  calculateReelTargets,
  macroSplits,
  metricPerUnit,
  reelLowCalorieThreshold,
  reelMacroSplit,
  startingAdjustment,
  type MacroSplit,
  type NutritionProfile,
  type Units,
} from '@/lib/bodyweight-macros'
import './bodyweight-macros.css'

type Measurement = { value: string; units: Units }
type MeasurementKey = 'height' | 'currentWeight' | 'goalWeight'
type Draft = {
  age: string
  sex: NutritionProfile['sex']
  activity: NutritionProfile['activity']
  split: MacroSplit
} & Record<MeasurementKey, Measurement>

const example: Draft = {
  age: '35',
  sex: 'male',
  height: { value: '70', units: 'us' },
  currentWeight: { value: '185', units: 'us' },
  goalWeight: { value: '165', units: 'us' },
  activity: 'lowActive',
  split: 'balanced',
}

const nutrients = [
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fat', label: 'Fat' },
] as const

const number = new Intl.NumberFormat('en-US')
const percentage = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const methods = [
  { id: 'adult', label: 'Adult equations' },
  { id: 'reel', label: 'Reel formula' },
] as const

function asMetric(measurement: Measurement, kind: keyof typeof metricPerUnit) {
  const value = Number(measurement.value)
  return measurement.units === 'us' ? value * metricPerUnit[kind] : value
}

function showMeasurement(
  measurement: Measurement,
  units: Units,
  kind: keyof typeof metricPerUnit,
) {
  if (measurement.units === units || measurement.value === '')
    return measurement.value
  const metric = asMetric(measurement, kind)
  const value = units === 'metric' ? metric : metric / metricPerUnit[kind]
  return String(Number(value.toFixed(2)))
}

function calculate(draft: Draft) {
  return calculateNutritionTargets({
    age: Number(draft.age),
    sex: draft.sex,
    height: asMetric(draft.height, 'height'),
    currentWeight: asMetric(draft.currentWeight, 'weight'),
    goalWeight: asMetric(draft.goalWeight, 'weight'),
    activity: draft.activity,
    split: draft.split,
    units: 'metric',
  })
}

const exampleResult = calculate(example)

export default function BodyweightMacros() {
  const [draft, setDraft] = useState(example)
  const [units, setUnits] = useState<Units>('us')
  const [method, setMethod] = useState<(typeof methods)[number]['id']>('adult')
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const [submitted, setSubmitted] = useState({
    draft: example,
    result: exampleResult,
    isExample: true,
  })
  const [reelSubmission, setReelSubmission] = useState({
    goalWeight: example.goalWeight,
    isExample: true,
  })
  const reel = method === 'reel'
  const shownWeight = reel
    ? reelSubmission.goalWeight
    : submitted.draft.goalWeight
  const reelResult = reel
    ? calculateReelTargets(Number(shownWeight.value), shownWeight.units)
    : undefined
  const adultTargets = reel ? undefined : submitted.result.targets
  const daily = reel ? reelResult?.targets : adultTargets?.start
  const dailyLabel = reel
    ? 'Reel estimate'
    : adultTargets?.offset === 0
      ? 'Maintenance target'
      : 'Starting target'
  const goalMaintenance = adultTargets?.goal
  const edited = reel
    ? shownWeight !== draft.goalWeight
    : submitted.draft !== draft
  const isExample = reel ? reelSubmission.isExample : submitted.isExample
  const resultError = reel ? reelResult?.error : submitted.result.error
  const lowReelEstimate = reelResult?.belowCalorieThreshold === true
  const split = reel ? reelMacroSplit : macroSplits[submitted.draft.split]
  const activity = activityLevels.find((level) => level.id === draft.activity)
  const weightUnit = units === 'us' ? 'lb' : 'kg'

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }))
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (reel) {
      setReelSubmission({ goalWeight: draft.goalWeight, isExample: false })
    } else {
      setSubmitted({ draft, result: calculate(draft), isExample: false })
    }
    if (window.matchMedia('(max-width: 45rem)').matches) {
      resultsHeading.current?.scrollIntoView({ block: 'start' })
    }
  }

  function measurementField(key: MeasurementKey, label: string) {
    const kind = key === 'height' ? 'height' : 'weight'
    const unit = key === 'height' ? (units === 'us' ? 'in' : 'cm') : weightUnit

    return (
      <label className="nutrition-field">
        <span>{label}</span>
        <span className="nutrition-number-input">
          <input
            type="number"
            aria-label={`${label} in ${unit === 'in' ? 'inches' : unit}`}
            aria-describedby={
              key === 'height' && units === 'us'
                ? 'nutrition-height-help'
                : undefined
            }
            step="any"
            min="1"
            required
            value={showMeasurement(draft[key], units, kind)}
            onChange={(event) =>
              update(key, { value: event.target.value, units })
            }
          />
          <span aria-hidden="true">{unit}</span>
        </span>
      </label>
    )
  }

  const goalWeight = showMeasurement(shownWeight, units, 'weight')

  return (
    <div className="nutrition-lab">
      <div className="nutrition-container">
        <header className="nutrition-intro">
          <h2>Plan for your goal weight</h2>
          <p>
            Estimate daily calories and macros with adult energy equations or
            Michael Trotter’s goal-weight shortcut.
          </p>
        </header>

        <fieldset className="nutrition-units nutrition-method">
          <legend className="sr-only">Calculation method</legend>
          {methods.map(({ id, label }) => (
            <label key={id}>
              <input
                type="radio"
                className="sr-only"
                name="nutrition-method"
                checked={method === id}
                onChange={() => {
                  setMethod(id)
                  if (
                    id === 'reel' &&
                    draft.goalWeight !== reelSubmission.goalWeight
                  ) {
                    setReelSubmission({
                      goalWeight: draft.goalWeight,
                      isExample: false,
                    })
                  }
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>

        <div className="nutrition-workspace" data-method={method}>
          <form
            className="nutrition-profile"
            onSubmit={submit}
            autoComplete="off"
            aria-labelledby="nutrition-profile-title"
          >
            <div className="nutrition-profile-heading">
              <h3 id="nutrition-profile-title">
                {reel ? 'Your goal' : 'Your profile'}
              </h3>
              <fieldset className="nutrition-units">
                <legend className="sr-only">Measurement units</legend>
                {(['us', 'metric'] as const).map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      className="sr-only"
                      name="nutrition-units"
                      checked={units === option}
                      onChange={() => setUnits(option)}
                    />
                    <span>{option === 'us' ? 'US' : 'Metric'}</span>
                  </label>
                ))}
              </fieldset>
            </div>

            {reel ? (
              <>
                {measurementField('goalWeight', 'Goal weight')}
                <p className="nutrition-helper nutrition-reel-helper">
                  The reel uses goal weight alone. Metric entries are converted
                  to pounds before calculation.
                </p>
              </>
            ) : (
              <div className="nutrition-fields">
                <label className="nutrition-field">
                  <span>Age</span>
                  <span className="nutrition-number-input">
                    <input
                      type="number"
                      min="19"
                      max="120"
                      required
                      aria-label="Age in years"
                      value={draft.age}
                      onChange={(event) => update('age', event.target.value)}
                    />
                    <span aria-hidden="true">yr</span>
                  </span>
                </label>
                <label className="nutrition-field">
                  <span>Sex used in equation</span>
                  <select
                    value={draft.sex}
                    onChange={(event) =>
                      update('sex', event.target.value as Draft['sex'])
                    }
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                  </select>
                </label>

                <div className="nutrition-wide">
                  {measurementField('height', 'Height')}
                  {units === 'us' && (
                    <p className="nutrition-helper" id="nutrition-height-help">
                      Enter total inches. For example, 5 ft 10 in is 70 in.
                    </p>
                  )}
                </div>
                {measurementField('currentWeight', 'Current weight')}
                {measurementField('goalWeight', 'Goal weight')}

                <label className="nutrition-field nutrition-wide">
                  <span>Daily activity</span>
                  <select
                    aria-describedby="nutrition-activity-help"
                    value={draft.activity}
                    onChange={(event) =>
                      update(
                        'activity',
                        event.target.value as Draft['activity'],
                      )
                    }
                  >
                    {activityLevels.map((level) => (
                      <option key={level.id} value={level.id}>
                        {level.label}
                      </option>
                    ))}
                  </select>
                  <span
                    className="nutrition-helper"
                    id="nutrition-activity-help"
                  >
                    {activity?.detail}
                  </span>
                </label>
                <label className="nutrition-field nutrition-wide">
                  <span>Macro split</span>
                  <select
                    value={draft.split}
                    onChange={(event) =>
                      update('split', event.target.value as MacroSplit)
                    }
                  >
                    {Object.entries(macroSplits).map(([key, option]) => (
                      <option key={key} value={key}>
                        {option.label} · {option.protein}% protein
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <button type="submit" className="nutrition-calculate">
              Calculate targets
            </button>
          </form>

          <section
            className="nutrition-results"
            aria-labelledby="nutrition-results-title"
          >
            <div className="nutrition-results-heading">
              <h3 id="nutrition-results-title" ref={resultsHeading}>
                Daily targets
              </h3>
              <span className="nutrition-result-state">
                {edited
                  ? 'Inputs changed'
                  : isExample
                    ? 'Worked example'
                    : daily
                      ? `${number.format(Number(goalWeight))} ${weightUnit} goal`
                      : reel
                        ? 'Check goal weight'
                        : 'Check profile'}
              </span>
            </div>

            <p className="sr-only" role="status">
              {edited
                ? 'Calculate targets to update the results.'
                : daily
                  ? `${dailyLabel} ${number.format(daily.calories)} calories per day.${goalMaintenance ? ` At goal weight, ${number.format(goalMaintenance.calories)} calories per day.` : ''}${lowReelEstimate ? ' This estimate is below the NIH Body Weight Planner’s minimum.' : ''}`
                  : ''}
            </p>
            {daily ? (
              <>
                <dl className="nutrition-calories">
                  <div>
                    <dt>{dailyLabel}</dt>
                    <dd>
                      <strong>{number.format(daily.calories)}</strong>{' '}
                      <span>kcal/day</span>
                    </dd>
                  </div>
                  {goalMaintenance && (
                    <div>
                      <dt>Maintenance at goal</dt>
                      <dd>
                        <strong>
                          {number.format(goalMaintenance.calories)}
                        </strong>{' '}
                        <span>kcal/day</span>
                      </dd>
                    </div>
                  )}
                </dl>
                {adultTargets ? (
                  <p className="nutrition-baseline">
                    Estimated maintenance today is{' '}
                    <strong>
                      {number.format(adultTargets.currentMaintenance)} kcal/day.
                    </strong>{' '}
                    {adultTargets.offset < 0 &&
                      `Start ${startingAdjustment} kcal/day below that estimate to work toward a lower weight.`}
                    {adultTargets.offset > 0 &&
                      `Start ${startingAdjustment} kcal/day above that estimate to work toward a higher weight.`}
                    {adultTargets.offset === 0 &&
                      'Your goal weight is effectively your current weight.'}
                  </p>
                ) : (
                  <p
                    className={
                      lowReelEstimate
                        ? 'nutrition-baseline nutrition-error'
                        : 'nutrition-baseline'
                    }
                  >
                    {lowReelEstimate
                      ? `This result is below the NIH Body Weight Planner’s ${number.format(reelLowCalorieThreshold)} kcal/day minimum. Use the adult equations for an estimate based on your profile.`
                      : 'The reel gives a single daily intake for body recomposition. Use the adult equations for estimates based on your profile and activity.'}
                  </p>
                )}

                <div className="nutrition-macro-bar" aria-hidden="true">
                  {nutrients.map(({ key }) => (
                    <span
                      key={key}
                      data-nutrient={key}
                      style={{ flexGrow: split[key] }}
                    />
                  ))}
                </div>

                <table className="nutrition-macros">
                  <caption className="sr-only">
                    Daily macronutrient targets in grams
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Macro split</th>
                      <th scope="col">{reel ? 'Daily grams' : 'Starting'}</th>
                      {goalMaintenance && <th scope="col">At goal</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {nutrients.map(({ key, label }) => (
                      <tr key={key}>
                        <th scope="row">
                          <span
                            className="nutrition-swatch"
                            data-nutrient={key}
                            aria-hidden="true"
                          />{' '}
                          {label}{' '}
                          <small>{percentage.format(split[key])}%</small>
                        </th>
                        <td>
                          {number.format(daily[key])} <small>g</small>
                        </td>
                        {goalMaintenance && (
                          <td>
                            {number.format(goalMaintenance[key])}{' '}
                            <small>g</small>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(!reel || edited || isExample) && (
                  <p className="nutrition-result-note">
                    {edited
                      ? 'Showing the previous calculation. Calculate again to use your changes.'
                      : isExample
                        ? reel
                          ? 'Enter your own goal weight to try the formula.'
                          : 'Replace the example profile with your own numbers to calculate your targets.'
                        : 'Use these estimates as a starting point and check them against your weight trend over time.'}
                  </p>
                )}
              </>
            ) : edited ? (
              <p className="nutrition-result-note">
                Calculate again to check your changes.
              </p>
            ) : (
              <p className="nutrition-error" role="alert">
                {resultError}
              </p>
            )}
          </section>
        </div>

        <footer className="nutrition-footnotes">
          <details>
            <summary>How targets are calculated</summary>
            <p>
              The 2023 adult energy equations estimate maintenance twice, using
              your current weight and your goal weight with the same age,
              height, sex, and activity level. Starting targets use a fixed{' '}
              {startingAdjustment} kcal/day adjustment for loss or gain. For a
              goal date or a plan that models changes over time, use the NIH
              Body Weight Planner.
            </p>
            <p>
              The adult equation mode uses macro splits within adult reference
              ranges and rounds calories to the nearest 10. Protein and carbs
              use 4 kcal/g, and fat uses 9 kcal/g in both modes.
            </p>
            <p>
              The reel multiplies goal weight in pounds by 12 for calories and
              assigns 1 g of protein per pound. Fat gets 30% of calories, and
              carbs get the rest. For a 150 lb goal, that gives 1,800 kcal, 150
              g of protein, 60 g of fat, and 165 g of carbs. We round the reel’s
              calories and each macro to whole numbers.
            </p>
            <ul>
              <li>
                <a href="https://www.instagram.com/reel/DgZDx5ERcFN/">
                  Michael Trotter’s body recomposition reel
                </a>
              </li>
              <li>
                <a href="https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html">
                  Energy equations and activity levels
                </a>
              </li>
              <li>
                <a href="https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/reference-values-macronutrients.html">
                  Adult macro reference ranges
                </a>
              </li>
              <li>
                <a href="https://www.niddk.nih.gov/bwp">
                  NIH Body Weight Planner
                </a>
              </li>
            </ul>
          </details>
          <p>
            For adults 19+ outside pregnancy or breastfeeding. Profile inputs
            stay in this browser tab.
          </p>
        </footer>
      </div>
    </div>
  )
}
