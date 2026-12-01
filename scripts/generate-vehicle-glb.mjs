import fs from 'node:fs'
import path from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'

const rootDir = process.cwd()
const vehicleDir = path.join(rootDir, 'static/vehicle')
fs.mkdirSync(vehicleDir, { recursive: true })

function buildVehicleDocument(isOldSchool = false) {
    const doc = new Document()
    const buffer = doc.createBuffer()
    const scene = doc.createScene('Scene')

    // Helper: Box
    function createBox(name, sx, sy, sz, color = [0.8, 0.8, 0.8, 1]) {
        const hx = sx / 2, hy = sy / 2, hz = sz / 2
        const positions = [
            -hx, -hy,  hz,   hx, -hy,  hz,   hx,  hy,  hz,  -hx,  hy,  hz, // front
            -hx, -hy, -hz,  -hx,  hy, -hz,   hx,  hy, -hz,   hx, -hy, -hz, // back
            -hx,  hy, -hz,  -hx,  hy,  hz,   hx,  hy,  hz,   hx,  hy, -hz, // top
            -hx, -hy, -hz,   hx, -hy, -hz,   hx, -hy,  hz,  -hx, -hy,  hz, // bottom
             hx, -hy, -hz,   hx,  hy, -hz,   hx,  hy,  hz,   hx, -hy,  hz, // right
            -hx, -hy, -hz,  -hx, -hy,  hz,  -hx,  hy,  hz,  -hx,  hy, -hz, // left
        ]
        const normals = [
            0,0,1, 0,0,1, 0,0,1, 0,0,1,
            0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
            0,1,0, 0,1,0, 0,1,0, 0,1,0,
            0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
            1,0,0, 1,0,0, 1,0,0, 1,0,0,
            -1,0,0, -1,0,0, -1,0,0, -1,0,0,
        ]
        const uvs = [
            0,0, 1,0, 1,1, 0,1,
            0,0, 1,0, 1,1, 0,1,
            0,0, 1,0, 1,1, 0,1,
            0,0, 1,0, 1,1, 0,1,
            0,0, 1,0, 1,1, 0,1,
            0,0, 1,0, 1,1, 0,1,
        ]
        const indices = []
        for (let f = 0; f < 6; f++) {
            const o = f * 4
            indices.push(o, o + 1, o + 2, o, o + 2, o + 3)
        }
        const posAcc = doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer)
        const normAcc = doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer)
        const uvAcc = doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer)
        const indAcc = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer)

        const mat = doc.createMaterial(name + 'Mat').setBaseColorFactor(color)
        const prim = doc.createPrimitive()
            .setAttribute('POSITION', posAcc)
            .setAttribute('NORMAL', normAcc)
            .setAttribute('TEXCOORD_0', uvAcc)
            .setIndices(indAcc)
            .setMaterial(mat)
        const mesh = doc.createMesh(name + 'Mesh').addPrimitive(prim)
        return doc.createNode(name).setMesh(mesh)
    }

    // Helper: Wheel cylinder aligned along Z axis (radius in X-Y, thickness in Z)
    function createWheelCylinder(name, radius = 0.4, width = 0.28, segments = 20, color = [0.15, 0.15, 0.15, 1]) {
        const positions = []
        const normals = []
        const uvs = []
        const indices = []
        const halfW = width / 2

        // Barrel
        for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2
            const cos = Math.cos(theta)
            const sin = Math.sin(theta)

            positions.push(cos * radius, sin * radius, halfW)
            normals.push(cos, sin, 0)
            uvs.push(i / segments, 1)

            positions.push(cos * radius, sin * radius, -halfW)
            normals.push(cos, sin, 0)
            uvs.push(i / segments, 0)
        }
        for (let i = 0; i < segments; i++) {
            const f1 = i * 2, b1 = i * 2 + 1, f2 = (i + 1) * 2, b2 = (i + 1) * 2 + 1
            indices.push(f1, b1, f2)
            indices.push(b1, b2, f2)
        }

        // Front cap (+Z)
        const fCenter = positions.length / 3
        positions.push(0, 0, halfW)
        normals.push(0, 0, 1)
        uvs.push(0.5, 0.5)
        const fStart = positions.length / 3
        for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2
            positions.push(Math.cos(theta) * radius, Math.sin(theta) * radius, halfW)
            normals.push(0, 0, 1)
            uvs.push(0.5 + Math.cos(theta) * 0.5, 0.5 + Math.sin(theta) * 0.5)
        }
        for (let i = 0; i < segments; i++) {
            indices.push(fCenter, fStart + i, fStart + i + 1)
        }

        // Back cap (-Z)
        const bCenter = positions.length / 3
        positions.push(0, 0, -halfW)
        normals.push(0, 0, -1)
        uvs.push(0.5, 0.5)
        const bStart = positions.length / 3
        for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2
            positions.push(Math.cos(theta) * radius, Math.sin(theta) * radius, -halfW)
            normals.push(0, 0, -1)
            uvs.push(0.5 + Math.cos(theta) * 0.5, 0.5 + Math.sin(theta) * 0.5)
        }
        for (let i = 0; i < segments; i++) {
            indices.push(bCenter, bStart + i + 1, bStart + i)
        }

        const posAcc = doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer)
        const normAcc = doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer)
        const uvAcc = doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer)
        const indAcc = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer)

        const mat = doc.createMaterial(name + 'Mat').setBaseColorFactor(color)
        const prim = doc.createPrimitive()
            .setAttribute('POSITION', posAcc)
            .setAttribute('NORMAL', normAcc)
            .setAttribute('TEXCOORD_0', uvAcc)
            .setIndices(indAcc)
            .setMaterial(mat)
        const mesh = doc.createMesh(name + 'Mesh').addPrimitive(prim)
        return doc.createNode(name).setMesh(mesh)
    }

    // 1. Root Chassis (Matches Rapier physics cuboid: x ~ 2.4, y ~ 0.4, z ~ 1.6)
    const chassis = createBox('chassis', 2.3, 0.35, 1.5, [0.18, 0.18, 0.22, 1])
    scene.addChild(chassis)

    // 2. Painted Body
    const bodyPainted = createBox('bodyPainted', 1.8, 0.45, 1.25, [0.95, 0.25, 0.15, 1])
    bodyPainted.setTranslation([ -0.1, 0.38, 0 ])
    chassis.addChild(bodyPainted)

    // 3. Blinkers (Left & Right)
    const blinkerLeft = createBox('blinkerLeft', 0.12, 0.1, 0.2, [1.0, 0.65, 0.0, 1])
    blinkerLeft.setTranslation([ 1.1, 0.08, 0.62 ])
    chassis.addChild(blinkerLeft)

    const blinkerRight = createBox('blinkerRight', 0.12, 0.1, 0.2, [1.0, 0.65, 0.0, 1])
    blinkerRight.setTranslation([ 1.1, 0.08, -0.62 ])
    chassis.addChild(blinkerRight)

    // 4. Stop lights (Rear)
    const stopLights = createBox('stopLights', 0.1, 0.12, 0.4, [1.0, 0.1, 0.1, 1])
    stopLights.setTranslation([ -1.16, 0.12, 0 ])
    chassis.addChild(stopLights)

    // 5. Back lights (Reverse)
    const backLights = createBox('backLights', 0.1, 0.08, 0.35, [1.0, 1.0, 1.0, 1])
    backLights.setTranslation([ -1.16, -0.04, 0 ])
    chassis.addChild(backLights)

    // 6. Battery Cells (cell1, cell2, cell3)
    const cell1 = createBox('cell1', 0.25, 0.18, 0.28, [0.2, 0.8, 0.9, 1])
    cell1.setTranslation([ -0.5, 0.26, -0.3 ])
    chassis.addChild(cell1)

    const cell2 = createBox('cell2', 0.25, 0.18, 0.28, [0.2, 0.8, 0.9, 1])
    cell2.setTranslation([ -0.5, 0.26, 0 ])
    chassis.addChild(cell2)

    const cell3 = createBox('cell3', 0.25, 0.18, 0.28, [0.2, 0.8, 0.9, 1])
    cell3.setTranslation([ -0.5, 0.26, 0.3 ])
    chassis.addChild(cell3)

    // 7. Energy Bar
    const energy = createBox('energy', 0.2, 0.06, 0.8, [0.7, 0.2, 1.0, 1])
    energy.setTranslation([ -0.5, 0.38, 0 ])
    chassis.addChild(energy)

    // 8. Antenna & Reference
    const antenna = createBox('antenna', 0.04, 0.6, 0.04, [0.9, 0.9, 0.9, 1])
    antenna.setTranslation([ -0.85, 0.55, 0.45 ])
    const antennaHeadRef = doc.createNode('antennaHeadReference').setTranslation([ 0, 0.3, 0 ])
    antenna.addChild(antennaHeadRef)
    chassis.addChild(antenna)

    // Antenna Head in scene
    const antennaHead = doc.createNode('antennaHead')
    const antennaHeadAxle = createBox('antennaHeadAxle', 0.08, 0.08, 0.08, [1, 0.2, 0.2, 1])
    antennaHead.addChild(antennaHeadAxle)
    scene.addChild(antennaHead)

    // 9. Wheel Container Template (Independent in scene so chassis clones it for all 4 corners)
    const wheelContainer = doc.createNode('wheelContainer')
    const wheelSuspension = createBox('wheelSuspension', 0.12, 0.4, 0.12, [0.35, 0.35, 0.38, 1])
    wheelSuspension.setTranslation([ 0, 0.2, 0 ])
    wheelContainer.addChild(wheelSuspension)

    const wheelCylinder = doc.createNode('wheelCylinder').setTranslation([ 0, 0, 0 ])
    const wheelPainted = createWheelCylinder('wheelPainted', 0.4, 0.28, 20, [0.95, 0.25, 0.15, 1])
    wheelCylinder.addChild(wheelPainted)
    wheelContainer.addChild(wheelCylinder)

    scene.addChild(wheelContainer)

    return doc
}

const io = new NodeIO()

// Generate vehicle/default.glb
const defaultDoc = buildVehicleDocument(false)
const defaultGlb = await io.writeBinary(defaultDoc)
fs.writeFileSync(path.join(vehicleDir, 'default.glb'), Buffer.from(defaultGlb))
fs.writeFileSync(path.join(vehicleDir, 'default-compressed.glb'), Buffer.from(defaultGlb))

// Generate vehicle/oldSchool.glb
const oldSchoolDoc = buildVehicleDocument(true)
const oldSchoolGlb = await io.writeBinary(oldSchoolDoc)
fs.writeFileSync(path.join(vehicleDir, 'oldSchool.glb'), Buffer.from(oldSchoolGlb))

console.log('Vehicle GLBs generated successfully! Sizes:', defaultGlb.byteLength, oldSchoolGlb.byteLength)
