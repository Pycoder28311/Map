import { sql, type SQL } from 'drizzle-orm'

/** A search as a LIKE pattern: "contains", with % _ and \ typed matched as themselves (SQLite's LIKE ignores ASCII case) */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/** `column` contains `q` (likePattern), with its escape character */
export const contains = (column: SQL | unknown, q: string): SQL => sql`${column} LIKE ${likePattern(q)} ESCAPE '\\'`
