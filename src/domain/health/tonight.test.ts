import { describe, expect, it } from 'vitest'
import { debtChange, tonightSentence } from './tonight'

describe('tonightSentence', () => {
  it('talks about paying back debt once there is some', () => {
    expect(tonightSentence('22:40', 70, false)).toBe('In bed by 22:40 to pay back some of this week’s sleep debt.')
  })
  it('keeps the recovery sentence below the threshold', () => {
    expect(tonightSentence('22:40', 9, false)).toBe('In bed by 22:40 to wake recovered.')
    expect(tonightSentence('22:40', 0, false)).toBe('In bed by 22:40 to wake recovered.')
  })
  it('leads with a reached strain target', () => {
    expect(tonightSentence('23:00', 0, true)).toBe('Strain target reached. In bed by 23:00 to wake recovered.')
    expect(tonightSentence('23:00', 40, true)).toMatch(/^Strain target reached\. In bed by 23:00 to pay back/)
  })
})

describe('debtChange', () => {
  it('is null without Monday', () => {
    expect(debtChange(70, null)).toBeNull()
  })
  it('reads up and down in whole minutes', () => {
    expect(debtChange(70, 45)).toEqual({ dir: 'up', min: 25 })
    expect(debtChange(30.4, 45.2)).toEqual({ dir: 'down', min: 15 })
  })
  it('calls small moves the same', () => {
    expect(debtChange(70, 66)).toEqual({ dir: 'same', min: 0 })
    expect(debtChange(0, 0)).toEqual({ dir: 'same', min: 0 })
  })
})
