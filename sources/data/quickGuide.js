import profileData from './profile.js'
import projectsData from './projects.js'
import skillsData from './skills.js'
import servicesData from './services.js'

const databaseProjects = projectsData
    .filter(project => project.technologies.some(tech => /sql|mysql|postgresql|mongodb|oracle/i.test(tech)))
    .map(project => project.title)

const skillCategorySummary = skillsData
    .map(group => `${group.category} (${group.skills.join(', ')})`)
    .join('; ')

const establishedServiceTitles = servicesData
    .filter(service => service.tier === 'established')
    .map(service => service.title)
    .join(', ')

const exploratoryServiceTitles = servicesData
    .filter(service => service.tier === 'exploratory')
    .map(service => service.title)
    .join(', ')

export default [
    {
        id: 'who-is-sanjaya',
        number: 1,
        question: 'Who is Sanjaya?',
        answer: `${profileData.fullName} (${profileData.displayName}) is a ${profileData.title} based in ${profileData.location}. He speaks ${profileData.languages.join(' and ')}, builds web and business applications, and explores mobile, IoT, game development, and interactive 3D digital craft.`,
        actions: [
            { label: 'Go to About', type: 'menu', target: 'home' },
            { label: 'Visit 3D Workspace', type: 'respawn', target: 'landing' }
        ]
    },
    {
        id: 'what-is-sanjaya-studying',
        number: 2,
        question: 'What is Sanjaya studying?',
        answer: `He is studying ${profileData.education.label}, building strong foundations in software architecture, algorithms, relational databases, and team engineering projects alongside earlier Ordinary Level and Advanced Level milestones.`,
        actions: [
            { label: 'View Journey Timeline', type: 'menu', target: 'journey' },
            { label: 'Filter Coursework', type: 'projects', filter: 'Coursework' }
        ]
    },
    {
        id: 'what-projects-developed',
        number: 3,
        question: 'What projects has he developed?',
        answer: `This portfolio presents ${projectsData.length} real projects across honest stages: personal builds (Learning Management System, Hotel Booking System), client work (Online Shop Websites, Store Management Applications), in-development software (Granbell Hotel System, GalleryX Media Manager, Small Business Mobile Utilities, Film Streaming & Media Portal), NIBM coursework (SmartMove Transport Solutions), and hardware/automation concepts (Automated Coconut Milk Extraction System, Smart Gate Access System).`,
        actions: [
            { label: 'Browse All 11 Projects', type: 'projects', filter: 'all' },
            { label: 'Drive to 3D Projects', type: 'respawn', target: 'projects' }
        ]
    },
    {
        id: 'what-technologies-used',
        number: 4,
        question: 'What technologies does he use?',
        answer: `Across 5 skill categories, his verified stack includes: ${skillCategorySummary}.`,
        actions: [
            { label: 'Open Skills Explorer', type: 'menu', target: 'skills' }
        ]
    },
    {
        id: 'what-services-offered',
        number: 5,
        question: 'What services does he offer?',
        answer: `Established services cover ${establishedServiceTitles}. Ongoing exploratory prototyping focuses on ${exploratoryServiceTitles}.`,
        actions: [
            { label: 'View Services', type: 'menu', target: 'services' },
            { label: 'Direct Contact', type: 'menu', target: 'contact' }
        ]
    },
    {
        id: 'what-freelance-experience',
        number: 6,
        question: 'What is his freelance experience?',
        answer: `${profileData.experience.role} focused on practical client work including custom Online Shop Websites and counter-ready Store Management Applications tailored for inventory tracking, sales records, and responsive online catalogs.`,
        actions: [
            { label: 'View Client Work', type: 'projects', filter: 'Client Work' },
            { label: 'View Journey', type: 'menu', target: 'journey' }
        ]
    },
    {
        id: 'which-projects-databases',
        number: 7,
        question: 'Which projects involve databases?',
        answer: `Database-backed and schema-driven projects (${databaseProjects.length}) include: ${databaseProjects.join(', ')}, spanning MySQL, PostgreSQL, Oracle PL/SQL, SQL modeling, and MongoDB.`,
        actions: [
            { label: 'Filter SQL / DB Projects', type: 'projects', filter: 'all', query: 'SQL' },
            { label: 'Open Backend & DB Skills', type: 'menu', target: 'skills', category: 'backend-databases' }
        ]
    },
    {
        id: 'work-with-mobile-electronics',
        number: 8,
        question: 'Does he work with mobile and electronics?',
        answer: 'Yes. On the mobile side, he builds cross-platform utilities using Flutter / Dart (Small Business Mobile Utilities) and explores mobile game development. On the hardware/electronics side, he designs embedded C control logic, IoT microcontroller relays, and automation concepts (Smart Gate Access System and Automated Coconut Milk Extraction System).',
        actions: [
            { label: 'Mobile Projects', type: 'projects', filter: 'Mobile' },
            { label: 'Hardware Projects', type: 'projects', filter: 'Hardware' }
        ]
    },
    {
        id: 'how-to-contact',
        number: 9,
        question: 'How can someone contact him?',
        answer: `Reach Sanjaya directly via email (${profileData.contact.email}), telephone (${profileData.contact.phone}), GitHub (sanjaya616), or LinkedIn (in/sanjaya-lakshan).`,
        actions: [
            { label: 'Open Contact Section', type: 'menu', target: 'contact' },
            { label: 'Open Contact Card', type: 'modal', target: 'contact' }
        ]
    },
    {
        id: 'how-to-explore-portfolio',
        number: 10,
        question: 'How can visitors explore this portfolio?',
        answer: 'Visitors can switch effortlessly between the Classic Portfolio Navigation bar (About, Projects, Skills, Journey, Services, Contact, Quick Guide) and the interactive 3D world — driving or clicking stations like the Workspace Station, Projects gallery, Lab track, Milestones timeline, and Social plaza. Optional Portfolio Discovery progress tracks sections and featured builds explored.',
        actions: [
            { label: 'View Discovery Progress', type: 'menu', target: 'achievements' },
            { label: 'Start at 3D Workspace', type: 'respawn', target: 'landing' }
        ]
    }
]
