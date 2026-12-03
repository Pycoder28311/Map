# Parked until docs/plans/50

The routes of sharing, messages and replies, comments, people, follows, invitations, Explore and images, and the old generic backend
they were built on (`ownedRepo`, `ownedTable`, `access`, `sort`, Map's `crud.ts`, the old `schema.ts` with integer ids). They work
on the old database (`map-db`), not on database v2, so since docs/plans/49 they are **not mounted, not built and not tested**
(`tsconfig.json` and the test configs leave this folder out).

Plan 50 rewrites each as a BackendFormat resource or route on database v2, using these files and their tests as the description of
what each one did, then deletes this folder. Nothing here is deployed: `main` still runs the old code until the switch-over (54).
