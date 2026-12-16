import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Check, Link2, RotateCcw } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import {
  FALL,
  MAX_LEN,
  PLAY,
  botStep,
  buildCourse,
  cleanLine,
  diceFaces,
  isSwapChar,
  lineError,
  newBot,
  newState,
  resolveItem,
  type Bot,
  type Fate,
  type Item,
  type LineError,
  type State,
} from "@/game/engine"

const READY = 1 // 준비 1초 + 한 판 25초 = 26초
const CATCH = 84 // 바구니 줄의 위치(레인 높이 %)
const GHOST = "오늘 점심 뭐 먹지?"
const SHADOW_SKILL = 0.8
const REPO = "https://github.com/nate-fe/line-race-30"
const NAME = ["나", "그림자"] as const

type Phase = "idle" | "play" | "done"
type Fx = { at: number; caught: [boolean, boolean] }

interface Run {
  items: Item[]
  ids: Set<number>
  fx: Map<number, Fx>
  meCol: number
  bot: Bot
  st: State
  fate: Fate | null
  t0: number
}

const nowSec = () => performance.now() / 1000

function lineFromUrl() {
  const q = new URLSearchParams(window.location.search).get("line")
  return q ? cleanLine(q) : ""
}

const ERR_TEXT: Record<Exclude<LineError, null>, string> = {
  empty: "한 줄을 적어야 판이 생겨요. 아무 문장이나 괜찮아요.",
  "no-letter": "띄어쓰기·기호만으로는 점수 글자가 없어요. 글자를 하나 이상 넣어 주세요.",
}

/** 지금 주사위를 굴린다면: 누가, 눈 몇 개로, 몇 % 로 뒤집는지 */
function odds(st: State) {
  if (st.score[0] === st.score[1]) return null
  const roller: 0 | 1 = st.score[0] < st.score[1] ? 0 : 1
  const faces = diceFaces(st, roller)
  return { roller, faces, pct: Math.round((faces / 6) * 100) }
}

export default function App() {
  const [line, setLine] = useState(lineFromUrl)
  const [phase, setPhase] = useState<Phase>("idle")
  const [err, setErr] = useState<LineError>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [, setTick] = useState(0)
  const run = useRef<Run | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const againRef = useRef<HTMLButtonElement>(null)

  const start = () => {
    const e = lineError(line)
    setErr(e)
    setNotice(null)
    if (e) {
      inputRef.current?.focus()
      return
    }
    const clean = cleanLine(line)
    run.current = {
      items: buildCourse(clean),
      ids: new Set(),
      fx: new Map(),
      meCol: 1,
      bot: newBot(),
      st: newState(),
      fate: null,
      t0: nowSec() + READY,
    }
    const u = new URL(window.location.href)
    u.searchParams.set("line", clean)
    window.history.replaceState(null, "", u)
    inputRef.current?.blur()
    window.scrollTo({ top: 0 })
    setCopied(false)
    setPhase("play")
  }

  const move = (d: number) => {
    const R = run.current
    if (!R || phase !== "play") return
    R.meCol = Math.max(0, Math.min(2, R.meCol + d))
    setTick((t) => t + 1)
  }

  // 게임 루프. 25초가 되면 무조건 끝낸다.
  useEffect(() => {
    if (phase !== "play") return
    let raf = 0
    const loop = () => {
      const R = run.current!
      const now = nowSec() - R.t0
      if (now >= 0) {
        botStep(R.bot, now, R.items, R.ids, 1, R.st, Math.random, SHADOW_SKILL)
        for (const it of R.items) {
          if (R.ids.has(it.id) || it.arrive > now) continue
          R.ids.add(it.id)
          const res = resolveItem(it, [R.meCol, R.bot.col], R.st, Math.random)
          R.fx.set(it.id, { at: now, caught: res.caught })
          if (res.fate) R.fate = res.fate
        }
      }
      setTick((t) => t + 1)
      if (now >= PLAY) {
        setPhase("done")
        return
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const onHide = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf)
        run.current = null
        setPhase("idle")
        setNotice("다른 탭으로 가서 판을 멈췄어요. 시작을 누르면 같은 판을 처음부터 합니다.")
      }
    }
    document.addEventListener("visibilitychange", onHide)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener("visibilitychange", onHide)
    }
  }, [phase])

  // 방향키
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase !== "play") return
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault()
        move(-1)
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault()
        move(1)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  useEffect(() => {
    if (phase === "done") againRef.current?.focus()
  }, [phase])

  const R = run.current
  const live = R && phase !== "idle"
  const playing = phase === "play" && !!R
  const done = phase === "done"
  const now = live ? Math.min(PLAY, nowSec() - R.t0) : 1.75
  const previewLine = cleanLine(line) || GHOST
  const items = playing ? R.items : done ? [] : buildCourse(previewLine)
  const ghost = !live && !cleanLine(line)
  const st: State = live ? R.st : newState()
  const cols: [number, number] = live ? [R.meCol, R.bot.col] : [1, 1]
  const fx = live ? R.fx : new Map<number, Fx>()
  const fate = live ? R.fate : null
  const showFate = playing && fate && now - fate.at < 1.6 ? fate : null
  const fateFalling = playing && !fate && now > PLAY - FALL - 0.2
  const od = odds(st)
  const incoming = playing ? R.items.find((it) => it.kind === "swap" && !R.ids.has(it.id) && it.arrive - now < 1.4) : undefined

  const chars = Array.from(cleanLine(line))
  const swapCount = chars.filter(isSwapChar).length

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch {
      setNotice("링크를 복사하지 못했어요. 주소창의 주소를 그대로 보내면 같은 판이 열립니다.")
    }
  }

  // 상태 한 줄: 지금 판에서 운이 누구에게 얼마나 있는지 숫자로 보여 준다.
  let title = "같은 판을 나와 그림자가 나란히 달립니다"
  let desc = "글자 +1 (큰 글자 +3). ⇄ 는 마지막 운명 주사위의 눈이 됩니다. 지는 쪽은 역전 확률을 올리고, 이기는 쪽은 막습니다."
  if (playing && now < 0) {
    title = "준비 — 1초 뒤 시작, 25초면 끝"
    desc = "← → (또는 A D, 아래 버튼)로 바구니를 옮겨 떨어지는 글자를 받으세요."
  } else if (fateFalling) {
    title = "🎲 운명 주사위가 떨어진다"
    desc = od
      ? `${NAME[od.roller]}가 눈 ${od.faces}개로 굴립니다 — 1~${od.faces} 이 나오면 점수 맞바꿈 (${od.pct}%).`
      : "동점이면 홀수는 나, 짝수는 그림자가 1점."
  } else if (playing) {
    if (incoming) {
      title =
        st.score[0] < st.score[1]
          ? "⇄ 가 온다 — 지고 있으니 받으면 역전 확률 +17%"
          : st.score[0] > st.score[1]
            ? "⇄ 가 온다 — 이기고 있으니 받으면 그림자 역전 확률 −17%"
            : "⇄ 가 온다 — 받아 두면 나중에 지고 있을 때 눈이 된다"
    } else {
      title = "글자를 받으세요"
    }
    desc = od
      ? `지금 끝나면 ${NAME[od.roller]}가 눈 ${od.faces}개로 굴려 ${od.pct}% 확률로 뒤집힙니다. (기본 2눈 + ${NAME[od.roller]} ⇄ ${st.tokens[od.roller]} − ${NAME[1 - od.roller]} ⇄ ${st.tokens[1 - od.roller]})`
      : "동점 — 지금 끝나면 주사위 홀짝으로 1점이 갈립니다."
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col gap-3 px-3 py-3 sm:py-6">
      <header className="flex items-baseline justify-between gap-2">
        <h1 className="text-lg font-bold tracking-tight">한 줄 레이스 30</h1>
        <p className="text-xs text-muted-foreground">내가 쓴 한 줄이 판이 된다</p>
      </header>

      {/* 나란히 비교: 점수 */}
      <div className="grid grid-cols-2 gap-2" aria-live="polite">
        <ScoreCard label="나" value={st.score[0]} tokens={st.tokens[0]} lead={st.score[0] > st.score[1]} tone="me" />
        <ScoreCard label="그림자" value={st.score[1]} tokens={st.tokens[1]} lead={st.score[1] > st.score[0]} tone="shadow" />
      </div>
      <div className="flex items-center gap-2">
        <Progress className="flex-1" value={phase === "idle" ? 0 : Math.max(0, (now / PLAY) * 100)} aria-label="지난 시간" />
        <span className="w-12 text-right text-sm font-semibold tabular-nums">
          {phase === "idle" ? "25초" : done ? "끝" : now < 0 ? "준비" : `${Math.ceil(PLAY - now)}초`}
        </span>
      </div>

      {/* 나란히 비교: 두 레인. 같은 판이 동시에 떨어진다 */}
      <div className="relative grid grid-cols-2 gap-2">
        <Lane
          side={0}
          items={items}
          now={now}
          fx={fx}
          col={cols[0]}
          ghost={ghost}
          result={done ? (st.score[0] > st.score[1] ? "win" : "lose") : null}
          onTap={(d) => move(d)}
        />
        <Lane side={1} items={items} now={now} fx={fx} col={cols[1]} ghost={ghost} result={done ? (st.score[1] > st.score[0] ? "win" : "lose") : null} />
        {playing && now < 0 && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="rounded-xl bg-background/90 px-5 py-3 text-2xl font-bold shadow">준비</span>
          </div>
        )}
        {showFate && <FateBanner fate={showFate} />}
      </div>

      {done && R ? (
        <ResultCard st={R.st} fate={R.fate} />
      ) : (
        <Alert className={cn("min-h-[4.5rem]", (fateFalling || incoming) && "border-amber-500 bg-amber-50")}>
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{desc}</AlertDescription>
        </Alert>
      )}

      {/* 사용자가 하는 일: 한 줄 적기 */}
      {phase !== "play" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            start()
          }}
        >
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              value={line}
              maxLength={MAX_LEN + 10}
              onChange={(e) => {
                setLine(e.target.value)
                if (err) setErr(null)
              }}
              placeholder={`한 줄 적기 · 예: ${GHOST}`}
              aria-label="판이 될 한 줄"
              aria-invalid={err ? true : undefined}
              autoFocus={phase === "idle"}
              enterKeyHint="go"
              className="h-11 text-base"
            />
            <Button type="submit" size="lg" className="h-11 shrink-0 px-4" ref={done ? againRef : undefined}>
              {done ? (
                <>
                  <RotateCcw /> 한 번 더
                </>
              ) : (
                "시작"
              )}
            </Button>
          </div>
          {err && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {ERR_TEXT[err]}
            </p>
          )}
          <div className="flex min-h-6 flex-wrap items-center gap-1" aria-label="판이 될 글자">
            {chars.length === 0 ? (
              <span className="text-xs text-muted-foreground">적은 글자가 그대로 떨어집니다. 띄어쓰기·문장부호는 ⇄ 가 돼요.</span>
            ) : (
              <>
                {chars.map((c, i) =>
                  isSwapChar(c) ? (
                    <Badge key={i} className="bg-amber-400 text-amber-950">
                      ⇄
                    </Badge>
                  ) : (
                    <Badge key={i} variant="secondary">
                      {c}
                    </Badge>
                  ),
                )}
                <span className="ml-1 text-xs text-muted-foreground">
                  {chars.length}/{MAX_LEN}자 · ⇄ {swapCount}개
                </span>
              </>
            )}
          </div>
          {done && (
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={copyLink}>
              {copied ? <Check /> : <Link2 />} {copied ? "복사했어요" : "같은 판 링크 복사"}
            </Button>
          )}
        </form>
      )}

      {/* 터치 조작 (방향키와 같은 동작) */}
      {phase === "play" && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="lg" className="h-14 text-base" onPointerDown={() => move(-1)} aria-label="왼쪽으로">
            <ArrowLeft /> 왼쪽
          </Button>
          <Button variant="outline" size="lg" className="h-14 text-base" onPointerDown={() => move(1)} aria-label="오른쪽으로">
            오른쪽 <ArrowRight />
          </Button>
        </div>
      )}

      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <footer className="mt-auto space-y-1 pt-2 text-xs leading-relaxed text-muted-foreground">
        <p>
          한 판은 준비 1초 + 25초이고, 25초가 되면 무조건 결과로 바뀝니다(탭을 벗어나면 판을 멈춤). 로그인·이름·개인 맞춤은 일부러
          뺐습니다. 점수는 저장하지 않고, 같은 한 줄이면 같은 판이라 링크로 같은 판을 겨룰 수 있습니다.
        </p>
        <p>
          같은 엔진 시뮬레이션(실력별 2,000판): 주사위로 승패가 뒤집힌 판 약 32%. 서툰 사람(정확도 0.5)도 34% 이기고, 잘하는
          사람(1.0)은 68% 이깁니다.{" "}
          <a className="underline underline-offset-2" href={REPO} target="_blank" rel="noreferrer">
            코드·측정 방법
          </a>
        </p>
      </footer>
    </main>
  )
}

function ScoreCard({ label, value, tokens, lead, tone }: { label: string; value: number; tokens: number; lead: boolean; tone: "me" | "shadow" }) {
  return (
    <Card size="sm" className={cn("py-2 transition-colors", lead && (tone === "me" ? "ring-2 ring-sky-600" : "ring-2 ring-violet-600"))}>
      <CardContent className="flex items-center justify-between px-3">
        <div className="flex flex-col">
          <span className={cn("text-sm font-semibold", tone === "me" ? "text-sky-700" : "text-violet-700")}>
            {label} {tone === "me" && <span className="font-normal text-muted-foreground">← →</span>}
          </span>
          <span className="text-[11px] text-amber-800">⇄ {tokens}개</span>
        </div>
        <span className="text-3xl font-bold tabular-nums">{value}</span>
      </CardContent>
    </Card>
  )
}

function Lane({
  side,
  items,
  now,
  fx,
  col,
  ghost,
  result,
  onTap,
}: {
  side: 0 | 1
  items: Item[]
  now: number
  fx: Map<number, Fx>
  col: number
  ghost: boolean
  result: "win" | "lose" | null
  onTap?: (d: number) => void
}) {
  const me = side === 0
  return (
    <div
      className={cn(
        "relative h-[min(44svh,330px)] min-h-[230px] touch-manipulation overflow-hidden rounded-xl border bg-muted/50 select-none",
        me ? "border-sky-300" : "border-violet-300",
      )}
      onPointerDown={
        onTap
          ? (e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const x = (e.clientX - r.left) / r.width
              onTap(x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0)
            }
          : undefined
      }
      aria-label={me ? "내 레인" : "그림자 레인"}
    >
      <div className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-dashed border-border" />
      <div className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-dashed border-border" />
      <span className={cn("absolute top-1.5 left-2 text-[11px] font-semibold", me ? "text-sky-700" : "text-violet-700")}>{me ? "나" : "그림자"}</span>

      {items.map((it) => {
        if (it.spawn > now) return null
        const f = fx.get(it.id)
        const age = f ? now - f.at : 0
        if (f && age > 0.45) return null
        const y = Math.min(CATCH, ((now - it.spawn) / FALL) * CATCH)
        const caught = f?.caught[side]
        const isFate = it.kind === "fate"
        return (
          <div
            key={it.id}
            className={cn("absolute flex justify-center transition-opacity", ghost && "opacity-40", f && !caught && "opacity-25")}
            style={{
              top: `${y}%`,
              left: isFate ? 0 : `${(it.col * 100) / 3}%`,
              width: isFate ? "100%" : `${100 / 3}%`,
              transform: "translateY(-100%)",
            }}
          >
            {isFate ? (
              <span className="mx-1 flex h-9 w-full items-center justify-center rounded-md bg-amber-400 text-sm font-bold text-amber-950 shadow">
                🎲 운명 주사위
              </span>
            ) : (
              <span
                className={cn(
                  "relative grid place-items-center rounded-md font-bold shadow-sm",
                  it.kind === "swap"
                    ? "size-9 bg-amber-400 text-lg text-amber-950"
                    : it.pts > 1
                      ? "size-10 border-2 border-foreground bg-background text-lg"
                      : "size-9 border bg-background text-base",
                  caught && "scale-125 transition-transform",
                )}
              >
                {it.ch}
                {it.kind === "char" && it.pts > 1 && (
                  <span className="absolute -top-2 -right-2 rounded-full bg-foreground px-1 text-[10px] leading-4 text-background">+3</span>
                )}
                {caught && (
                  <span className="absolute -top-5 text-xs font-bold whitespace-nowrap text-emerald-700">
                    {it.kind === "char" ? `+${it.pts}` : "⇄+1"}
                  </span>
                )}
              </span>
            )}
          </div>
        )
      })}

      {/* 바구니 */}
      <div
        className={cn("absolute h-3 rounded-full transition-[left] duration-75", me ? "bg-sky-600" : "bg-violet-600")}
        style={{ top: `${CATCH + 1}%`, left: `calc(${(col * 100) / 3}% + 6px)`, width: `calc(${100 / 3}% - 12px)` }}
      />

      {result && (
        <div className="absolute inset-x-0 bottom-0 flex justify-center pb-2">
          <Badge className={cn("text-sm", result === "win" ? "bg-emerald-600 text-white" : "bg-muted-foreground text-white")}>
            {result === "win" ? "승리" : "패배"}
          </Badge>
        </div>
      )}
    </div>
  )
}

function fateLine(f: Fate) {
  if (f.roller === null) return `동점 → 주사위 ${f.roll} (${f.roll % 2 ? "홀수: 나" : "짝수: 그림자"} +1)`
  return `${NAME[f.roller]}가 눈 ${f.faces}개로 굴림 → ${f.roll}`
}

function FateBanner({ fate }: { fate: Fate }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center px-2">
      <div
        className={cn(
          "rounded-xl px-4 py-2 text-center shadow-lg motion-safe:animate-in motion-safe:zoom-in-90",
          fate.swapped ? "bg-amber-400 text-amber-950" : "bg-background text-foreground ring-1 ring-border",
        )}
        role="status"
      >
        <div className="text-xs font-medium">🎲 {fateLine(fate)}</div>
        <div className="text-lg font-bold">
          {fate.roller === null
            ? `${fate.after[0]} : ${fate.after[1]}`
            : fate.swapped
              ? `뒤집혔다! ${fate.before[0]}:${fate.before[1]} → ${fate.after[0]}:${fate.after[1]}`
              : "막았다 — 그대로"}
        </div>
      </div>
    </div>
  )
}

function ResultCard({ st, fate }: { st: State; fate: Fate | null }) {
  const win = st.score[0] > st.score[1]
  let verdict = win ? "글자 점수대로 이겼다" : "글자 점수대로 졌다"
  if (fate?.swapped) verdict = win ? "지고 있었는데 주사위가 뒤집어 줬다" : "이기고 있었는데 주사위에 뒤집혔다"
  else if (fate && fate.roller !== null) verdict = win ? `그림자의 역전 주사위(${fate.faces}눈)를 막고 이겼다` : `역전 주사위(${fate.faces}눈)가 빗나갔다`
  else if (fate) verdict = "동점이라 주사위 홀짝으로 갈렸다"
  return (
    <Card size="sm">
      <CardContent className="space-y-1.5 px-3">
        <p className="text-base font-bold">
          {win ? "이겼다!" : "졌다… 한 번 더?"} {st.score[0]} : {st.score[1]}
        </p>
        <p className="text-sm font-semibold">{verdict}</p>
        <p className="text-sm text-muted-foreground">
          글자로 번 점수 나 {st.letters[0]} : {st.letters[1]} 그림자 · 받은 ⇄ 나 {st.tokens[0]} : {st.tokens[1]} 그림자
          {fate && ` · 🎲 ${fateLine(fate)}`}
        </p>
      </CardContent>
    </Card>
  )
}
