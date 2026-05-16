import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// ---- Constants ----
const WORDS = ['红', '蓝', '绿', '黄', '紫', '橙']
const COLORS: Record<string, string> = {
  红: '#FF3B30',
  蓝: '#007AFF',
  绿: '#34C759',
  黄: '#FFCC00',
  紫: '#AF52DE',
  橙: '#FF9500',
}
const COLOR_NAMES = Object.keys(COLORS)
const GAME_DURATION = 30
const CORRECT_SCORE = 10
const WRONG_PENALTY = 5
const SPEED_BONUS_THRESHOLD = 600
const SPEED_BONUS = 5

// ---- Types ----
type Screen = 'start' | 'countdown' | 'game' | 'result'

interface GameState {
  score: number
  streak: number
  maxStreak: number
  correctCount: number
  wrongCount: number
  avgReactionTime: number
  reactionTimes: number[]
}

interface LeaderboardEntry {
  name: string
  score: number
  date: string
  time?: string
}

interface Particle {
  id: number
  x: number
  y: number
  color: string
}

// ---- Audio ----
let audioCtx: AudioContext | null = null
function getAudioCtx() {
  if (!audioCtx) audioCtx = new AudioContext()
  return audioCtx
}

function playBeep(freq: number, duration: number, type: OscillatorType = 'square') {
  try {
    const ctx = getAudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.value = 0.1
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + duration)
  } catch {}
}

function playCorrect() {
  playBeep(880, 0.1, 'square')
  setTimeout(() => playBeep(1320, 0.15, 'square'), 60)
}

function playWrong() {
  playBeep(200, 0.2, 'sawtooth')
}

function playGameOver() {
  playBeep(440, 0.15)
  setTimeout(() => playBeep(330, 0.15), 150)
  setTimeout(() => playBeep(220, 0.3), 300)
}

// ---- Helpers ----
function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function getRandomWordAndColor(): { word: string; colorName: string } {
  const word = randomItem(WORDS)
  const availableColors = COLOR_NAMES.filter((c) => c !== word)
  const colorName = randomItem(availableColors)
  return { word, colorName }
}

// ---- API helpers ----
const API_BASE = '/api'

async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const res = await fetch(`${API_BASE}/leaderboard`)
    if (res.ok) return await res.json()
  } catch {}
  // Fallback to localStorage
  return getLocalLeaderboard()
}

async function saveScoreToServer(name: string, score: number): Promise<{ rank: number; total: number } | null> {
  try {
    const res = await fetch(`${API_BASE}/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, score }),
    })
    if (res.ok) return await res.json()
  } catch {}
  // Fallback to localStorage
  saveToLocalLeaderboard({ name, score, date: new Date().toLocaleDateString('zh-CN') })
  return null
}

function getLocalLeaderboard(): LeaderboardEntry[] {
  try {
    const data = localStorage.getItem('lightning-reflex-lb')
    return data ? JSON.parse(data) : []
  } catch { return [] }
}

function saveToLocalLeaderboard(entry: LeaderboardEntry) {
  const lb = getLocalLeaderboard()
  lb.push(entry)
  lb.sort((a, b) => b.score - a.score)
  localStorage.setItem('lightning-reflex-lb', JSON.stringify(lb.slice(0, 20)))
}

// ---- AI Commentary - 多种随机回复 ----
const COMMENTARIES: Record<string, string[]> = {
  god: [
    '你简直是反应力超人！🧠⚡ 大脑转速堪比量子计算机，建议直接报名最强大脑！',
    '这个分数…你是闪电侠本侠吧？⚡ 人类反应极限已被你刷新！',
    '教练，我想学这个！🎯 不仅手速逆天，准确率也拉满了，你是来进货奖品的吗？',
    '这个水平已经不是"玩游戏"，是"游戏在适应你" 🤖 请收下我的膝盖！',
    '离谱！这分数高得不像话 🏆 你是不是偷偷装了什么AI芯片？',
  ],
  great: [
    '相当不错！超越了90%的普通人 🔥 再来一次能不能破300？',
    '大脑在高速运转！连续答对的状态很稳，稍微提下速就能封神 💪',
    '厉害厉害！你的前额叶皮层一定在疯狂燃烧 🧠 保持这个势头！',
    '这个分数已经可以发朋友圈炫耀了 📸 不过我觉得你还能更高！',
    '反应速度一流！就是准确率还能挤一挤，再玩一局试试？',
  ],
  good: [
    '还不错嘛～大脑运转速度中等偏上，训练一下可以更快 💪',
    '中上水平！再玩几局你就能找到感觉了，熟能生巧 🎮',
    '有潜力！你的大脑正在热身，下一局肯定更好 🔥',
    '不赖不赖，比普通人强一截 👍 但我觉得你还没尽全力！',
  ],
  ok: [
    '嗯…还有提升空间。是不是昨晚没睡好？还是手机太卡了？🤔',
    '还行还行，至少要得60分以上才算及格嘛～再来一次！',
    '你的大脑刚起床吧？☕ 喝杯咖啡暖暖身再来！',
    '中规中矩，但这个成绩可不值得分享 🤫 偷偷再练一把？',
  ],
  low: [
    '大脑还在加载中…⌛ 别急，先适应一下色彩干扰！',
    'Stroop效应把你难住了吧 😅 正常的，大脑需要时间切换！',
    '稳住别慌！越急越容易点错，放轻松反而更快 🧘',
    '你的反射弧有点长啊 😂 不过没关系，多玩几次就会变快的！',
  ],
}

const SPECIAL_COMMENTARIES: Record<string, string[]> = {
  zeroPlay: [
    '你…你倒是点啊！😭 30秒就这么过去了，一个都没点？',
    '这是…挂机流打法？🤔 屏幕上的按钮们在等你翻牌子呢！',
    '0分！传说中的"静静看着"策略 ✨ 下次记得动动手指～',
  ],
  blindHitter: [
    '你的策略是"所有选项都点一遍"？🎯 命中率有点感人啊～',
    '准确率负数既视感 😂 别瞎点，看清楚颜色再按！',
    '你这是闭眼流的打法吗？睁大眼睛，看字的颜色别被字义骗了！',
  ],
  speedDemon: [
    '手速很快！但准确率拖后腿了 🏃 别光快，看清颜色才是关键',
    '闪电手速⚡可惜瞄不准…稳一点！速度已经够了，就差精准',
  ],
  comboKing: [
    '连击王！🔥 连续答对的节奏感简直完美，继续保持！',
    '这个连击数太夸张了！你是不是开了"专注模式"？🧘',
  ],
  balanced: [
    '速度和准确率平衡得不错 ⚖️ 稳扎稳打的选手！',
    '节奏很好！不慌不忙地答题，这就是最佳状态 👍',
  ],
}

function generateCommentary(state: GameState): string {
  const { score, maxStreak, correctCount, wrongCount, avgReactionTime } = state
  const total = correctCount + wrongCount
  const accuracy = total > 0 ? correctCount / total : 0

  // Special cases
  if (correctCount === 0 && wrongCount === 0) return randomItem(SPECIAL_COMMENTARIES.zeroPlay)
  if (wrongCount > correctCount && accuracy < 0.4) return randomItem(SPECIAL_COMMENTARIES.blindHitter)
  if (avgReactionTime < 400 && accuracy < 0.6) return randomItem(SPECIAL_COMMENTARIES.speedDemon)
  if (maxStreak >= 10 && accuracy > 0.8) return randomItem(SPECIAL_COMMENTARIES.comboKing)
  if (maxStreak >= 10) return `连击${maxStreak}次！手速拉满！就是准确率…再练练？`
  if (avgReactionTime < 350 && accuracy > 0.8) return randomItem(SPECIAL_COMMENTARIES.balanced)

  // Score tiers with random selection
  if (score >= 300) return randomItem(COMMENTARIES.god)
  if (score >= 200) return randomItem(COMMENTARIES.great)
  if (score >= 120) return randomItem(COMMENTARIES.good)
  if (score >= 60) return randomItem(COMMENTARIES.ok)
  return randomItem(COMMENTARIES.low)
}

function generateTitle(score: number): string {
  if (score >= 350) return '🏆 闪电之神'
  if (score >= 250) return '⚡ 反应大师'
  if (score >= 150) return '🔥 速度达人'
  if (score >= 80) return '💪 潜力选手'
  if (score >= 40) return '🐢 慢半拍'
  return '😴 反射弧过长'
}

// ---- Toast Component ----
function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 2500)
    return () => clearTimeout(t)
  }, [onClose])

  return (
    <motion.div
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -60, opacity: 0 }}
      className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] px-5 py-3 rounded-xl bg-neon-green text-black font-bold text-sm shadow-xl"
    >
      {message}
    </motion.div>
  )
}

// ---- Countdown Screen ----
function CountdownScreen({ onDone }: { onDone: () => void }) {
  const [count, setCount] = useState(3)

  useEffect(() => {
    if (count <= 0) { onDone(); return }
    playBeep(600, 0.1, 'sine')
    const t = setTimeout(() => setCount((c) => c - 1), 700)
    return () => clearTimeout(t)
  }, [count, onDone])

  const label = count === 0 ? 'GO!' : String(count)
  const color = count === 0 ? 'text-neon-green' : count === 1 ? 'text-neon-yellow' : 'text-white'

  return (
    <div className="flex items-center justify-center h-full bg-dark-bg">
      <motion.div
        key={label}
        initial={{ scale: 2, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.5, opacity: 0 }}
        transition={{ duration: 0.3 }}
        className={`text-9xl font-black ${color}`}
      >
        {label}
      </motion.div>
    </div>
  )
}

// ---- Start Screen ----
function StartScreen({ onStart, onShowLeaderboard }: { onStart: () => void; onShowLeaderboard: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full px-6 text-center bg-gradient-to-b from-[#0a0a12] via-[#12122a] to-[#0a0a12]">
      {/* Floating dots */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {[...Array(12)].map((_, i) => (
          <motion.div
            key={i}
            className="absolute rounded-full opacity-15"
            style={{
              width: `${16 + (i % 3) * 12}px`,
              height: `${16 + (i % 3) * 12}px`,
              backgroundColor: Object.values(COLORS)[i % 6],
              left: `${10 + (i * 13) % 80}%`,
              top: `${8 + (i * 19) % 84}%`,
            }}
            animate={{ y: [0, -30, 0], scale: [1, 1.3, 1], opacity: [0.15, 0.3, 0.15] }}
            transition={{ duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>

      <motion.div
        initial={{ scale: 0, rotate: -180 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', duration: 0.8 }}
        className="text-8xl mb-3 relative z-10 drop-shadow-[0_0_30px_rgba(255,230,0,0.3)]"
      >⚡</motion.div>

      <motion.h1
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.3 }}
        className="text-6xl font-black mb-2 bg-gradient-to-r from-neon-yellow via-neon-green to-neon-blue bg-clip-text text-transparent relative z-10"
      >闪电反应</motion.h1>

      <motion.p
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="text-gray-400 text-base mb-1 relative z-10"
      >Stroop 色彩挑战</motion.p>

      <motion.p
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.6 }}
        className="text-gray-500 text-sm mb-10 max-w-xs relative z-10 leading-relaxed"
      >
        文字说<span className="text-red-400">"红"</span>，颜色却是<span className="text-neon-blue">蓝</span>
        <br />别被字义骗了，<span className="text-white font-semibold">点字的颜色！</span>
      </motion.p>

      <motion.button
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.8 }}
        whileTap={{ scale: 0.95 }}
        whileHover={{ scale: 1.03 }}
        onClick={onStart}
        className="w-52 py-4 rounded-2xl text-xl font-bold relative z-10
          bg-gradient-to-r from-neon-green to-neon-blue text-black
          shadow-[0_0_40px_rgba(0,212,255,0.25)] hover:shadow-[0_0_60px_rgba(0,212,255,0.4)]
          transition-shadow duration-300"
      >开始挑战</motion.button>

      <motion.button
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.9 }}
        onClick={onShowLeaderboard}
        className="mt-5 text-gray-400 text-sm underline underline-offset-4 relative z-10 hover:text-gray-300 transition-colors"
      >🏆 查看排行榜</motion.button>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2 }}
        className="absolute bottom-6 text-gray-600 text-xs"
      >抖音AI创变者计划2026 · 赛道一</motion.p>
    </div>
  )
}

// ---- Game Screen ----
function GameScreen({ onGameOver }: { onGameOver: (state: GameState) => void }) {
  const [timeLeft, setTimeLeft] = useState(GAME_DURATION)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [maxStreak, setMaxStreak] = useState(0)
  const [correctCount, setCorrectCount] = useState(0)
  const [wrongCount, setWrongCount] = useState(0)
  const [reactionTimes, setReactionTimes] = useState<number[]>([])
  const [current, setCurrent] = useState(getRandomWordAndColor)
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null)
  const [shake, setShake] = useState(false)
  const [particles, setParticles] = useState<Particle[]>([])
  const [scorePopup, setScorePopup] = useState<{ id: number; value: string } | null>(null)
  const lastTapTime = useRef(Date.now())
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const particleId = useRef(0)

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) { clearInterval(timerRef.current); return 0 }
        return t - 1
      })
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [])

  useEffect(() => {
    if (timeLeft <= 0) {
      playGameOver()
      const avgRt = reactionTimes.length > 0
        ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length)
        : 0
      onGameOver({ score, streak: maxStreak, maxStreak, correctCount, wrongCount, avgReactionTime: avgRt, reactionTimes })
    }
  }, [timeLeft])

  const spawnParticles = (color: string) => {
    const newParticles: Particle[] = []
    for (let i = 0; i < 10; i++) {
      newParticles.push({ id: particleId.current++, x: (Math.random() - 0.5) * 120, y: (Math.random() - 0.5) * 120, color })
    }
    setParticles((prev) => [...prev, ...newParticles])
    setTimeout(() => setParticles((prev) => prev.filter((p) => !newParticles.find((np) => np.id === p.id))), 600)
  }

  const handleAnswer = useCallback((colorName: string) => {
    if (timeLeft <= 0) return
    const now = Date.now()
    const reactionTime = now - lastTapTime.current
    lastTapTime.current = now
    const isCorrect = colorName === current.colorName

    if (isCorrect) {
      playCorrect()
      const streakBonus = Math.min(streak * 2, 20)
      const speedBonus = reactionTime < SPEED_BONUS_THRESHOLD ? SPEED_BONUS : 0
      const earned = CORRECT_SCORE + streakBonus + speedBonus
      setScore((s) => s + earned)
      setStreak((s) => { const ns = s + 1; setMaxStreak((m) => Math.max(m, ns)); return ns })
      setCorrectCount((c) => c + 1)
      setReactionTimes((r) => [...r, reactionTime])
      setFeedback('correct')
      spawnParticles(COLORS[current.colorName])
      setScorePopup({ id: Date.now(), value: `+${earned}` })
      setTimeout(() => setScorePopup(null), 700)
    } else {
      playWrong()
      setScore((s) => Math.max(0, s - WRONG_PENALTY))
      setStreak(0)
      setWrongCount((c) => c + 1)
      setFeedback('wrong')
      setShake(true)
      setTimeout(() => setShake(false), 400)
    }

    if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    feedbackTimer.current = setTimeout(() => { setFeedback(null); setCurrent(getRandomWordAndColor()) }, 180)
  }, [current.colorName, streak, timeLeft])

  const timerPercent = (timeLeft / GAME_DURATION) * 100
  const timerColor = timerPercent > 50 ? 'from-neon-green to-emerald-400' : timerPercent > 25 ? 'from-neon-yellow to-amber-400' : 'from-red-500 to-red-400'

  return (
    <div className="flex flex-col items-center h-full px-4 pt-6 pb-4 bg-gradient-to-b from-[#0a0a12] to-[#0d0d1a] relative">
      {/* Particles */}
      <AnimatePresence>
        {particles.map((p) => (
          <motion.div
            key={p.id}
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: p.x, y: p.y, scale: 0, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="absolute w-3 h-3 rounded-full pointer-events-none z-50"
            style={{ backgroundColor: p.color, left: '50%', top: '45%' }}
          />
        ))}
      </AnimatePresence>

      {/* Timer bar */}
      <div className="w-full h-2.5 bg-gray-800/80 rounded-full mb-3 overflow-hidden backdrop-blur">
        <motion.div
          className={`h-full rounded-full bg-gradient-to-r ${timerColor} shadow-[0_0_12px_rgba(57,255,20,0.3)]`}
          animate={{ width: `${timerPercent}%` }}
          transition={{ duration: 0.3 }}
        />
      </div>

      {/* Header */}
      <div className="flex justify-between items-center w-full mb-3 px-1">
        <div className="text-gray-400 text-sm font-mono tabular-nums bg-black/30 px-2.5 py-1 rounded-lg">⏱ {timeLeft}s</div>
        <div className="relative">
          <motion.div
            key={score}
            animate={{ scale: [1, 1.12, 1] }}
            transition={{ duration: 0.15 }}
            className="text-neon-yellow font-black text-3xl tabular-nums drop-shadow-[0_0_12px_rgba(255,230,0,0.3)]"
          >{score}</motion.div>
          <AnimatePresence>
            {scorePopup && (
              <motion.div
                initial={{ y: 0, opacity: 1, scale: 1 }}
                animate={{ y: -35, opacity: 0, scale: 1.3 }}
                exit={{ opacity: 0 }}
                className="absolute top-0 left-1/2 -translate-x-1/2 text-neon-green font-black text-base pointer-events-none whitespace-nowrap"
              >{scorePopup.value}</motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="text-gray-400 text-sm min-w-[55px] text-right bg-black/30 px-2.5 py-1 rounded-lg">
          {streak > 0 ? (
            <motion.span key={streak} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="text-neon-orange font-semibold">
              🔥 {streak}连击
            </motion.span>
          ) : <span className="text-gray-600">-</span>}
        </div>
      </div>

      {/* Stimulus word */}
      <div className="flex-1 flex items-center justify-center">
        <motion.div
          key={`${current.word}-${current.colorName}`}
          initial={{ scale: 0.3, rotateY: -90 }}
          animate={{ scale: shake ? 1.06 : 1, rotateY: 0, x: shake ? [0, -12, 12, -8, 8, -4, 4, 0] : 0 }}
          transition={{ duration: 0.2, type: 'spring' }}
          className="relative"
        >
          <div className="absolute inset-0 blur-3xl opacity-25 rounded-full" style={{ backgroundColor: COLORS[current.colorName] }} />
          <div
            className="text-[7.5rem] font-black select-none relative z-10 leading-none"
            style={{ color: COLORS[current.colorName], textShadow: `0 0 60px ${COLORS[current.colorName]}50, 0 0 120px ${COLORS[current.colorName]}20` }}
          >{current.word}</div>
          <AnimatePresence>
            {feedback && (
              <motion.div
                initial={{ scale: 0, rotate: -20, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                exit={{ scale: 1.5, opacity: 0 }}
                transition={{ duration: 0.12 }}
                className={`absolute inset-0 flex items-center justify-center text-6xl z-20 ${feedback === 'correct' ? 'text-neon-green' : 'text-red-500'}`}
                style={{ textShadow: feedback === 'correct' ? '0 0 40px #39ff14' : '0 0 40px #ef4444' }}
              >{feedback === 'correct' ? '✓' : '✗'}</motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Hint */}
      <p className="text-gray-600 text-xs mb-4">
        点击文字的<span className="text-white font-semibold">实际颜色</span>，不是字义！
      </p>

      {/* Color buttons */}
      <div className="grid grid-cols-3 gap-3.5 w-full max-w-sm mb-4">
        {COLOR_NAMES.map((colorName) => (
          <motion.button
            key={colorName}
            whileTap={{ scale: 0.82 }}
            whileHover={{ scale: 1.04 }}
            onClick={() => handleAnswer(colorName)}
            className="aspect-square rounded-2xl flex items-center justify-center text-white font-bold text-xl relative overflow-hidden
              shadow-[0_6px_24px_rgba(0,0,0,0.3)] active:brightness-110 transition-all duration-100"
            style={{ backgroundColor: COLORS[colorName], boxShadow: `0 6px 28px ${COLORS[colorName]}35` }}
          >{colorName}</motion.button>
        ))}
      </div>
    </div>
  )
}

// ---- Result Screen ----
function ResultScreen({ state, onRestart, onShowLeaderboard }: {
  state: GameState; onRestart: () => void; onShowLeaderboard: () => void
}) {
  const [aiComment, setAiComment] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const [playerName, setPlayerName] = useState(localStorage.getItem('lightning-reflex-name') || '')
  const [nameSaved, setNameSaved] = useState(false)

  useEffect(() => {
    const fetchAI = async () => {
      try {
        const res = await fetch('/api/commentary', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state), signal: AbortSignal.timeout(5000),
        })
        if (res.ok) { const data = await res.json(); setAiComment(data.commentary); return }
      } catch {}
      setAiComment(generateCommentary(state))
    }
    const t = setTimeout(() => { fetchAI(); setIsLoading(false) }, 600)
    return () => clearTimeout(t)
  }, [])

  // Auto-save score
  useEffect(() => {
    if (playerName.trim() && !nameSaved) {
      saveScoreToServer(playerName.trim(), state.score)
      setNameSaved(true)
    }
  }, [playerName])

  const handleSaveName = () => {
    if (playerName.trim()) {
      localStorage.setItem('lightning-reflex-name', playerName.trim())
      saveScoreToServer(playerName.trim(), state.score)
      setNameSaved(true)
      setToastMsg('✅ 成绩已记录到排行榜！')
    }
  }

  const title = generateTitle(state.score)
  const shareText = `⚡ 我在「闪电反应」Stroop挑战中获得了 ${state.score} 分！\n🏅 称号：${title}\n🔥 最大连击：${state.maxStreak}次\n来挑战我吧！`

  const handleShare = async () => {
    // Try Web Share API (mobile)
    if (navigator.share) {
      try {
        await navigator.share({ title: '闪电反应挑战', text: shareText, url: window.location.href })
        setToastMsg('🎉 感谢分享！')
        return
      } catch { /* user cancelled */ }
    }
    // Clipboard fallback (desktop)
    try {
      await navigator.clipboard.writeText(shareText)
      setToastMsg('📋 战绩已复制！去朋友圈粘贴炫耀吧')
    } catch {
      // Last resort
      const ta = document.createElement('textarea')
      ta.value = shareText; ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select()
      document.execCommand('copy'); document.body.removeChild(ta)
      setToastMsg('📋 战绩已复制！')
    }
  }

  const accuracy = state.correctCount + state.wrongCount > 0
    ? Math.round((state.correctCount / (state.correctCount + state.wrongCount)) * 100) : 0

  return (
    <div className="flex flex-col items-center h-full px-5 py-6 bg-gradient-to-b from-[#0a0a12] via-[#12122a] to-[#0a0a12] overflow-y-auto">
      {toastMsg && <Toast message={toastMsg} onClose={() => setToastMsg('')} />}

      {/* Title */}
      <motion.div initial={{ scale: 0, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', delay: 0.1 }}
        className="text-3xl mb-1">{title}</motion.div>

      {/* Score */}
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
        className="relative my-2">
        <div className="text-8xl font-black bg-gradient-to-b from-neon-yellow via-neon-orange to-orange-500 bg-clip-text text-transparent
          drop-shadow-[0_0_30px_rgba(255,230,0,0.2)]">{state.score}</div>
        <span className="absolute -bottom-1 -right-4 text-base text-gray-500 font-bold">分</span>
      </motion.div>

      {/* Accuracy bar */}
      <div className="w-full max-w-xs mb-5">
        <div className="flex justify-between text-xs text-gray-400 mb-1.5">
          <span>准确率</span>
          <span className={accuracy >= 70 ? 'text-neon-green font-semibold' : 'text-neon-yellow'}>{accuracy}%</span>
        </div>
        <div className="w-full h-2 bg-gray-800/80 rounded-full overflow-hidden">
          <motion.div initial={{ width: 0 }} animate={{ width: `${accuracy}%` }}
            transition={{ delay: 0.4, duration: 0.8, ease: 'easeOut' }}
            className="h-full bg-gradient-to-r from-neon-green to-neon-blue rounded-full shadow-[0_0_10px_rgba(57,255,20,0.3)]" />
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3 w-full max-w-xs mb-5">
        <StatBox label="正确" value={`${state.correctCount} 次`} color="text-neon-green" emoji="✅" />
        <StatBox label="错误" value={`${state.wrongCount} 次`} color="text-red-400" emoji="❌" />
        <StatBox label="最大连击" value={`${state.maxStreak}`} color="text-neon-orange" emoji="🔥" />
        <StatBox label="平均反应" value={state.avgReactionTime > 0 ? `${state.avgReactionTime}ms` : '-'} color="text-neon-blue" emoji="⏱" />
      </div>

      {/* Name input for leaderboard */}
      {!nameSaved && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}
          className="w-full max-w-xs mb-4 flex gap-2">
          <input type="text" value={playerName} onChange={(e) => setPlayerName(e.target.value)}
            placeholder="输入昵称，记录到排行榜" maxLength={10}
            className="flex-1 bg-card-bg border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm
              outline-none focus:border-neon-blue transition-colors placeholder-gray-500" />
          <button onClick={handleSaveName} disabled={!playerName.trim()}
            className="px-5 py-2.5 rounded-xl bg-neon-green text-black font-bold text-sm
              disabled:opacity-40 disabled:cursor-not-allowed transition-opacity shadow-lg shadow-neon-green/20">
            保存
          </button>
        </motion.div>
      )}

      {/* AI Commentary */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}
        className="w-full max-w-xs bg-card-bg/80 backdrop-blur rounded-2xl p-4 mb-5 border border-gray-700/40 shadow-xl">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="text-lg">🤖</span>
          <span className="text-gray-400 text-sm font-medium">AI 脑力鉴定</span>
        </div>
        {isLoading ? (
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <motion.span key={i} className="w-2 h-2 bg-neon-blue rounded-full"
                animate={{ y: [-4, 4, -4] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />
            ))}
          </div>
        ) : (
          <p className="text-gray-300 text-sm leading-relaxed">{aiComment}</p>
        )}
      </motion.div>

      {/* Action buttons */}
      <div className="flex gap-3 w-full max-w-xs">
        <motion.button whileTap={{ scale: 0.95 }} onClick={onRestart}
          className="flex-1 py-3.5 rounded-xl font-bold bg-gradient-to-r from-neon-green to-neon-blue text-black
            shadow-lg shadow-neon-blue/20 hover:shadow-neon-blue/40 transition-shadow">再来一局</motion.button>
        <motion.button whileTap={{ scale: 0.95 }} onClick={handleShare}
          className="flex-1 py-3.5 rounded-xl font-bold bg-card-bg border border-gray-600/60 text-white
            hover:border-gray-500 transition-colors shadow-lg">📤 分享战绩</motion.button>
      </div>

      <button onClick={onShowLeaderboard}
        className="mt-5 text-gray-400 text-sm underline underline-offset-4 hover:text-gray-300 transition-colors">
        🏆 查看排行榜
      </button>
    </div>
  )
}

function StatBox({ label, value, color, emoji }: { label: string; value: string; color: string; emoji: string }) {
  return (
    <motion.div whileHover={{ scale: 1.03 }}
      className="bg-card-bg/70 backdrop-blur rounded-xl p-3 text-center border border-gray-800/40 shadow-lg">
      <div className="text-lg mb-0.5">{emoji}</div>
      <div className={`text-2xl font-black ${color}`}>{value}</div>
      <div className="text-gray-500 text-xs mt-1">{label}</div>
    </motion.div>
  )
}

// ---- Leaderboard ----
function LeaderboardPanel({ onClose, onRestart }: { onClose: () => void; onRestart: () => void }) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchLeaderboard().then((data) => { setEntries(data); setLoading(false) })
  }, [])

  return (
    <div className="flex flex-col items-center h-full px-5 py-8 bg-gradient-to-b from-[#0a0a12] to-[#0d0d1a] overflow-y-auto">
      <motion.h2 initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="text-2xl font-black mb-6">🏆 排行榜</motion.h2>

      {loading ? (
        <div className="flex gap-1.5 mt-12">
          {[0, 1, 2].map((i) => (
            <motion.span key={i} className="w-2.5 h-2.5 bg-neon-blue rounded-full"
              animate={{ y: [-5, 5, -5] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }} />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center mt-12">
          <span className="text-6xl mb-4">👻</span>
          <p className="text-gray-500 text-sm">还没有记录，快来挑战吧！</p>
        </div>
      ) : (
        <div className="w-full max-w-sm space-y-2">
          {entries.map((entry, i) => (
            <motion.div key={i} initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.04 }}
              className={`flex items-center justify-between px-4 py-3 rounded-xl ${
                i === 0 ? 'bg-gradient-to-r from-yellow-500/20 to-yellow-600/20 border border-yellow-500/40 shadow-lg shadow-yellow-500/5' :
                i === 1 ? 'bg-gradient-to-r from-gray-400/10 to-gray-500/10 border border-gray-500/30' :
                i === 2 ? 'bg-gradient-to-r from-orange-500/10 to-orange-600/10 border border-orange-600/20' :
                'bg-card-bg/60 border border-gray-800/40'
              }`}>
              <div className="flex items-center gap-3">
                <span className="text-lg w-7 text-center font-bold">
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : <span className="text-gray-600 text-sm">#{i + 1}</span>}
                </span>
                <div>
                  <span className="text-white text-sm font-semibold">{entry.name}</span>
                  {entry.time && <span className="text-gray-600 text-xs ml-2">{entry.time}</span>}
                </div>
              </div>
              <span className="text-neon-yellow font-black tabular-nums text-lg">{entry.score}</span>
            </motion.div>
          ))}
        </div>
      )}

      <div className="flex gap-3 mt-6 w-full max-w-sm">
        <button onClick={onRestart}
          className="flex-1 py-3.5 rounded-xl font-bold bg-gradient-to-r from-neon-green to-neon-blue text-black shadow-lg shadow-neon-blue/20">
          开始挑战
        </button>
        <button onClick={onClose}
          className="flex-1 py-3.5 rounded-xl font-bold bg-card-bg border border-gray-600/60 text-white shadow-lg">
          返回
        </button>
      </div>
    </div>
  )
}

// ---- Main App ----
export default function App() {
  const [screen, setScreen] = useState<Screen>('start')
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [showLeaderboard, setShowLeaderboard] = useState(false)

  const handleStartGame = () => setScreen('countdown')
  const handleCountdownDone = () => setScreen('game')

  const handleGameOver = (state: GameState) => {
    setGameState(state)
    setScreen('result')
  }

  const handleRestart = () => {
    setScreen('countdown')
    setGameState(null)
    setShowLeaderboard(false)
  }

  if (showLeaderboard) {
    return <LeaderboardPanel onClose={() => setShowLeaderboard(false)} onRestart={handleRestart} />
  }

  return (
    <div className="h-full w-full max-w-md mx-auto overflow-hidden">
      <AnimatePresence mode="wait">
        {screen === 'start' && (
          <motion.div key="start" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <StartScreen onStart={handleStartGame} onShowLeaderboard={() => setShowLeaderboard(true)} />
          </motion.div>
        )}
        {screen === 'countdown' && (
          <motion.div key="countdown" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <CountdownScreen onDone={handleCountdownDone} />
          </motion.div>
        )}
        {screen === 'game' && (
          <motion.div key="game" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
            <GameScreen onGameOver={handleGameOver} />
          </motion.div>
        )}
        {screen === 'result' && gameState && (
          <motion.div key="result" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="h-full">
            <ResultScreen state={gameState} onRestart={handleRestart} onShowLeaderboard={() => setShowLeaderboard(true)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
