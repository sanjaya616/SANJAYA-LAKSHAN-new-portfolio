import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const rootDir = process.cwd()

// 1. Music note SVG
const musicNoteSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#ffc67b"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>`
fs.writeFileSync(path.join(rootDir, 'static/ui/music-note.svg'), musicNoteSvg.trim() + '\n')

// 2. Map directory
const mapDir = path.join(rootDir, 'static/ui/map')
fs.mkdirSync(mapDir, { recursive: true })

// 3. Map textures (day and night) from stylized-map.png
const stylizedMapPath = path.join(rootDir, 'resources/textures/stylized-map.png')
if (fs.existsSync(stylizedMapPath)) {
    await sharp(stylizedMapPath)
        .webp({ quality: 85 })
        .toFile(path.join(mapDir, 'map-day.webp'))

    await sharp(stylizedMapPath)
        .modulate({ brightness: 0.55, saturation: 0.85 })
        .tint({ r: 35, g: 45, b: 85 })
        .webp({ quality: 85 })
        .toFile(path.join(mapDir, 'map-night.webp'))
}

// 4. Player directional pointer (car arrow) for the map
const playerSvg = `
<svg width="128" height="128" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="64" cy="64" r="56" fill="rgba(255, 69, 58, 0.25)" stroke="#ff453a" stroke-width="4"/>
    <path d="M64 16 L94 96 L64 78 L34 96 Z" fill="#ff453a" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="64" cy="64" r="8" fill="#ffffff"/>
</svg>
`
await sharp(Buffer.from(playerSvg))
    .webp({ quality: 90 })
    .toFile(path.join(mapDir, 'player.webp'))

console.log('Map assets and music-note generated successfully.')
