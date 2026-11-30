import * as THREE from 'three/webgpu'
import profile from './profile.js'

const text = `
███████╗ █████╗ ███╗   ██╗     ██╗ █████╗ ██╗   ██╗ █████╗ 
██╔════╝██╔══██╗████╗  ██║     ██║██╔══██╗╚██╗ ██╔╝██╔══██╗
███████╗███████║██╔██╗ ██║     ██║███████║ ╚████╔╝ ███████║
╚════██║██╔══██║██║╚██╗██║██   ██║██╔══██║  ╚██╔╝  ██╔══██║
███████║██║  ██║██║ ╚████║╚█████╔╝██║  ██║   ██║   ██║  ██║
╚══════╝╚═╝  ╚═╝╚═╝  ╚═══╝ ╚════╝ ╚═╝  ╚═╝   ╚═╝   ╚═╝  ╚═╝
                 LAKSHAN // 3D PORTFOLIO

╔═ Identity ══════════════════════════════╗
║ Name      ⇒ ${profile.fullName}
║ Title     ⇒ ${profile.title}
║ Education ⇒ ${profile.education.label}
║ Location  ⇒ ${profile.location}
║ Languages ⇒ ${profile.languages.join(', ')}
╚═════════════════════════════════════════╝

╔═ Contact & Links ═══════════════════════╗
║ Email     ⇒ ${profile.contact.email}
║ Telephone ⇒ ${profile.contact.phone}
║ GitHub    ⇒ ${profile.contact.github}
║ LinkedIn  ⇒ ${profile.contact.linkedin}
╚═════════════════════════════════════════╝

╔═ Stack & Attribution ═══════════════════╗
║ Three.js (r${THREE.REVISION}) + WebGPU / TSL + Rapier3D + Howler.js
║ World Engine: ${profile.attribution.worldEngineLicense}
║ Music: ${profile.attribution.musicArtist} (${profile.attribution.musicLicense})
╚═════════════════════════════════════════╝
`
let finalText = ''
const finalStyles = []
const stylesSet = {
    letter: 'color: #ffffff; font: 400 1em monospace;',
    pipe: 'color: #D66FFF; font: 400 1em monospace;',
}
let currentStyle = null
for(let i = 0; i < text.length; i++)
{
    const char = text[i]

    const style = char.match(/[╔║═╗╚╝]/) ? 'pipe' : 'letter'
    if(style !== currentStyle)
    {
        currentStyle = style
        finalText += '%c'

        finalStyles.push(stylesSet[currentStyle])
    }
    finalText += char
}

export default [finalText, ...finalStyles]