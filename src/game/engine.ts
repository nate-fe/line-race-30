// 한 줄 레이스 30 — 게임 규칙. 화면과 분리해 두어 시뮬레이션(scripts/simulate.ts)에서도 그대로 쓴다.

export const PLAY = 25 // 한 판 길이(초). 준비 1초를 더해도 30초를 넘지 않는다.
export const FALL = 1.8 // 글자가 위에서 바구니 줄까지 떨어지는 시간(초)
export const COLS = 3
export const MAX_LEN = 20
export const STEP = 0.5 // 글자 사이 간격(초)

export type Kind = "char" | "swap" | "fate"
export type Side = 0 | 1 // 0 = 나, 1 = 그림자

export interface Item {
  id: number
  ch: string
  col: number // fate 는 -1 (세 칸 전체)
  spawn: number
  arrive: number
  kind: Kind
  pts: number // char 만. 대부분 1점, 다섯에 하나꼴로 3점
}

export interface Flip {
  at: number
  kind: "swap" | "fate"
  by: "me" | "shadow" | "both" | "fate"
  heads: boolean
  before: [number, number]
  after: [number, number]
}

/** 공백을 하나로 줄이고 앞뒤를 자른 뒤 20자까지만 쓴다. */
export function cleanLine(s: string): string {
  return Array.from(s.replace(/\s+/g, " ").trim()).slice(0, MAX_LEN).join("")
}

/** 띄어쓰기·문장부호·기호는 ⇄ 뒤집기 글자가 된다. */
export const isSwapChar = (ch: string) => /[\s\p{P}\p{S}]/u.test(ch)

export type LineError = "empty" | "no-letter" | null
export function lineError(s: string): LineError {
  const c = Array.from(cleanLine(s))
  if (c.length === 0) return "empty"
  if (c.every(isSwapChar)) return "no-letter"
  return null
}

export function hash(s: string): number {
  let h = 2166136261
  for (const c of s) {
    h ^= c.codePointAt(0)!
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function rng(seed: number): () => number {
  let a = seed || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 같은 한 줄이면 언제 어디서 열어도 같은 판이 나온다. */
export function buildCourse(line: string): Item[] {
  const clean = cleanLine(line)
  const chars = Array.from(clean)
  if (!chars.length) return []
  const r = rng(hash(clean))
  const items: Item[] = []
  const lastSpawn = PLAY - FALL - 1.6
  let id = 0
  for (let s = 0.3; s <= lastSpawn + 1e-9; s += STEP) {
    const ch = chars[id % chars.length]
    const col = Math.floor(r() * COLS)
    const pts = r() < 0.2 ? 3 : 1
    items.push({ id, ch: isSwapChar(ch) ? "⇄" : ch, col, spawn: s, arrive: s + FALL, kind: isSwapChar(ch) ? "swap" : "char", pts })
    id++
  }
  const fs = PLAY - FALL - 0.2
  items.push({ id, ch: "⇄", col: -1, spawn: fs, arrive: fs + FALL, kind: "fate", pts: 0 })
  return items
}

/** 바구니 줄에 닿은 글자 하나를 두 레인에 함께 판정한다. */
export function resolveItem(
  item: Item,
  cols: [number, number],
  score: [number, number],
  coin: () => number,
): { score: [number, number]; caught: [boolean, boolean]; flip?: Flip } {
  const caught: [boolean, boolean] =
    item.kind === "fate" ? [true, true] : [cols[0] === item.col, cols[1] === item.col]
  if (item.kind === "char") {
    return { score: [score[0] + (caught[0] ? item.pts : 0), score[1] + (caught[1] ? item.pts : 0)], caught }
  }
  if (!caught[0] && !caught[1]) return { score, caught }
  const heads = coin() < 0.5
  // 막판 운명 동전에서 동점이면 맞바꿔도 같으니, 앞면이면 나에게·뒷면이면 그림자에게 1점을 준다.
  const tiedFate = item.kind === "fate" && score[0] === score[1]
  const after: [number, number] = tiedFate
    ? heads ? [score[0] + 1, score[1]] : [score[0], score[1] + 1]
    : heads ? [score[1], score[0]] : [score[0], score[1]]
  const by = item.kind === "fate" ? "fate" : caught[0] && caught[1] ? "both" : caught[0] ? "me" : "shadow"
  return {
    score: after,
    caught,
    flip: { at: item.arrive, kind: item.kind === "fate" ? "fate" : "swap", by, heads, before: score, after },
  }
}

/** 그림자(상대 AI). 지고 있으면 ⇄ 를 쫓고, 이기고 있으면 피한다. 가끔 놓친다. */
export interface Bot {
  col: number
  nextMoveAt: number
  plan: Map<number, number>
}
export const newBot = (): Bot => ({ col: 1, nextMoveAt: 0, plan: new Map() })

export function botStep(
  bot: Bot,
  now: number,
  items: Item[],
  resolved: Set<number>,
  mine: number,
  theirs: number,
  r: () => number,
  skill: number,
) {
  const next = items.find((it) => !resolved.has(it.id) && it.kind !== "fate" && it.arrive > now)
  if (!next) return
  let want = bot.plan.get(next.id)
  if (want === undefined) {
    if (next.kind === "char") {
      want = r() < skill ? next.col : bot.col
    } else {
      const chase = mine < theirs // 지고 있으면 뒤집기에 건다
      if (chase) want = r() < skill ? next.col : bot.col
      else want = bot.col === next.col ? (next.col === 1 ? (r() < 0.5 ? 0 : 2) : 1) : bot.col
    }
    bot.plan.set(next.id, want)
  }
  if (now >= bot.nextMoveAt && bot.col !== want) {
    bot.col += want > bot.col ? 1 : -1
    bot.nextMoveAt = now + 0.14 + r() * 0.12
  }
}
