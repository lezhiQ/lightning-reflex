import qrcode from 'qrcode'

const url = process.argv[2] || 'http://localhost:5173'

const svg = await qrcode.toString(url, {
  type: 'svg',
  width: 256,
  margin: 2,
  color: { dark: '#39ff14', light: '#0a0a0f' },
})

console.log(svg)
