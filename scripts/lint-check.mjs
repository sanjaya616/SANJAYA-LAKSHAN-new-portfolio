import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import stylus from 'stylus'

const rootDir = process.cwd()
const sourcesDir = path.join(rootDir, 'sources')

function collectJsFiles(dir)
{
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    let files = []
    for(const entry of entries)
    {
        const fullPath = path.join(dir, entry.name)
        if(entry.isDirectory())
            files = files.concat(collectJsFiles(fullPath))
        else if(entry.isFile() && /\.(js|mjs)$/.test(entry.name))
            files.push(fullPath)
    }
    return files
}

const jsFiles = collectJsFiles(sourcesDir)
let failures = 0

for(const file of jsFiles)
{
    try
    {
        execFileSync(process.execPath, [ '--check', file ], { stdio: 'pipe' })
    }
    catch(error)
    {
        console.error(`Syntax error in ${path.relative(rootDir, file)}:`, error.stderr?.toString() || error.message)
        failures++
    }

    const content = fs.readFileSync(file, 'utf8')
    if(/\bwindow\.alert\s*\(|\bwindow\.open\s*\(/.test(content))
    {
        console.error(`Disallowed window.alert/window.open found in ${path.relative(rootDir, file)}`)
        failures++
    }
    if(/@google\/genai|gemini-/.test(content))
    {
        console.error(`Unexpected Gemini/AI reference found in ${path.relative(rootDir, file)}`)
        failures++
    }
}

const stylEntry = path.join(sourcesDir, 'style', 'index.styl')
const stylContent = fs.readFileSync(stylEntry, 'utf8')
await new Promise((resolve, reject) =>
{
    stylus(stylContent)
        .set('filename', stylEntry)
        .render((err) =>
        {
            if(err)
                reject(err)
            else
                resolve()
        })
}).catch((err) =>
{
    console.error('Stylus compile failed:', err.message)
    failures++
})

if(failures > 0)
{
    process.exit(1)
}

console.log(`Lint passed: ${jsFiles.length} JS modules and Stylus stylesheets verified clean.`)
