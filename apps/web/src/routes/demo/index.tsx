// /demo — the example feature that uses every reusable CRUD function and component
// (docs/crud-frontend.md). Loaded only when a signed-in user opens it (main.tsx: lazy + RequireAuth).
// Every request is checked again by the server: these pages only display what it allows.
import { NavLink, Navigate, Route, Routes } from 'react-router'
import { ErrorPage } from '../../components/ErrorPage'
import { Link } from 'react-router'
import { NoteDetail, NoteEdit, NoteNew, NotesPage } from './notes'
import { ProjectDetail, ProjectsPage } from './projects'
import { TagsPage } from './tags'

export default function DemoRoutes() {
  return (
    <main>
      <p>
        <Link to="/">Home</Link>
      </p>
      <h1>Demo</h1>
      <nav aria-label="Demo">
        <NavLink to="/demo/notes">Notes</NavLink> · <NavLink to="/demo/projects">Projects</NavLink> · <NavLink to="/demo/tags">Tags</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to="notes" replace />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="notes/new" element={<NoteNew />} />
        <Route path="notes/:id" element={<NoteDetail />} />
        <Route path="notes/:id/edit" element={<NoteEdit />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="tags" element={<TagsPage />} />
        <Route path="*" element={<ErrorPage status={404} inline />} />
      </Routes>
    </main>
  )
}
