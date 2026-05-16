import express from 'express'
import cors from 'cors'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 3001
const DATA_FILE = join(__dirname, 'data', 'leaderboard.json')

app.use(cors())
app.use(express.json())

// Serve static files from dist
app.use(express.static(join(__dirname, 'dist')))

// Ensure data directory exists
const dataDir = join(__dirname, 'data')
if (!existsSync(dataDir)) {
  import('fs').then((fs) => fs.mkdirSync(dataDir, { recursive: true }))
}

// Read leaderboard
function readLeaderboard() {
  try {
    if (!existsSync(DATA_FILE)) return []
    const raw = readFileSync(DATA_FILE, 'utf-8')
    return JSON.parse(raw)
  } catch {
    return []
  }
}

// Write leaderboard
function writeLeaderboard(data) {
  writeFileSync(DATA_FILE, JSON.stringify(data, null, 2))
}

// GET /api/leaderboard
app.get('/api/leaderboard', (_req, res) => {
  const lb = readLeaderboard()
  lb.sort((a, b) => b.score - a.score)
  res.json(lb.slice(0, 50))
})

// POST /api/leaderboard
app.post('/api/leaderboard', (req, res) => {
  const { name, score } = req.body
  if (!name || typeof name !== 'string' || name.length > 20) {
    return res.status(400).json({ error: 'Invalid name' })
  }
  if (typeof score !== 'number' || score < 0 || score > 9999) {
    return res.status(400).json({ error: 'Invalid score' })
  }

  const lb = readLeaderboard()
  lb.push({
    name: name.trim(),
    score,
    date: new Date().toLocaleDateString('zh-CN'),
    time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
  })
  lb.sort((a, b) => b.score - a.score)
  writeLeaderboard(lb.slice(0, 100))

  const rank = lb.findIndex((e) => e.score === score && e.name === name.trim()) + 1
  res.json({ rank, total: lb.length })
})

// SPA fallback - serve index.html for all non-API routes
app.get('*', (_req, res) => {
  res.sendFile(join(__dirname, 'dist', 'index.html'))
})

app.listen(PORT, () => {
  console.log(`⚡ 闪电反应服务器已启动: http://localhost:${PORT}`)
})
