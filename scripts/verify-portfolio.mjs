import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const rootDir = process.cwd()

const profile = (await import('../sources/data/profile.js')).default
const projects = (await import('../sources/data/projects.js')).default
const skills = (await import('../sources/data/skills.js')).default
const journey = (await import('../sources/data/journey.js')).default
const services = (await import('../sources/data/services.js')).default
const quickGuide = (await import('../sources/data/quickGuide.js')).default
const achievements = (await import('../sources/data/achievements.js')).default

// 1. Identity & Attribution verification
assert.equal(profile.fullName, 'Gunasirige Sanjaya Lakshan Rajapaksha')
assert.equal(profile.displayName, 'SANJAYA LAKSHAN')
assert.equal(profile.contact.email, 'sanjayalasnan327@gmail.com')
assert.equal(profile.contact.phone, '+94 711 814 100')
assert.equal(profile.contact.github, 'https://github.com/sanjaya616')
assert.equal(profile.contact.linkedin, 'https://www.linkedin.com/in/sanjaya-lakshan/')
assert.equal(fs.existsSync(path.join(rootDir, 'license.md')), true)
assert.equal(fs.existsSync(path.join(rootDir, 'static/sounds/musics/license.md')), true)

// 2. 11 real projects & 5 requested gallery categories
assert.equal(projects.length, 11)
for(const cat of [ 'Web', 'Mobile', 'Coursework', 'Client Work', 'Hardware' ])
{
    const matching = projects.filter(p => p.galleryCategories.includes(cat))
    assert.ok(matching.length > 0, `Category ${cat} must contain at least one verified project`)
}

// Check all project preview PNGs exist
for(const p of projects)
{
    for(const img of p.images)
    {
        const imgPath = path.join(rootDir, 'static/projects/images', img)
        assert.equal(fs.existsSync(imgPath), true, `Missing project image: ${imgPath}`)
    }
}

// 3. 5 skill categories, 24 skills, no fabricated proficiency percentages
assert.equal(skills.length, 5)
const totalSkills = skills.reduce((sum, g) => sum + g.skills.length, 0)
assert.equal(totalSkills, 24)
assert.equal(JSON.stringify(skills).includes('%'), false)

// 4. 5 verified milestones, no invented O/L or A/L or freelance start years
assert.equal(journey.length, 5)
const ol = journey.find(m => m.id === 'ordinary-level')
const al = journey.find(m => m.id === 'advanced-level')
const fl = journey.find(m => m.id === 'freelance-developer')
assert.equal(/\d{4}/.test(ol.period + ol.description), false, 'Ordinary Level must not invent a year')
assert.equal(/\d{4}/.test(al.period + al.description), false, 'Advanced Level must not invent a year')
assert.equal(/\d{4}/.test(fl.period + fl.description), false, 'Freelance milestone must not invent a start year')

// 5. 6 services (established + exploratory)
assert.equal(services.length, 6)
assert.equal(services.some(s => s.tier === 'established'), true)
assert.equal(services.some(s => s.tier === 'exploratory'), true)

// 6. 10 fixed offline Quick Guide Q&As
assert.equal(quickGuide.length, 10)
const expectedQuestions = [
    'Who is Sanjaya?',
    'What is Sanjaya studying?',
    'What projects has he developed?',
    'What technologies does he use?',
    'What services does he offer?',
    'What is his freelance experience?',
    'Which projects involve databases?',
    'Does he work with mobile and electronics?',
    'How can someone contact him?',
    'How can visitors explore this portfolio?'
]
assert.deepEqual(quickGuide.map(q => q.question), expectedQuestions)
for(const q of quickGuide)
{
    assert.ok(q.answer.length > 20)
    assert.ok(Array.isArray(q.actions) && q.actions.length >= 1)
}

// 7. Portfolio Discovery items present in achievements
const achievementIds = achievements.map(a => a[0])
for(const key of [ 'portfolioSections', 'featuredProjects', 'skillCategories', 'workstationVisited', 'portfolioEasterEgg' ])
{
    assert.ok(achievementIds.includes(key), `Missing discovery key: ${key}`)
}

// 8. Required UI icons, previews, social share image, and full-stack modules exist
for(const icon of [ 'home.svg', 'projects.svg', 'skills.svg', 'journey.svg', 'services.svg', 'contact.svg', 'guide.svg' ])
{
    assert.equal(fs.existsSync(path.join(rootDir, 'static/ui', icon)), true, `Missing UI icon: ${icon}`)
}
for(const preview of [ 'home.webp', 'projects.webp', 'skills.webp', 'journey.webp', 'services.webp', 'contact.webp', 'guide.webp' ])
{
    assert.equal(fs.existsSync(path.join(rootDir, 'static/ui/previews', preview)), true, `Missing UI preview: ${preview}`)
}
assert.equal(fs.existsSync(path.join(rootDir, 'static/social/share-image.png')), true, 'Missing social/share-image.png')
for(const file of [ 'server.ts', 'src/db/schema.ts', 'src/db/seed.ts', 'src/middleware/auth.ts', 'sources/services/portfolioStore.js', 'sources/services/adminApp.js' ])
{
    assert.equal(fs.existsSync(path.join(rootDir, file)), true, `Missing required module: ${file}`)
}

// 9. Verify audit & implementation plan documents exist
for(const doc of [ 'docs/PORTFOLIO_AUDIT.md', 'docs/PORTFOLIO_IMPLEMENTATION_PLAN.md' ])
{
    assert.equal(fs.existsSync(path.join(rootDir, doc)), true, `Missing audit documentation: ${doc}`)
}

// 10. Verify strictly 2 camera modes (no Eagle Eye or Free Orbit UI buttons)
const htmlText = fs.readFileSync(path.join(rootDir, 'sources/index.html'), 'utf8')
assert.equal(htmlText.includes('data-camera-mode="chase"'), true)
assert.equal(htmlText.includes('data-camera-mode="firstPerson"'), true)
assert.equal(htmlText.includes('data-camera-mode="eagleEye"'), false, 'Eagle Eye button must be removed')
assert.equal(htmlText.includes('data-camera-mode="free"'), false, 'Free Orbit button must be removed')

console.log('Data, asset, documentation, full-stack, and 2-camera verification suite passed (11 projects, 5 skill categories, 5 milestones, 6 services, 10 offline Q&As).')
