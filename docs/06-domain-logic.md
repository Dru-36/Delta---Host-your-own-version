# 6. Domain logic

Every number Delta shows comes from pure functions in [`src/domain/`](../src/domain/), each with unit tests. None of them touch React or the database, and none of their results are stored. Change a formula and all history follows.

Tunable constants live in two files: [`src/domain/config.ts`](../src/domain/config.ts) (training, streak, sync) and [`src/domain/health/config.ts`](../src/domain/health/config.ts) (health scoring). Change a number there, not inline.

## Dates

[`dates.ts`](../src/domain/dates.ts). A day is a local calendar date string, `YYYY-MM-DD` (`LocalDate`). `toLocalDate()` and `addDays()` are the most-used functions in the codebase. A workout belongs to the date it *started*. A health row's date is the night that ended that morning.

## Training

### Volume and working sets
[`volume.ts`](../src/domain/workout/volume.ts), [`sets.ts`](../src/domain/workout/sets.ts)
- Set volume = kg × reps. Warm-ups count zero. Bodyweight sets count only added load (assisted sets count zero). Cardio has no volume.
- A **working set** is a completed, non-warm-up set. It's the unit for "sets per muscle" and the heat map.

### Estimated one-rep max
[`e1rm.ts`](../src/domain/workout/e1rm.ts)

```
e1RM = weight × (1 + reps / 30)        Epley, only for 1–12 reps
```

### Records
[`prs.ts`](../src/domain/workout/prs.ts)

| Tracking type | Records |
|---|---|
| Weight and reps | Heaviest weight, Best est. 1RM, Most reps at weight, Best set volume |
| Bodyweight | Most reps, Heaviest added weight |
| Cardio | Longest distance, Longest duration |

`prTimeline()` walks an exercise's completed sets in the order they were done. Warm-ups never count. A record only breaks when there was an earlier value to beat, so nothing is flagged in an exercise's first session; that session sets the baseline.

### Previous values
[`previousValues.ts`](../src/domain/workout/previousValues.ts). Each set row shows the same set number from the most recent session that contained the exercise, whatever routine it came from. Warm-ups match warm-ups; working sets match working sets.

### Progression
[`progression.ts`](../src/domain/workout/progression.ts), [`overload.ts`](../src/domain/workout/overload.ts), [`effort.ts`](../src/domain/workout/effort.ts). `nextSession()` gives each set a target to beat and one sentence on why.

| Rule | Logic | Config |
|---|---|---|
| Double (default; the only rule for bodyweight and cardio) | Reps climb by one each session up to the top of the range. When every working set hits the top, weight goes up one step and reps reset to the bottom. Without a routine range: 8–12. | `OVERLOAD` |
| Linear | Same reps each session. Hit them on every set and weight goes up one step; miss one and it stays. | `KEYPAD.weightStepKg` = 2.5 |
| Off | Targets are last time's values. | — |
| Effort bonus | If every working set reached the top of the range with 3 or more reps in reserve, the next weight goes up two steps instead of one. | `EFFORT` |

### Stall and deload
[`stall.ts`](../src/domain/workout/stall.ts). A lift has stalled when the best e1RM of its last 3 sessions hasn't beaten the best of the 3 before, while you're still lifting at 95% or more of that weight. The suggested deload is 90% of the last working weight. Config `STALL`.

### Plates and warm-ups
[`plates.ts`](../src/domain/workout/plates.ts), [`warmups.ts`](../src/domain/workout/warmups.ts), [`gym.ts`](../src/domain/workout/gym.ts)
- **Plates per side:** greedy from the heaviest plate your gym has (Settings › Gym; default bar 20 kg, plates 25, 20, 15, 10, 5, 2.5, 1.25).
- **Warm-ups, barbell:** empty bar × 10, then 40% × 5, 60% × 3, 80% × 2 of the working weight. **Other equipment:** 50% × 8, 75% × 4. Weights round down to the 2.5 kg step.

### Finish summary
[`summary.ts`](../src/domain/workout/summary.ts)
- **Comparable session:** a routine session compares with the last run of the same routine. A session without a routine compares with the latest earlier one sharing at least half the exercises of whichever of the two has more.
- **Level:** a change within 3% reads as level. Volume up is "better"; down is shown muted, never alarming.

### Muscles worked
[`MuscleMap.tsx`](../src/components/MuscleMap.tsx), [`muscleMapShade.ts`](../src/components/muscleMapShade.ts). Working sets per muscle, with each secondary muscle credited half a set (`MUSCLES.secondaryWeight`). Shading steps: 0, 1–4, 5–9, 10+.

## Streak

[`streak.ts`](../src/domain/streak.ts), config `STREAK`.

| Day status | When | Keeps the streak |
|---|---|---|
| Trained | A finished Delta workout started that day, or a visible Fitbit workout of 20+ active minutes not matched to a Delta session | Yes |
| Rest | Marked as rest; at most 2 per Monday–Sunday week | Yes |
| Freeze | One of the first 2 missed days of the calendar month (they don't carry over) | Yes |
| Missed | None of the above, and the day is over | No |
| Open | Today, not yet trained or rested | Doesn't break it until midnight |

The **current streak** is the run of kept days ending today (if kept) or yesterday. The **best streak** is the longest run over all history. Both count back through all existing data.

## Body

### Trend weight
[`src/domain/body/maintenance.ts`](../src/domain/body/maintenance.ts), [`weighIns.ts`](../src/domain/body/weighIns.ts)

```
trend_t = trend_(t−1) + 0.1 × (weight_t − trend_(t−1))
```

An exponentially weighted moving average starting at the first weigh-in. A day without a weigh-in carries the trend forward. A typed weigh-in wins over a Fitbit scale reading for the same day.

### Measurements
[`measurements.ts`](../src/domain/body/measurements.ts): latest value per site and change over a range.

### Body fat
[`bodyFat.ts`](../src/domain/body/bodyFat.ts). The latest `health_day.body_fat_pct` on or within 30 days before the date. Its change compares with the latest reading 25–35 days before that one; without one, no change is shown. A fall is "better" (`text-beat`); a rise is muted.

### Adaptive maintenance (dormant)
Still in `maintenance.ts` with its tests, unused since food left Delta: Mifflin-St Jeor × activity factor as a start, then every week, `maintenance += clamp(0.5 × (measured − maintenance), −150, +150)`, where measured expenditure = average intake − (trend change × 7,700 / 21) over the last 21 days. Requires 14 complete food days and 10 weigh-ins. Full spec in the PRD, Technical decision 4.

## Health scores

Entry point: `scoreDay()` and `scoreTrend()` in [`src/domain/health/index.ts`](../src/domain/health/index.ts). Same rows in, same scores out. Ported from Pulse with the fixes from Pulse's own evidence reviews; credits in `NOTICE`.

### Personal baselines
[`baselines.ts`](../src/domain/health/baselines.ts). Each signal (HRV on a log scale, resting HR, breathing rate, skin temperature, SpO₂) gets a centre and spread from a winsorised exponentially weighted average:
- Half-life 14 nights for the centre, 21 for the spread. Values are clipped to centre ± 3 spreads; once settled, anything beyond 5 spreads is rejected.
- Usable after 4 accepted nights, trusted after 14. Faster adaptation for the first 8 nights.
- Three rejections in a row on the same side re-seed the baseline at the new level, so a real change (new medication, altitude) isn't fought forever.
- Each signal has a minimum spread, so a very stable signal doesn't turn tiny wobbles into big scores. σ = 1.253 × spread.

### Recovery (0–100%)
[`recovery.ts`](../src/domain/health/recovery.ts)
1. Each term is a z-score against its baseline: HRV (higher is better), resting HR and breathing (lower is better), sleep performance ((perf − 0.85) / 0.12), skin temperature (costs points only above 1σ of warming).
2. Weighted sum: **HRV 55%, resting HR 20%, sleep 15%, breathing 5%, skin temperature 5%**. Missing terms drop out and the rest renormalise.
3. `Recovery = 100 / (1 + e^(−1.6 × (Z + 0.2)))`, so an ordinary night (Z = 0) scores about 58.
4. Bands: **red below 34, yellow below 67, green from 67.** A word and the number always accompany the colour.
5. "Calibrating" until 7 accepted HRV nights.
6. **Drivers:** each term's contribution is the score minus the score with that term at baseline ("HRV below your usual: −11").

### Sleep (0–100%)
[`sleep.ts`](../src/domain/health/sleep.ts), [`sleepRegularity.ts`](../src/domain/health/sleepRegularity.ts), [`sleepPlanner.ts`](../src/domain/health/sleepPlanner.ts), [`sleepTimeline.ts`](../src/domain/health/sleepTimeline.ts)
- **Performance** = duration against need 50%, efficiency 20%, restorative sleep (deep + REM, aiming for half of sleep) 20%, consistency 10%. Restorative drops out on nights without stages; consistency without a regularity score.
- **Sleep need:** your setting in Settings › Profile, otherwise personal from the last 28 nights (after 7), with a floor by age (9 h under 18, 8 h adult, 7.5 h from 65) and a cap of 9.5 h.
- **Sleep debt** = max(0, 0.8 × yesterday's debt + need − slept), over 14 nights; below 10 minutes clears.
- **Regularity:** the Sleep Regularity Index over 7 noon-to-noon days, needing 5 with sleep.
- **Planner:** tonight's bedtime for 100%, 85% and 70% of need, from your usual wake time and efficiency (14 nights), adding 0.05 h per strain point above your 28-day mean and repaying 20% of debt (at most 60 minutes).

### Strain (0–21)
[`strain.ts`](../src/domain/health/strain.ts), [`strainTarget.ts`](../src/domain/health/strainTarget.ts)
- From Google's daily minutes in each heart-rate zone, not the minute stream. Each zone's minutes are weighted by the average Edwards weight of its band: light 0, moderate 0.5, vigorous 2.8, peak ≈ 4.67. That's TRIMP.
- `Strain = 21 × ln(TRIMP + 1) / ln(7201)`: a full day in the top zone would be 21.
- **Target band:** your 28-day mean strain times a multiplier by today's Recovery (green 1.0–1.25, yellow 0.8–1.0, red 0.5–0.75), kept within 4–19 and at least 2 wide. Before 14 days of strain: green 14–18, yellow 10–14, red 6–10. If the last 7 days' load is over 1.3× the previous 21's, the band is capped.

### Health Monitor
[`healthMonitor.ts`](../src/domain/health/healthMonitor.ts). Five vitals (resting HR, HRV, breathing, SpO₂, skin temperature) are each in range or out. Range: Google's personal range where it gives one, otherwise baseline ± 2σ. SpO₂ below 95% is low whatever the range.

### Fitness level
[`fitnessLevel.ts`](../src/domain/health/fitnessLevel.ts), [`vo2Estimate.ts`](../src/domain/health/vo2Estimate.ts)
- The newest VO₂ max within a year (stale after 90 days), placed in FRIEND registry percentiles for your age and sex: poor below 20th, fair, good from 40th, excellent from 60th, superior from 80th.
- **Without a measured VO₂ max** (the Fitbit Air has no GPS, so Google only measures one after a phone-tracked run): `VO₂ ≈ 15.3 × HRmax / HRrest` (Uth 2004), with `HRmax = 208 − 0.7 × age` (Tanaka 2001) and HRrest the median of the last 7 days. Labelled as an estimate.

### Pulse Age
[`healthspan.ts`](../src/domain/health/healthspan.ts), [`pulseAgeWeeks.ts`](../src/domain/health/pulseAgeWeeks.ts). An estimated age from resting HR, sleep hours, sleep regularity, steps, weekly moderate and vigorous zone minutes, weekly strength-training minutes, lean mass (from weight and body fat), and VO₂ max (weight 0.5, since resting HR is already a term). Each is compared with a reference value as a hazard ratio on a Gompertz curve (risk doubles every 8 years), clamped to ±15 years. Needs 20 days and 5 terms over 180 days. **Pace of ageing** compares the last 30 days.

### Coach line and Tonight
[`coach.ts`](../src/domain/health/coach.ts), [`tonight.ts`](../src/domain/health/tonight.ts). Before 18:00 (`EVENING_HOUR`), one sentence for Today from Recovery and the Strain target, for example "Recovered. Aim for 10–13 strain; go for the top set." From 18:00, the bedtime for 100% of tonight's need; when sleep debt is 10 minutes or more the sentence says it pays some back. The card also shows the debt (or "None · Fully paid back"), its change against Monday's debt (under 5 minutes reads as "Same"; not shown on a Monday) and the 85% bedtime.

### Activity
[`activity.ts`](../src/domain/health/activity.ts), config `ACTIVITY`.
- **Goal:** `profile.steps_goal` when it's within 1,000–100,000, otherwise 10,000. Met at exactly the goal.
- **Usual:** the mean steps of up to 30 days before the date that have steps (the date itself excluded), rounded to 100. Needs 7 such days.
- **Zone minutes:** Active Zone Minutes summed from Monday through the date, against 150 a week.
- **Week chart:** Monday to Sunday of the date's week; days after today are empty.

## Energy

[`src/domain/health/energy.ts`](../src/domain/health/energy.ts)
- **Eaten:** the Fitbit food log for the day. **Burned:** Google's total calories. **Balance** = eaten − burned (negative is a deficit). Today is partial.
- **Burned split:** resting = total − active; workouts = that day's Fitbit workout calories; other = active − workouts.
- **Week check:** over days with at least 1,000 kcal logged and burned data (5 needed), the summed balance ÷ 7,700 gives an implied weight change. Compared with the trend weight change over the same span: within 0.2 kg they "agree"; otherwise the screen says which way Fitbit's burned estimate looks off and the daily calorie gap (rounded to 50) that would close it.
