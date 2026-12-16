// 엔진 그대로 판을 돌려 '뒤집힘'이 얼마나 자주 나는지 잰다.
// 나 = 사람 대신 같은 봇(skill 0.92, 지고 있으면 ⇄ 쫓기), 그림자 = 실제 상대 봇(skill 0.8).
// 실행: node scripts/simulate.ts
import { PLAY, buildCourse, botStep, newBot, resolveItem, rng, type Flip } from "../src/game/engine.ts"

const LINES = ["오늘 점심 뭐 먹지?", "월요일 싫어", "집에 가고 싶다!", "hello world", "나는 할 수 있다", "커피 한 잔, 그리고 퇴근."]
const N = 2000
let meWin = 0, tie = 0, anyFlip = 0, leadChange = 0, fateDecided = 0, trailingWins = 0, trailingAt20 = 0
const dt = 1 / 60
for (let g = 0; g < N; g++) {
  const line = LINES[g % LINES.length]
  const items = buildCourse(line)
  const r = rng(1000 + g)
  const me = newBot(), sh = newBot()
  const resolved = new Set<number>()
  let score: [number, number] = [0, 0]
  const flips: Flip[] = []
  let at20: [number, number] | null = null
  for (let t = 0; t <= PLAY + 1e-9; t += dt) {
    botStep(me, t, items, resolved, score[0], score[1], r, 0.92)
    botStep(sh, t, items, resolved, score[1], score[0], r, 0.8)
    for (const it of items) {
      if (resolved.has(it.id) || it.arrive > t) continue
      resolved.add(it.id)
      const res = resolveItem(it, [me.col, sh.col], score, r)
      score = res.score
      if (res.flip) flips.push(res.flip)
    }
    if (!at20 && t >= 20) at20 = [...score] as [number, number]
  }
  const sign = (s: [number, number]) => Math.sign(s[0] - s[1])
  if (score[0] > score[1]) meWin++
  else if (score[0] === score[1]) tie++
  const realFlips = flips.filter((f) => f.heads && f.before[0] !== f.before[1])
  if (realFlips.length) anyFlip++
  if (realFlips.length >= 1) leadChange++
  const fate = flips.find((f) => f.kind === "fate")
  if (fate && fate.heads && sign(fate.before) !== 0) fateDecided++
  if (at20 && sign(at20) !== 0) {
    trailingAt20++
    if (sign(score) === -sign(at20)) trailingWins++
  }
}
const pct = (x: number, d = N) => ((x / d) * 100).toFixed(1) + "%"
console.log(JSON.stringify({
  games: N,
  meWinRate: pct(meWin), tieRate: pct(tie),
  gamesWithLeadSwap: pct(leadChange),
  fateFlippedWinner: pct(fateDecided),
  trailingAt20sThenWon: pct(trailingWins, trailingAt20),
}, null, 2))
