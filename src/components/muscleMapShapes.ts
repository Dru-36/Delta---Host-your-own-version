// Geometry for the muscle map: every figure is drawn on a 100 x 220 canvas and is symmetric about x = 50,
// so each shape below is the viewer's left half (x < 50) and is mirrored for the right half.

type Pt = [number, number]

/** A closed, smooth curve through the points (Catmull-Rom as cubic Beziers). */
function smooth(pts: Pt[]): string {
  const n = pts.length
  let d = `M${pts[0]![0]} ${pts[0]![1]}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!
    const p1 = pts[i]!
    const p2 = pts[(i + 1) % n]!
    const p3 = pts[(i + 2) % n]!
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)} ${p2[0]} ${p2[1]}`
  }
  return d + 'Z'
}

/** A left-half outline that runs from the top centre to the bottom centre, closed by its mirror image. */
function whole(left: Pt[]): string {
  const right = [...left].reverse().map(([x, y]): Pt => [100 - x, y])
  return smooth([...left, ...right])
}

const HEAD = { cx: 50, cy: 14, rx: 9, ry: 11 }

// Torso and legs (without arms), left half from the neck down to the crotch.
const BODY: Pt[] = [
  [44, 29], [36, 33], [29, 37], [31, 50], [33, 70], [35, 90], [31, 105], [29, 120], [30, 140], [31, 158],
  [31, 176], [33, 192], [35, 206], [34, 214], [44, 214], [45, 206], [44, 192], [44, 176], [45, 160], [47, 138], [50, 116],
]
// Neck, centred.
const NECK = 'M44 22H56V32Q50 35 44 32Z'
// An arm hanging from the shoulder, hand included.
const ARM: Pt[] = [
  [27, 35], [21, 38], [18, 46], [17, 60], [15, 76], [13, 92], [11, 106], [8, 118], [11, 124], [16, 118], [18, 106], [20, 92], [22, 76], [24, 60], [26, 48],
]

export const SILHOUETTE = {
  body: whole(BODY),
  neck: NECK,
  head: HEAD,
  arm: smooth(ARM),
}

const SHOULDER: Pt[] = [[28, 36], [21, 38], [18, 46], [19, 56], [25, 52], [29, 45]]
const UPPER_ARM: Pt[] = [[19, 55], [17, 66], [16, 77], [22, 77], [24, 65], [25, 53]]
const FOREARM: Pt[] = [[16, 80], [13, 94], [11, 107], [17, 108], [19, 94], [22, 80]]

export interface Region {
  muscle: string
  /** Path of the viewer's left side; the right side is its mirror. */
  d: string
}

const R = (muscle: string, pts: Pt[]): Region => ({ muscle, d: smooth(pts) })

export const FRONT: Region[] = [
  R('shoulders', SHOULDER),
  R('biceps', UPPER_ARM),
  R('forearms', FOREARM),
  R('chest', [[30, 44], [38, 38], [49, 41], [49, 60], [40, 63], [32, 58]]),
  R('abdominals', [[49, 64], [41, 65], [39, 80], [39, 96], [44, 106], [49, 108]]),
  R('abductors', [[28, 108], [33, 106], [36, 114], [36, 128], [34, 142], [30, 140], [29, 124]]),
  R('quadriceps', [[37, 112], [43, 114], [43, 132], [41, 150], [40, 158], [33, 157], [34, 142], [36, 128]]),
  R('adductors', [[44, 115], [49, 115], [48, 134], [46, 150], [44, 134]]),
  R('calves', [[32, 166], [37, 164], [42, 166], [43, 180], [41, 196], [37, 201], [34, 194], [32, 178]]),
]

export const BACK: Region[] = [
  R('shoulders', SHOULDER),
  R('triceps', UPPER_ARM),
  R('forearms', FOREARM),
  R('traps', [[46, 28], [36, 32], [29, 38], [34, 46], [42, 56], [49, 62]]),
  R('lats', [[30, 52], [35, 52], [38, 58], [38, 74], [40, 88], [35, 90], [33, 72]]),
  R('middle back', [[49, 64], [43, 59], [40, 58], [40, 74], [49, 76]]),
  R('lower back', [[49, 79], [41, 78], [40, 92], [44, 102], [49, 103]]),
  R('glutes', [[49, 105], [39, 101], [31, 106], [30, 118], [38, 122], [49, 120]]),
  R('hamstrings', [[30, 125], [38, 126], [47, 126], [46, 148], [42, 158], [33, 158], [31, 142]]),
  R('calves', [[32, 164], [38, 162], [43, 166], [43, 180], [40, 196], [37, 201], [34, 194], [32, 178]]),
]
