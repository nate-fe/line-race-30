// 한 줄 레이스 30 — 게임 규칙. 화면과 분리해 두어 시뮬레이션(scripts/simulate.ts)에서도 그대로 쓴다.
//
// 규칙
//  - 적은 한 줄의 글자가 차례로 떨어진다. 같은 판이 '나'와 '그림자' 레인에 동시에 떨어진다.
//  - 글자를 받으면 +1 (큰 글자 +3).
//  - 띄어쓰기·문장부호는 ⇄ 가 된다. ⇄ 를 받으면 점수 대신 '주사위 눈'이 하나 생긴다(최대 5).
//  - 25초 직전 운명 주사위: 지고 있는 쪽이 굴린다. 눈 = (지는 쪽 ⇄ − 이기는 쪽 ⇄), 0~5.
//    1~6 중 그 눈 이하가 나오면 두 점수를 통째로 맞바꾼다. (눈 3 → 1·2·3 → 50%)
//    그래서 ⇄ 는 지는 쪽에겐 역전 기회, 이기는 쪽에겐 막는 방패다. 대신 ⇄ 를 받으러 가면 글자를 놓친다.
//    동점이면 홀수는 나, 짝수는 그림자가 1점.

export const PLAY = 25 // 한 판 길이(초). 준비 1초를 더해도 30초를 넘지 않는다.
export const FALL = 1.8 // 글자가 위에서 바구니 줄까지 떨어지는 시간(초)
export const COLS = 3
export const MAX_LEN = 20
export const STEP = 0.5 // 글자 사이 간격(초)
export const MAX_FACES = 5 // 운명 주사위 눈은 5개까지(6개면 확정 역전이라 긴장이 사라진다)
export let SWAP_EVERY = 3 // ⇄ 는 이 칸 수에 하나까지만
export let CHASE_GAP = 3 // 그림자는 이만큼 이상 지고 있을 때 ⇄ 를 모은다
export const setSwapEvery = (n: number) => {
  SWAP_EVERY = n
}
export const setChaseGap = (g: number) => {
  CHASE_GAP = g
}

export let BASE_FACES = 2 // 지는 쪽은 ⇄ 가 없어도 이만큼의 눈으로 굴린다
export const setBaseFaces = (n: number) => {
  BASE_FACES = n
}
/** 지고 있는 쪽(roller)의 운명 주사위 눈 = 기본 눈 + 내 ⇄ − 상대 ⇄ (1~5). */
export const diceFaces = (st: { tokens: [number, number] }, roller: 0 | 1) =>
  Math.max(1, Math.min(MAX_FACES, BASE_FACES + st.tokens[roller] - st.tokens[1 - roller]))

export type Kind = "char" | "swap" | "fate"

export interface Item {
  id: number
  ch: string
  col: number // fate 는 -1 (세 칸 전체)
  spawn: number
  arrive: number
  kind: Kind
  pts: number // char 만. 대부분 1점, 다섯에 하나꼴로 3점
}

export interface State {
  score: [number, number]
  tokens: [number, number] // 모은 ⇄ = 운명 주사위 눈
  letters: [number, number] // 글자로만 번 점수(실력)
}
export const newState = (): State => ({ score: [0, 0], tokens: [0, 0], letters: [0, 0] })

export interface Fate {
  at: number
  roller: 0 | 1 | null // 굴린 쪽(지고 있던 쪽). 동점이면 null
  faces: number
  roll: number
  swapped: boolean
  before: [number, number]
  after: [number, number]
}

/** 공백을 하나로 줄이고 앞뒤를 자른 뒤 20자까지만 쓴다. */
export function cleanLine(s: string): string {
  return Array.from(s.replace(/\s+/g, " ").trim()).slice(0, MAX_LEN).join("")
}

/** 띄어쓰기·문장부호·기호는 ⇄ 글자가 된다. */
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
  let k = -1
  let lastSwap = -99
  for (let s = 0.3; s <= lastSpawn + 1e-9; s += STEP) {
    k++
    const ch = chars[k % chars.length]
    const col = Math.floor(r() * COLS)
    const pts = r() < 0.2 ? 3 : 1
    const swap = isSwapChar(ch)
    // ⇄ 가 너무 촘촘하면 글자 받기(실력)가 의미 없어진다. 비는 칸은 숨 돌릴 틈이 된다.
    if (swap && k - lastSwap < SWAP_EVERY) continue
    if (swap) lastSwap = k
    items.push({ id, ch: swap ? "⇄" : ch, col, spawn: s, arrive: s + FALL, kind: swap ? "swap" : "char", pts })
    id++
  }
  const fs = PLAY - FALL - 0.2
  items.push({ id, ch: "🎲", col: -1, spawn: fs, arrive: fs + FALL, kind: "fate", pts: 0 })
  return items
}

/** 바구니 줄에 닿은 것 하나를 두 레인에 함께 판정한다. st 를 바꾸고, 받았는지와 운명 결과를 돌려준다. */
export function resolveItem(item: Item, cols: [number, number], st: State, rand: () => number): { caught: [boolean, boolean]; fate?: Fate } {
  if (item.kind === "fate") {
    const before: [number, number] = [...st.score]
    const roll = 1 + Math.floor(rand() * 6)
    if (st.score[0] === st.score[1]) {
      st.score = roll % 2 ? [st.score[0] + 1, st.score[1]] : [st.score[0], st.score[1] + 1]
      return { caught: [true, true], fate: { at: item.arrive, roller: null, faces: 0, roll, swapped: false, before, after: [...st.score] } }
    }
    const roller: 0 | 1 = st.score[0] < st.score[1] ? 0 : 1
    const faces = diceFaces(st, roller)
    const swapped = roll <= faces
    if (swapped) st.score = [st.score[1], st.score[0]]
    return { caught: [true, true], fate: { at: item.arrive, roller, faces, roll, swapped, before, after: [...st.score] } }
  }
  const caught: [boolean, boolean] = [cols[0] === item.col, cols[1] === item.col]
  for (const s of [0, 1] as const) {
    if (!caught[s]) continue
    if (item.kind === "char") {
      st.score[s] += item.pts
      st.letters[s] += item.pts
    } else {
      st.tokens[s] += 1
    }
  }
  st.score = [...st.score]
  st.tokens = [...st.tokens]
  st.letters = [...st.letters]
  return { caught }
}

/** 그림자(상대 AI). 크게 지고 있으면 ⇄ 로 눈을 늘리고, 크게 이기고 있으면 ⇄ 로 막는다. 가끔 놓친다. */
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
  side: 0 | 1,
  st: State,
  r: () => number,
  skill: number,
) {
  // 아직 판정 안 된 가장 가까운 것. 닿는 그 프레임까지 붙잡고 있어야 한다.
  const next = items.find((it) => !resolved.has(it.id) && it.kind !== "fate")
  if (!next) return
  let want = bot.plan.get(next.id)
  if (want === undefined) {
    const behind = st.score[1 - side] - st.score[side]
    const tokenGap = st.tokens[side] - st.tokens[1 - side]
    // 지고 있으면 공격(눈 늘리기), 이기고 있으면 방어(상대 눈 지우기). 이미 충분하면 글자로.
    const go =
      next.kind === "char" ||
      (behind >= CHASE_GAP && BASE_FACES + tokenGap < MAX_FACES) ||
      (behind <= -CHASE_GAP && BASE_FACES - tokenGap > 1)
    want = go && r() < skill ? next.col : bot.col
    bot.plan.set(next.id, want)
  }
  if (now >= bot.nextMoveAt && bot.col !== want) {
    bot.col += want > bot.col ? 1 : -1
    bot.nextMoveAt = now + 0.14 + r() * 0.12
  }
}
