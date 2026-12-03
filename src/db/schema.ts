import {
  pgTable,
  serial,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  varchar,
} from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  firebaseUid: varchar('firebase_uid', { length: 128 }).notNull().unique(),
  email: varchar('email', { length: 255 }).notNull(),
  displayName: varchar('display_name', { length: 255 }),
  photoUrl: text('photo_url'),
  role: varchar('role', { length: 32 }).notNull().default('viewer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const siteProfile = pgTable('site_profile', {
  id: serial('id').primaryKey(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  shortName: varchar('short_name', { length: 80 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  educationLabel: varchar('education_label', { length: 255 }).notNull(),
  educationInstitution: varchar('education_institution', { length: 255 }).notNull(),
  educationPeriod: varchar('education_period', { length: 120 }).notNull(),
  location: varchar('location', { length: 255 }).notNull(),
  experienceRole: varchar('experience_role', { length: 255 }).notNull(),
  experienceNote: varchar('experience_note', { length: 255 }).notNull(),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  interests: jsonb('interests').$type<string[]>().notNull().default([]),
  hobbies: jsonb('hobbies').$type<string[]>().notNull().default([]),
  introduction: jsonb('introduction').$type<string[]>().notNull().default([]),
  gameAboutText: text('game_about_text'),
  photoWall: jsonb('photo_wall')
    .$type<Array<{ url: string; caption?: string; alt?: string }>>()
    .notNull()
    .default([]),
  email: varchar('email', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 80 }).notNull(),
  githubUrl: text('github_url').notNull(),
  linkedinUrl: text('linkedin_url').notNull(),
  profileImageUrl: text('profile_image_url'),
  profileImageAlt: varchar('profile_image_alt', { length: 255 }),
  resumeUrl: text('resume_url'),
  fullCvUrl: text('full_cv_url'),
  availabilityStatus: varchar('availability_status', { length: 120 })
    .notNull()
    .default('Available for freelance & collaborations'),
  availabilityNote: text('availability_note'),
  aboutDetails: jsonb('about_details').$type<Record<string, unknown>>().notNull().default({}),
  experienceEntries: jsonb('experience_entries')
    .$type<Array<Record<string, unknown>>>()
    .notNull()
    .default([]),
  highlights: jsonb('highlights').$type<Array<Record<string, unknown>>>().notNull().default([]),
  achievements: jsonb('achievements').$type<Array<Record<string, unknown>>>().notNull().default([]),
  certifications: jsonb('certifications')
    .$type<Array<Record<string, unknown>>>()
    .notNull()
    .default([]),
  seoTitle: varchar('seo_title', { length: 255 }),
  seoDescription: text('seo_description'),
  socialShareImageUrl: text('social_share_image_url'),
  sectionVisibility: jsonb('section_visibility')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({
      about: true,
      projects: true,
      skills: true,
      journey: true,
      experience: true,
      highlights: true,
      achievements: false,
      certifications: false,
      services: true,
      contact: true,
      world3d: true,
    }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 180 }).notNull().unique(),
  projectNumber: varchar('project_number', { length: 16 }),
  title: varchar('title', { length: 255 }).notNull(),
  titleSmall: jsonb('title_small').$type<string[]>().notNull().default([]),
  category: varchar('category', { length: 120 }).notNull(),
  galleryCategories: jsonb('gallery_categories').$type<string[]>().notNull().default([]),
  status: varchar('status', { length: 80 }).notNull(),
  statusType: varchar('status_type', { length: 64 }).notNull(),
  featured: boolean('featured').notNull().default(false),
  published: boolean('published').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  projectDate: varchar('project_date', { length: 80 }),
  year: varchar('year', { length: 120 }),
  role: varchar('role', { length: 255 }).notNull(),
  teamType: varchar('team_type', { length: 120 }),
  shortSummary: text('short_summary').notNull(),
  overview: text('overview').notNull(),
  problemSolved: text('problem_solved'),
  whyCreated: text('why_created'),
  objectives: jsonb('objectives').$type<string[]>().notNull().default([]),
  implementedFeatures: jsonb('implemented_features').$type<string[]>().notNull().default([]),
  plannedFeatures: jsonb('planned_features').$type<string[]>().notNull().default([]),
  futureImprovements: jsonb('future_improvements').$type<string[]>().notNull().default([]),
  technologies: jsonb('technologies').$type<string[]>().notNull().default([]),
  groupedStack: jsonb('grouped_stack').$type<Record<string, string[]>>().notNull().default({}),
  contribution: text('contribution'),
  architecture: text('architecture'),
  challengePairs: jsonb('challenge_pairs')
    .$type<Array<{ title: string; detail: string }>>()
    .notNull()
    .default([]),
  processSteps: jsonb('process_steps').$type<string[]>().notNull().default([]),
  implementationDetails: text('implementation_details').notNull(),
  challenges: text('challenges'),
  solutions: text('solutions'),
  results: text('results'),
  lessonsLearned: text('lessons_learned'),
  liveUrl: text('live_url'),
  repoUrl: text('repo_url'),
  docsUrl: text('docs_url'),
  videoUrl: text('video_url'),
  caseStudyPdfUrl: text('case_study_pdf_url'),
  coverImageUrl: text('cover_image_url'),
  billboardImageUrl: text('billboard_image_url'),
  coverImageAlt: varchar('cover_image_alt', { length: 255 }),
  attributesRole: varchar('attributes_role', { length: 120 }),
  attributesAt: varchar('attributes_at', { length: 120 }),
  attributesWith: jsonb('attributes_with').$type<string[]>().notNull().default([]),
  versions: jsonb('versions').$type<Array<Record<string, unknown>>>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const mediaAssets = pgTable('media_assets', {
  id: serial('id').primaryKey(),
  filename: varchar('filename', { length: 255 }).notNull().unique(),
  originalName: varchar('original_name', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  url: text('url').notNull(),
  variants: jsonb('variants').$type<Record<string, string>>().notNull().default({}),
  altText: varchar('alt_text', { length: 255 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const mediaBlobs = pgTable('media_blobs', {
  id: serial('id').primaryKey(),
  filename: varchar('filename', { length: 255 }).notNull().unique(),
  mimeType: varchar('mime_type', { length: 120 }).notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const projectMedia = pgTable('project_media', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  imageUrl: text('image_url').notNull(),
  altText: varchar('alt_text', { length: 255 }),
  caption: text('caption'),
  isCover: boolean('is_cover').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const skills = pgTable('skills', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  category: varchar('category', { length: 120 }).notNull(),
  summary: text('summary').notNull(),
  items: jsonb('items').$type<string[]>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
})

export const journeyMilestones = pgTable('journey_milestones', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  title: varchar('title', { length: 255 }).notNull(),
  subtitle: varchar('subtitle', { length: 255 }).notNull(),
  period: varchar('period', { length: 120 }).notNull(),
  areaTag: varchar('area_tag', { length: 80 }).notNull(),
  description: text('description').notNull(),
  imageUrl: text('image_url'),
  externalLink: text('external_link'),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
})

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  title: varchar('title', { length: 255 }).notNull(),
  tier: varchar('tier', { length: 64 }).notNull(),
  tierLabel: varchar('tier_label', { length: 120 }).notNull(),
  description: text('description').notNull(),
  technologies: jsonb('technologies').$type<string[]>().notNull().default([]),
  exampleSlugs: jsonb('example_slugs').$type<string[]>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
})

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  senderName: varchar('sender_name', { length: 160 }).notNull(),
  senderEmail: varchar('sender_email', { length: 255 }).notNull(),
  subject: varchar('subject', { length: 255 }).notNull(),
  message: text('message').notNull(),
  status: varchar('status', { length: 32 }).notNull().default('unread'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: varchar('actor_email', { length: 255 }).notNull(),
  action: varchar('action', { length: 120 }).notNull(),
  entityType: varchar('entity_type', { length: 80 }).notNull(),
  entityId: varchar('entity_id', { length: 120 }),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const projectsRelations = relations(projects, ({ many }) => ({
  media: many(projectMedia),
}))

export const projectMediaRelations = relations(projectMedia, ({ one }) => ({
  project: one(projects, {
    fields: [projectMedia.projectId],
    references: [projects.id],
  }),
}))
