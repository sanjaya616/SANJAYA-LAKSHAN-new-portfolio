import * as THREE from 'three/webgpu'
import { Game } from '../../Game.js'
import { InteractivePoints } from '../../InteractivePoints.js'
import socialData from '../../../data/social.js'
import { portfolioStore, sanitizeHref } from '../../../services/portfolioStore.js'
import { InstancedGroup } from '../../InstancedGroup.js'
import { Area } from './Area.js'
import { Fn, color as tslColor, vec4 } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'

export class SocialArea extends Area
{
    constructor(model)
    {
        super(model)

        this.center = this.references.items.get('center')[0].position

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '👨‍🦲 Social',
                expanded: false,
            })
        }

        this.setLinks()
        this.setContactCenter()
        this.setFans()
        this.setOnlyFans()
        this.setStatue()
        // this.setFWA()
        this.setAchievement()
    }

    setContactCenter()
    {
        const position = this.center.clone()
        position.y += 2.2

        this.contactPoint = this.game.interactivePoints.create(
            position,
            'Contact Sanjaya',
            InteractivePoints.ALIGN_LEFT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.game.inputs.interactiveButtons.clearItems()
                this.game.modals.open('contact')
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )
    }

    setLinks()
    {
        const radius = 6
        let i = 0

        for(const link of socialData)
        {
            const angle = i * Math.PI / (socialData.length - 1)
            const position = this.center.clone()
            position.x += Math.cos(angle) * radius
            position.y = 1
            position.z -= Math.sin(angle) * radius

            this.interactivePoint = this.game.interactivePoints.create(
                position,
                link.name,
                link.align === 'left' ? InteractivePoints.ALIGN_LEFT : InteractivePoints.ALIGN_RIGHT,
                InteractivePoints.STATE_CONCEALED,
                () =>
                {
                    const profile = portfolioStore.profile
                    let targetUrl = link.url
                    if(link.name === 'GitHub' && profile?.githubUrl)
                        targetUrl = sanitizeHref(profile.githubUrl) || link.url
                    else if(link.name === 'LinkedIn' && profile?.linkedinUrl)
                        targetUrl = sanitizeHref(profile.linkedinUrl) || link.url
                    else if(link.name === 'Email' && profile?.email)
                        targetUrl = `mailto:${profile.email}`

                    if(targetUrl)
                    {
                        const anchor = document.createElement('a')
                        anchor.href = targetUrl
                        anchor.target = targetUrl.startsWith('mailto:') ? '_self' : '_blank'
                        anchor.rel = 'noopener noreferrer'
                        anchor.click()
                    }
                    else if(link.modal)
                        this.game.modals.open(link.modal)
                    else if(link.menu)
                        this.game.menu.open(link.menu)
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.addItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                }
            )
            
            i++
        }
    }

    setFans()
    {
        const baseFan = this.references.items.get('fan')[0]
        baseFan.castShadow = true
        baseFan.receiveShadow = true

        baseFan.position.set(0, 0, 0)

        // Update materials 
        this.game.materials.updateObject(baseFan)

        baseFan.removeFromParent()
        
        this.fans = {}
        this.fans.spawnerPosition = this.references.items.get('onlyFans')[0].position
        this.fans.count = 30
        this.fans.visibleCount = 0
        this.fans.currentIndex = 0
        this.fans.mass = 0.02
        this.fans.objects = []

        const references = []

        for(let i = 0; i < this.fans.count; i++)
        {
            // Reference
            const reference = new THREE.Object3D()

            reference.position.copy(this.fans.spawnerPosition)
            reference.position.y += 99
            reference.needsUpdate = true
            references.push(reference)
            
            // Object
            const object = this.game.objects.add(
                {
                    model: reference,
                    updateMaterials: false,
                    castShadow: false,
                    receiveShadow: false,
                    parent: null,
                },
                {
                    type: 'dynamic',
                    position: reference.position,
                    rotation: reference.quaternion,
                    friction: 0.7,
                    mass: this.fans.mass,
                    sleeping: true,
                    enabled: false,
                    colliders: [ { shape: 'cuboid', parameters: [ 0.45, 0.65, 0.45 ], category: 'object' } ],
                    waterGravityMultiplier: - 1
                },
            )

            this.fans.objects.push(object)
        }

        this.fans.instancedGroup = new InstancedGroup(references, baseFan)

        this.fans.pop = () =>
        {
            const object = this.fans.objects[this.fans.currentIndex]

            const spawnPosition = this.fans.spawnerPosition.clone()
            spawnPosition.x += (Math.random() - 0.5) * 4
            spawnPosition.y += 4 * Math.random()
            spawnPosition.z += (Math.random() - 0.5) * 4
            object.physical.body.setTranslation(spawnPosition)
            object.physical.body.setEnabled(true)
            object.physical.body.setLinvel({ x: 0, y: 0, z: 0 })
            object.physical.body.setAngvel({ x: 0, y: 0, z: 0 })
            object.physical.body.wakeUp()
            // this.game.ticker.wait(1, () =>
            // {
            //     object.physical.body.applyImpulse({
            //         x: (Math.random() - 0.5) * this.fans.mass * 2,
            //         y: Math.random() * this.fans.mass * 3,
            //         z: this.fans.mass * 7
            //     }, true)
            //     object.physical.body.applyTorqueImpulse({ x: 0, y: 0, z: 0 }, true)
            // })

            this.fans.currentIndex = (this.fans.currentIndex + 1) % this.fans.count

            this.fans.visibleCount = Math.min(this.fans.visibleCount + 1, this.fans.count)

            // Sound
            this.game.audio.groups.get('click').play(true)

            // Achievement
            this.game.achievements.setProgress('fan', 1)
        }
    }

    setOnlyFans()
    {
        // Hide original OnlyFans sign mesh if present
        for(const child of this.model.children)
        {
            if(child.name && /onlyfans/i.test(child.name))
                child.visible = false
        }

        const interactiveArea = this.game.interactivePoints.create(
            this.references.items.get('onlyFans')[0].position,
            'Supporters',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                this.fans.pop()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )
    }

    setStatue()
    {
        this.statue = {}
        const statueMesh = this.references.items.get('statue')[0]
        this.statue.body = statueMesh.userData.object.physical.body
        this.statue.down = false

        // Replace original owner's sculpted human bust with Sanjaya's geometric crystal monolith sculpture
        if(statueMesh)
        {
            statueMesh.clear()

            if(statueMesh.geometry)
                statueMesh.geometry.dispose()

            const pedestalMat = new MeshDefaultMaterial({
                colorNode: tslColor('#2c2438')
            })
            const crystalMat = new MeshDefaultMaterial({
                colorNode: tslColor('#7f5af0')
            })
            const accentMat = new THREE.MeshBasicNodeMaterial({
                transparent: true
            })
            accentMat.outputNode = Fn(() =>
            {
                const out = vec4(tslColor('#ff8039').mul(1.8), 1).toVar()
                out.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, out))
                return out
            })()
            accentMat.fog = false

            const baseGeom = new THREE.CylinderGeometry(0.92, 1.08, 0.45, 8)
            baseGeom.translate(0, -1.1, 0)
            statueMesh.geometry = baseGeom
            statueMesh.material = pedestalMat
            statueMesh.castShadow = true
            statueMesh.receiveShadow = true

            const sculptureGroup = new THREE.Group()

            const columnTier = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.9, 8), pedestalMat)
            columnTier.position.y = -0.45
            columnTier.castShadow = true
            columnTier.receiveShadow = true
            sculptureGroup.add(columnTier)

            const monolith = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 0), crystalMat)
            monolith.scale.set(0.85, 1.55, 0.85)
            monolith.position.y = 0.85
            monolith.castShadow = true
            monolith.receiveShadow = true
            sculptureGroup.add(monolith)

            const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.06, 10, 32), accentMat)
            haloRing.position.y = 0.85
            haloRing.rotation.x = Math.PI * 0.36
            haloRing.rotation.y = Math.PI * 0.2
            sculptureGroup.add(haloRing)

            const capOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), accentMat)
            capOrb.position.y = 2.25
            sculptureGroup.add(capOrb)

            this.statue.haloRing = haloRing
            this.statue.monolith = monolith
            statueMesh.add(sculptureGroup)
        }
    }

    setFWA()
    {
        this.fwa = {}

        // Confetti
        let i = 0
        this.fwa.positions = [
            new THREE.Vector3(23.5, 0, -18.5),
            new THREE.Vector3(27, 0, -19.5),
        ]
        const pop = () =>
        {
            i++
            const position = this.fwa.positions[i % this.fwa.positions.length]
            this.game.world.confetti.pop(position)
            
            setTimeout(pop, 500 + Math.random() * 1500)
        }
        setTimeout(pop, 2000)
        
        // Interactive points
        game.interactivePoints.temporaryHide()

        // Input => start
        this.game.inputs.addActions([
            { name: 'startFWA', categories: [ 'intro', 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.k' ] },
            { name: 'winFWA', categories: [ 'intro', 'modal', 'menu', 'racing', 'cinematic', 'wandering' ], keys: [ 'Keyboard.j' ] },
        ])
        this.game.inputs.events.on('startFWA', (action) =>
        {
            if(action.active)
            {
                // View
                game.view.zoom.baseRatio = 0.55
                game.view.zoom.ratio = 0.55
                game.view.zoom.smoothedRatio = 0.55
                game.view.focusPoint.position.set(25, 0, -19.2)
                game.view.focusPoint.isTracking = false
                window.setTimeout(() =>
                {
                    this.game.view.setMode(1)
                }, 1000)

                // Weather
                this.game.weather.override.start(
                    {
                        humidity: 0,
                        electricField: 0,
                        clouds: 0,
                        wind: 0
                    },
                    0
                )
        
                // Day cycles
                this.game.dayCycles.override.start(
                    {
                        progress: 0.87
                    },
                    0
                )
                
                // Buttons
                document.querySelector('.js-menu-trigger').style.display = 'none'
                document.querySelector('.js-map-trigger').style.display = 'none'
            }
        })
        this.game.inputs.events.on('winFWA', (action) =>
        {
            if(action.active)
            {
                this.game.achievements.setProgress('foty', 1)
            }
        })
    }

    setAchievement()
    {
        this.events.on('boundingIn', () =>
        {
            this.game.achievements.setProgress('areas', 'social')
        })
    }

    update()
    {
        if(this.fans.visibleCount)
        {
            let allFansSleeping = true
            for(const fan of this.fans.objects)
                allFansSleeping = allFansSleeping && fan.physical.body.isSleeping()

            if(!allFansSleeping)
                this.fans.instancedGroup.updateBoundings()
        }
    
        if(this.statue)
        {
            if(this.statue.haloRing && !this.statue.down && !this.game.quality.reducedMotion)
            {
                this.statue.haloRing.rotation.z += this.game.ticker.deltaScaled * 0.65
                this.statue.monolith.rotation.y += this.game.ticker.deltaScaled * 0.35
            }

            if(!this.statue.down && !this.statue.body.isSleeping())
            {
                const statueUp = new THREE.Vector3(0, 1, 0)
                statueUp.applyQuaternion(this.statue.body.rotation())
                if(statueUp.y < 0.25)
                {
                    this.statue.down = true
                    this.game.achievements.setProgress('statueDown', 1)
                }
            }
        }

        for(const object of this.fans.objects)
        {
            if(!object.physical.body.isSleeping() && object.physical.body.isEnabled())
                object.visual.object3D.needsUpdate = true
        }
    }
}