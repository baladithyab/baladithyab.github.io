export const activityLevels = [
  {
    id: 'inactive',
    label: 'Inactive',
    detail: 'Mostly routine daily movement.',
  },
  {
    id: 'lowActive',
    label: 'Low active',
    detail: 'Daily routine plus regular brisk walking or similar activity.',
  },
  {
    id: 'active',
    label: 'Active',
    detail: 'Daily routine plus substantial moderate activity most days.',
  },
  {
    id: 'veryActive',
    label: 'Very active',
    detail:
      'Daily routine plus sustained, demanding exercise or physical work.',
  },
] as const

export const macroSplits = {
  balanced: { label: 'Balanced', protein: 20, carbs: 50, fat: 30 },
  higherProtein: { label: 'Higher protein', protein: 30, carbs: 45, fat: 25 },
} as const

type Activity = (typeof activityLevels)[number]['id']
type Sex = 'female' | 'male'
export type MacroSplit = keyof typeof macroSplits
export type Units = 'us' | 'metric'

export interface NutritionProfile {
  age: number
  sex: Sex
  height: number
  currentWeight: number
  goalWeight: number
  activity: Activity
  units: Units
  split: MacroSplit
}

// Dietary Reference Intakes for Energy (2023), table S-3.
// Coefficients are intercept, age in years, height in cm, and weight in kg.
const energyEquations = {
  male: {
    inactive: [753.07, -10.83, 6.5, 14.1],
    lowActive: [581.47, -10.83, 8.3, 14.94],
    active: [1004.82, -10.83, 6.52, 15.91],
    veryActive: [-517.88, -10.83, 15.61, 19.11],
  },
  female: {
    inactive: [584.9, -7.01, 5.72, 11.71],
    lowActive: [575.77, -7.01, 6.6, 12.14],
    active: [710.25, -7.01, 6.54, 12.34],
    veryActive: [511.83, -7.01, 9.07, 12.56],
  },
} as const

export const metricPerUnit = { height: 2.54, weight: 0.45359237 } as const
export const startingAdjustment = 300
export const reelLowCalorieThreshold = 1000

const reelCaloriesPerPound = 12
const reelProteinPerPound = 1
const reelProteinPercent =
  (reelProteinPerPound * 4 * 100) / reelCaloriesPerPound

export const reelMacroSplit = {
  protein: reelProteinPercent,
  carbs: 100 - 30 - reelProteinPercent,
  fat: 30,
}

function dailyTargets(calories: number, split: MacroSplit) {
  const { protein, carbs, fat } = macroSplits[split]
  const rounded = Math.round(calories / 10) * 10

  return {
    calories: rounded,
    protein: Math.round((rounded * protein) / 400),
    carbs: Math.round((rounded * carbs) / 400),
    fat: Math.round((rounded * fat) / 900),
  }
}

function inRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max
}

export function calculateReelTargets(goalWeight: number, units: Units) {
  const goalKg = units === 'us' ? goalWeight * metricPerUnit.weight : goalWeight
  if (!inRange(goalKg, 25, 500)) {
    return {
      error:
        'Enter a goal weight between 25 and 500 kg (about 55.1 to 1,102.3 lb).',
    } as const
  }

  const goalPounds =
    units === 'us' ? goalWeight : goalWeight / metricPerUnit.weight
  const calories = goalPounds * reelCaloriesPerPound
  const protein = goalPounds * reelProteinPerPound
  const fatCalories = (calories * reelMacroSplit.fat) / 100
  const roundedCalories = Math.round(calories)

  return {
    belowCalorieThreshold: roundedCalories < reelLowCalorieThreshold,
    targets: {
      calories: roundedCalories,
      protein: Math.round(protein),
      carbs: Math.round((calories - protein * 4 - fatCalories) / 4),
      fat: Math.round(fatCalories / 9),
    },
  } as const
}

export function calculateNutritionTargets(profile: NutritionProfile) {
  const { age, sex, activity, units, split } = profile
  const height = profile.height * (units === 'us' ? metricPerUnit.height : 1)
  const weightFactor = units === 'us' ? metricPerUnit.weight : 1
  const currentWeight = profile.currentWeight * weightFactor
  const goalWeight = profile.goalWeight * weightFactor

  if (!Number.isInteger(age) || !inRange(age, 19, 120)) {
    return { error: 'Enter a whole-number age from 19 to 120.' } as const
  }
  if (!inRange(height, 100, 250)) {
    return {
      error: 'Enter a height between 100 and 250 cm (about 39.4 to 98.4 in).',
    } as const
  }
  if (!inRange(currentWeight, 25, 500) || !inRange(goalWeight, 25, 500)) {
    return {
      error:
        'Enter both weights between 25 and 500 kg (about 55.1 to 1,102.3 lb).',
    } as const
  }

  const heightMetersSquared = (height / 100) ** 2
  if (Math.min(currentWeight, goalWeight) / heightMetersSquared < 18.5) {
    return {
      error:
        'The current or goal weight gives a BMI below 18.5. A healthcare professional can help set an appropriate target.',
    } as const
  }

  const [intercept, ageFactor, heightFactor, weightCoefficient] =
    energyEquations[sex][activity]
  const base = intercept + ageFactor * age + heightFactor * height
  const currentMaintenance = base + weightCoefficient * currentWeight
  const weightChange = goalWeight - currentWeight
  // Treat a difference smaller than the unit switcher's display precision as maintenance.
  const offset =
    Math.abs(weightChange) < 0.01
      ? 0
      : Math.sign(weightChange) * startingAdjustment
  const goalMaintenance =
    offset === 0 ? currentMaintenance : base + weightCoefficient * goalWeight
  const startCalories = currentMaintenance + offset
  const calorieFloor = sex === 'female' ? 1200 : 1500

  if (
    Math.min(startCalories, currentMaintenance, goalMaintenance) < calorieFloor
  ) {
    return {
      error: `An estimate falls below this lab’s ${calorieFloor.toLocaleString('en-US')} kcal/day cutoff. A healthcare professional can help set an appropriate target.`,
    } as const
  }

  return {
    targets: {
      start: dailyTargets(startCalories, split),
      goal: dailyTargets(goalMaintenance, split),
      currentMaintenance: Math.round(currentMaintenance / 10) * 10,
      offset,
    },
  } as const
}
