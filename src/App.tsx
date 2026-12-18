import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as RPointerEvent } from 'react'
import {
  type Arrow,
  type Board,
  type Piece,
  type Pt,
  type Team,
  ROLES,
  clipOn,
  defaultBoard,
  emptyBoard,
  moveArrow,
  movePiece,
  newId,
  pathD,
  circleD,
  removeById,
  snapTarget,
} from './board'

type Champion = { id: string; name: string; lanes: string[] }
type Tool = 'move' | 'arrow' | 'pen' | 'circle' | 'erase'
const TOOLS: Tool[] = ['move', 'arrow', 'pen', 'circle', 'erase']
const draws = (t: Tool) => t === 'arrow' || t === 'pen' || t === 'circle'

const MAP_SRC = 'map.jpg'
const W = 1000 // board width in SVG units; height follows the map image's aspect ratio
const R = 13 // magnet radius
const WR = 11 // ward radius
// ponytail: Wild Rift publishes no ward radius; both are 900 units on PC, so equal here at 75% of the first guess
const VISION = { ward: 0.0675, control: 0.0675 } // vision radius as a fraction of map width
const PENS = ['#ffffff', '#ffd23f', '#5b95ff', '#ff5a5a']
const TEAM_COLOR: Record<Team, string> = { blue: '#2f6bff', red: '#e5383b' }
const WARD_COLOR = { ward: '#f5c518', control: '#ff4fa3' }

type Drag = { id: string; off: Pt; before: Board; moved: boolean; fromTray: boolean }
type Shift = { id: string; start: Pt; before: Board; moved: boolean }

export function App() {
  const [board, setBoard] = useState<Board>(defaultBoard)
  const [aspect, setAspect] = useState(1)
  const [tool, setTool] = useState<Tool>('move')
  const [pen, setPen] = useState(0)
  const [dashed, setDashed] = useState(false)
  const [team, setTeam] = useState<Team>('blue')
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [champs, setChamps] = useState<Champion[]>([])
  const [live, setLive] = useState<Pt[] | null>(null)
  const [snap, setSnap] = useState<string | undefined>()
  const history = useRef<Board[]>([])
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const shift = useRef<Shift | null>(null)
  const drawing = useRef<{ pts: Pt[]; start: Pt } | null>(null)
  const boardRef = useRef(board)
  boardRef.current = board
  const H = W * aspect

  useEffect(() => {
    fetch('data/champions.json')
      .then((r) => r.json())
      .then((c: Champion[]) => setChamps(c))
    const img = new Image()
    img.onload = () => setAspect(img.naturalHeight / img.naturalWidth)
    img.src = MAP_SRC
  }, [])

  const commit = (next: Board, before: Board = boardRef.current) => {
    history.current = [...history.current.slice(-80), before]
    setBoard(next)
  }
  const undo = () => {
    const prev = history.current.pop()
    if (prev) setBoard(prev)
  }
  const remove = (id: string) => {
    commit(removeById(boardRef.current, id))
    setSel((s) => (s === id ? null : s))
  }

  // Screen point -> fraction of the map.
  const toMap = (e: { clientX: number; clientY: number }): Pt => {
    const s = svg.current
    const m = s?.getScreenCTM()
    if (!s || !m) return [0, 0]
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return [p.x / W, p.y / (W * aspect)]
  }

  const startTrayDrag = (e: RPointerEvent, piece: Piece) => {
    e.preventDefault()
    const before = boardRef.current
    setBoard({ ...before, pieces: [...before.pieces, piece] })
    setSel(piece.id)
    drag.current = { id: piece.id, off: [0, 0], before, moved: false, fromTray: true }
  }

  const onBoardDown = (e: RPointerEvent<SVGSVGElement>) => {
    const p = toMap(e)
    const id = (e.target as Element).closest<SVGElement>('[data-id]')?.dataset.id
    if (draws(tool)) {
      drawing.current = { pts: [p], start: p }
      setLive([p])
      return
    }
    if (tool === 'erase') {
      if (id) remove(id)
      return
    }
    setSel(id ?? null)
    const piece = id && boardRef.current.pieces.find((x) => x.id === id)
    if (piece) drag.current = { id: piece.id, off: [piece.x - p[0], piece.y - p[1]], before: boardRef.current, moved: false, fromTray: false }
    else if (id) shift.current = { id, start: p, before: boardRef.current, moved: false }
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = toMap(e)
      const d = drawing.current
      if (d) {
        const last = d.pts[d.pts.length - 1] as Pt
        if (e.shiftKey || tool === 'circle') d.pts = [d.start, p]
        else if (Math.hypot(p[0] - last[0], (p[1] - last[1]) * aspect) > 0.012) d.pts = [...d.pts, p]
        setLive(d.pts)
        return
      }
      const sh = shift.current
      if (sh) {
        sh.moved = true
        const next = moveArrow(sh.before, sh.id, p[0] - sh.start[0], p[1] - sh.start[1])
        boardRef.current = next
        setBoard(next)
        return
      }
      const g = drag.current
      if (!g) return
      g.moved = true
      const next = { ...boardRef.current, pieces: boardRef.current.pieces.map((x) => (x.id === g.id ? { ...x, x: p[0] + g.off[0], y: p[1] + g.off[1] } : x)) }
      boardRef.current = next
      setBoard(next)
      setSnap(snapTarget(next, g.id, aspect))
    }
    const up = () => {
      const d = drawing.current
      if (d) {
        drawing.current = null
        setLive(null)
        const a = d.pts[0] as Pt
        const z = d.pts[d.pts.length - 1] as Pt
        if (Math.hypot(z[0] - a[0], (z[1] - a[1]) * aspect) > 0.025 || d.pts.length > 4) {
          const arrow: Arrow = { id: newId(), color: PENS[pen] ?? '#fff', dashed, pts: d.pts, ...(tool !== 'arrow' && { shape: tool as 'pen' | 'circle' }) }
          commit({ ...boardRef.current, arrows: [...boardRef.current.arrows, arrow] })
        }
        return
      }
      const sh = shift.current
      if (sh) {
        shift.current = null
        if (sh.moved) commit(boardRef.current, sh.before)
        return
      }
      const g = drag.current
      if (!g) return
      drag.current = null
      setSnap(undefined)
      const piece = boardRef.current.pieces.find((x) => x.id === g.id)
      if (!piece) return
      const outside = piece.x < 0 || piece.y < 0 || piece.x > 1 || piece.y > 1
      if (g.fromTray && g.moved && outside) return setBoard(g.before) // dropped off the map: cancel
      if (!g.moved && !g.fromTray) return
      const target = g.moved ? snapTarget(boardRef.current, g.id, aspect) : undefined
      if (target) {
        setSel(target)
        return commit(clipOn(boardRef.current, g.id, target), g.before)
      }
      let { x, y } = piece
      if (!g.moved) {
        // tapped in the tray: wards go mid map, magnets near their team's base
        const jitter = Math.random() * 0.06
        ;[x, y] = 'team' in piece ? (piece.team === 'red' ? [0.8 + jitter, 0.2 + jitter] : [0.2 + jitter, 0.8 - jitter]) : [0.5, 0.5]
      }
      commit(movePiece(boardRef.current, g.id, x, y), g.before)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
    }
  })

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).matches('input')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) remove(sel)
      else if (e.key === 'm') setTool('move')
      else if (e.key === 'a') setTool('arrow')
      else if (e.key === 'p') setTool('pen')
      else if (e.key === 'c') setTool('circle')
      else if (e.key === 'e') setTool('erase')
      else if (e.key === 'Escape') setSel(null)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? champs.filter((c) => c.name.toLowerCase().includes(q)) : champs
  }, [champs, query])
  const champName = useMemo(() => new Map(champs.map((c) => [c.id, c.name])), [champs])
  const wards = board.pieces.filter((p) => p.kind === 'ward' || p.kind === 'control')
  const mags = board.pieces.filter((p) => p.kind === 'role' || p.kind === 'champ')

  return (
    <div className="app">
      <aside>
        <h1>Rift tactics board</h1>

        <section>
          <h2>Tool</h2>
          <div className="row">
            {TOOLS.map((t) => (
              <button key={t} type="button" aria-pressed={tool === t} onClick={() => setTool(t)}>
                {t[0]?.toUpperCase() + t.slice(1)} <kbd>{t[0]?.toUpperCase()}</kbd>
              </button>
            ))}
          </div>
          <div className="row">
            {PENS.map((c, i) => (
              <button
                key={c}
                type="button"
                className="swatch"
                aria-label={`Pen colour ${i + 1}`}
                aria-pressed={pen === i}
                onClick={() => {
                  setPen(i)
                  if (!draws(tool)) setTool('arrow')
                }}
              >
                <i style={{ background: c }} />
              </button>
            ))}
            <button type="button" aria-pressed={dashed} onClick={() => setDashed(!dashed)}>
              Dashed
            </button>
          </div>
          <p>Hold Shift for a straight arrow or line. Circles grow from where you press.</p>
        </section>

        <section>
          <h2>Team</h2>
          <div className="row">
            {(['blue', 'red'] as const).map((t) => (
              <button key={t} type="button" className={`team ${t}`} aria-pressed={team === t} onClick={() => setTeam(t)}>
                {t === 'blue' ? 'Blue side' : 'Red side'}
              </button>
            ))}
          </div>
          <div className="row">
            {ROLES.map((label) => (
              <button
                key={label}
                type="button"
                className={`mag ${team}`}
                onPointerDown={(e) => startTrayDrag(e, { id: newId(), kind: 'role', team, label, x: -1, y: -1 })}
              >
                {label}
              </button>
            ))}
            {(['ward', 'control'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`icon ${kind}`}
                aria-label={kind === 'ward' ? 'Ward' : 'Control ward'}
                onPointerDown={(e) => startTrayDrag(e, { id: newId(), kind, x: -1, y: -1 })}
              >
                <img src={`art/wards/${kind}.webp`} alt="" draggable={false} />
              </button>
            ))}
          </div>
          <p>Drag onto the map, or tap to drop near the base. Drop a champion on a laner to clip it on.</p>
        </section>

        <section className="champs">
          <h2>Champions</h2>
          <input type="search" id="champ-search" placeholder="Search champions" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="grid">
            {shown.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`icon ${team}`}
                title={c.name}
                onPointerDown={(e) => startTrayDrag(e, { id: newId(), kind: 'champ', team, champ: c.id, x: -1, y: -1 })}
              >
                <img src={`art/champions/${c.id}.webp`} alt={c.name} draggable={false} loading="lazy" />
              </button>
            ))}
            {champs.length > 0 && shown.length === 0 && <p>No champion matches.</p>}
          </div>
        </section>

        <section className="row">
          <button type="button" onClick={undo}>
            Undo
          </button>
          <button type="button" disabled={!sel} onClick={() => sel && remove(sel)}>
            Delete
          </button>
          <button type="button" onClick={() => commit({ ...board, arrows: [] })}>
            Clear drawings
          </button>
          <button type="button" onClick={() => commit({ ...board, pieces: board.pieces.filter((p) => p.kind !== 'ward' && p.kind !== 'control') })}>
            Wipe vision
          </button>
          <button type="button" onClick={() => { setSel(null); commit(emptyBoard()) }}>
            Wipe board
          </button>
          <button type="button" onClick={() => { setSel(null); commit(defaultBoard()) }}>
            Default lineup
          </button>
        </section>
      </aside>

      <main>
        <svg ref={svg} className={tool} viewBox={`0 0 ${W} ${H}`} style={{ '--r': 1 / aspect } as CSSProperties} onPointerDown={onBoardDown}>
          <defs>
            <clipPath id="cc">
              <circle r={R - 1.5} />
            </clipPath>
            <clipPath id="wc">
              <circle r={WR - 1.5} />
            </clipPath>
            {PENS.map((c, i) => (
              <marker key={c} id={`m${i}`} viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="22" markerHeight="22" orient="auto">
                <path d="M0 0L10 5L0 10z" fill={c} />
              </marker>
            ))}
          </defs>
          <image href={MAP_SRC} width={W} height={H} preserveAspectRatio="none" />

          {wards.map((w) => (
            <circle
              key={`v${w.id}`}
              cx={w.x * W}
              cy={w.y * H}
              r={VISION[w.kind as 'ward' | 'control'] * W}
              className="vision"
              style={{ fill: WARD_COLOR[w.kind as 'ward' | 'control'], stroke: WARD_COLOR[w.kind as 'ward' | 'control'] }}
            />
          ))}

          {[...board.arrows, ...(live ? [{ id: 'live', color: PENS[pen] ?? '#fff', dashed, pts: live, ...(tool !== 'arrow' && { shape: tool }) } as Arrow] : [])].map((a) => {
            const px = a.pts.map(([x, y]): Pt => [x * W, y * H])
            const c = px[0] ?? [0, 0]
            const e = px[px.length - 1] ?? c
            const d = a.shape === 'circle' ? circleD(c, Math.hypot(e[0] - c[0], e[1] - c[1])) : pathD(px)
            const mark = a.shape ? undefined : `url(#m${Math.max(0, PENS.indexOf(a.color))})`
            return (
              <g key={a.id} data-id={a.id === 'live' ? undefined : a.id} className={`arrow${sel === a.id ? ' on' : ''}`}>
                <path d={d} className="hit" />
                <path d={d} stroke={a.color} strokeDasharray={a.dashed ? '14 14' : undefined} markerEnd={mark} className="line" />
              </g>
            )
          })}

          {[...wards, ...mags].map((p) => (
            <g key={p.id} data-id={p.id} className={`piece${sel === p.id ? ' on' : ''}${snap === p.id ? ' snap' : ''}`} transform={`translate(${p.x * W} ${p.y * H})`}>
              {!('team' in p) ? (
                <>
                  <circle r={WR + 5} className="ring" />
                  <circle r={WR + 0.5} cy="2" fill="#000" opacity=".35" />
                  <circle r={WR} fill={WARD_COLOR[p.kind]} />
                  <image href={`art/wards/${p.kind}.webp`} x={-WR + 1.5} y={-WR + 1.5} width={2 * WR - 3} height={2 * WR - 3} clipPath="url(#wc)" />
                  <circle r={WR - 0.75} fill="none" stroke={WARD_COLOR[p.kind]} strokeWidth="1.5" />
                </>
              ) : (
                <>
                  <circle r={R + 5} className="ring" />
                  <circle r={R + 0.5} cy="2.5" fill="#000" opacity=".35" />
                  <circle r={R} fill={TEAM_COLOR[p.team]} stroke="#fff" strokeWidth="1.5" />
                  {p.kind === 'champ' ? (
                    <>
                      <image href={`art/champions/${p.champ}.webp`} x={-R + 1.5} y={-R + 1.5} width={2 * R - 3} height={2 * R - 3} clipPath="url(#cc)" />
                      <circle r={R - 1} fill="none" stroke={TEAM_COLOR[p.team]} strokeWidth="2" />
                      <text className="cap" y={R + 11}>
                        {champName.get(p.champ) ?? p.champ}
                      </text>
                    </>
                  ) : (
                    <text className="lab" y="3.5">
                      {p.label}
                    </text>
                  )}
                </>
              )}
            </g>
          ))}
        </svg>
      </main>
    </div>
  )
}
