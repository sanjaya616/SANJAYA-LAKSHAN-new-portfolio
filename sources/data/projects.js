export default [
    {
        id: 'learning-management-system',
        title: 'Learning Management System',
        titleSmall: [ 'Learning', 'Mgmt.' ],
        category: 'Web Application',
        galleryCategories: [ 'Web' ],
        featured: true,
        status: 'Personal project',
        statusType: 'personal',
        role: 'Full-Stack Developer & UI Designer',
        url: null,
        attributes: {
            role: 'Solo Developer',
            at: 'Personal Project',
            with: [ 'PHP / JS', 'SQL Database' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'MySQL' ],
        overview: 'A structured web-based learning portal designed to organize courses, modules, reading resources, and student-instructor workflows in one accessible system.',
        implementedFeatures: [
            'Course and study-module organization structure',
            'Responsive web layout for desktop and mobile learners',
            'Database-backed user and content records'
        ],
        plannedFeatures: [
            'Automated quiz grading and progress analytics',
            'Interactive assignment submission timelines'
        ],
        implementationDetails: 'Built with a clean relational schema separating users, courses, and learning materials alongside vanilla JavaScript UI interactions.',
        distinctions: [],
        images: [
            'lms-overview.png',
            'lms-architecture.png'
        ]
    },
    {
        id: 'hotel-booking-system',
        title: 'Hotel Booking System',
        titleSmall: [ 'Hotel', 'Booking' ],
        category: 'Web Application',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'Personal project',
        statusType: 'personal',
        role: 'Full-Stack Developer',
        url: null,
        attributes: {
            role: 'Solo Developer',
            at: 'Personal Project',
            with: [ 'PHP / SQL', 'Web UI' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'MySQL' ],
        overview: 'A hospitality reservation web application built to streamline room browsing, availability checks, and guest booking requests.',
        implementedFeatures: [
            'Room category showcase with pricing and capacity views',
            'Structured reservation inquiry and booking record storage',
            'Responsive form validation for check-in/out workflows'
        ],
        plannedFeatures: [
            'Online payment gateway integration',
            'Automated confirmation email notifications'
        ],
        implementationDetails: 'Backed by normalized SQL tables for room types, guest records, and booking dates to prevent overlapping reservation logic.',
        distinctions: [],
        images: [
            'hotel-booking-overview.png',
            'hotel-booking-workflow.png'
        ]
    },
    {
        id: 'online-shop-websites',
        title: 'Online Shop Websites',
        titleSmall: [ 'Online', 'Shops' ],
        category: 'E-Commerce Web',
        galleryCategories: [ 'Web', 'Client Work' ],
        featured: false,
        status: 'Client work',
        statusType: 'client',
        role: 'Freelance Web Developer & Designer',
        url: null,
        attributes: {
            role: 'Web Developer',
            at: 'Client Work',
            with: [ 'Web Stack', 'WordPress / JS' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'WordPress', 'MySQL' ],
        overview: 'Custom e-commerce storefronts tailored for small retailers to present product catalogs cleanly and capture customer orders online.',
        implementedFeatures: [
            'Mobile-friendly product browsing and category filtering',
            'Shopping cart and streamlined order inquiry flow',
            'Tailored visual branding and product photography layout'
        ],
        plannedFeatures: [
            'Automated courier tracking integration',
            'Expanded analytics and repeat-customer loyalty tools'
        ],
        implementationDetails: 'Delivered adaptable storefronts focused on fast loading on mobile networks, intuitive navigation, and straightforward catalog updates for store owners.',
        distinctions: [],
        images: [
            'online-shop-overview.png',
            'online-shop-catalog.png'
        ]
    },
    {
        id: 'store-management-applications',
        title: 'Store Management Applications',
        titleSmall: [ 'Store', 'Mgmt.' ],
        category: 'Business Software',
        galleryCategories: [ 'Client Work' ],
        featured: false,
        status: 'Client work',
        statusType: 'client',
        role: 'Software Developer',
        url: null,
        attributes: {
            role: 'Software Dev',
            at: 'Client Work',
            with: [ 'C# / SQL', 'Inventory' ]
        },
        technologies: [ 'C#', 'SQL', 'MySQL', 'PostgreSQL', 'UI Design' ],
        overview: 'Practical inventory and sales-record management software built for retail shops to track stock levels, billing, and supplier entries accurately.',
        implementedFeatures: [
            'Item catalog with stock quantity updates and low-stock visibility',
            'Invoice / bill calculation and daily sales ledger tracking',
            'Structured relational database storage for reliable lookups'
        ],
        plannedFeatures: [
            'Multi-branch stock synchronization',
            'Barcode scanner hardware profile presets'
        ],
        implementationDetails: 'Designed around everyday counter workflows so staff can search items quickly, record transactions, and review inventory summaries with minimal training.',
        distinctions: [],
        images: [
            'store-mgmt-overview.png',
            'store-mgmt-database.png'
        ]
    },
    {
        id: 'granbell-hotel-system',
        title: 'Granbell Hotel System',
        titleSmall: [ 'Granbell', 'Hotel' ],
        category: 'Hospitality System',
        galleryCategories: [ 'Web' ],
        featured: true,
        status: 'In development',
        statusType: 'in-development',
        role: 'System Architect & Developer',
        url: null,
        attributes: {
            role: 'Developer',
            at: 'In Development',
            with: [ 'React / SQL', 'Architecture' ]
        },
        technologies: [ 'React', 'JavaScript', 'PostgreSQL', 'SQL', 'UI Design' ],
        overview: 'An integrated hotel operations platform currently in active development to coordinate reservations, room status, guest check-ins, and management reporting.',
        implementedFeatures: [
            'Core domain model for rooms, suites, reservations, and guests',
            'Dashboard interface prototypes for front-desk operations',
            'Relational schema design for multi-role staff access'
        ],
        plannedFeatures: [
            'Live housekeeping status synchronization',
            'Automated billing folio generation and reporting exports'
        ],
        implementationDetails: 'Focused on clean separation between front-desk reservation views, room availability state transitions, and consistent SQL transaction integrity.',
        distinctions: [],
        images: [
            'granbell-overview.png',
            'granbell-dashboard.png'
        ]
    },
    {
        id: 'galleryx-media-manager',
        title: 'GalleryX Media Manager',
        titleSmall: [ 'GalleryX', 'Manager' ],
        category: 'Media & Utility',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        role: 'Creator & Developer',
        url: null,
        attributes: {
            role: 'Creator',
            at: 'In Development',
            with: [ 'JS / UI', 'Media Tools' ]
        },
        technologies: [ 'JavaScript', 'React', 'HTML5', 'CSS3', 'MongoDB' ],
        overview: 'A streamlined media organization and preview manager focused on helping creators sort, tag, and browse photo and video assets efficiently.',
        implementedFeatures: [
            'Responsive visual gallery grid with album grouping views',
            'Clean dark-mode workspace tailored for media inspection',
            'Tag and collection data structure prototype'
        ],
        plannedFeatures: [
            'Batch metadata editing and EXIF filtering',
            'Fast keyboard-driven curation and export presets'
        ],
        implementationDetails: 'Inspired by real creative editing workflows, emphasizing low-clutter visual framing and responsive grid performance.',
        distinctions: [],
        images: [
            'galleryx-overview.png',
            'galleryx-workspace.png'
        ]
    },
    {
        id: 'small-business-mobile-utilities',
        title: 'Small Business Mobile Utilities',
        titleSmall: [ 'Business', 'Utilities' ],
        category: 'Mobile App',
        galleryCategories: [ 'Mobile' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        role: 'Mobile App Developer',
        url: null,
        attributes: {
            role: 'Mobile Dev',
            at: 'In Development',
            with: [ 'Flutter / Dart', 'Mobile UI' ]
        },
        technologies: [ 'Flutter / Dart', 'Mobile App Development', 'SQL', 'UI Design' ],
        overview: 'A focused suite of mobile utilities designed to help independent shopkeepers track daily expenses, quick quotes, and customer follow-ups from a phone.',
        implementedFeatures: [
            'Mobile-first entry screens for quick ledger and note capture',
            'Clean card-based summary views sized for one-handed use',
            'Structured local storage schema design'
        ],
        plannedFeatures: [
            'Shareable PDF receipt and invoice summaries',
            'Optional cloud backup synchronization'
        ],
        implementationDetails: 'Built with Flutter/Dart component architecture to ensure consistent layout responsiveness across Android screen sizes.',
        distinctions: [],
        images: [
            'mobile-utilities-overview.png',
            'mobile-utilities-screens.png'
        ]
    },
    {
        id: 'film-streaming-media-portal',
        title: 'Film Streaming & Media Portal',
        titleSmall: [ 'Media', 'Portal' ],
        category: 'Web Platform',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        role: 'Full-Stack Developer',
        url: null,
        attributes: {
            role: 'Developer',
            at: 'In Development',
            with: [ 'React / JS', 'MongoDB / SQL' ]
        },
        technologies: [ 'React', 'JavaScript', 'CSS3', 'MongoDB', 'UI Design' ],
        overview: 'A modern catalog and playback portal under development for organizing films, trailers, genre collections, and curated media detail pages.',
        implementedFeatures: [
            'Featured hero showcase and genre-based browsing rows',
            'Detailed title cards with synopsis and cast metadata layout',
            'Dark-cinema responsive interface design'
        ],
        plannedFeatures: [
            'Personal watchlists and playback resume markers',
            'Adaptive bitrate media player integration'
        ],
        implementationDetails: 'Structured around modular catalog APIs and componentized media carousels for smooth browsing across desktop and mobile viewports.',
        distinctions: [],
        images: [
            'film-portal-overview.png',
            'film-portal-catalog.png'
        ]
    },
    {
        id: 'smartmove-transport-solutions',
        title: 'SmartMove Transport Solutions',
        titleSmall: [ 'SmartMove', 'Transport' ],
        category: 'Academic Software',
        galleryCategories: [ 'Coursework', 'Web' ],
        featured: true,
        status: 'Coursework',
        statusType: 'coursework',
        role: 'Software Engineering Student',
        url: null,
        attributes: {
            role: 'Team / Dev',
            at: 'Coursework',
            with: [ 'NIBM SWE', 'SQL / Web' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'SQL', 'PostgreSQL', 'Project Management' ],
        overview: 'An academic Software Engineering coursework project at NIBM exploring structured transport scheduling, route coordination, and passenger booking workflows.',
        implementedFeatures: [
            'System requirements specification and database ER modeling',
            'Route, schedule, and booking management interface prototype',
            'Role-oriented workflow planning for passengers and operators'
        ],
        plannedFeatures: [
            'Real-time vehicle location telemetry simulation',
            'Automated delay notification triggers'
        ],
        implementationDetails: 'Developed following Software Engineering documentation, UML/ERD modeling, and modular implementation standards practiced at NIBM.',
        distinctions: [],
        images: [
            'smartmove-overview.png',
            'smartmove-architecture.png'
        ]
    },
    {
        id: 'automated-coconut-milk-extraction-system',
        title: 'Automated Coconut Milk Extraction System',
        titleSmall: [ 'Coconut', 'Extractor' ],
        category: 'Automation Concept',
        galleryCategories: [ 'Hardware' ],
        featured: false,
        status: 'Prototype / Design',
        statusType: 'prototype',
        role: 'System & Automation Designer',
        url: null,
        attributes: {
            role: 'Designer',
            at: 'Prototype / Design',
            with: [ 'Automation', 'Control Logic' ]
        },
        technologies: [ 'Hardware & Automation', 'C', 'Sensor Logic', 'Project Management' ],
        overview: 'An automation engineering concept and prototype design aimed at streamlining coconut grating, pressing, and milk extraction hygiene and repeatability.',
        implementedFeatures: [
            'End-to-end mechanical stage and process flow blueprint',
            'Timed motor/actuator control sequence specification',
            'Safety interlock and cleaning-access considerations'
        ],
        plannedFeatures: [
            'Physical sensor calibration and load-cell feedback loop',
            'Microcontroller status indicator panel fabrication'
        ],
        implementationDetails: 'Combines Sri Lankan practical food-processing needs with embedded control stages and safety-first state machine logic.',
        distinctions: [],
        images: [
            'coconut-system-overview.png',
            'coconut-system-flow.png'
        ]
    },
    {
        id: 'smart-gate-access-system',
        title: 'Smart Gate Access System',
        titleSmall: [ 'Smart Gate', 'Access' ],
        category: 'IoT & Electronics',
        galleryCategories: [ 'Hardware' ],
        featured: true,
        status: 'Electronics prototype',
        statusType: 'prototype',
        role: 'Embedded & Electronics Prototyper',
        url: null,
        attributes: {
            role: 'Prototyper',
            at: 'Electronics',
            with: [ 'IoT / C', 'Hardware Logic' ]
        },
        technologies: [ 'C', 'IoT / Microcontroller', 'Sensors', 'Hardware & Automation' ],
        overview: 'An electronics and IoT prototype exploring automated gate actuation, access verification, and obstacle-aware safety control.',
        implementedFeatures: [
            'Access-trigger control logic and state machine design',
            'Microcontroller relay and sensor wiring architecture',
            'Basic local verification and open/close timing control'
        ],
        plannedFeatures: [
            'Mobile companion alert and remote log dashboard',
            'Weather-sealed enclosure and backup power switchover'
        ],
        implementationDetails: 'Focuses on deterministic state transitions (Idle, Opening, Safety Check, Closing) written in C for reliable embedded execution.',
        distinctions: [],
        images: [
            'smart-gate-overview.png',
            'smart-gate-circuit.png'
        ]
    }
]