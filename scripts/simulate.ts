// 엔진(src/game/engine.ts) 그대로 판을 돌려 '운이 얼마나, 누구에게 승패를 바꾸는지' 잰다.
// 조건: 한 판 25초를 1/60초 단위로 진행. 그림자 = 실제 상대 봇(정확도 0.8).
//       '나' = 같은 봇 규칙(3점 이상 지고 있으면 ⇄ 를 모음)에 정확도만 바꿔 사람의 실력 차를 흉내 냈다.
//       예시 문장 6개를 돌아가며 쓰고, 실력마다 2,000판. 시드 고정이라 다시 돌려도 같은 값이 나온다.
// 판정: '운이 승패를 바꾼 판' = 운명 주사위로 점수가 맞바뀐 판(= 글자·주사위 전 점수로 앞서던 쪽이 진 판).
// 실행: node scripts/simulate.ts            (인자: SWAP_EVERY CHASE_GAP)
import { PLAY, botStep, buildCourse, newBot, newState, resolveItem, rng, setBaseFaces, setChaseGap, setSwapEvery } from "../src/game/engine.ts"

if (process.argv[2]) setSwapEvery(Number(process.argv[2]))
if (process.argv[3]) setChaseGap(Number(process.argv[3]))
if (process.argv[4]) setBaseFaces(Number(process.argv[4]))
const LINES = ["오늘 점심 뭐 먹지?", "월요일 싫어", "집에 가고 싶다!", "hello world", "나는 할 수 있다", "커피 한 잔, 그리고 퇴근."]
const N = 2000
const SKILLS = [0.5, 0.7, 0.8, 0.92, 1.0]
const dt = 1 / 60
const pct = (x: number, d: number) => (d ? ((x / d) * 100).toFixed(1) : "0.0") + "%"

const rows = []
for (const skill of SKILLS) {
  let win = 0, behindBeforeFate = 0, comebackWin = 0, swappedGames = 0, avgFaces = 0, rolled = 0
  for (let g = 0; g < N; g++) {
    const items = buildCourse(LINES[g % LINES.length])
    const r = rng(1000 + g)
    const me = newBot(), sh = newBot()
    const ids = new Set<number>()
    const st = newState()
    for (let t = 0; t <= PLAY + 1e-9; t += dt) {
      botStep(me, t, items, ids, 0, st, r, skill)
      botStep(sh, t, items, ids, 1, st, r, 0.8)
      for (const it of items) {
        if (ids.has(it.id) || it.arrive > t) continue
        ids.add(it.id)
        const res = resolveItem(it, [me.col, sh.col], st, r)
        if (res.fate) {
          if (res.fate.roller !== null) {
            rolled++
            avgFaces += res.fate.faces
          }
          if (res.fate.swapped) swappedGames++
          if (res.fate.roller === 0) {
            behindBeforeFate++
            if (res.fate.swapped) comebackWin++
          }
        }
      }
    }
    if (st.score[0] > st.score[1]) win++
  }
  rows.push({
    mySkill: skill,
    myWinRate: pct(win, N),
    fateSwappedGames: pct(swappedGames, N),
    meBehindBeforeFate: pct(behindBeforeFate, N),
    meComebackWhenBehind: pct(comebackWin, behindBeforeFate),
    avgDiceFaces: (avgFaces / Math.max(1, rolled)).toFixed(2),
  })
}
console.log(JSON.stringify({ gamesPerSkill: N, shadowSkill: 0.8, rows }, null, 2))
