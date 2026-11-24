// The demo feature's resources (docs/crud-frontend-plan.md §8): private projects, notes and tags,
// and admin-only announcements (mounted by routes/admin.ts through resources/admin.ts).
import {
  createDemoAnnouncementSchema,
  createDemoNoteSchema,
  createDemoProjectSchema,
  createDemoTagSchema,
  DEMO_TAGS_MAX,
  updateDemoAnnouncementSchema,
  updateDemoNoteSchema,
  updateDemoProjectSchema,
  updateDemoTagSchema,
} from '@backendformat/shared'
import { demoAnnouncement, demoNote, demoNoteTag, demoProject, demoTag } from '../db/schema'
import { belongsTo, defineResource, hasMany, manyToMany, type AnyResource } from '../lib/crud'

export const demoProjects = defineResource({
  name: 'demo-projects',
  table: demoProject,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'], // the project page opens one (get)
  create: createDemoProjectSchema,
  update: updateDemoProjectSchema,
  columns: { id: demoProject.id, name: demoProject.name, createdAt: demoProject.createdAt },
  relations: { notes: hasMany((): AnyResource => demoNotes, { column: demoNote.projectId, limit: 5 }) },
  includable: ['notes'],
})

export const demoNotes = defineResource({
  name: 'demo-notes',
  table: demoNote,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: createDemoNoteSchema,
  update: updateDemoNoteSchema,
  columns: {
    id: demoNote.id,
    title: demoNote.title,
    body: demoNote.body,
    done: demoNote.done,
    url: demoNote.url,
    projectId: demoNote.projectId,
    createdAt: demoNote.createdAt,
    updatedAt: demoNote.updatedAt,
  },
  relations: {
    project: belongsTo((): AnyResource => demoProjects, { column: demoNote.projectId, linkable: 'owner' }),
    tags: manyToMany((): AnyResource => demoTags, {
      through: demoNoteTag,
      from: demoNoteTag.noteId,
      to: demoNoteTag.tagId,
      input: 'tagIds',
      max: DEMO_TAGS_MAX,
      linkable: 'owner',
    }),
  },
  includable: ['project', 'tags'],
})

export const demoTags = defineResource({
  name: 'demo-tags',
  table: demoTag,
  access: 'owner',
  operations: ['list', 'create', 'update', 'remove'], // no page opens one tag: no get
  create: createDemoTagSchema,
  update: updateDemoTagSchema,
  columns: { id: demoTag.id, name: demoTag.name },
  pageSize: { default: 50, max: 100 },
})

export const demoAnnouncements = defineResource({
  name: 'demo-announcements',
  table: demoAnnouncement,
  access: 'admin',
  operations: ['list', 'create', 'update', 'remove'], // the edit form starts from the row in the table
  create: createDemoAnnouncementSchema,
  update: updateDemoAnnouncementSchema,
  columns: {
    id: demoAnnouncement.id,
    title: demoAnnouncement.title,
    body: demoAnnouncement.body,
    createdAt: demoAnnouncement.createdAt,
    updatedAt: demoAnnouncement.updatedAt,
  },
})
