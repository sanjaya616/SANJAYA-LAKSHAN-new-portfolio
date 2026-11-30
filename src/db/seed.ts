import { count } from 'drizzle-orm'
import { db } from './index.ts'
import {
  siteProfile,
  projects,
  projectMedia,
  skills,
  journeyMilestones,
  services,
} from './schema.ts'
import profileSeed from '../../sources/data/profile.js'
import projectsSeed from '../../sources/data/projects.js'
import skillsSeed from '../../sources/data/skills.js'
import journeySeed from '../../sources/data/journey.js'
import servicesSeed from '../../sources/data/services.js'

const VERIFIED_PROJECT_CASE_DETAILS: Record<
  string,
  {
    problemSolved: string
    objectives: string[]
    contribution: string
    challenges: string
    solutions: string
    results: string
  }
> = {
  'learning-management-system': {
    problemSolved:
      'Academic course materials, module guides, and student-instructor resources are often scattered across ad-hoc chats and folders instead of one organized portal.',
    objectives: [
      'Centralize course outlines, study resources, and user access roles in a structured web portal.',
      'Ensure readable navigation across both desktop and mobile study sessions.',
      'Design normalized relational tables separating instructors, students, courses, and resources.',
    ],
    contribution:
      'Designed the relational database schema, implemented PHP/SQL data handlers, and built the responsive frontend interface.',
    challenges:
      'Keeping course hierarchy, enrollment references, and resource updates clear without cluttering the learner view.',
    solutions:
      'Modeled dedicated course and module tables linked by foreign keys and organized the UI around focused module cards.',
    results:
      'Working web portal prototype supporting structured course browsing, resource management, and responsive layouts.',
  },
  'hotel-booking-system': {
    problemSolved:
      'Manual reservation inquiries make tracking room types, guest stay dates, and availability error-prone for small hospitality teams.',
    objectives: [
      'Present room categories, capacities, and pricing clearly to prospective guests.',
      'Capture check-in/check-out booking requests cleanly with client and server validation.',
      'Store normalized guest and room reservation records in SQL.',
    ],
    contribution:
      'Solo full-stack implementation covering UI templates, date validation workflows, and MySQL booking persistence.',
    challenges:
      'Validating check-in and check-out date ranges so conflicting room bookings are flagged reliably.',
    solutions:
      'Normalized room category and reservation tables with server-side date-overlap queries and explicit validation feedback.',
    results:
      'Functional booking application demonstrating end-to-end reservation capture and SQL availability verification.',
  },
  'online-shop-websites': {
    problemSolved:
      'Independent retail shops need affordable, mobile-responsive online storefronts that showcase their products clearly and allow customers to submit orders without friction.',
    objectives: [
      'Provide clean category browsing and responsive product detail views.',
      'Keep page weight fast on mobile data connections.',
      'Make catalog updates practical for non-technical store owners.',
    ],
    contribution:
      'Handled end-to-end storefront design, custom WordPress/PHP/JS integration, product layout structuring, and deployment.',
    challenges:
      'Balancing rich product imagery and visual branding with fast mobile loading times and simple store administration.',
    solutions:
      'Used lightweight custom templates, structured category filters, and optimized asset sizing for retail catalogs.',
    results:
      'Delivered client storefronts tailored to individual retail branding and everyday customer order workflows.',
  },
  'store-management-applications': {
    problemSolved:
      'Paper ledgers and disconnected spreadsheets slow down billing at the counter and make accurate stock monitoring difficult for retail shop owners.',
    objectives: [
      'Streamline item lookup, bill calculation, and daily transaction recording.',
      'Track stock levels and surface low-inventory items before stockouts occur.',
      'Maintain reliable SQL storage for sales history and supplier entries.',
    ],
    contribution:
      'Built the desktop/business interface in C#, designed the SQL database schema, and tested counter billing workflows.',
    challenges:
      'Designing a counter-ready UI fast enough for busy checkout moments while preserving strict relational integrity on stock deductions.',
    solutions:
      'Paired keyboard-friendly item search and instant bill calculation with transactional SQL updates on invoice save.',
    results:
      'Deployed practical inventory and billing software improving stock visibility and daily ledger accuracy for client shops.',
  },
  'granbell-hotel-system': {
    problemSolved:
      'Coordinating front-desk check-ins, room availability transitions, housekeeping state, and management summaries requires a unified operational platform.',
    objectives: [
      'Model rooms, suites, reservations, guests, and staff roles in PostgreSQL.',
      'Create clear front-desk dashboard views for availability and booking states.',
      'Maintain transactional consistency across concurrent reservation updates.',
    ],
    contribution:
      'Leading system architecture, database schema design, and React frontend workflow prototyping.',
    challenges:
      'Preventing inconsistent room-state transitions between front-desk check-ins, room holds, and housekeeping readiness.',
    solutions:
      'Structured explicit reservation status workflows and normalized PostgreSQL state tables backed by clear UI state indicators.',
    results:
      'Active development milestone with domain model, database design, and interactive front-desk interface prototypes in place.',
  },
  'galleryx-media-manager': {
    problemSolved:
      'Creators working across photography and video projects frequently struggle to browse, tag, and organize large local/web asset folders in a distraction-free workspace.',
    objectives: [
      'Build a clean dark-framed visual grid tailored for rapid photo and video inspection.',
      'Support album grouping and metadata tagging structures.',
      'Keep keyboard and mouse browsing fluid across large asset collections.',
    ],
    contribution:
      'Conceived the product workflow, designed the dark workspace UI, and built the React/JavaScript prototype.',
    challenges:
      'Rendering dense media thumbnails smoothly while keeping tagging and collection filtering immediately accessible.',
    solutions:
      'Designed modular gallery grids with lightweight card metadata and focused album filter controls.',
    results:
      'In active development with responsive workspace grid, album structure, and dark creative framing prototype completed.',
  },
  'small-business-mobile-utilities': {
    problemSolved:
      'Micro-business owners on the move need simple, fast mobile tools to log daily expenses, prepare quick quotes, and note customer follow-ups without complex desktop ERP software.',
    objectives: [
      'Design thumb-friendly one-handed mobile screens for rapid data entry.',
      'Organize daily expense and quote summaries cleanly on small screens.',
      'Structure offline-capable local SQL storage before optional sync.',
    ],
    contribution:
      'Designing mobile UX flows and building cross-platform Flutter/Dart components and local schema.',
    challenges:
      'Keeping entry forms concise enough for quick counter use while capturing all necessary ledger fields.',
    solutions:
      'Split entry into focused quick-action cards with clear summary totals and consistent Flutter component spacing.',
    results:
      'In development with core Flutter screens and structured local database models prototyped.',
  },
  'film-streaming-media-portal': {
    problemSolved:
      'Browsing curated film catalogs, trailers, and genre collections benefits from a clean cinema-focused layout without cluttered navigation.',
    objectives: [
      'Present a featured spotlight showcase alongside organized genre rows.',
      'Provide clean title detail views for synopsis, metadata, and trailer previews.',
      'Design a responsive dark-cinema web layout across desktop and mobile.',
    ],
    contribution:
      'Architecting the React UI components, catalog data schema, and dark visual theme.',
    challenges:
      'Keeping horizontal catalog rows and detail drawers legible and responsive across varied viewport widths.',
    solutions:
      'Built reusable catalog card rows and modular media metadata views with restrained dark styling.',
    results:
      'In development with hero showcase, genre browsing structure, and responsive title cards implemented.',
  },
  'smartmove-transport-solutions': {
    problemSolved:
      'Regional transport routes, departure schedules, and passenger reservations often lack structured digital coordination and clear operator visibility.',
    objectives: [
      'Apply formal Software Engineering requirements gathering, ER modeling, and UML analysis.',
      'Design role-clear workflows for passengers and transport operators.',
      'Implement a structured PostgreSQL-backed route and booking prototype.',
    ],
    contribution:
      'Contributed to system specification, relational ER/PostgreSQL schema modeling, and web interface prototyping as part of NIBM SWE coursework.',
    challenges:
      'Aligning passenger booking simplicity with operator schedule and route capacity constraints.',
    solutions:
      'Separated route definitions, scheduled trips, and booking allocations cleanly in SQL with role-specific UI views.',
    results:
      'Delivered documented academic software architecture and working scheduling/booking prototype at NIBM.',
  },
  'automated-coconut-milk-extraction-system': {
    problemSolved:
      'Traditional manual coconut grating and pressing is labor-intensive and inconsistent in hygiene and throughput.',
    objectives: [
      'Map end-to-end mechanical stages from grating and pressing to milk collection.',
      'Define deterministic timed control sequences and safety interlocks.',
      'Account for practical cleaning access and food-safe handling.',
    ],
    contribution:
      'Created the automation process blueprint, actuator timing logic in C, and safety-interlock concept.',
    challenges:
      'Coordinating safe mechanical stage transitions and pause/clean interlocks under automated control.',
    solutions:
      'Structured stage-by-stage state machine logic with explicit safety checks prior to each actuation cycle.',
    results:
      'Completed system workflow design and control sequence specification ready for hardware sensor calibration.',
  },
  'smart-gate-access-system': {
    problemSolved:
      'Manual gate operation lacks automated access verification, obstacle safety checks, and controlled open/close timing.',
    objectives: [
      'Design deterministic gate state transitions (Idle, Opening, Safety Check, Closing).',
      'Wire microcontroller relay triggers and obstacle sensor inputs cleanly.',
      'Implement reliable embedded C control logic.',
    ],
    contribution:
      'Designed the embedded state machine in C and documented microcontroller relay and sensor wiring architecture.',
    challenges:
      'Ensuring obstacle sensors interrupt closing cycles immediately without leaving relays in an ambiguous state.',
    solutions:
      'Built non-blocking safety-check transitions in C that halt and reverse actuation whenever an obstruction signal fires.',
    results:
      'Working electronics/embedded prototype design demonstrating safe automated gate control logic.',
  },
}

let seededPromise: Promise<void> | null = null

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seededPromise) return seededPromise
  seededPromise = runSeed().catch((error) => {
    seededPromise = null
    throw error
  })
  return seededPromise
}

async function runSeed(): Promise<void> {
  const [{ total: profileCount }] = await db.select({ total: count() }).from(siteProfile)
  if (profileCount === 0) {
    await db.insert(siteProfile).values({
      fullName: profileSeed.fullName,
      displayName: profileSeed.displayName,
      shortName: profileSeed.shortName,
      title: profileSeed.title,
      educationLabel: profileSeed.education.label,
      educationInstitution: profileSeed.education.institution,
      educationPeriod: profileSeed.education.period,
      location: profileSeed.location,
      experienceRole: profileSeed.experience.role,
      experienceNote: profileSeed.experience.periodNote,
      languages: [...profileSeed.languages],
      introduction: [...profileSeed.introduction],
      email: profileSeed.contact.email,
      phone: profileSeed.contact.phone,
      githubUrl: profileSeed.contact.github,
      linkedinUrl: profileSeed.contact.linkedin,
      profileImageUrl: null,
      profileImageAlt: profileSeed.profileImage.alt,
      resumeUrl: null,
      seoTitle: 'Sanjaya Lakshan — Software Engineering Portfolio & 3D World',
      seoDescription:
        'Portfolio of Sanjaya Lakshan, Software Engineering student at NIBM and Freelance Developer. Web systems, mobile utilities, databases, automation prototypes, and an interactive 3D driving world.',
      socialShareImageUrl: '/social/share-image.png',
      sectionVisibility: {
        about: true,
        projects: true,
        skills: true,
        journey: true,
        services: true,
        contact: true,
        world3d: true,
      },
    })
  }

  const [{ total: projectsCount }] = await db.select({ total: count() }).from(projects)
  if (projectsCount === 0) {
    for (let index = 0; index < projectsSeed.length; index++) {
      const item = projectsSeed[index]
      const extra = VERIFIED_PROJECT_CASE_DETAILS[item.id]
      const firstImage = item.images?.[0] ? `/projects/images/${item.images[0]}` : null

      const [inserted] = await db
        .insert(projects)
        .values({
          slug: item.id,
          title: item.title,
          titleSmall: [...(item.titleSmall || [])],
          category: item.category,
          galleryCategories: [...(item.galleryCategories || [])],
          status: item.status,
          statusType: item.statusType,
          featured: Boolean(item.featured),
          published: true,
          sortOrder: index + 1,
          projectDate: item.statusType === 'coursework' ? 'NIBM SWE' : item.status,
          role: item.role,
          shortSummary: item.overview,
          overview: item.overview,
          problemSolved: extra?.problemSolved || null,
          objectives: extra?.objectives || [],
          implementedFeatures: [...(item.implementedFeatures || [])],
          plannedFeatures: [...(item.plannedFeatures || [])],
          technologies: [...(item.technologies || [])],
          contribution: extra?.contribution || item.role,
          implementationDetails: item.implementationDetails,
          challenges: extra?.challenges || null,
          solutions: extra?.solutions || null,
          results: extra?.results || null,
          liveUrl: item.url || null,
          repoUrl: null,
          docsUrl: null,
          videoUrl: null,
          coverImageUrl: firstImage,
          coverImageAlt: `${item.title} preview`,
          attributesRole: item.attributes?.role || item.role,
          attributesAt: item.attributes?.at || item.status,
          attributesWith: [...(item.attributes?.with || [])],
        })
        .returning()

      if (inserted && Array.isArray(item.images)) {
        for (let imgIndex = 0; imgIndex < item.images.length; imgIndex++) {
          const filename = item.images[imgIndex]
          await db.insert(projectMedia).values({
            projectId: inserted.id,
            imageUrl: `/projects/images/${filename}`,
            altText: `${item.title} screenshot ${imgIndex + 1}`,
            caption: imgIndex === 0 ? `${item.title} overview` : `${item.title} architecture & details`,
            isCover: imgIndex === 0,
            sortOrder: imgIndex + 1,
          })
        }
      }
    }
  }

  const [{ total: skillsCount }] = await db.select({ total: count() }).from(skills)
  if (skillsCount === 0) {
    for (let index = 0; index < skillsSeed.length; index++) {
      const group = skillsSeed[index]
      await db.insert(skills).values({
        slug: group.id,
        category: group.category,
        summary: group.summary,
        items: [...group.skills],
        sortOrder: index + 1,
        published: true,
      })
    }
  }

  const [{ total: journeyCount }] = await db.select({ total: count() }).from(journeyMilestones)
  if (journeyCount === 0) {
    for (let index = 0; index < journeySeed.length; index++) {
      const item = journeySeed[index]
      await db.insert(journeyMilestones).values({
        slug: item.id,
        title: item.title,
        subtitle: item.subtitle,
        period: item.period,
        areaTag: item.areaTag,
        description: item.description,
        sortOrder: index + 1,
        published: true,
      })
    }
  }

  const [{ total: servicesCount }] = await db.select({ total: count() }).from(services)
  if (servicesCount === 0) {
    for (let index = 0; index < servicesSeed.length; index++) {
      const item = servicesSeed[index]
      await db.insert(services).values({
        slug: item.id,
        title: item.title,
        tier: item.tier,
        tierLabel: item.tierLabel,
        description: item.description,
        technologies: [...item.technologies],
        sortOrder: index + 1,
        published: true,
      })
    }
  }
}
