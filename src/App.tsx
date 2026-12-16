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
  isSwapChar,
  lineError,
  newBot,
  resolveItem,
  type Bot,
  type Flip,
  type Item,
  type LineError,
} from "@/game/engine"

const READY = 1 // 준비 1초 + 한 판 25초 = 26초
const CATCH = 84 // 바구니 줄의 위치(레인 높이 %)
const GHOST = "오늘 점심 뭐 먹지?"
const SHADOW_SKILL = 0.8
const REPO = "https://github.com/nate-fe/line-race-30"

type Phase = "idle" | "play" | "done"
type Fx = { at: number; caught: [boolean, boolean] }

interface Run {
  items: Item[]
  ids: Set<number>
  fx: Map<number, Fx>
  meCol: number
  bot: Bot
  score: [number, number]
  flips: Flip[]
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
      score: [0, 0],
      flips: [],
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

  // 게임 루프
  useEffect(() => {
    if (phase !== "play") return
    let raf = 0
    const loop = () => {
      const R = run.current!
      const now = nowSec() - R.t0
      if (now >= 0) {
        botStep(R.bot, now, R.items, R.ids, R.score[1], R.score[0], Math.random, SHADOW_SKILL)
        for (const it of R.items) {
          if (R.ids.has(it.id) || it.arrive > now) continue
          R.ids.add(it.id)
          const res = resolveItem(it, [R.meCol, R.bot.col], R.score, Math.random)
          R.score = res.score
          R.fx.set(it.id, { at: now, caught: res.caught })
          if (res.flip) R.flips.push(res.flip)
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
  const playing = phase === "play" && R
  const now = R && phase !== "idle" ? Math.min(PLAY, nowSec() - R.t0) : 1.75
  const previewLine = cleanLine(line) || GHOST
  const items = R && phase === "play" ? R.items : phase === "done" ? [] : buildCourse(previewLine)
  const ghost = !R || phase === "idle" ? !cleanLine(line) : false
  const score: [number, number] = R && phase !== "idle" ? R.score : [0, 0]
  const cols: [number, number] = R && phase !== "idle" ? [R.meCol, R.bot.col] : [1, 1]
  const fx = R && phase !== "idle" ? R.fx : new Map<number, Fx>()
  const done = phase === "done"
  const lastFlip = R?.flips.at(-1)
  const recentFlip = playing && lastFlip && now - lastFlip.at < 1.4 ? lastFlip : null
  const fateFalling = playing && now > PLAY - FALL - 0.2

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

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col gap-3 px-3 py-3 sm:py-6">
      <header className="flex items-baseline justify-between gap-2">
        <h1 className="text-lg font-bold tracking-tight">한 줄 레이스 30</h1>
        <p className="text-xs text-muted-foreground">내가 쓴 한 줄이 판이 된다</p>
      </header>

      {/* 나란히 비교: 점수 */}
      <div className="grid grid-cols-2 gap-2" aria-live="polite">
        <ScoreCard label="나" hint="← →" value={score[0]} lead={score[0] > score[1]} tone="me" />
        <ScoreCard label="그림자" hint="AI" value={score[1]} lead={score[1] > score[0]} tone="shadow" />
      </div>
      <Progress value={phase === "idle" ? 0 : Math.max(0, (now / PLAY) * 100)} aria-label="남은 시간" />

      {/* 나란히 비교: 두 레인. 같은 판이 동시에 떨어진다 */}
      <div className="relative grid grid-cols-2 gap-2">
        <Lane
          side={0}
          items={items}
          now={now}
          fx={fx}
          col={cols[0]}
          ghost={ghost}
          result={done ? (score[0] > score[1] ? "win" : "lose") : null}
          onTap={(d) => move(d)}
        />
        <Lane side={1} items={items} now={now} fx={fx} col={cols[1]} ghost={ghost} result={done ? (score[1] > score[0] ? "win" : "lose") : null} />
        {playing && now < 0 && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="rounded-xl bg-background/90 px-5 py-3 text-2xl font-bold shadow">준비</span>
          </div>
        )}
        {recentFlip && <FlipBanner flip={recentFlip} />}
      </div>

      {/* 상태 한 줄 */}
      {done && R ? (
        <ResultCard score={R.score} flips={R.flips} />
      ) : (
        <Alert className={cn("min-h-[3.25rem]", fateFalling && "border-amber-500 bg-amber-50")}>
          <AlertTitle>
            {fateFalling
              ? "마지막 운명 동전이 떨어진다"
              : playing
                ? "글자를 잡으세요 · ⇄ 는 걸어 볼지 피할지"
                : "같은 판을 나와 그림자가 나란히 달립니다"}
          </AlertTitle>
          <AlertDescription>
            {fateFalling
              ? "앞면이면 점수가 통째로 뒤바뀝니다. 동점이면 앞면 쪽이 1점."
              : "글자 +1 (큰 글자 +3) · ⇄ 를 잡으면 동전을 던져 앞면이면 두 점수를 맞바꿉니다."}
          </AlertDescription>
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
              <span className="text-xs text-muted-foreground">
                적은 글자가 그대로 떨어집니다. 띄어쓰기·문장부호는 ⇄ 뒤집기 글자가 돼요.
              </span>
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
          로그인·이름·개인 맞춤은 일부러 뺐습니다. 열자마자 누구나 '나'로 시작합니다. 점수는 저장하지 않고,
          같은 한 줄이면 같은 판이 나와 링크로 같은 판을 겨룰 수 있습니다. 동전은 매번 새로 던집니다.
        </p>
        <p>
          시뮬레이션 2,000판: 20초에 지고 있던 쪽이 이긴 판 50.4%, 마지막 운명 동전이 승패를 바꾼 판 39.1%.{" "}
          <a className="underline underline-offset-2" href={REPO} target="_blank" rel="noreferrer">
            코드·측정 방법
          </a>
        </p>
      </footer>
    </main>
  )
}

function ScoreCard({ label, hint, value, lead, tone }: { label: string; hint: string; value: number; lead: boolean; tone: "me" | "shadow" }) {
  return (
    <Card size="sm" className={cn("py-2 transition-colors", lead && (tone === "me" ? "ring-2 ring-sky-600" : "ring-2 ring-violet-600"))}>
      <CardContent className="flex items-center justify-between px-3">
        <div className="flex flex-col">
          <span className={cn("text-sm font-semibold", tone === "me" ? "text-sky-700" : "text-violet-700")}>{label}</span>
          <span className="text-[11px] text-muted-foreground">{lead ? "앞서는 중" : hint}</span>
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
        "relative h-[min(46svh,340px)] min-h-[240px] touch-manipulation overflow-hidden rounded-xl border bg-muted/50 select-none",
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
      <span className={cn("absolute top-1.5 left-2 text-[11px] font-semibold", me ? "text-sky-700" : "text-violet-700")}>
        {me ? "나" : "그림자"}
      </span>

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
            style={{ top: `${y}%`, left: isFate ? 0 : `${(it.col * 100) / 3}%`, width: isFate ? "100%" : `${100 / 3}%`, transform: "translateY(-100%)" }}
          >
            {isFate ? (
              <span className="mx-1 flex h-9 w-full items-center justify-center rounded-md bg-amber-400 text-sm font-bold text-amber-950 shadow">
                ⇄ 운명 동전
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
                {caught && it.kind === "char" && (
                  <span className="absolute -top-5 text-xs font-bold text-emerald-700">+{it.pts}</span>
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

function FlipBanner({ flip }: { flip: Flip }) {
  const who = flip.by === "fate" ? "운명 동전" : flip.by === "me" ? "내가 잡은 ⇄" : flip.by === "shadow" ? "그림자가 잡은 ⇄" : "둘 다 잡은 ⇄"
  const tiedFate = flip.kind === "fate" && flip.before[0] === flip.before[1]
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center px-2">
      <div
        className={cn(
          "rounded-xl px-4 py-2 text-center shadow-lg motion-safe:animate-in motion-safe:zoom-in-90",
          flip.heads ? "bg-amber-400 text-amber-950" : "bg-background text-foreground ring-1 ring-border",
        )}
        role="status"
      >
        <div className="text-xs font-medium">{who} → 동전 {flip.heads ? "앞면" : "뒷면"}</div>
        <div className="text-lg font-bold">
          {tiedFate ? `동점 깨짐 ${flip.after[0]}:${flip.after[1]}` : flip.heads && flip.before[0] === flip.before[1] ? "동점이라 그대로" : flip.heads ? `뒤집혔다! ${flip.before[0]}:${flip.before[1]} → ${flip.after[0]}:${flip.after[1]}` : "그대로"}
        </div>
      </div>
    </div>
  )
}

function ResultCard({ score, flips }: { score: [number, number]; flips: Flip[] }) {
  const win = score[0] > score[1]
  const turned = flips.filter((f) => f.heads)
  return (
    <Card size="sm">
      <CardContent className="space-y-2 px-3">
        <p className="text-base font-bold">
          {win ? "이겼다!" : "졌다… 한 번 더?"} {score[0]} : {score[1]}
        </p>
        <p className="text-sm text-muted-foreground">
          동전 {flips.length}번 · 뒤집힘 {turned.length}번
          {flips.length === 0 && " — ⇄ 를 아무도 안 잡았어요. 띄어쓰기를 늘리면 뒤집기가 많아집니다."}
        </p>
        {flips.length > 0 && (
          <ol className="flex flex-wrap gap-1">
            {flips.map((f, i) => (
              <li key={i}>
                <Badge variant={f.heads ? "default" : "outline"} className={cn(f.heads && "bg-amber-400 text-amber-950")}>
                  {f.at.toFixed(0)}초 {f.kind === "fate" ? "운명" : f.by === "me" ? "나" : f.by === "shadow" ? "그림자" : "둘다"} {f.heads ? "앞" : "뒤"}
                </Badge>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
