import { strToU8, zipSync } from 'fflate'
import { db } from '../../db/db'
import { SYNCED_TABLES, type BaseRow } from '../../db/types'
import { toLocalDate } from '../../domain/dates'

/** Every row of every table, including soft-deleted ones (their deleted_at says so). */
async function allTables(): Promise<Record<string, BaseRow[]>> {
  const out: Record<string, BaseRow[]> = {}
  for (const t of SYNCED_TABLES) out[t] = await db.table<BaseRow, string>(t).toArray()
  return out
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Record<string, unknown>[]): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n'
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function buildJson() {
  return { exported_at: new Date().toISOString(), format: 'tracker-export-v1', tables: await allTables() }
}

/** One CSV per table, keyed by file name. */
export async function buildCsvFiles(): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  for (const [name, rows] of Object.entries(await allTables())) files[`${name}.csv`] = toCsv(rows as never)
  return files
}

export async function exportJson() {
  download(`protocol-${toLocalDate()}.json`, new Blob([JSON.stringify(await buildJson(), null, 1)], { type: 'application/json' }))
}

export async function exportCsvZip() {
  const files = Object.fromEntries(Object.entries(await buildCsvFiles()).map(([k, v]) => [k, strToU8(v)]))
  const zip = zipSync(files)
  download(`protocol-${toLocalDate()}-csv.zip`, new Blob([zip as BlobPart], { type: 'application/zip' }))
}
