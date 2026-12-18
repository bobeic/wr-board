import { expect, test } from 'vitest'
import { circleD, clipOn, defaultBoard, moveArrow, movePiece, pathD, removeById, snapTarget } from './board'

test('move clamps to the map and remove drops pieces and arrows', () => {
  const b = defaultBoard()
  const id = b.pieces[0]?.id ?? ''
  const moved = movePiece(b, id, 1.5, -2)
  expect(moved.pieces[0]).toMatchObject({ x: 0.99, y: 0.01 })
  const withArrow = { ...moved, arrows: [{ id: 'a', color: '#fff', dashed: false, pts: [] }] }
  const gone = removeById(removeById(withArrow, id), 'a')
  expect(gone.pieces).toHaveLength(9)
  expect(gone.arrows).toHaveLength(0)
})

test('pathD draws straight and smoothed paths', () => {
  expect(pathD([[0, 0], [10, 10]])).toBe('M0.0 0.0 L10.0 10.0')
  expect(pathD([[0, 0], [10, 0], [10, 10]])).toBe('M0.0 0.0 Q10.0 0.0 10.0 5.0 L10.0 10.0')
})

test('a champion dropped on a laner clips on and takes its team and spot', () => {
  const b = defaultBoard()
  const jg = b.pieces.find((p) => p.kind === 'role' && p.team === 'red' && p.label === 'JG')
  if (!jg) throw new Error('no red JG')
  const lee = { id: 'lee', kind: 'champ' as const, team: 'blue' as const, champ: 'leesin', x: jg.x + 0.01, y: jg.y }
  const withLee = { ...b, pieces: [...b.pieces, lee] }
  expect(snapTarget(withLee, 'lee', 0.65)).toBe(jg.id)
  const after = clipOn(withLee, 'lee', jg.id)
  expect(after.pieces).toHaveLength(10)
  expect(after.pieces.find((p) => p.id === jg.id)).toMatchObject({ kind: 'champ', champ: 'leesin', team: 'red', x: jg.x, y: jg.y })
  expect(snapTarget({ ...b, pieces: [...b.pieces, { ...lee, x: 0.5, y: 0.99 }] }, 'lee', 0.65)).toBeUndefined()
})

test('circleD draws a closed circle through both sides of the centre', () => {
  expect(circleD([50, 50], 10)).toBe('M40.0 50.0 a10.0 10.0 0 1 0 20.0 0 a10.0 10.0 0 1 0 -20.0 0')
})

test('moveArrow shifts every point of one drawing only', () => {
  const b = { pieces: [], arrows: [{ id: 'a', color: '#fff', dashed: false, pts: [[0.1, 0.2], [0.3, 0.4]] as [number, number][] }, { id: 'b', color: '#fff', dashed: false, pts: [[0, 0]] as [number, number][] }] }
  const m = moveArrow(b, 'a', 0.1, -0.1)
  expect(m.arrows[0]?.pts[1]?.[0]).toBeCloseTo(0.4)
  expect(m.arrows[0]?.pts[0]?.[1]).toBeCloseTo(0.1)
  expect(m.arrows[1]?.pts).toEqual([[0, 0]])
})
