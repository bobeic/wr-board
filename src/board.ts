// Board state and the pure operations on it. Positions are fractions (0..1) of the map image,
// so swapping public/map.jpg for one of another size keeps every magnet where it was.

export type Team = 'blue' | 'red'
export type Pt = [number, number]
export type Piece =
  | { id: string; kind: 'role'; team: Team; label: string; x: number; y: number }
  | { id: string; kind: 'champ'; team: Team; champ: string; x: number; y: number }
  | { id: string; kind: 'ward' | 'control'; x: number; y: number }
// shape: unset = arrow, 'pen' = freehand line, 'circle' = pts[0] is the centre, pts[1] on the rim
export type Arrow = { id: string; color: string; dashed: boolean; pts: Pt[]; shape?: 'pen' | 'circle' }
export type Board = { pieces: Piece[]; arrows: Arrow[] }

export const ROLES = ['TOP', 'JG', 'MID', 'ADC', 'SUP'] as const

let n = 0
export const newId = (): string => `p${Date.now().toString(36)}${(n++).toString(36)}`

export const clamp01 = (v: number): number => Math.min(0.99, Math.max(0.01, v))

// Default lineup, as fractions of public/map.jpg (re-place these if the map image changes).
// Per the team's setup: MID plays the bottom lane, ADC + SUP play the mid lane; JG waits between blue buff and gromp.
const LINEUP: Record<Team, Record<(typeof ROLES)[number], Pt>> = {
  // positions set by the coach on the board
  blue: { TOP: [0.255, 0.232], JG: [0.33, 0.4], MID: [0.826, 0.828], ADC: [0.476, 0.488], SUP: [0.511, 0.526] },
  red: { TOP: [0.34, 0.151], JG: [0.789, 0.467], MID: [0.922, 0.714], ADC: [0.567, 0.393], SUP: [0.599, 0.426] },
}

export const emptyBoard = (): Board => ({ pieces: [], arrows: [] })

export const defaultBoard = (): Board => ({
  pieces: (['blue', 'red'] as const).flatMap((team) =>
    ROLES.map((label) => {
      const [x, y] = LINEUP[team][label]
      return { id: newId(), kind: 'role' as const, team, label, x, y }
    }),
  ),
  arrows: [],
})

export const movePiece = (b: Board, id: string, x: number, y: number): Board => ({
  ...b,
  pieces: b.pieces.map((p) => (p.id === id ? { ...p, x: clamp01(x), y: clamp01(y) } : p)),
})

// ponytail: no clamping, a drawing dragged off the map just gets clipped; drag it back or erase it
export const moveArrow = (b: Board, id: string, dx: number, dy: number): Board => ({
  ...b,
  arrows: b.arrows.map((a) => (a.id === id ? { ...a, pts: a.pts.map(([x, y]): Pt => [x + dx, y + dy]) } : a)),
})

export const removeById = (b: Board, id: string): Board => ({
  pieces: b.pieces.filter((p) => p.id !== id),
  arrows: b.arrows.filter((a) => a.id !== id),
})

// Quadratic smoothing through the midpoints of the drawn points.
export const pathD = (p: Pt[]): string => {
  const f = (q: Pt) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`
  if (p.length < 3) return `M${p.map(f).join(' L')}`
  let d = `M${f(p[0] as Pt)}`
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i] as Pt
    const b = p[i + 1] as Pt
    d += ` Q${f(a)} ${f([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])}`
  }
  return `${d} L${f(p[p.length - 1] as Pt)}`
}

// A champion dropped onto a laner (or another champion) replaces it: same spot, same team.
export const SNAP_REACH = 0.03 // as a fraction of map width, about one magnet across

export const snapTarget = (b: Board, id: string, aspect: number): string | undefined => {
  const me = b.pieces.find((p) => p.id === id)
  if (me?.kind !== 'champ') return undefined
  let best: { id: string; d: number } | undefined
  for (const p of b.pieces) {
    if (p.id === id || !('team' in p)) continue
    const d = Math.hypot(p.x - me.x, (p.y - me.y) * aspect)
    if (d <= SNAP_REACH && (!best || d < best.d)) best = { id: p.id, d }
  }
  return best?.id
}

export const clipOn = (b: Board, champId: string, targetId: string): Board => {
  const champ = b.pieces.find((p) => p.id === champId)
  if (champ?.kind !== 'champ') return b
  return {
    ...b,
    pieces: b.pieces
      .filter((p) => p.id !== champId)
      .map((p) => ('team' in p && p.id === targetId ? { id: p.id, kind: 'champ', team: p.team, champ: champ.champ, x: p.x, y: p.y } : p)),
  }
}

// A full circle as a path (two arcs), so it shares the arrows' hit/line/dash styling.
export const circleD = ([x, y]: Pt, r: number): string =>
  `M${(x - r).toFixed(1)} ${y.toFixed(1)} a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0 a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`
