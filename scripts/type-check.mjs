import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const rootDir = process.cwd()

function collectFiles(dir)
{
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    let files = []
    for(const entry of entries)
    {
        const full = path.join(dir, entry.name)
        if(entry.isDirectory())
            files = files.concat(collectFiles(full))
        else if(entry.isFile() && /\.(js|mjs)$/.test(entry.name))
            files.push(full)
    }
    return files
}

const allFiles = collectFiles(path.join(rootDir, 'sources'))
for(const file of allFiles)
{
    execFileSync(process.execPath, [ '--check', file ], { stdio: 'pipe' })
}

const profile = (await import('../sources/data/profile.js')).default
const projects = (await import('../sources/data/projects.js')).default
const skills = (await import('../sources/data/skills.js')).default
const journey = (await import('../sources/data/journey.js')).default
const services = (await import('../sources/data/services.js')).default
const quickGuide = (await import('../sources/data/quickGuide.js')).default
const social = (await import('../sources/data/social.js')).default

assert.equal(typeof profile.fullName, 'string')
assert.equal(typeof profile.contact.email, 'string')
assert.equal(Array.isArray(projects), true)
assert.equal(projects.length, 11)
for(const project of projects)
{
    assert.equal(typeof project.id, 'string')
    assert.equal(typeof project.title, 'string')
    assert.equal(Array.isArray(project.galleryCategories), true)
    assert.equal(Array.isArray(project.technologies), true)
    assert.equal(Array.isArray(project.implementedFeatures), true)
    assert.equal(Array.isArray(project.plannedFeatures), true)
}

assert.equal(skills.length, 5)
assert.equal(journey.length, 5)
assert.equal(services.length, 6)
assert.equal(quickGuide.length, 10)
assert.equal(Array.isArray(social), true)

console.log(`Type/schema check passed across ${allFiles.length} modules and 7 data contracts.`)
