export default [
    {
        id: 'learning-management-system',
        slug: 'learning-management-system',
        projectNumber: '01',
        sortOrder: 1,
        published: true,
        title: 'Learning Management System',
        titleSmall: [ 'Learning', 'Mgmt.' ],
        category: 'Web Application',
        galleryCategories: [ 'Web' ],
        featured: true,
        status: 'Personal project',
        statusType: 'personal',
        year: 'Completed Prototype',
        role: 'Full-Stack Developer & UI Designer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Solo Developer',
            at: 'Personal Project',
            with: [ 'PHP / JS', 'SQL Database' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'MySQL' ],
        shortDescription: 'Web-based learning portal organizing courses, study modules, reading materials, and student-instructor workflows.',
        overview: 'A structured web-based learning portal designed to organize courses, modules, reading resources, and student-instructor workflows in one accessible system.',
        problem: 'Academic course outlines, reading guides, and instructor announcements are often scattered across ad-hoc chats and folders instead of one organized study portal.',
        whyCreated: 'Built to practice structuring relational education workflows end-to-end while designing a calm, readable interface for students across both laptop and mobile screens.',
        objectives: [
            'Centralize course outlines, study modules, and downloadable materials in one clean web portal.',
            'Ensure clear typography and responsive layout across desktop and mobile study sessions.',
            'Design normalized MySQL tables separating users, enrolled courses, and module content.'
        ],
        contributions: 'Handled end-to-end UX layout, frontend HTML/CSS/JavaScript interactions, PHP server controllers, and relational MySQL schema design.',
        architecture: 'Traditional server-rendered PHP application layered over a normalized MySQL relational schema (users, courses, modules, resources) with progressive vanilla JavaScript UI interactions.',
        implementedFeatures: [
            'Course and study-module organization structure',
            'Responsive web layout for desktop and mobile learners',
            'Database-backed user and content records'
        ],
        plannedFeatures: [
            'Automated quiz grading and progress analytics',
            'Interactive assignment submission timelines'
        ],
        challenges: 'Keeping multi-level course hierarchies, enrollments, and study material updates organized without overwhelming learners.',
        solutions: 'Modeled dedicated course and module tables linked by foreign keys and surfaced course content through focused module cards.',
        implementationDetails: 'Built with a clean relational schema separating users, courses, and learning materials alongside vanilla JavaScript UI interactions.',
        results: 'Completed a functional full-stack web learning portal prototype demonstrating structured course navigation and relational content storage.',
        futureImprovements: [
            'Role-scoped quiz and assignment submission workflows',
            'Progress tracking summaries per enrolled module'
        ],
        lessonsLearned: 'Early schema normalization simplifies adding new resource types and role views without rewriting page templates.',
        distinctions: [],
        images: [
            'lms-overview.png',
            'lms-architecture.png'
        ],
        gallery: [
            { url: '/projects/images/lms-overview.png', alt: 'Learning Management System interface overview', caption: 'Course catalog and structured study module dashboard', isCover: true },
            { url: '/projects/images/lms-architecture.png', alt: 'Learning Management System data architecture diagram', caption: 'Relational course, module, and learner schema structure', isCover: false }
        ]
    },
    {
        id: 'hotel-booking-system',
        slug: 'hotel-booking-system',
        projectNumber: '02',
        sortOrder: 2,
        published: true,
        title: 'Hotel Booking System',
        titleSmall: [ 'Hotel', 'Booking' ],
        category: 'Web Application',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'Personal project',
        statusType: 'personal',
        year: 'Completed Prototype',
        role: 'Full-Stack Developer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Solo Developer',
            at: 'Personal Project',
            with: [ 'PHP / SQL', 'Web UI' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'MySQL' ],
        shortDescription: 'Hospitality reservation web app for browsing room categories, checking date availability, and recording guest stays.',
        overview: 'A hospitality reservation web application built to streamline room browsing, availability checks, and guest booking requests.',
        problem: 'Manual phone and spreadsheet reservation tracking makes validating guest dates, room capacities, and availability error-prone for small hospitality teams.',
        whyCreated: 'Created to explore transactional date-range validation and guest booking UX for Sri Lankan hospitality businesses.',
        objectives: [
            'Present room categories, capacities, and nightly rates clearly to prospective guests.',
            'Validate check-in and check-out date ranges before recording reservations.',
            'Store normalized guest, room type, and reservation records in MySQL.'
        ],
        contributions: 'Solo full-stack build covering responsive booking UI, client/server date validation, and SQL reservation storage.',
        architecture: 'PHP web backend connected to normalized MySQL tables for room types, guest profiles, and date-indexed reservation records.',
        implementedFeatures: [
            'Room category showcase with pricing and capacity views',
            'Structured reservation inquiry and booking record storage',
            'Responsive form validation for check-in/out workflows'
        ],
        plannedFeatures: [
            'Online payment gateway integration',
            'Automated confirmation email notifications'
        ],
        challenges: 'Validating overlapping check-in and check-out windows reliably across concurrent booking requests.',
        solutions: 'Implemented normalized SQL room-reservation join queries paired with explicit form validation feedback prior to booking confirmation.',
        implementationDetails: 'Backed by normalized SQL tables for room types, guest records, and booking dates to prevent overlapping reservation logic.',
        results: 'Delivered an end-to-end reservation prototype supporting room selection, date overlap verification, and guest record persistence.',
        futureImprovements: [
            'Payment gateway webhook verification',
            'Automated guest confirmation and cancellation receipts'
        ],
        lessonsLearned: 'Treating stay intervals consistently at both client validation and SQL query layers prevents double-booking edge cases.',
        distinctions: [],
        images: [
            'hotel-booking-overview.png',
            'hotel-booking-workflow.png'
        ],
        gallery: [
            { url: '/projects/images/hotel-booking-overview.png', alt: 'Hotel Booking System room showcase view', caption: 'Room categories, capacity breakdown, and guest inquiry view', isCover: true },
            { url: '/projects/images/hotel-booking-workflow.png', alt: 'Hotel Booking System reservation flow diagram', caption: 'Check-in date validation and SQL availability workflow', isCover: false }
        ]
    },
    {
        id: 'online-shop-websites',
        slug: 'online-shop-websites',
        projectNumber: '03',
        sortOrder: 3,
        published: true,
        title: 'Online Shop Websites',
        titleSmall: [ 'Online', 'Shops' ],
        category: 'E-Commerce Web',
        galleryCategories: [ 'Web', 'Client Work' ],
        featured: false,
        status: 'Client work',
        statusType: 'client',
        year: 'Client Delivery',
        role: 'Freelance Web Developer & Designer',
        teamType: 'Solo Freelance Delivery',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Web Developer',
            at: 'Client Work',
            with: [ 'Web Stack', 'WordPress / JS' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'PHP', 'WordPress', 'MySQL' ],
        shortDescription: 'Custom mobile-friendly e-commerce storefronts tailored for small retailers to present catalogs and capture orders.',
        overview: 'Custom e-commerce storefronts tailored for small retailers to present product catalogs cleanly and capture customer orders online.',
        problem: 'Small independent retailers need accessible, fast-loading digital storefronts where customers can browse items on mobile and store owners can easily update stock.',
        whyCreated: 'Built across freelance client engagements to help local retail shops transition their product catalogs online without heavy maintenance overhead.',
        objectives: [
            'Deliver responsive category browsing and readable product cards on mobile connections.',
            'Streamline shopping cart and order submission flows for everyday shoppers.',
            'Enable straightforward product and pricing updates via WordPress / MySQL tooling.'
        ],
        contributions: 'Handled visual layout, WordPress and custom PHP/JS storefront customization, responsive styling, and catalog setup.',
        architecture: 'Tailored WordPress / PHP storefront architecture with lightweight custom CSS/JavaScript interactions and structured MySQL product catalogs.',
        implementedFeatures: [
            'Mobile-friendly product browsing and category filtering',
            'Shopping cart and streamlined order inquiry flow',
            'Tailored visual branding and product photography layout'
        ],
        plannedFeatures: [
            'Automated courier tracking integration',
            'Expanded analytics and repeat-customer loyalty tools'
        ],
        challenges: 'Balancing high-clarity product photography and custom store branding with fast load times on mobile networks.',
        solutions: 'Built lightweight responsive storefront templates, structured category filters, and optimized media sizing across retail catalogs.',
        implementationDetails: 'Delivered adaptable storefronts focused on fast loading on mobile networks, intuitive navigation, and straightforward catalog updates for store owners.',
        results: 'Delivered production client storefronts equipped with responsive product browsing, customer order capture, and owner-manageable catalogs.',
        futureImprovements: [
            'Local courier tracking webhook notifications',
            'Customer order history and loyalty discount codes'
        ],
        lessonsLearned: 'Designing store admin workflows tailored to how shop owners actually update prices is just as important as the customer-facing layout.',
        distinctions: [],
        images: [
            'online-shop-overview.png',
            'online-shop-catalog.png'
        ],
        gallery: [
            { url: '/projects/images/online-shop-overview.png', alt: 'Online Shop Websites storefront layout', caption: 'Responsive retail storefront and product showcase', isCover: true },
            { url: '/projects/images/online-shop-catalog.png', alt: 'Online Shop Websites product catalog view', caption: 'Category filtering and streamlined cart inquiry workflow', isCover: false }
        ]
    },
    {
        id: 'store-management-applications',
        slug: 'store-management-applications',
        projectNumber: '04',
        sortOrder: 4,
        published: true,
        title: 'Store Management Applications',
        titleSmall: [ 'Store', 'Mgmt.' ],
        category: 'Business Software',
        galleryCategories: [ 'Client Work' ],
        featured: false,
        status: 'Client work',
        statusType: 'client',
        year: 'Client Delivery',
        role: 'Software Developer',
        teamType: 'Solo Freelance Delivery',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Software Dev',
            at: 'Client Work',
            with: [ 'C# / SQL', 'Inventory' ]
        },
        technologies: [ 'C#', 'SQL', 'MySQL', 'PostgreSQL', 'UI Design' ],
        shortDescription: 'Inventory, billing, and sales-ledger desktop applications built for retail counters with relational SQL storage.',
        overview: 'Practical inventory and sales-record management software built for retail shops to track stock levels, billing, and supplier entries accurately.',
        problem: 'Paper ledgers and disconnected spreadsheets slow down counter billing and make accurate stock monitoring or supplier reconciliation difficult.',
        whyCreated: 'Built for retail business clients who needed dependable local software tailored to everyday counter workflows rather than bloated generic ERP suites.',
        objectives: [
            'Accelerate item lookup, invoice calculation, and daily transaction recording at the counter.',
            'Track live inventory quantities and highlight low-stock items early.',
            'Preserve relational SQL accuracy across sales bills, stock deductions, and supplier entries.'
        ],
        contributions: 'Designed the C# application interface, implemented relational SQL schemas (MySQL/PostgreSQL), and refined counter workflows with store feedback.',
        architecture: 'Desktop C# business application backed by transactional relational SQL tables governing items, supplier entries, invoices, and stock movements.',
        implementedFeatures: [
            'Item catalog with stock quantity updates and low-stock visibility',
            'Invoice / bill calculation and daily sales ledger tracking',
            'Structured relational database storage for reliable lookups'
        ],
        plannedFeatures: [
            'Multi-branch stock synchronization',
            'Barcode scanner hardware profile presets'
        ],
        challenges: 'Keeping checkout screens fast during busy counter hours while guaranteeing atomic stock updates when bills are saved.',
        solutions: 'Built keyboard-first item lookup paired with transactional SQL updates that adjust stock and sales ledgers together.',
        implementationDetails: 'Designed around everyday counter workflows so staff can search items quickly, record transactions, and review inventory summaries with minimal training.',
        results: 'Delivered working retail inventory and billing software improving stock accuracy, invoice speed, and daily sales reporting for client stores.',
        futureImprovements: [
            'Plug-and-play barcode scanner configuration profiles',
            'Multi-store branch synchronization across locations'
        ],
        lessonsLearned: 'Observing real counter staff revealed how valuable keyboard navigation and concise confirmation dialogs are in retail software.',
        distinctions: [],
        images: [
            'store-mgmt-overview.png',
            'store-mgmt-database.png'
        ],
        gallery: [
            { url: '/projects/images/store-mgmt-overview.png', alt: 'Store Management Applications billing interface', caption: 'Counter billing, item search, and low-stock dashboard', isCover: true },
            { url: '/projects/images/store-mgmt-database.png', alt: 'Store Management Applications SQL schema view', caption: 'Transactional inventory, supplier, and invoice schema', isCover: false }
        ]
    },
    {
        id: 'granbell-hotel-system',
        slug: 'granbell-hotel-system',
        projectNumber: '05',
        sortOrder: 5,
        published: true,
        title: 'Granbell Hotel System',
        titleSmall: [ 'Granbell', 'Hotel' ],
        category: 'Hospitality System',
        galleryCategories: [ 'Web' ],
        featured: true,
        status: 'In development',
        statusType: 'in-development',
        year: 'In Active Development',
        role: 'System Architect & Developer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Developer',
            at: 'In Development',
            with: [ 'React / SQL', 'Architecture' ]
        },
        technologies: [ 'React', 'JavaScript', 'PostgreSQL', 'SQL', 'UI Design' ],
        shortDescription: 'Integrated hotel operations platform in development for front-desk check-ins, room states, and SQL reporting.',
        overview: 'An integrated hotel operations platform currently in active development to coordinate reservations, room status, guest check-ins, and management reporting.',
        problem: 'Coordinating multi-room reservations, front-desk check-ins, housekeeping readiness, and staff roles manually creates bottlenecks across hotel departments.',
        whyCreated: 'Initiated as a full-scale hospitality software architecture combining modern React operational dashboards with strict PostgreSQL transaction integrity.',
        objectives: [
            'Model rooms, suites, reservations, guests, and multi-role staff access in PostgreSQL.',
            'Design clear front-desk views showing real-time room status and upcoming check-ins.',
            'Prevent conflicting reservation state changes through explicit SQL workflow guards.'
        ],
        contributions: 'Leading full system architecture, PostgreSQL data modeling, UI prototyping in React, and operational workflow design.',
        architecture: 'Component-driven React front-desk UI coupled with a relational PostgreSQL operational model managing room state transitions and guest folios.',
        implementedFeatures: [
            'Core domain model for rooms, suites, reservations, and guests',
            'Dashboard interface prototypes for front-desk operations',
            'Relational schema design for multi-role staff access'
        ],
        plannedFeatures: [
            'Live housekeeping status synchronization',
            'Automated billing folio generation and reporting exports'
        ],
        challenges: 'Keeping front-desk check-ins, room holds, and housekeeping statuses consistent across multi-step transitions.',
        solutions: 'Defined explicit room-state and reservation-lifecycle tables in PostgreSQL paired with clear visual status indicators in React.',
        implementationDetails: 'Focused on clean separation between front-desk reservation views, room availability state transitions, and consistent SQL transaction integrity.',
        results: 'Active development milestone with normalized PostgreSQL domain model and interactive front-desk interface prototypes completed.',
        futureImprovements: [
            'Real-time housekeeping mobile status board',
            'Exportable financial folio summaries and occupancy reports'
        ],
        lessonsLearned: 'Modeling hotel room transitions as an explicit finite state machine keeps UI controls and SQL constraints completely aligned.',
        distinctions: [],
        images: [
            'granbell-overview.png',
            'granbell-dashboard.png'
        ],
        gallery: [
            { url: '/projects/images/granbell-overview.png', alt: 'Granbell Hotel System architecture overview', caption: 'Core hospitality domain model and reservation overview', isCover: true },
            { url: '/projects/images/granbell-dashboard.png', alt: 'Granbell Hotel System front-desk dashboard prototype', caption: 'Front-desk room readiness and check-in workspace', isCover: false }
        ]
    },
    {
        id: 'galleryx-media-manager',
        slug: 'galleryx-media-manager',
        projectNumber: '06',
        sortOrder: 6,
        published: true,
        title: 'GalleryX Media Manager',
        titleSmall: [ 'GalleryX', 'Manager' ],
        category: 'Media & Utility',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        year: 'In Active Development',
        role: 'Creator & Developer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Creator',
            at: 'In Development',
            with: [ 'JS / UI', 'Media Tools' ]
        },
        technologies: [ 'JavaScript', 'React', 'HTML5', 'CSS3', 'MongoDB' ],
        shortDescription: 'Dark-framed visual asset organizer in development for sorting, tagging, and previewing photo and video libraries.',
        overview: 'A streamlined media organization and preview manager focused on helping creators sort, tag, and browse photo and video assets efficiently.',
        problem: 'Creators managing hundreds of photo shoots and video clips lose time navigating nested folders without fast visual previewing or custom tags.',
        whyCreated: 'Born directly from personal photo and video editing workflows to build a distraction-free curation workspace.',
        objectives: [
            'Provide a neutral dark-mode gallery frame that keeps visual focus on photography and video.',
            'Organize assets with flexible album collections and tag metadata.',
            'Support responsive grid browsing and fast keyboard navigation.'
        ],
        contributions: 'Conceived product design, built React/JavaScript grid prototypes, and structured document-based MongoDB collection models.',
        architecture: 'React dark-surface UI backed by flexible MongoDB document schemas for albums, media tags, and asset preview metadata.',
        implementedFeatures: [
            'Responsive visual gallery grid with album grouping views',
            'Clean dark-mode workspace tailored for media inspection',
            'Tag and collection data structure prototype'
        ],
        plannedFeatures: [
            'Batch metadata editing and EXIF filtering',
            'Fast keyboard-driven curation and export presets'
        ],
        challenges: 'Keeping dense visual grids smooth while providing instant tag filters and inspection framing.',
        solutions: 'Built lightweight album grid cards paired with decoupled tag/collection schemas for flexible querying.',
        implementationDetails: 'Inspired by real creative editing workflows, emphasizing low-clutter visual framing and responsive grid performance.',
        results: 'Active development milestone with dark workspace grid, album structure, and document metadata schema implemented.',
        futureImprovements: [
            'EXIF camera metadata extraction and lens filters',
            'Batch rename and export preset workflows'
        ],
        lessonsLearned: 'Neutral contrast backgrounds and consistent thumbnail aspect framing make photo curation noticeably easier on the eyes.',
        distinctions: [],
        images: [
            'galleryx-overview.png',
            'galleryx-workspace.png'
        ],
        gallery: [
            { url: '/projects/images/galleryx-overview.png', alt: 'GalleryX Media Manager asset workspace', caption: 'Visual curation overview and dark inspection framing', isCover: true },
            { url: '/projects/images/galleryx-workspace.png', alt: 'GalleryX Media Manager album tagging layout', caption: 'Album grouping and tag-driven media browsing grid', isCover: false }
        ]
    },
    {
        id: 'small-business-mobile-utilities',
        slug: 'small-business-mobile-utilities',
        projectNumber: '07',
        sortOrder: 7,
        published: true,
        title: 'Small Business Mobile Utilities',
        titleSmall: [ 'Business', 'Utilities' ],
        category: 'Mobile App',
        galleryCategories: [ 'Mobile' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        year: 'In Active Development',
        role: 'Mobile App Developer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Mobile Dev',
            at: 'In Development',
            with: [ 'Flutter / Dart', 'Mobile UI' ]
        },
        technologies: [ 'Flutter / Dart', 'Mobile App Development', 'SQL', 'UI Design' ],
        shortDescription: 'Flutter mobile utility suite for shopkeepers to track daily expenses, quick quotes, and customer follow-ups.',
        overview: 'A focused suite of mobile utilities designed to help independent shopkeepers track daily expenses, quick quotes, and customer follow-ups from a phone.',
        problem: 'Micro-business owners frequently operate away from a desktop computer and need quick mobile ledger tools without heavyweight ERP complexity.',
        whyCreated: 'Designed to bring fast, one-handed financial note-taking and quote generation to Android devices using Flutter.',
        objectives: [
            'Design thumb-friendly mobile entry flows for recording daily expenses and customer quotes.',
            'Summarize daily totals clearly on compact mobile screens.',
            'Provide reliable offline-first local SQL storage with future cloud sync readiness.'
        ],
        contributions: 'Leading mobile UX layout, Flutter/Dart widget development, and local SQL persistence modeling.',
        architecture: 'Modular Flutter/Dart application layered over structured local SQL storage for zero-connectivity expense and quote tracking.',
        implementedFeatures: [
            'Mobile-first entry screens for quick ledger and note capture',
            'Clean card-based summary views sized for one-handed use',
            'Structured local storage schema design'
        ],
        plannedFeatures: [
            'Shareable PDF receipt and invoice summaries',
            'Optional cloud backup synchronization'
        ],
        challenges: 'Keeping multi-field expense and quote forms concise enough for quick counter use on small screens.',
        solutions: 'Broke entry flows into focused quick-action cards with clear summary totals and comfortable mobile tap spacing.',
        implementationDetails: 'Built with Flutter/Dart component architecture to ensure consistent layout responsiveness across Android screen sizes.',
        results: 'Active development milestone with core Flutter entry screens, summary cards, and local SQL schema prototyped.',
        futureImprovements: [
            'One-tap PDF quote export for WhatsApp/email sharing',
            'Encrypted cloud backup synchronization'
        ],
        lessonsLearned: 'Offline-first local persistence is essential for mobile utility apps used in busy retail environments.',
        distinctions: [],
        images: [
            'mobile-utilities-overview.png',
            'mobile-utilities-screens.png'
        ],
        gallery: [
            { url: '/projects/images/mobile-utilities-overview.png', alt: 'Small Business Mobile Utilities app overview', caption: 'Flutter utility overview for expenses, quotes, and reminders', isCover: true },
            { url: '/projects/images/mobile-utilities-screens.png', alt: 'Small Business Mobile Utilities mobile screens', caption: 'Thumb-friendly entry flows and daily summary cards', isCover: false }
        ]
    },
    {
        id: 'film-streaming-media-portal',
        slug: 'film-streaming-media-portal',
        projectNumber: '08',
        sortOrder: 8,
        published: true,
        title: 'Film Streaming & Media Portal',
        titleSmall: [ 'Media', 'Portal' ],
        category: 'Web Platform',
        galleryCategories: [ 'Web' ],
        featured: false,
        status: 'In development',
        statusType: 'in-development',
        year: 'In Active Development',
        role: 'Full-Stack Developer',
        teamType: 'Solo Project',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Developer',
            at: 'In Development',
            with: [ 'React / JS', 'MongoDB / SQL' ]
        },
        technologies: [ 'React', 'JavaScript', 'CSS3', 'MongoDB', 'UI Design' ],
        shortDescription: 'Cinema-inspired web platform in development for browsing curated films, trailers, genre rows, and title pages.',
        overview: 'A modern catalog and playback portal under development for organizing films, trailers, genre collections, and curated media detail pages.',
        problem: 'Media libraries require responsive browsing rows, readable synopsis cards, and clean playback views without cluttered promotional noise.',
        whyCreated: 'Developed to refine React media carousels, cinema-inspired UI restraint, and structured catalog metadata queries.',
        objectives: [
            'Build an editorial hero showcase paired with genre-organized browsing rows.',
            'Render rich title detail pages with cast, synopsis, and trailer framing.',
            'Combine responsive React views with MongoDB catalog document models.'
        ],
        contributions: 'Developing the React frontend components, responsive layout system, and MongoDB catalog schema.',
        architecture: 'Modular React frontend displaying categorized catalog rows backed by MongoDB document structures for films, genres, and metadata.',
        implementedFeatures: [
            'Featured hero showcase and genre-based browsing rows',
            'Detailed title cards with synopsis and cast metadata layout',
            'Dark-cinema responsive interface design'
        ],
        plannedFeatures: [
            'Personal watchlists and playback resume markers',
            'Adaptive bitrate media player integration'
        ],
        challenges: 'Preserving legible typography and smooth horizontal row navigation across desktop and narrow mobile screens.',
        solutions: 'Constructed reusable React catalog rows and clean title detail panels with restrained contrast.',
        implementationDetails: 'Structured around modular catalog APIs and componentized media carousels for smooth browsing across desktop and mobile viewports.',
        results: 'Active development milestone with hero showcase, genre row navigation, and title metadata screens built.',
        futureImprovements: [
            'User watchlist persistence and resume timestamps',
            'HLS adaptive playback integration'
        ],
        lessonsLearned: 'Strict card aspect ratios and restrained typographic hierarchy keep large media catalogs calm and scannable.',
        distinctions: [],
        images: [
            'film-portal-overview.png',
            'film-portal-catalog.png'
        ],
        gallery: [
            { url: '/projects/images/film-portal-overview.png', alt: 'Film Streaming & Media Portal hero interface', caption: 'Cinema spotlight header and curated feature showcase', isCover: true },
            { url: '/projects/images/film-portal-catalog.png', alt: 'Film Streaming & Media Portal genre rows', caption: 'Genre browsing rows and title synopsis layout', isCover: false }
        ]
    },
    {
        id: 'smartmove-transport-solutions',
        slug: 'smartmove-transport-solutions',
        projectNumber: '09',
        sortOrder: 9,
        published: true,
        title: 'SmartMove Transport Solutions',
        titleSmall: [ 'SmartMove', 'Transport' ],
        category: 'Academic Software',
        galleryCategories: [ 'Coursework', 'Web' ],
        featured: true,
        status: 'Coursework',
        statusType: 'coursework',
        year: 'NIBM SWE (2024–Present)',
        role: 'Software Engineering Student',
        teamType: 'Academic Coursework Project (NIBM)',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Team / Dev',
            at: 'Coursework',
            with: [ 'NIBM SWE', 'SQL / Web' ]
        },
        technologies: [ 'HTML5', 'CSS3', 'JavaScript', 'SQL', 'PostgreSQL', 'Project Management' ],
        shortDescription: 'NIBM Software Engineering coursework system for structured route coordination, schedules, and passenger bookings.',
        overview: 'An academic Software Engineering coursework project at NIBM exploring structured transport scheduling, route coordination, and passenger booking workflows.',
        problem: 'Regional commuter transport schedules and seat reservations frequently lack coordinated route tracking and clear passenger-operator workflows.',
        whyCreated: 'Built as part of Software Engineering coursework at NIBM, Sri Lanka (2024–Present) to apply formal software analysis, database design, and structured implementation.',
        objectives: [
            'Produce formal Software Engineering requirements documentation, UML diagrams, and ERD schemas.',
            'Separate passenger reservation convenience cleanly from operator route/schedule administration.',
            'Implement a PostgreSQL-backed route, schedule, and booking web prototype.'
        ],
        contributions: 'Contributed to formal requirements specification, PostgreSQL ER modeling, booking flow logic, and web UI prototyping.',
        architecture: 'Structured web frontend coupled with a PostgreSQL relational model separating routes, trip schedules, vehicles, and passenger bookings.',
        implementedFeatures: [
            'System requirements specification and database ER modeling',
            'Route, schedule, and booking management interface prototype',
            'Role-oriented workflow planning for passengers and operators'
        ],
        plannedFeatures: [
            'Real-time vehicle location telemetry simulation',
            'Automated delay notification triggers'
        ],
        challenges: 'Aligning frictionless passenger seat booking with strict operator route schedules and capacity constraints.',
        solutions: 'Decoupled static route templates from dated trip instances in SQL so bookings lock against real scheduled capacity.',
        implementationDetails: 'Developed following Software Engineering documentation, UML/ERD modeling, and modular implementation standards practiced at NIBM.',
        results: 'Completed documented academic Software Engineering architecture and working route/booking prototype for NIBM coursework.',
        futureImprovements: [
            'Simulated live route telemetry dashboard',
            'Automated passenger delay and gate-change alerts'
        ],
        lessonsLearned: 'Formal upfront ER modeling and use-case walkthroughs prevented major rework when implementing multi-role booking workflows.',
        distinctions: [],
        images: [
            'smartmove-overview.png',
            'smartmove-architecture.png'
        ],
        gallery: [
            { url: '/projects/images/smartmove-overview.png', alt: 'SmartMove Transport Solutions interface preview', caption: 'Passenger route booking and operator scheduling overview', isCover: true },
            { url: '/projects/images/smartmove-architecture.png', alt: 'SmartMove Transport Solutions ER and UML architecture', caption: 'NIBM coursework ERD, UML flows, and system architecture', isCover: false }
        ]
    },
    {
        id: 'automated-coconut-milk-extraction-system',
        slug: 'automated-coconut-milk-extraction-system',
        projectNumber: '10',
        sortOrder: 10,
        published: true,
        title: 'Automated Coconut Milk Extraction System',
        titleSmall: [ 'Coconut', 'Extractor' ],
        category: 'Automation Concept',
        galleryCategories: [ 'Hardware' ],
        featured: false,
        status: 'Prototype / Design',
        statusType: 'prototype',
        year: 'Design & Prototype Concept',
        role: 'System & Automation Designer',
        teamType: 'Solo Concept & Control Design',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Designer',
            at: 'Prototype / Design',
            with: [ 'Automation', 'Control Logic' ]
        },
        technologies: [ 'Hardware & Automation', 'C', 'Sensor Logic', 'Project Management' ],
        shortDescription: 'Practical food-processing automation concept standardizing coconut grating, pressing, timing, and hygiene interlocks.',
        overview: 'An automation engineering concept and prototype design aimed at streamlining coconut grating, pressing, and milk extraction hygiene and repeatability.',
        problem: 'Traditional manual coconut grating and pressing is labor-intensive and inconsistent in hygiene, pressure timing, and yield.',
        whyCreated: 'Designed to solve a practical everyday Sri Lankan food-processing challenge by pairing mechanical stage sequencing with embedded C control logic.',
        objectives: [
            'Map the end-to-end process from feeding and grating through pressing and clean milk collection.',
            'Specify deterministic timed motor/actuator control sequences in embedded C.',
            'Build safety interlocks and accessible washdown design directly into the concept.'
        ],
        contributions: 'Created the mechanical stage blueprint, deterministic C control timing sequence, and operator safety-interlock specification.',
        architecture: 'Sequential multi-stage automation pipeline governed by a C microcontroller state machine monitoring safety interlocks and timed actuator cycles.',
        implementedFeatures: [
            'End-to-end mechanical stage and process flow blueprint',
            'Timed motor/actuator control sequence specification',
            'Safety interlock and cleaning-access considerations'
        ],
        plannedFeatures: [
            'Physical sensor calibration and load-cell feedback loop',
            'Microcontroller status indicator panel fabrication'
        ],
        challenges: 'Coordinating multi-stage mechanical movement safely alongside emergency-stop and washdown safety interlocks.',
        solutions: 'Structured stage-by-stage state machine transitions in C that verify interlock switches before energizing any motor stage.',
        implementationDetails: 'Combines Sri Lankan practical food-processing needs with embedded control stages and safety-first state machine logic.',
        results: 'Completed mechanical workflow blueprint, safety interlock specification, and embedded C control sequence ready for hardware calibration.',
        futureImprovements: [
            'Load-cell yield feedback and moisture sensing calibration',
            'Physical indicator panel and stainless washdown enclosure build'
        ],
        lessonsLearned: 'Engineering for food processing requires thinking about cleaning access and operator safety from the very first sketch.',
        distinctions: [],
        images: [
            'coconut-system-overview.png',
            'coconut-system-flow.png'
        ],
        gallery: [
            { url: '/projects/images/coconut-system-overview.png', alt: 'Automated Coconut Milk Extraction System overview', caption: 'Mechanical extraction pipeline and hygiene-focused concept', isCover: true },
            { url: '/projects/images/coconut-system-flow.png', alt: 'Automated Coconut Milk Extraction System control flow', caption: 'Embedded actuator timing sequence and safety interlocks', isCover: false }
        ]
    },
    {
        id: 'smart-gate-access-system',
        slug: 'smart-gate-access-system',
        projectNumber: '11',
        sortOrder: 11,
        published: true,
        title: 'Smart Gate Access System',
        titleSmall: [ 'Smart Gate', 'Access' ],
        category: 'IoT & Electronics',
        galleryCategories: [ 'Hardware' ],
        featured: true,
        status: 'Electronics prototype',
        statusType: 'prototype',
        year: 'Electronics Prototype',
        role: 'Embedded & Electronics Prototyper',
        teamType: 'Solo Hardware Prototype',
        url: null,
        liveUrl: null,
        repoUrl: null,
        documentationUrl: null,
        attributes: {
            role: 'Prototyper',
            at: 'Electronics',
            with: [ 'IoT / C', 'Hardware Logic' ]
        },
        technologies: [ 'C', 'IoT / Microcontroller', 'Sensors', 'Hardware & Automation' ],
        shortDescription: 'Microcontroller & C prototype for automated gate actuation, local access verification, and obstacle safety logic.',
        overview: 'An electronics and IoT prototype exploring automated gate actuation, access verification, and obstacle-aware safety control.',
        problem: 'Manual gate operation lacks automated access verification, real-time obstacle safety interruption, and controlled open/close timing.',
        whyCreated: 'Built to explore deterministic embedded C programming, relay isolation, and safety sensor interfacing in real-world hardware.',
        objectives: [
            'Implement deterministic gate states (Idle, Opening, Safety Check, Closing) in embedded C.',
            'Design clean microcontroller wiring for relays, limit switches, and obstacle sensors.',
            'Guarantee immediate actuation halt/reverse if an obstruction triggers mid-cycle.'
        ],
        contributions: 'Wrote the embedded C state machine, designed relay/sensor wiring architecture, and tested prototype access sequences.',
        architecture: 'Non-blocking embedded C control loop running on microcontroller hardware with sensor polling, relay driver isolation, and limit-switch verification.',
        implementedFeatures: [
            'Access-trigger control logic and state machine design',
            'Microcontroller relay and sensor wiring architecture',
            'Basic local verification and open/close timing control'
        ],
        plannedFeatures: [
            'Mobile companion alert and remote log dashboard',
            'Weather-sealed enclosure and backup power switchover'
        ],
        challenges: 'Ensuring obstacle sensors interrupt a closing gate immediately without leaving actuator relays in an ambiguous state.',
        solutions: 'Implemented non-blocking state-machine polling in C that immediately halts and transitions to safe recovery upon sensor trigger.',
        implementationDetails: 'Focuses on deterministic state transitions (Idle, Opening, Safety Check, Closing) written in C for reliable embedded execution.',
        results: 'Produced working embedded control state machine and microcontroller wiring architecture for safe automated gate operation.',
        futureImprovements: [
            'Mobile notification log and remote access trigger companion app',
            'Weatherproof outdoor enclosure with battery backup switchover'
        ],
        lessonsLearned: 'Non-blocking embedded state machines are critical whenever physical relays and human-safety sensors share a microcontroller.',
        distinctions: [],
        images: [
            'smart-gate-overview.png',
            'smart-gate-circuit.png'
        ],
        gallery: [
            { url: '/projects/images/smart-gate-overview.png', alt: 'Smart Gate Access System prototype overview', caption: 'Automated gate access verification and actuation prototype', isCover: true },
            { url: '/projects/images/smart-gate-circuit.png', alt: 'Smart Gate Access System circuit and state diagram', caption: 'Microcontroller relay wiring and non-blocking safety state machine', isCover: false }
        ]
    }
]