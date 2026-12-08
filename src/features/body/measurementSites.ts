import type { MeasurementSite } from '../../db/types'

export const SITE_LABEL: Record<MeasurementSite, string> = {
  waist: 'Waist',
  chest: 'Chest',
  hips: 'Hips',
  neck: 'Neck',
  shoulders: 'Shoulders',
  arm_left: 'Left arm',
  arm_right: 'Right arm',
  thigh_left: 'Left thigh',
  thigh_right: 'Right thigh',
  calf_left: 'Left calf',
  calf_right: 'Right calf',
}

export const cm1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1)
