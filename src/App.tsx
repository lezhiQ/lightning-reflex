import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// ---- Constants ----
const WORDS = ['红', '蓝', '绿', '黄', '紫', '橙']
const COLORS: Record<string, string> = {
  红: '#FF3B30', 蓝: '#007AFF', 绿: '#34C759',
  黄: '#FFCC00', 紫: '#AF52DE', 橙: '#FF9500',
}
const COLOR_NAMES = Object.keys(COLORS)
const BASE_DURATION = 30
const SPEED_DURATION = 15
const CORRECT_SCORE = 10
const WRONG_PENALTY = 5

// ---- Types ----
type Screen = 'start' | 'mode' | 'countdown' | 'game' | 'result' | 'leaderboard'
type GameMode = 'classic' | 'reverse' | 'speed'

interface GameState {
  score: number; streak: number; maxStreak: number
  correctCount: number; wrongCount: number
  avgReactionTime: number; reactionTimes: number[]; mode: GameMode
}

interface LeaderboardEntry { name: string; score: number; date: string; time?: string; mode?: string }

interface Particle { id: number; x: number; y: number; color: string }

// ---- Audio ----
let audioCtx: AudioContext | null = null
function getCtx() { if (!audioCtx) audioCtx = new AudioContext(); return audioCtx }
function beep(f: number, d: number, t: OscillatorType = 'square') {
  try {
    const c = getCtx(); const o = c.createOscillator(); const g = c.createGain()
    o.type = t; o.frequency.value = f; g.gain.value = 0.08
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d)
    o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + d)
  } catch {}
}
function playCorrect() { beep(880, 0.08); setTimeout(() => beep(1320, 0.12), 50) }
function playWrong() { beep(200, 0.18, 'sawtooth') }
function playEnd() { beep(440, 0.12); setTimeout(() => beep(330, 0.12), 120); setTimeout(() => beep(220, 0.25), 240) }

// ---- Vibration ----
function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern) } catch {}
}

// ---- Helpers ----
function randItem<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)] }

function genStimulus(): { word: string; colorName: string } {
  const word = randItem(WORDS)
  const avail = COLOR_NAMES.filter(c => c !== word)
  return { word, colorName: randItem(avail) }
}

// ---- API ----
const API = '/api'
async function fetchLB(): Promise<LeaderboardEntry[]> {
  try { const r = await fetch(`${API}/leaderboard`); if (r.ok) return r.json() } catch {}
  return getLocalLB()
}
async function postScore(name: string, score: number, mode: string) {
  const entry = { name, score, date: new Date().toLocaleDateString('zh-CN'), mode }
  try {
    const r = await fetch(`${API}/leaderboard`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, score, mode }),
    })
    if (r.ok) { saveLocalLB(entry); return r.json() }
  } catch {}
  saveLocalLB(entry)
}
function getLocalLB(): LeaderboardEntry[] {
  try { const d = localStorage.getItem('lr-lb'); return d ? JSON.parse(d) : [] } catch { return [] }
}
function saveLocalLB(e: LeaderboardEntry) {
  const lb = getLocalLB(); lb.push(e); lb.sort((a, b) => b.score - a.score)
  localStorage.setItem('lr-lb', JSON.stringify(lb.slice(0, 30)))
}

// ---- Rank System ----
type Rank = { name: string; emoji: string; color: string; min: number }
const RANKS: Rank[] = [
  { name: '王者', emoji: '👑', color: '#FFD700', min: 300 },
  { name: '钻石', emoji: '💎', color: '#00D4FF', min: 200 },
  { name: '黄金', emoji: '🥇', color: '#FFCC00', min: 120 },
  { name: '白银', emoji: '🥈', color: '#C0C0C0', min: 60 },
  { name: '青铜', emoji: '🥉', color: '#CD7F32', min: 0 },
]
function getRank(score: number): Rank {
  for (const r of RANKS) if (score >= r.min) return r
  return RANKS[RANKS.length - 1]
}
function getRankPercentile(score: number): number {
  // Rough percentile estimate
  if (score >= 300) return 99
  if (score >= 200) return 90
  if (score >= 120) return 70
  if (score >= 60) return 40
  if (score >= 30) return 20
  return 10
}

// ---- AI Commentary ----
const COM: Record<string, string[]> = {
  god: ['反应力超人！🧠⚡ 量子计算机级别的脑速，建议报名最强大脑！', '闪电侠本侠！⚡ 人类反应极限已被你刷新！', '离谱！这分数高得不像话 🏆 你是不是暗装了AI芯片？', '请收下我的膝盖！这个水平已经是"游戏在适应你" 🤖'],
  great: ['超越了90%的玩家 🔥 再来一局冲王者！', '大脑在高速燃烧！前额叶皮层一定在疯狂运转 🧠', '这个分数可以发朋友圈炫耀了 📸 不过你还能更高！'],
  good: ['中等偏上，再玩几局就能找到感觉 💪', '有潜力！大脑正在热身，下一局肯定更好 🔥', '不赖不赖，比普通人强一截 👍 但还没尽全力！'],
  ok: ['还有提升空间。昨晚没睡好？还是手机太卡？🤔', '大脑刚启动…☕ 喝杯咖啡暖暖再来！', '中规中矩，但这成绩不值得分享 🤫 偷偷再练？'],
  low: ['大脑还在加载…⌛ 别急，先适应色彩干扰！', 'Stroop效应把你难住了吧 😅 正常的，多玩几次就好！', '稳住别慌！越急越容易错，放轻松反而更快 🧘'],
}
const SPEC: Record<string, string[]> = {
  zero: ['你倒是点啊！😭 30秒就这么过去了？', '这是挂机流？🤔 按钮们等着你翻牌子呢！'],
  blind: ['你的策略是"所有选项都点一遍"？🎯 命中率感人～', '闭眼流打法？看清楚颜色再按！😂'],
  speedD: ['手速很快！但准确率拖后腿 🏃 稳一点！'],
  comboK: ['连击王！🔥 节奏感简直完美！', '这连击太夸张了！开了"专注模式"？🧘'],
}
function genCommentary(s: GameState): string {
  const { score, maxStreak, correctCount: c, wrongCount: w, avgReactionTime: rt } = s
  const total = c + w; const acc = total > 0 ? c / total : 0
  if (c === 0 && w === 0) return randItem(SPEC.zero)
  if (w > c && acc < 0.4) return randItem(SPEC.blind)
  if (rt < 400 && acc < 0.6) return randItem(SPEC.speedD)
  if (maxStreak >= 12 && acc > 0.8) return randItem(SPEC.comboK)
  if (score >= 300) return randItem(COM.god)
  if (score >= 200) return randItem(COM.great)
  if (score >= 120) return randItem(COM.good)
  if (score >= 60) return randItem(COM.ok)
  return randItem(COM.low)
}

// ---- Countdown ----
function Countdown({ onDone }: { onDone: () => void }) {
  const [c, setC] = useState(3)
  useEffect(() => {
    if (c <= 0) { onDone(); return }
    beep(600, 0.08, 'sine')
    const t = setTimeout(() => setC(x => x - 1), 600)
    return () => clearTimeout(t)
  }, [c, onDone])
  const label = c === 0 ? 'GO!' : String(c)
  const cls = c === 0 ? 'text-neon-green' : c === 1 ? 'text-neon-yellow' : 'text-white'
  return (
    <div className="flex items-center justify-center h-full bg-dark-bg">
      <motion.div key={label} initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.25 }}
        className={`text-9xl font-black ${cls}`}>{label}</motion.div>
    </div>
  )
}

// ---- Toast ----
function Toast({ msg, onClose }: { msg: string; onClose: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 2200); return () => clearTimeout(t) }, [onClose])
  return (
    <motion.div initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}
      className="fixed top-6 left-1/2 -translate-x-1/2 z-[200] px-5 py-3 rounded-xl bg-neon-green text-black font-bold text-sm shadow-xl">
      {msg}
    </motion.div>
  )
}

// ---- Mode Select ----
const MODES: { id: GameMode; icon: string; title: string; desc: string; time: string; color: string }[] = [
  { id: 'classic', icon: '🎨', title: '经典模式', desc: '看字的颜色，点对应按钮', time: '30秒', color: 'from-neon-green to-neon-blue' },
  { id: 'reverse', icon: '🔄', title: '反转模式', desc: '看色块，选对应的字', time: '30秒', color: 'from-neon-pink to-neon-orange' },
  { id: 'speed', icon: '⚡', title: '闪电极速', desc: '15秒超短局，速度分翻倍', time: '15秒', color: 'from-neon-yellow to-red-400' },
]

function ModeScreen({ onSelect, dailyOn }: { onSelect: (m: GameMode) => void; dailyOn: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-5 bg-gradient-to-b from-[#0a0a12] via-[#12122a] to-[#0a0a12]">
      <motion.h2 initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="text-2xl font-black mb-8 text-white">选择模式</motion.h2>
      <div className="space-y-3 w-full max-w-xs">
        {MODES.map((m, i) => (
          <motion.button key={m.id} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.1 + i * 0.1 }}
            whileTap={{ scale: 0.96 }} whileHover={{ scale: 1.02 }}
            onClick={() => onSelect(m.id)}
            className={`w-full p-4 rounded-2xl text-left bg-card-bg/80 border border-gray-700/40
              shadow-lg hover:border-gray-500/60 transition-all`}>
            <div className="flex items-center gap-3">
              <span className="text-2xl">{m.icon}</span>
              <div className="flex-1">
                <div className="text-white font-bold text-sm">{m.title}</div>
                <div className="text-gray-500 text-xs">{m.desc}</div>
              </div>
              <span className="text-gray-500 text-xs bg-black/30 px-2 py-0.5 rounded">{m.time}</span>
            </div>
          </motion.button>
        ))}
        {/* Daily Challenge */}
        <motion.button initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
          transition={{ delay: 0.4 }}
          whileTap={{ scale: 0.96 }} whileHover={{ scale: 1.02 }}
          onClick={() => onSelect('classic')}
          className={`w-full p-4 rounded-2xl text-left border shadow-lg transition-all relative overflow-hidden
            ${dailyOn
              ? 'bg-gradient-to-r from-yellow-500/15 to-orange-500/15 border-yellow-500/40 hover:border-yellow-400/60'
              : 'bg-card-bg/50 border-gray-800/30 opacity-60'}`}>
          <div className="flex items-center gap-3 relative z-10">
            <span className="text-2xl">📅</span>
            <div className="flex-1">
              <div className="text-white font-bold text-sm flex items-center gap-2">
                每日挑战
                {dailyOn && <span className="text-[10px] bg-neon-green/20 text-neon-green px-1.5 py-0.5 rounded-full">今日可玩</span>}
              </div>
              <div className="text-gray-500 text-xs">固定种子，所有人同题PK</div>
            </div>
            <span className="text-gray-500 text-xs bg-black/30 px-2 py-0.5 rounded">30秒</span>
          </div>
          {dailyOn && <div className="absolute inset-0 bg-gradient-to-r from-yellow-500/5 to-transparent" />}
        </motion.button>
      </div>
    </div>
  )
}

// ---- Game Screen ----
function GameScreen({ mode, onDone }: { mode: GameMode; onDone: (s: GameState) => void }) {
  const duration = mode === 'speed' ? SPEED_DURATION : BASE_DURATION
  const speedMult = mode === 'speed' ? 2 : 1
  const speedThresh = mode === 'speed' ? 400 : 600

  const [timeLeft, setTimeLeft] = useState(duration)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [maxStreak, setMaxStreak] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [wrong, setWrong] = useState(0)
  const [times, setTimes] = useState<number[]>([])
  const [stim, setStim] = useState(() => mode === 'classic' ? genStimulus() : genStimulus())
  const [fb, setFb] = useState<'correct' | 'wrong' | null>(null)
  const [shake, setShake] = useState(false)
  const [particles, setParticles] = useState<Particle[]>([])
  const [popup, setPopup] = useState<{ id: number; v: string } | null>(null)
  const lastTap = useRef(Date.now())
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined)
  const fbRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pidRef = useRef(0)

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setTimeLeft(t => { if (t <= 1) { clearInterval(timerRef.current); return 0 } return t - 1 })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [])

  useEffect(() => {
    if (timeLeft <= 0) {
      playEnd()
      const avg = times.length > 0 ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0
      onDone({ score, streak: maxStreak, maxStreak, correctCount: correct, wrongCount: wrong, avgReactionTime: avg, reactionTimes: times, mode })
    }
  }, [timeLeft])

  const spawn = (color: string) => {
    const np: Particle[] = []
    for (let i = 0; i < 10; i++) np.push({ id: pidRef.current++, x: (Math.random() - 0.5) * 120, y: (Math.random() - 0.5) * 120, color })
    setParticles(p => [...p, ...np])
    setTimeout(() => setParticles(p => p.filter(x => !np.find(n => n.id === x.id))), 600)
  }

  const nextStim = useCallback(() => {
    if (mode === 'classic') return genStimulus()
    return genStimulus() // Both classic and daily use same stimulus generation
  }, [mode])

  const handle = useCallback((value: string) => {
    if (timeLeft <= 0) return
    const now = Date.now()
    const rt = now - lastTap.current; lastTap.current = now

    // In reverse mode: stim shows a color block, player picks the WORD
    // value is the word they picked, stim.colorName is the correct color
    // In classic/speed: stim shows a word in a color, player picks the COLOR
    // value is the color name they picked, stim.colorName is the correct color
    const isCorrect = mode === 'reverse'
      ? value === stim.colorName  // In reverse, value is colorName (we show word buttons)
      : value === stim.colorName  // In classic/speed, value is colorName

    if (isCorrect) {
      playCorrect(); vibrate(30)
      const streakBonus = Math.min(streak * 2, 20)
      const speedBonus = rt < speedThresh ? 5 * speedMult : 0
      setScore(s => s + CORRECT_SCORE + streakBonus + speedBonus)
      setStreak(s => { const ns = s + 1; setMaxStreak(m => Math.max(m, ns)); return ns })
      setCorrect(c => c + 1); setTimes(r => [...r, rt])
      setFb('correct'); spawn(COLORS[stim.colorName])
      setPopup({ id: Date.now(), v: `+${CORRECT_SCORE + streakBonus + speedBonus}` })
      setTimeout(() => setPopup(null), 700)
    } else {
      playWrong(); vibrate([50, 50, 50])
      setScore(s => Math.max(0, s - WRONG_PENALTY)); setStreak(0); setWrong(c => c + 1)
      setFb('wrong'); setShake(true); setTimeout(() => setShake(false), 400)
    }
    if (fbRef.current) clearTimeout(fbRef.current)
    fbRef.current = setTimeout(() => setFb(null), 200)
    // Generate next stimulus
    setStim(nextStim())
  }, [stim.colorName, streak, timeLeft, mode, nextStim])

  const pct = (timeLeft / duration) * 100
  const barColor = pct > 50 ? 'from-neon-green to-emerald-400' : pct > 25 ? 'from-neon-yellow to-amber-400' : 'from-red-500 to-red-400'

  return (
    <div className="flex flex-col items-center h-full px-4 pt-6 pb-4 bg-gradient-to-b from-[#0a0a12] to-[#0d0d1a] relative">
      {/* Particles */}
      <AnimatePresence>
        {particles.map(p => (
          <motion.div key={p.id} initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: p.x, y: p.y, scale: 0, opacity: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="absolute w-3 h-3 rounded-full pointer-events-none z-50"
            style={{ backgroundColor: p.color, left: '50%', top: '45%' }} />
        ))}
      </AnimatePresence>

      {/* Timer bar */}
      <div className="w-full h-2.5 bg-gray-800/80 rounded-full mb-3 overflow-hidden">
        <motion.div className={`h-full rounded-full bg-gradient-to-r ${barColor} shadow-[0_0_12px_rgba(57,255,20,0.3)]`}
          animate={{ width: `${pct}%` }} transition={{ duration: 0.3 }} />
      </div>

      {/* Header */}
      <div className="flex justify-between items-center w-full mb-3 px-1">
        <div className="text-gray-400 text-sm font-mono bg-black/30 px-2.5 py-1 rounded-lg">
          ⏱ {timeLeft}s
        </div>
        <div className="relative">
          <motion.div key={score} animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 0.15 }}
            className="text-neon-yellow font-black text-3xl drop-shadow-[0_0_12px_rgba(255,230,0,0.3)]">
            {score}
          </motion.div>
          <AnimatePresence>
            {popup && (
              <motion.div initial={{ y: 0, opacity: 1, scale: 1 }} animate={{ y: -35, opacity: 0, scale: 1.3 }}
                className="absolute top-0 left-1/2 -translate-x-1/2 text-neon-green font-black text-base pointer-events-none whitespace-nowrap">
                {popup.v}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="text-gray-400 text-sm min-w-[55px] text-right bg-black/30 px-2.5 py-1 rounded-lg">
          {streak > 0 ? (
            <motion.span key={streak} initial={{ scale: 1.4 }} animate={{ scale: 1 }}
              className="text-neon-orange font-semibold">🔥 {streak}连击</motion.span>
          ) : <span className="text-gray-600">-</span>}
        </div>
      </div>

      {/* Mode Indicator */}
      <div className="text-gray-500 text-[10px] mb-1 tracking-wider uppercase">
        {mode === 'classic' ? '经典模式 · 看字选色' : mode === 'reverse' ? '反转模式 · 看色选字' : '闪电极速 · 速度翻倍'}
      </div>

      {/* Stimulus */}
      <div className="flex-1 flex items-center justify-center">
        <motion.div
          key={`${stim.word}-${stim.colorName}`}
          initial={{ scale: 0.3, rotateY: -90 }}
          animate={{ scale: shake ? 1.06 : 1, rotateY: 0, x: shake ? [0, -12, 12, -8, 8, -4, 4, 0] : 0 }}
          transition={{ duration: 0.2, type: 'spring' }} className="relative">
          <div className="absolute inset-0 blur-3xl opacity-25 rounded-full"
            style={{ backgroundColor: COLORS[stim.colorName] }} />

          {mode === 'reverse' ? (
            /* Reverse mode: show a colored circle */
            <div className="w-44 h-44 rounded-full relative z-10 shadow-[0_0_80px_rgba(0,0,0,0.3)]"
              style={{ backgroundColor: COLORS[stim.colorName], boxShadow: `0 0 80px ${COLORS[stim.colorName]}40` }} />
          ) : (
            /* Classic/Speed: show colored word */
            <div className="text-[7.5rem] font-black select-none relative z-10 leading-none"
              style={{ color: COLORS[stim.colorName], textShadow: `0 0 60px ${COLORS[stim.colorName]}50` }}>
              {stim.word}
            </div>
          )}

          <AnimatePresence>
            {fb && (
              <motion.div initial={{ scale: 0, rotate: -20, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 1.5, opacity: 0 }}
                transition={{ duration: 0.1 }}
                className={`absolute inset-0 flex items-center justify-center text-6xl z-20 ${fb === 'correct' ? 'text-neon-green' : 'text-red-500'}`}
                style={{ textShadow: fb === 'correct' ? '0 0 40px #39ff14' : '0 0 40px #ef4444' }}>
                {fb === 'correct' ? '✓' : '✗'}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Hint */}
      <p className="text-gray-600 text-xs mb-4">
        {mode === 'reverse'
          ? <>点击色块对应的<span className="text-white font-semibold">文字</span></>
          : <>点击文字的<span className="text-white font-semibold">实际颜色</span>，不是字义！</>
        }
      </p>

      {/* Answer buttons */}
      <div className="grid grid-cols-3 gap-3.5 w-full max-w-sm mb-4">
        {mode === 'reverse' ? (
          /* In reverse: show WORD buttons (红蓝绿黄紫橙), player picks word matching the color block */
          WORDS.map(word => (
            <motion.button key={word} whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.04 }}
              onClick={() => handle(COLOR_NAMES[WORDS.indexOf(word)])}
              className="aspect-square rounded-2xl flex items-center justify-center text-white font-bold text-xl
                bg-card-bg border-2 border-gray-600/50 shadow-lg active:border-white transition-all">
              {word}
            </motion.button>
          ))
        ) : (
          /* Classic/Speed: show COLOR buttons */
          COLOR_NAMES.map(cn => (
            <motion.button key={cn} whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.04 }}
              onClick={() => handle(cn)}
              className="aspect-square rounded-2xl flex items-center justify-center text-white font-bold text-xl
                shadow-[0_6px_24px_rgba(0,0,0,0.3)] active:brightness-110 transition-all"
              style={{ backgroundColor: COLORS[cn], boxShadow: `0 6px 28px ${COLORS[cn]}35` }}>
              {cn}
            </motion.button>
          ))
        )}
      </div>
    </div>
  )
}

// ---- Share Card (visual) ----
function ShareCard({ state, rank }: { state: GameState; rank: Rank }) {
  const modeNames: Record<GameMode, string> = { classic: '经典模式', reverse: '反转模式', speed: '闪电极速' }
  return (
    <div className="w-full max-w-xs rounded-2xl overflow-hidden border border-gray-700/30 shadow-2xl"
      style={{ background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)' }}>
      {/* Header */}
      <div className="text-center py-4 px-4" style={{ background: 'rgba(0,0,0,0.3)' }}>
        <div className="text-3xl mb-1">{rank.emoji}</div>
        <div className="text-lg font-black" style={{ color: rank.color }}>{rank.name}</div>
        <div className="text-gray-500 text-xs">超越了 {getRankPercentile(state.score)}% 的玩家</div>
      </div>
      {/* Score */}
      <div className="text-center py-3">
        <div className="text-5xl font-black bg-gradient-to-b from-neon-yellow to-neon-orange bg-clip-text text-transparent">
          {state.score}
        </div>
        <div className="text-gray-500 text-xs">分 · {modeNames[state.mode]}</div>
      </div>
      {/* Stats row */}
      <div className="flex justify-around px-4 py-3 border-t border-gray-700/20">
        <div className="text-center"><div className="text-neon-green font-bold">{state.correctCount}</div><div className="text-gray-600 text-[10px]">正确</div></div>
        <div className="text-center"><div className="text-red-400 font-bold">{state.wrongCount}</div><div className="text-gray-600 text-[10px]">错误</div></div>
        <div className="text-center"><div className="text-neon-orange font-bold">{state.maxStreak}</div><div className="text-gray-600 text-[10px]">连击</div></div>
        <div className="text-center"><div className="text-neon-blue font-bold">{state.avgReactionTime}ms</div><div className="text-gray-600 text-[10px]">反应</div></div>
      </div>
      {/* Footer */}
      <div className="text-center py-3 border-t border-gray-700/20">
        <p className="text-gray-500 text-[10px]">⚡ 闪电反应 · 抖音AI创变者计划2026</p>
      </div>
    </div>
  )
}

// ---- Result Screen ----
function ResultScreen({ state, onRestart, onLeaderboard, onBackToMode, scoreSaved, onScoreSaved }: {
  state: GameState; onRestart: () => void; onLeaderboard: () => void; onBackToMode: () => void
  scoreSaved: boolean; onScoreSaved: () => void
}) {
  const [comment, setComment] = useState('')
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')
  const [name, setName] = useState(localStorage.getItem('lr-name') || '')
  const [saved, setSaved] = useState(scoreSaved)
  const rank = getRank(state.score)

  useEffect(() => {
    setTimeout(() => { setComment(genCommentary(state)); setLoading(false) }, 500)
  }, [])

  const [saving, setSaving] = useState(false)
  const saveName = async () => {
    if (!name.trim()) return
    setSaving(true)
    localStorage.setItem('lr-name', name.trim())
    await postScore(name.trim(), state.score, state.mode)
    onScoreSaved()
    setSaved(true); setSaving(false); setToast('✅ 成绩已记录！')
  }

  const shareText = `⚡ 闪电反应 · ${rank.emoji}${rank.name}\n📊 ${state.score}分 | 🔥 ${state.maxStreak}连击 | ⏱ ${state.avgReactionTime}ms\n🏅 超越了${getRankPercentile(state.score)}%的玩家\n来挑战我吧！`

  const doShare = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: '闪电反应', text: shareText, url: location.href }); setToast('🎉 感谢分享！'); return } catch {}
    }
    try { await navigator.clipboard.writeText(shareText); setToast('📋 战绩已复制！去朋友圈粘贴炫耀吧') } catch {
      const ta = document.createElement('textarea'); ta.value = shareText
      ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta)
      ta.select(); document.execCommand('copy'); document.body.removeChild(ta)
      setToast('📋 已复制！')
    }
  }

  const acc = state.correctCount + state.wrongCount > 0
    ? Math.round((state.correctCount / (state.correctCount + state.wrongCount)) * 100) : 0
  const modeNames: Record<GameMode, string> = { classic: '经典模式', reverse: '反转模式', speed: '闪电极速' }

  return (
    <div className="flex flex-col items-center h-full px-5 py-6 bg-gradient-to-b from-[#0a0a12] via-[#12122a] to-[#0a0a12] overflow-y-auto">
      {toast && <Toast msg={toast} onClose={() => setToast('')} />}

      {/* Rank Badge */}
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.1 }}>
        <div className="text-6xl mb-1">{rank.emoji}</div>
        <div className="text-2xl font-black text-center mb-1" style={{ color: rank.color }}>{rank.name}</div>
        <p className="text-gray-500 text-xs text-center mb-2">超越了 {getRankPercentile(state.score)}% 的玩家</p>
      </motion.div>

      {/* Score */}
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
        transition={{ delay: 0.2, type: 'spring', stiffness: 200 }} className="relative my-1">
        <div className="text-7xl font-black bg-gradient-to-b from-neon-yellow via-neon-orange to-orange-500 bg-clip-text text-transparent">
          {state.score}
        </div>
        <span className="absolute -bottom-1 -right-5 text-sm text-gray-500 font-bold">分</span>
      </motion.div>
      <p className="text-gray-600 text-xs mb-4">{modeNames[state.mode]}</p>

      {/* Accuracy */}
      <div className="w-full max-w-xs mb-4">
        <div className="flex justify-between text-xs text-gray-400 mb-1.5">
          <span>准确率</span>
          <span className={acc >= 70 ? 'text-neon-green font-semibold' : 'text-neon-yellow'}>{acc}%</span>
        </div>
        <div className="w-full h-2 bg-gray-800/80 rounded-full overflow-hidden">
          <motion.div initial={{ width: 0 }} animate={{ width: `${acc}%` }}
            transition={{ delay: 0.3, duration: 0.8 }} className="h-full bg-gradient-to-r from-neon-green to-neon-blue rounded-full" />
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 w-full max-w-xs mb-4">
        <StatBox label="正确" v={`${state.correctCount}次`} color="text-neon-green" e="✅" />
        <StatBox label="错误" v={`${state.wrongCount}次`} color="text-red-400" e="❌" />
        <StatBox label="最大连击" v={`${state.maxStreak}`} color="text-neon-orange" e="🔥" />
        <StatBox label="平均反应" v={state.avgReactionTime > 0 ? `${state.avgReactionTime}ms` : '-'} color="text-neon-blue" e="⏱" />
      </div>

      {/* Name input */}
      {!saved && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
          className="w-full max-w-xs mb-4 flex gap-2">
          <input type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder="输入昵称，记录到排行榜" maxLength={10}
            className="flex-1 bg-card-bg border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none
              focus:border-neon-blue transition-colors placeholder-gray-500" />
          <button onClick={saveName} disabled={!name.trim() || saving}
            className="px-5 py-2.5 rounded-xl bg-neon-green text-black font-bold text-sm
              disabled:opacity-40 transition-opacity shadow-lg">{saving ? '保存中...' : '保存'}</button>
        </motion.div>
      )}

      {/* AI Comment */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}
        className="w-full max-w-xs bg-card-bg/80 backdrop-blur rounded-2xl p-4 mb-4 border border-gray-700/40">
        <div className="flex items-center gap-2 mb-2.5">
          <span>🤖</span><span className="text-gray-400 text-sm font-medium">AI 脑力鉴定</span>
        </div>
        {loading ? (
          <div className="flex gap-1.5">{[0, 1, 2].map(i => <motion.span key={i} className="w-2 h-2 bg-neon-blue rounded-full"
            animate={{ y: [-4, 4, -4] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />)}</div>
        ) : <p className="text-gray-300 text-sm leading-relaxed">{comment}</p>}
      </motion.div>

      {/* Share Card Preview */}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mb-4 w-full max-w-xs">
        <ShareCard state={state} rank={rank} />
      </motion.div>

      {/* Buttons */}
      <div className="flex gap-3 w-full max-w-xs">
        <motion.button whileTap={{ scale: 0.95 }} onClick={onRestart}
          className="flex-1 py-3.5 rounded-xl font-bold bg-gradient-to-r from-neon-green to-neon-blue text-black
            shadow-lg shadow-neon-blue/20">再来一局</motion.button>
        <motion.button whileTap={{ scale: 0.95 }} onClick={doShare}
          className="flex-1 py-3.5 rounded-xl font-bold bg-card-bg border border-gray-600/60 text-white
            hover:border-gray-500 transition-colors">📤 分享战绩</motion.button>
      </div>

      <div className="flex gap-4 mt-5">
        <button onClick={onBackToMode}
          className="text-gray-400 text-sm underline underline-offset-4 hover:text-gray-300">
          🔄 切换模式
        </button>
        <button onClick={onLeaderboard}
          className="text-gray-400 text-sm underline underline-offset-4 hover:text-gray-300">
          🏆 查看排行榜
        </button>
      </div>
    </div>
  )
}

function StatBox({ label, v, color, e }: { label: string; v: string; color: string; e: string }) {
  return (
    <motion.div whileHover={{ scale: 1.03 }}
      className="bg-card-bg/70 rounded-xl p-3 text-center border border-gray-800/40">
      <div className="text-lg mb-0.5">{e}</div>
      <div className={`text-2xl font-black ${color}`}>{v}</div>
      <div className="text-gray-500 text-xs mt-1">{label}</div>
    </motion.div>
  )
}

// ---- Leaderboard ----
function LeaderboardPanel({ onClose, onRestart, onBackToMode }: {
  onClose: () => void; onRestart: () => void; onBackToMode: () => void
}) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [loading, setLoading] = useState(true)
  const loadData = () => { setLoading(true); fetchLB().then(setEntries).catch(() => {}).finally(() => setLoading(false)) }
  useEffect(() => { loadData() }, [])

  return (
    <div className="flex flex-col items-center h-full px-5 py-8 bg-gradient-to-b from-[#0a0a12] to-[#0d0d1a] overflow-y-auto">
      <div className="flex items-center gap-3 mb-6">
        <h2 className="text-2xl font-black">🏆 排行榜</h2>
        <button onClick={loadData} disabled={loading}
          className="text-xs px-2.5 py-1 rounded-lg bg-card-bg border border-gray-700 text-gray-400 hover:text-white disabled:opacity-40 transition-colors">🔄 刷新</button>
      </div>
      {loading ? (
        <div className="flex gap-1.5 mt-12">{[0, 1, 2].map(i => <motion.span key={i} className="w-2.5 h-2.5 bg-neon-blue rounded-full"
          animate={{ y: [-5, 5, -5] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />)}</div>
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center mt-12"><span className="text-6xl mb-4">👻</span>
          <p className="text-gray-500 text-sm">还没有记录，快来挑战吧！</p></div>
      ) : (
        <div className="w-full max-w-sm space-y-2">
          {entries.map((e, i) => (
            <motion.div key={i} initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.03 }}
              className={`flex items-center justify-between px-4 py-3 rounded-xl ${
                i === 0 ? 'bg-gradient-to-r from-yellow-500/20 to-yellow-600/20 border border-yellow-500/40' :
                i === 1 ? 'bg-gradient-to-r from-gray-400/10 to-gray-500/10 border border-gray-500/30' :
                i === 2 ? 'bg-gradient-to-r from-orange-500/10 to-orange-600/10 border border-orange-600/20' :
                'bg-card-bg/60 border border-gray-800/40'}`}>
              <div className="flex items-center gap-3">
                <span className="text-lg w-7 text-center font-bold">
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : <span className="text-gray-600 text-sm">#{i + 1}</span>}
                </span>
                <div>
                  <span className="text-white text-sm font-semibold">{e.name}</span>
                  {e.time && <span className="text-gray-600 text-xs ml-2">{e.time}</span>}
                  {e.mode && <span className="text-gray-600 text-[10px] ml-1">· {e.mode}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-lg">{getRank(e.score).emoji}</span>
                <span className="text-neon-yellow font-black tabular-nums">{e.score}</span>
              </div>
            </motion.div>
          ))}
        </div>
      )}
      <div className="flex gap-3 mt-6 w-full max-w-sm">
        <button onClick={onRestart} className="flex-1 py-3.5 rounded-xl font-bold bg-gradient-to-r from-neon-green to-neon-blue text-black shadow-lg">开始挑战</button>
        <button onClick={onClose} className="flex-1 py-3.5 rounded-xl font-bold bg-card-bg border border-gray-600/60 text-white">返回</button>
      </div>
      <button onClick={onBackToMode} className="mt-4 text-gray-400 text-sm underline underline-offset-4 hover:text-gray-300">🔄 切换模式</button>
    </div>
  )
}

// ---- Start Screen ----
function StartScreen({ onStart, onLeaderboard }: { onStart: () => void; onLeaderboard: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-6 text-center bg-gradient-to-b from-[#0a0a12] via-[#12122a] to-[#0a0a12]">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {[...Array(12)].map((_, i) => (
          <motion.div key={i} className="absolute rounded-full opacity-15"
            style={{ width: `${16 + (i % 3) * 12}px`, height: `${16 + (i % 3) * 12}px`,
              backgroundColor: Object.values(COLORS)[i % 6], left: `${10 + (i * 13) % 80}%`, top: `${8 + (i * 19) % 84}%` }}
            animate={{ y: [0, -30, 0], scale: [1, 1.3, 1], opacity: [0.15, 0.3, 0.15] }}
            transition={{ duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut' }} />
        ))}
      </div>

      <motion.div initial={{ scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', duration: 0.8 }}
        className="text-8xl mb-3 relative z-10 drop-shadow-[0_0_30px_rgba(255,230,0,0.3)]">⚡</motion.div>

      <motion.h1 initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}
        className="text-6xl font-black mb-2 bg-gradient-to-r from-neon-yellow via-neon-green to-neon-blue bg-clip-text text-transparent relative z-10">
        闪电反应
      </motion.h1>

      <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }}
        className="text-gray-400 text-base mb-8 relative z-10">Stroop 色彩挑战</motion.p>

      <motion.button initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.7 }}
        whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.03 }} onClick={onStart}
        className="w-52 py-4 rounded-2xl text-xl font-bold relative z-10
          bg-gradient-to-r from-neon-green to-neon-blue text-black
          shadow-[0_0_40px_rgba(0,212,255,0.25)] hover:shadow-[0_0_60px_rgba(0,212,255,0.4)]
          transition-shadow duration-300">
        开始挑战
      </motion.button>

      <motion.button initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8 }}
        onClick={onLeaderboard}
        className="mt-5 text-gray-400 text-sm underline underline-offset-4 relative z-10 hover:text-gray-300">
        🏆 查看排行榜
      </motion.button>

      <p className="absolute bottom-6 text-gray-600 text-xs">抖音AI创变者计划2026 · 赛道一</p>
    </div>
  )
}

// ---- Main App ----
export default function App() {
  const [screen, setScreen] = useState<Screen>('start')
  const [gameMode, setGameMode] = useState<GameMode>('classic')
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [scoreSaved, setScoreSaved] = useState(false)
  const prevScreenRef = useRef<Screen>('start')

  const goToLeaderboard = () => { prevScreenRef.current = screen; setScreen('leaderboard') }
  const closeLeaderboard = () => { setScreen(prevScreenRef.current) }
  const startGame = () => setScreen('mode')
  const selectMode = (m: GameMode) => { setGameMode(m); setScreen('countdown') }
  const onCountdownDone = () => setScreen('game')
  const onGameDone = (s: GameState) => { setGameState(s); setScoreSaved(false); setScreen('result') }
  const restart = () => { setScreen('countdown'); setGameState(null); setScoreSaved(false) }
  const backToMode = () => { setScreen('mode'); setGameState(null); setScoreSaved(false) }

  return (
    <div className="h-full w-full max-w-md mx-auto overflow-hidden">
      <AnimatePresence mode="wait">
        {screen === 'start' && (
          <motion.div key="start" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <StartScreen onStart={startGame} onLeaderboard={goToLeaderboard} />
          </motion.div>
        )}
        {screen === 'mode' && (
          <motion.div key="mode" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} className="h-full">
            <ModeScreen onSelect={selectMode} dailyOn={true} />
          </motion.div>
        )}
        {screen === 'countdown' && (
          <motion.div key="countdown" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <Countdown onDone={onCountdownDone} />
          </motion.div>
        )}
        {screen === 'game' && (
          <motion.div key="game" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <GameScreen mode={gameMode} onDone={onGameDone} />
          </motion.div>
        )}
        {screen === 'result' && gameState && (
          <motion.div key="result" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="h-full">
            <ResultScreen state={gameState} onRestart={restart} onLeaderboard={goToLeaderboard}
              onBackToMode={backToMode} scoreSaved={scoreSaved} onScoreSaved={() => setScoreSaved(true)} />
          </motion.div>
        )}
        {screen === 'leaderboard' && (
          <motion.div key="leaderboard" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="h-full">
            <LeaderboardPanel onClose={closeLeaderboard} onRestart={restart} onBackToMode={backToMode} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
