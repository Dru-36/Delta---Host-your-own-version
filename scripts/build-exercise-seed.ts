// Builds seed/exercises.json from free-exercise-db (The Unlicense, public domain).
// Run: node scripts/build-exercise-seed.ts  (fetches the dataset from GitHub)

import { writeFileSync } from 'node:fs'

const SOURCE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'

interface SourceExercise {
  id: string
  name: string
  category: string
  equipment: string | null
  level: string
  primaryMuscles: string[]
  secondaryMuscles: string[]
}

type TrackingType = 'weight_reps' | 'bodyweight' | 'cardio'

// Popular exercises get a clean "Movement (Equipment)" name so search finds them easily.
// Every key must exist in the dataset; the script fails otherwise.
const RENAMES: Record<string, string> = {
  // Chest
  'Barbell Bench Press - Medium Grip': 'Bench Press (Barbell)',
  'Barbell Incline Bench Press - Medium Grip': 'Incline Bench Press (Barbell)',
  'Decline Barbell Bench Press': 'Decline Bench Press (Barbell)',
  'Dumbbell Bench Press': 'Bench Press (Dumbbell)',
  'Incline Dumbbell Press': 'Incline Bench Press (Dumbbell)',
  'Decline Dumbbell Bench Press': 'Decline Bench Press (Dumbbell)',
  'Smith Machine Bench Press': 'Bench Press (Smith Machine)',
  'Smith Machine Incline Bench Press': 'Incline Bench Press (Smith Machine)',
  'Machine Bench Press': 'Chest Press (Machine)',
  'Leverage Incline Chest Press': 'Incline Chest Press (Machine)',
  'Dumbbell Flyes': 'Chest Fly (Dumbbell)',
  'Incline Dumbbell Flyes': 'Incline Chest Fly (Dumbbell)',
  Butterfly: 'Pec Deck (Machine)',
  'Cable Crossover': 'Cable Crossover',
  'Low Cable Crossover': 'Low-to-High Cable Fly',
  'Flat Bench Cable Flyes': 'Chest Fly (Cable)',
  'Incline Cable Flye': 'Incline Chest Fly (Cable)',
  Pushups: 'Push-Up',
  'Push-Up Wide': 'Wide Push-Up',
  'Incline Push-Up': 'Incline Push-Up',
  'Decline Push-Up': 'Decline Push-Up',
  'Dips - Chest Version': 'Chest Dip',
  'Straight-Arm Dumbbell Pullover': 'Pullover (Dumbbell)',
  // Back
  Pullups: 'Pull-Up',
  'Chin-Up': 'Chin-Up',
  'Band Assisted Pull-Up': 'Assisted Pull-Up (Band)',
  'Wide-Grip Lat Pulldown': 'Lat Pulldown (Wide Grip)',
  'Close-Grip Front Lat Pulldown': 'Lat Pulldown (Close Grip)',
  'V-Bar Pulldown': 'Lat Pulldown (V-Bar)',
  'Underhand Cable Pulldowns': 'Lat Pulldown (Underhand)',
  'One Arm Lat Pulldown': 'Single-Arm Lat Pulldown',
  'Straight-Arm Pulldown': 'Straight-Arm Pulldown (Cable)',
  'Rope Straight-Arm Pulldown': 'Straight-Arm Pulldown (Rope)',
  'Seated Cable Rows': 'Seated Cable Row',
  'Seated One-arm Cable Pulley Rows': 'Single-Arm Cable Row',
  'Bent Over Barbell Row': 'Bent-Over Row (Barbell)',
  'Reverse Grip Bent-Over Rows': 'Underhand Row (Barbell)',
  'One-Arm Dumbbell Row': 'Single-Arm Row (Dumbbell)',
  'Bent Over Two-Dumbbell Row': 'Bent-Over Row (Dumbbell)',
  'Dumbbell Incline Row': 'Chest-Supported Row (Dumbbell)',
  'T-Bar Row with Handle': 'T-Bar Row',
  'Lying T-Bar Row': 'Chest-Supported T-Bar Row',
  'Leverage Iso Row': 'Row (Machine)',
  'Leverage High Row': 'High Row (Machine)',
  'Inverted Row': 'Inverted Row',
  'Smith Machine Bent Over Row': 'Bent-Over Row (Smith Machine)',
  'Barbell Deadlift': 'Deadlift (Barbell)',
  'Sumo Deadlift': 'Sumo Deadlift',
  'Trap Bar Deadlift': 'Trap Bar Deadlift',
  'Rack Pulls': 'Rack Pull',
  'Hyperextensions (Back Extensions)': 'Back Extension',
  'Good Morning': 'Good Morning (Barbell)',
  // Shoulders
  'Standing Military Press': 'Overhead Press (Barbell)',
  'Seated Barbell Military Press': 'Seated Overhead Press (Barbell)',
  'Dumbbell Shoulder Press': 'Shoulder Press (Dumbbell)',
  'Seated Dumbbell Press': 'Seated Shoulder Press (Dumbbell)',
  'Arnold Dumbbell Press': 'Arnold Press (Dumbbell)',
  'Machine Shoulder (Military) Press': 'Shoulder Press (Machine)',
  'Smith Machine Overhead Shoulder Press': 'Shoulder Press (Smith Machine)',
  'Push Press': 'Push Press',
  'Side Lateral Raise': 'Lateral Raise (Dumbbell)',
  'Seated Side Lateral Raise': 'Seated Lateral Raise (Dumbbell)',
  'Cable Seated Lateral Raise': 'Lateral Raise (Cable)',
  'Front Dumbbell Raise': 'Front Raise (Dumbbell)',
  'Front Cable Raise': 'Front Raise (Cable)',
  'Front Plate Raise': 'Front Raise (Plate)',
  'Reverse Flyes': 'Rear Delt Fly (Dumbbell)',
  'Reverse Machine Flyes': 'Rear Delt Fly (Machine)',
  'Cable Rear Delt Fly': 'Rear Delt Fly (Cable)',
  'Face Pull': 'Face Pull',
  'Upright Barbell Row': 'Upright Row (Barbell)',
  'Upright Cable Row': 'Upright Row (Cable)',
  'Band Pull Apart': 'Band Pull-Apart',
  'External Rotation with Cable': 'External Rotation (Cable)',
  // Traps
  'Barbell Shrug': 'Shrug (Barbell)',
  'Dumbbell Shrug': 'Shrug (Dumbbell)',
  'Cable Shrugs': 'Shrug (Cable)',
  // Biceps
  'Barbell Curl': 'Bicep Curl (Barbell)',
  'EZ-Bar Curl': 'Bicep Curl (EZ Bar)',
  'Dumbbell Bicep Curl': 'Bicep Curl (Dumbbell)',
  'Dumbbell Alternate Bicep Curl': 'Alternating Bicep Curl (Dumbbell)',
  'Hammer Curls': 'Hammer Curl (Dumbbell)',
  'Cable Hammer Curls - Rope Attachment': 'Hammer Curl (Cable Rope)',
  'Incline Dumbbell Curl': 'Incline Curl (Dumbbell)',
  'Preacher Curl': 'Preacher Curl (Barbell)',
  'Machine Preacher Curls': 'Preacher Curl (Machine)',
  'One Arm Dumbbell Preacher Curl': 'Preacher Curl (Dumbbell)',
  'Concentration Curls': 'Concentration Curl (Dumbbell)',
  'Standing Biceps Cable Curl': 'Bicep Curl (Cable)',
  'Overhead Cable Curl': 'Overhead Curl (Cable)',
  'Spider Curl': 'Spider Curl',
  'Reverse Barbell Curl': 'Reverse Curl (Barbell)',
  'Zottman Curl': 'Zottman Curl (Dumbbell)',
  'Drag Curl': 'Drag Curl (Barbell)',
  // Triceps
  'Triceps Pushdown': 'Triceps Pushdown (Bar)',
  'Triceps Pushdown - Rope Attachment': 'Triceps Pushdown (Rope)',
  'Triceps Pushdown - V-Bar Attachment': 'Triceps Pushdown (V-Bar)',
  'Reverse Grip Triceps Pushdown': 'Reverse-Grip Triceps Pushdown',
  'Triceps Overhead Extension with Rope': 'Overhead Triceps Extension (Cable)',
  'Cable One Arm Tricep Extension': 'Single-Arm Triceps Extension (Cable)',
  'EZ-Bar Skullcrusher': 'Skull Crusher (EZ Bar)',
  'Lying Triceps Press': 'Skull Crusher (Barbell)',
  'Lying Dumbbell Tricep Extension': 'Skull Crusher (Dumbbell)',
  'Standing Dumbbell Triceps Extension': 'Overhead Triceps Extension (Dumbbell)',
  'Seated Triceps Press': 'Seated Overhead Triceps Extension (Dumbbell)',
  'Tricep Dumbbell Kickback': 'Triceps Kickback (Dumbbell)',
  'Close-Grip Barbell Bench Press': 'Close-Grip Bench Press (Barbell)',
  'JM Press': 'JM Press',
  'Dips - Triceps Version': 'Triceps Dip',
  'Bench Dips': 'Bench Dip',
  'Machine Triceps Extension': 'Triceps Extension (Machine)',
  'Dip Machine': 'Dip (Machine)',
  'Push-Ups - Close Triceps Position': 'Close-Grip Push-Up',
  // Quads
  'Barbell Squat': 'Back Squat (Barbell)',
  'Front Squat (Clean Grip)': 'Front Squat (Barbell)',
  'Goblet Squat': 'Goblet Squat',
  'Dumbbell Squat': 'Squat (Dumbbell)',
  'Smith Machine Squat': 'Squat (Smith Machine)',
  'Hack Squat': 'Hack Squat (Machine)',
  'Box Squat': 'Box Squat (Barbell)',
  'Bodyweight Squat': 'Bodyweight Squat',
  'Leg Press': 'Leg Press',
  'Leg Extensions': 'Leg Extension',
  'Dumbbell Lunges': 'Lunge (Dumbbell)',
  'Barbell Lunge': 'Lunge (Barbell)',
  'Barbell Walking Lunge': 'Walking Lunge (Barbell)',
  'Bodyweight Walking Lunge': 'Walking Lunge (Bodyweight)',
  'Dumbbell Rear Lunge': 'Reverse Lunge (Dumbbell)',
  'Split Squat with Dumbbells': 'Bulgarian Split Squat (Dumbbell)',
  'Smith Single-Leg Split Squat': 'Split Squat (Smith Machine)',
  'Dumbbell Step Ups': 'Step-Up (Dumbbell)',
  'Barbell Step Ups': 'Step-Up (Barbell)',
  // Hamstrings and glutes
  'Romanian Deadlift': 'Romanian Deadlift (Barbell)',
  'Stiff-Legged Barbell Deadlift': 'Stiff-Leg Deadlift (Barbell)',
  'Stiff-Legged Dumbbell Deadlift': 'Stiff-Leg Deadlift (Dumbbell)',
  'Lying Leg Curls': 'Lying Leg Curl (Machine)',
  'Seated Leg Curl': 'Seated Leg Curl (Machine)',
  'Standing Leg Curl': 'Standing Leg Curl (Machine)',
  'Glute Ham Raise': 'Glute-Ham Raise',
  'Kettlebell One-Legged Deadlift': 'Single-Leg Deadlift (Kettlebell)',
  'One-Arm Kettlebell Swings': 'Kettlebell Swing (One-Arm)',
  'Power Clean': 'Power Clean',
  'Hang Clean': 'Hang Clean',
  'Barbell Hip Thrust': 'Hip Thrust (Barbell)',
  'Barbell Glute Bridge': 'Glute Bridge (Barbell)',
  'Butt Lift (Bridge)': 'Glute Bridge (Bodyweight)',
  'Single Leg Glute Bridge': 'Single-Leg Glute Bridge',
  'Glute Kickback': 'Glute Kickback (Bodyweight)',
  'One-Legged Cable Kickback': 'Glute Kickback (Cable)',
  'Pull Through': 'Cable Pull-Through',
  'Thigh Abductor': 'Hip Abduction (Machine)',
  'Thigh Adductor': 'Hip Adduction (Machine)',
  // Calves
  'Standing Calf Raises': 'Standing Calf Raise (Machine)',
  'Seated Calf Raise': 'Seated Calf Raise (Machine)',
  'Calf Press On The Leg Press Machine': 'Calf Press (Leg Press)',
  'Smith Machine Calf Raise': 'Calf Raise (Smith Machine)',
  'Standing Dumbbell Calf Raise': 'Calf Raise (Dumbbell)',
  'Donkey Calf Raises': 'Donkey Calf Raise',
  // Core
  Crunches: 'Crunch',
  'Cable Crunch': 'Cable Crunch',
  'Ab Crunch Machine': 'Crunch (Machine)',
  'Sit-Up': 'Sit-Up',
  'Decline Crunch': 'Decline Crunch',
  'Reverse Crunch': 'Reverse Crunch',
  'Russian Twist': 'Russian Twist',
  'Ab Roller': 'Ab Wheel Rollout',
  'Hanging Leg Raise': 'Hanging Leg Raise',
  'Flat Bench Lying Leg Raise': 'Lying Leg Raise',
  'Knee/Hip Raise On Parallel Bars': "Captain's Chair Knee Raise",
  'Standing Cable Wood Chop': 'Cable Woodchop',
  'Pallof Press': 'Pallof Press',
  'Dead Bug': 'Dead Bug',
  'Air Bike': 'Bicycle Crunch',
  'Dumbbell Side Bend': 'Side Bend (Dumbbell)',
  Plank: 'Plank',
  'Side Bridge': 'Side Plank',
  // Forearms
  'Palms-Up Barbell Wrist Curl Over A Bench': 'Wrist Curl (Barbell)',
  'Palms-Down Wrist Curl Over A Bench': 'Reverse Wrist Curl (Barbell)',
  // Cardio
  'Running, Treadmill': 'Treadmill Run',
  'Walking, Treadmill': 'Treadmill Walk',
  'Jogging, Treadmill': 'Treadmill Jog',
  'Bicycling, Stationary': 'Stationary Bike',
  'Recumbent Bike': 'Recumbent Bike',
  'Rowing, Stationary': 'Rowing Machine',
  'Elliptical Trainer': 'Elliptical',
  Stairmaster: 'Stair Climber',
  'Step Mill': 'Step Mill',
  'Rope Jumping': 'Jump Rope',
  'Trail Running/Walking': 'Run/Walk (Outdoor)',
  Bicycling: 'Cycling (Outdoor)',
}

// Held or done for time, not reps: tracked with the duration fields.
const TIMED = new Set(['Plank', 'Side Bridge', 'Battling Ropes'])

// Bodyweight moves the dataset files under "other", "machine" or no equipment.
// Loaded versions are logged as added kg on the bodyweight type.
const BODYWEIGHT = new Set([
  'Band Assisted Pull-Up', 'Band Pull Apart', 'Decline Push-Up', 'Floor Glute-Ham Raise',
  'Glute Ham Raise', 'Inverted Row', 'Inverted Row with Straps', 'Bodyweight Mid Row',
  'Scapular Pull-Up', 'Bodyweight Walking Lunge', 'Ab Roller', 'Hyperextensions (Back Extensions)',
  'Knee/Hip Raise On Parallel Bars', 'Dips - Chest Version', 'Parallel Bar Dip', 'Ring Dips',
  'Weighted Bench Dip', 'Gironda Sternum Chins', 'Side To Side Chins', 'Muscle Up',
  'Weighted Pull Ups', 'Rope Climb', 'Single-Leg High Box Squat',
])

const EXCLUDE = new Set(['Prone Manual Hamstring'])
const ALWAYS_INCLUDE = new Set(Object.keys(RENAMES))
const OLYMPIC_KEEP = new Set(['Power Clean', 'Hang Clean', 'Clean and Jerk', 'Push Press'])

const GIMMICK =
  /band|chains?\b|exercise ball|physioball|bosu|medicine ball|foam|suspended|sled|prowler|head harness|neck|balance board|towel|plate movers|rocky|frankenstein|anti-gravity|car drivers|spell caster|cocoons|london bridges|iron cross|kipping/i
const SKIP_EQUIPMENT = new Set(['exercise ball', 'medicine ball', 'bands', 'foam roll'])

const EQUIPMENT: Record<string, string> = {
  'body only': 'bodyweight',
  'e-z curl bar': 'ez bar',
  kettlebells: 'kettlebell',
}

function include(x: SourceExercise): boolean {
  if (ALWAYS_INCLUDE.has(x.name)) return true
  if (EXCLUDE.has(x.name)) return false
  if (x.level === 'expert' || GIMMICK.test(x.name)) return false
  if (x.equipment && SKIP_EQUIPMENT.has(x.equipment)) return false
  if (x.category === 'olympic weightlifting') return OLYMPIC_KEEP.has(x.name)
  return ['strength', 'powerlifting', 'cardio'].includes(x.category)
}

function trackingType(x: SourceExercise): TrackingType {
  if (x.category === 'cardio' || TIMED.has(x.name)) return 'cardio'
  if (x.equipment === 'body only' || BODYWEIGHT.has(x.name)) return 'bodyweight'
  return 'weight_reps'
}

const res = await fetch(SOURCE_URL)
if (!res.ok) throw new Error(`fetch failed: ${res.status}`)
const source = (await res.json()) as SourceExercise[]

const byName = new Map(source.map((x) => [x.name, x]))
const missing = Object.keys(RENAMES).filter((n) => !byName.has(n))
if (missing.length) throw new Error(`Renamed exercises not in dataset: ${missing.join(', ')}`)

const exercises = source
  .filter(include)
  .map((x) => ({
    key: x.id,
    name: RENAMES[x.name] ?? x.name,
    tracking_type: trackingType(x),
    primary_muscle: x.primaryMuscles[0] ?? 'other',
    secondary_muscles: x.secondaryMuscles,
    equipment: x.equipment ? (EQUIPMENT[x.equipment] ?? x.equipment) : null,
    popular: x.name in RENAMES,
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

const dupes = exercises.map((e) => e.name).filter((n, i, all) => all.indexOf(n) !== i)
if (dupes.length) throw new Error(`Duplicate display names: ${dupes.join(', ')}`)

writeFileSync(
  new URL('../seed/exercises.json', import.meta.url),
  JSON.stringify(
    {
      source: 'free-exercise-db, https://github.com/yuhonas/free-exercise-db',
      license: 'The Unlicense (public domain)',
      exercises,
    },
    null,
    1,
  ) + '\n',
)

const count = (t: TrackingType) => exercises.filter((e) => e.tracking_type === t).length
console.log(
  `${exercises.length} exercises (${exercises.filter((e) => e.popular).length} popular): ` +
    `${count('weight_reps')} weight & reps, ${count('bodyweight')} bodyweight, ${count('cardio')} cardio/timed`,
)
