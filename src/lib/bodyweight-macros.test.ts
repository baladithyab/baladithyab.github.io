import { describe, expect, it } from 'vitest'
import {
  calculateNutritionTargets,
  calculateReelTargets,
  type NutritionProfile,
} from './bodyweight-macros'

const profile: NutritionProfile = {
  age: 35,
  sex: 'male',
  activity: 'lowActive',
  height: 175,
  currentWeight: 80,
  goalWeight: 75,
  units: 'metric',
  split: 'balanced',
}

describe('bodyweight and macro targets', () => {
  it.each([
    ['male', 'inactive', 2640],
    ['male', 'lowActive', 2850],
    ['male', 'active', 3040],
    ['male', 'veryActive', 3360],
    ['female', 'inactive', 2280],
    ['female', 'lowActive', 2460],
    ['female', 'active', 2600],
    ['female', 'veryActive', 2860],
  ] as const)(
    'applies the %s %s maintenance equation',
    (sex, activity, expected) => {
      const { targets } = calculateNutritionTargets({
        ...profile,
        sex,
        activity,
      })
      expect(targets?.currentMaintenance).toBe(expected)
    },
  )

  it('uses current weight for the starting target and goal weight for maintenance', () => {
    // The published equation gives 2,850.12 kcal at 80 kg and 2,775.42 kcal at 75 kg.
    expect(calculateNutritionTargets(profile).targets).toEqual({
      currentMaintenance: 2850,
      offset: -300,
      start: { calories: 2550, protein: 128, carbs: 319, fat: 85 },
      goal: { calories: 2780, protein: 139, carbs: 348, fat: 93 },
    })
  })

  it('adds calories for weight gain and applies the chosen macro split', () => {
    const { targets } = calculateNutritionTargets({
      ...profile,
      goalWeight: 85,
      split: 'higherProtein',
    })
    expect(targets?.offset).toBe(300)
    expect(targets?.start).toEqual({
      calories: 3150,
      protein: 236,
      carbs: 354,
      fat: 88,
    })
    expect(targets?.goal.calories).toBe(2920)
  })

  it('uses the same targets when current and goal weights match', () => {
    const { targets } = calculateNutritionTargets({
      ...profile,
      goalWeight: 80,
    })
    expect(targets?.offset).toBe(0)
    expect(targets?.start).toEqual(targets?.goal)
  })

  it('treats a goal rounded by a unit conversion as maintenance', () => {
    const { targets } = calculateNutritionTargets({
      ...profile,
      currentWeight: 83.91458845,
      goalWeight: 83.91,
    })
    expect(targets?.offset).toBe(0)
    expect(targets?.start).toEqual(targets?.goal)
  })

  it('gives equivalent estimates for metric and US measurements', () => {
    const us = {
      ...profile,
      units: 'us',
      height: 70,
      currentWeight: 185,
      goalWeight: 165,
    } as const
    const metric = {
      ...profile,
      height: 177.8,
      currentWeight: 83.91458845,
      goalWeight: 74.84274105,
    }
    expect(calculateNutritionTargets(us)).toEqual(
      calculateNutritionTargets(metric),
    )
  })

  it('withholds results for invalid or out-of-scope profiles', () => {
    expect(calculateNutritionTargets({ ...profile, age: 18 }).error).toContain(
      'age',
    )
    expect(
      calculateNutritionTargets({ ...profile, height: Infinity }).error,
    ).toContain('height')
    expect(
      calculateNutritionTargets({ ...profile, currentWeight: 0 }).error,
    ).toContain('weights')
    expect(
      calculateNutritionTargets({ ...profile, goalWeight: 50 }).error,
    ).toContain('BMI')
    expect(
      calculateNutritionTargets({
        ...profile,
        age: 75,
        sex: 'female',
        activity: 'inactive',
        height: 150,
        currentWeight: 45,
        goalWeight: 43,
      }).error,
    ).toContain('1,200 kcal/day cutoff')
  })
})

describe('reel formula', () => {
  it('reproduces the reel’s 150 lb example', () => {
    expect(calculateReelTargets(150, 'us')).toEqual({
      belowCalorieThreshold: false,
      targets: { calories: 1800, protein: 150, carbs: 165, fat: 60 },
    })
  })

  it('converts kilograms to pounds before applying the formula', () => {
    expect(calculateReelTargets(68.0388555, 'metric')).toEqual(
      calculateReelTargets(150, 'us'),
    )
  })

  it('rounds grams after allocating calories', () => {
    expect(calculateReelTargets(162.5, 'us').targets).toEqual({
      calories: 1950,
      protein: 163,
      carbs: 179,
      fat: 65,
    })
  })

  it('flags low outputs and rejects invalid weights', () => {
    expect(calculateReelTargets(80, 'us')).toMatchObject({
      belowCalorieThreshold: true,
      targets: { calories: 960 },
    })
    for (const weight of [0, NaN, Infinity, 501]) {
      expect(calculateReelTargets(weight, 'metric').error).toContain(
        'goal weight',
      )
    }
  })
})
