import { describe, expect, it } from 'vitest'
import { displayUnitsCacheKey, estimateReaderBarDisplayUnits } from './menuBarMeasure'
import { maxBodyCharsForDisplay } from './trayTitle'

describe('menuBarMeasure', () => {
  it('buckets display units for stable cache keys', () => {
    expect(displayUnitsCacheKey(71)).toBe(72)
    expect(displayUnitsCacheKey(73)).toBe(72)
  })

  it('estimates reader bar display units from width, font size, and measured metrics', () => {
    const narrow = estimateReaderBarDisplayUnits(260, 13)
    const mid = estimateReaderBarDisplayUnits(420, 13)
    const wide = estimateReaderBarDisplayUnits(620, 13)
    const largerFont = estimateReaderBarDisplayUnits(420, 18)
    const smallerFont = estimateReaderBarDisplayUnits(420, 12)
    expect(narrow).toBeGreaterThanOrEqual(24)
    expect(mid).toBeGreaterThanOrEqual(54)
    expect(mid).toBeLessThanOrEqual(62)
    expect(wide).toBeGreaterThan(narrow)
    expect(smallerFont).toBeGreaterThan(largerFont)

    const measuredExact = estimateReaderBarDisplayUnits(411, 13, {
      availPx: 389,
      cjkPx: 13
    })
    expect(measuredExact).toBe(58)
  })
})

describe('adaptive body chars from display width', () => {
  it('allows more chars when display budget is wider', () => {
    const suffix = '·完'
    const narrow = maxBodyCharsForDisplay(suffix, 40, 120)
    const wide = maxBodyCharsForDisplay(suffix, 44, 120)
    expect(wide).toBeGreaterThanOrEqual(narrow)
    expect(wide).toBeGreaterThanOrEqual(18)
  })
})
