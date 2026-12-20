 'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

interface BackupManagerProps {
  isAdmin: boolean
  userEmail: string
  onAuditUpdated?: () => void
}

type BackupGroup = 'dashboard' | 'countries' | 'intelligence' | 'audit'

interface TableSpec {
  name: string
  label: string
  group: BackupGroup
  orderBy: string
  onConflict: string
  columns: readonly string[]
  exportOnly?: boolean
  ignoreDuplicates?: boolean
  stripIdOnUpsert?: boolean
}

interface BackupFilePayload {
  backup_version: string
  app: string
  exported_at: string
  exported_by: string
  excluded_tables: string[]
  table_counts: Record<string, number>
  tables: Record<string, Record<string, unknown>[]>
}

interface TableOperationResult {
  table: string
  label: string
  group: BackupGroup
  status: 'ok' | 'skipped' | 'error'
  count: number
  detail?: string
}

interface ParsedBackupPreview {
  sourceFormat: 'v2' | 'legacy'
  version: string
  exportedAt: string | null
  exportedBy: string | null
  fileName: string
  tables: Record<string, Record<string, unknown>[]>
  unknownKeys: string[]
}

const EXCLUDED_TABLES = ['app_secrets'] as const
const EXPORT_PAGE_SIZE = 1000
const EXPORT_MAX_PAGES = 50
const RESTORE_BATCH_SIZE = 100

/**
 * Ordine topologico dedotto dalle colonne di riferimento (padri prima dei figli).
 * app_secrets e' intenzionalmente esclusa per non esportare chiavi API nel browser.
 */
const BACKUP_TABLES: readonly TableSpec[] = [
  // --- TIER 0: Tabelle anagrafiche / indipendenti ---
  {
    name: 'vehicles',
    label: 'Veicoli & Flotta',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: ['id', 'callsign', 'model', 'plate', 'category', 'status', 'created_at'],
  },
  {
    name: 'operational_sites',
    label: 'Sedi Operative & Gatekeeping',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'callsign',
      'name',
      'address',
      'site_type',
      'notes',
      'maps_url',
      'gatekeeping_level',
      'gatekeeping_rules',
      'gatekeeping_contact_ids',
    ],
  },
  {
    name: 'executive_contacts',
    label: 'Rubrica Strategica & Watchlist',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'full_name',
      'organization',
      'role_title',
      'category',
      'access_tier',
      'nda_status',
      'phone',
      'email',
      'relationship_notes',
      'is_unwanted',
      'alert_level',
      'physical_description',
      'known_locations',
      'security_directive',
    ],
  },
  {
    name: 'country_profiles',
    label: 'Schede Paesi (Country Intelligence)',
    group: 'countries',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'country_name',
      'country_code',
      'region',
      'threat_level',
      'language_info',
      'currency_info',
      'self_defense_weapons_law',
      'sociopolitical_situation',
      'borders_mobility_law',
      'emergency_medical_diplomatic',
      'threat_crime_landscape',
      'opsec_comms_protocol',
      'local_contacts_notes',
      'ai_updated_at',
      'updated_by_name',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'intelligence_dossiers',
    label: 'Dossier Intelligence & Controspionaggio',
    group: 'intelligence',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'topic_title',
      'topic_code',
      'category',
      'threat_level',
      'executive_summary',
      'threat_actors_tactics',
      'red_flags_indicators',
      'opsec_countermeasures',
      'field_application',
      'case_studies_context',
      'sources_references',
      'ai_updated_at',
      'updated_by_name',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'executive_appointments',
    label: 'Agenda Appuntamenti & Meeting',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'updated_at',
      'title',
      'start_time',
      'end_time',
      'location_type',
      'location_details',
      'participants',
      'meeting_agenda',
      'prep_notes',
      'status',
      'created_by',
    ],
  },
  {
    name: 'action_items',
    label: 'Deleghe & Tasks',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: ['id', 'created_at', 'title', 'owner_name', 'due_date', 'priority', 'status', 'notes'],
  },
  {
    name: 'expense_logs',
    label: 'Nota Spese',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'expense_date',
      'description',
      'category',
      'amount',
      'mission_ref',
      'reimbursement_status',
    ],
  },
  {
    name: 'sop_checklists',
    label: 'Procedure Operative (SOP)',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: ['id', 'created_at', 'updated_at', 'title', 'category', 'items', 'notes', 'steps'],
  },
  {
    name: 'vendors',
    label: 'Fornitori & Partner',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'name',
      'category',
      'city_area',
      'contact_info',
      'reliability_notes',
    ],
  },
  {
    name: 'vip_preferences',
    label: 'Preferenze VIP / R.S.',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: ['id', 'created_at', 'category', 'title', 'details', 'address', 'maps_url'],
  },
  {
    name: 'admin_hazard_alerts',
    label: 'Allerte Meteo & Hazard',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: ['id', 'alert_key', 'severity', 'title', 'details', 'created_at', 'created_by'],
  },
  {
    name: 'admin_hazard_state',
    label: 'Stato Posizione Hazard Admin',
    group: 'dashboard',
    orderBy: 'user_id',
    onConflict: 'user_id',
    columns: ['user_id', 'latitude', 'longitude', 'location_label', 'updated_at'],
  },
  {
    name: 'principal_movements',
    label: 'Localizzazione & Movimenti R.S.',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'subject_code',
      'status_type',
      'location_label',
      'origin_label',
      'destination_label',
      'eta_label',
      'vehicle_asset',
      'notes',
      'latitude',
      'longitude',
      'notify_telegram',
      'recorded_by',
      'recorded_by_name',
      'created_at',
      'eta_alert_sent_at',
    ],
  },
  {
    name: 'operator_certifications',
    label: 'Scadenziario Certificazioni Operatori',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'operator_id',
      'operator_name',
      'doc_type',
      'doc_label',
      'doc_number',
      'expiry_date',
      'notes',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'operator_training_plans',
    label: 'Schede Allenamento Personali (visibili via RLS)',
    group: 'dashboard',
    orderBy: 'user_id',
    onConflict: 'user_id',
    stripIdOnUpsert: true,
    columns: [
      'id',
      'user_id',
      'title',
      'goal',
      'experience_level',
      'days_per_week',
      'session_minutes',
      'equipment',
      'recovery_status',
      'limitations',
      'plan_data',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'safety_checkins',
    label: "Dead Man's Switch / Check-In",
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'operator_id',
      'operator_name',
      'operator_email',
      'duty_note',
      'interval_minutes',
      'grace_minutes',
      'status',
      'started_at',
      'last_checkin_at',
      'next_deadline_at',
      'last_lat',
      'last_lng',
      'last_accuracy',
      'alert_sent',
      'alert_sent_at',
      'stopped_at',
      'stopped_by',
      'created_at',
    ],
  },
  {
    name: 'shift_handovers',
    label: 'Registro Cambio Turno',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'shift_date',
      'outgoing_operator_id',
      'outgoing_operator_name',
      'incoming_operator_id',
      'incoming_operator_name',
      'rs_current_status',
      'vehicle_and_keys_status',
      'equipment_comms_status',
      'open_issues_notes',
      'is_acknowledged',
      'acknowledged_by_id',
      'acknowledged_by_name',
      'acknowledged_at',
      'created_at',
    ],
  },

  // --- TIER 1: Tabelle dipendenti da Tier 0 ---
  {
    name: 'vehicle_reminders',
    label: 'Scadenze & Promemoria Veicoli',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'vehicle_id',
      'reminder_type',
      'title',
      'due_date',
      'due_km',
      'checklist_items',
      'is_completed',
      'completed_at',
      'completed_by_name',
      'notes',
      'created_by',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'advance_recon_sheets',
    label: 'Schede Avanscoperta & Varchi',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'site_id',
      'venue_name',
      'venue_address',
      'recon_date',
      'threat_rating',
      'dropoff_pickup_point',
      'exfiltration_route',
      'holding_room',
      'local_security_contact',
      'comms_signal_status',
      'chokepoints_notes',
      'photo_urls',
      'created_by',
      'created_by_name',
      'created_at',
      'updated_at',
    ],
  },
  {
    name: 'unwanted_contact_sightings',
    label: 'Segnalazioni & Avvistamenti Watchlist',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'contact_id',
      'location_area',
      'movement_details',
      'vehicle_info',
      'risk_assessment',
      'notify_telegram',
      'reported_by',
      'reported_by_name',
      'observed_at',
      'created_at',
    ],
  },
  {
    name: 'proximity_conflict_alerts',
    label: 'Allerte Anti-Incrocio Watchlist',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'source_type',
      'unwanted_contact_id',
      'unwanted_subject_name',
      'alert_level',
      'matched_area',
      'rs_context',
      'sighting_context',
      'security_directive',
      'is_acknowledged',
      'acknowledged_by',
      'acknowledged_at',
      'created_at',
    ],
  },
  {
    name: 'intelligence_dossier_notes',
    label: 'Appunti Operativi Intelligence (Solo Admin & Operatori)',
    group: 'intelligence',
    orderBy: 'dossier_id',
    onConflict: 'dossier_id',
    stripIdOnUpsert: true,
    columns: ['id', 'dossier_id', 'operational_notes', 'updated_by_name', 'created_at', 'updated_at'],
  },
  {
    name: 'missions',
    label: 'Missioni & Movimentazioni',
    group: 'dashboard',
    orderBy: 'id',
    onConflict: 'id',
    columns: [
      'id',
      'created_at',
      'client_vip',
      'start_time',
      'end_time',
      'pickup_point',
      'dropoff_point',
      'assigned_vehicle',
      'status',
      'notes',
      'created_by',
      'assigned_operator_id',
      'assigned_vehicle_id',
      'route_legs',
      'closed_at',
      'closed_by',
      'debriefing',
      'debriefing_completed_at',
      'client_sector',
      'trusted_medical_facilities',
    ],
  },

  // --- TIER 2: Tabelle dipendenti da missions ---
  {
    name: 'mission_executive_briefs',
    label: 'Brief Esecutivi Missione',
    group: 'dashboard',
    orderBy: 'mission_id',
    onConflict: 'mission_id',
    columns: [
      'mission_id',
      'counterpart_name',
      'counterpart_role',
      'meeting_objective',
      'talking_points',
      'travel_booking_ref',
      'hospitality_details',
      'confidential_notes',
      'updated_at',
      'updated_by',
    ],
  },
  {
    name: 'mission_risk_assessments',
    label: 'Risk Assessment Missione',
    group: 'dashboard',
    orderBy: 'mission_id',
    onConflict: 'mission_id',
    columns: [
      'mission_id',
      'threat_level',
      'choke_points',
      'safe_havens',
      'medical_facilities',
      'evacuation_route',
      'emergency_contacts',
      'updated_at',
      'updated_by',
    ],
  },

  // --- TIER 3: Audit & riferimento ---
  {
    name: 'audit_logs',
    label: 'Audit Log Attivita',
    group: 'audit',
    orderBy: 'id',
    onConflict: 'id',
    ignoreDuplicates: true,
    columns: ['id', 'user_email', 'action', 'status', 'ip_address', 'user_agent', 'created_at'],
  },
  {
    name: 'profiles',
    label: 'Profili Team (sola esportazione)',
    group: 'audit',
    orderBy: 'id',
    onConflict: 'id',
    exportOnly: true,
    columns: ['id', 'email', 'full_name', 'role', 'is_active', 'created_at', 'callsign'],
  },
]

const GROUP_LABELS: Record<BackupGroup, string> = {
  dashboard: 'Dashboard Operativa',
  countries: 'Schede Paesi',
  intelligence: 'Intelligence & Note',
  audit: 'Audit & Riferimento',
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeRow(
  row: Record<string, unknown>,
  spec: TableSpec
): Record<string, unknown> {
  const clean: Record<string, unknown> = {}
  for (const col of spec.columns) {
    if (spec.stripIdOnUpsert && col === 'id') continue
    if (Object.prototype.hasOwnProperty.call(row, col) && row[col] !== undefined) {
      clean[col] = row[col]
    }
  }
  return clean
}

function formatBackupTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}`
}

export default function BackupManager({
  isAdmin,
  userEmail,
  onAuditUpdated,
}: BackupManagerProps) {
  const supabase = useMemo(() => createClient(), [])
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(false)

  // Opzioni export
  const [exportDashboard, setExportDashboard] = useState(true)
  const [exportCountries, setExportCountries] = useState(true)
  const [exportIntelligence, setExportIntelligence] = useState(true)
  const [exportIntelNotes, setExportIntelNotes] = useState(true)
  const [exportAudit, setExportAudit] = useState(true)
  const [exporting, setExporting] = useState(false)

  // Opzioni import / ripristino
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null)
  const [restoreDashboard, setRestoreDashboard] = useState(true)
  const [restoreCountries, setRestoreCountries] = useState(true)
  const [restoreIntelligence, setRestoreIntelligence] = useState(true)
  const [restoreIntelNotes, setRestoreIntelNotes] = useState(true)
  const [restoreAudit, setRestoreAudit] = useState(false)
  const [restoreConfirm, setRestoreConfirm] = useState(false)
  const [restoring, setRestoring] = useState(false)

  const [progressText, setProgressText] = useState<string | null>(null)
  const [results, setResults] = useState<TableOperationResult[]>([])
  const [lastMode, setLastMode] = useState<'export' | 'restore' | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  )

  useEffect(() => {
    if (!restoreConfirm) return
    const timer = setTimeout(() => setRestoreConfirm(false), 8000)
    return () => clearTimeout(timer)
  }, [restoreConfirm])

  const shouldIncludeGroupForExport = (group: BackupGroup, name: string): boolean => {
    if (name === 'intelligence_dossier_notes') return exportIntelligence && exportIntelNotes
    if (group === 'dashboard') return exportDashboard
    if (group === 'countries') return exportCountries
    if (group === 'intelligence') return exportIntelligence
    return exportAudit
  }

  const shouldIncludeGroupForRestore = (group: BackupGroup, name: string): boolean => {
    if (name === 'intelligence_dossier_notes') return restoreIntelligence && restoreIntelNotes
    if (group === 'dashboard') return restoreDashboard
    if (group === 'countries') return restoreCountries
    if (group === 'intelligence') return restoreIntelligence
    return restoreAudit
  }

  const fetchAllRows = async (
    spec: TableSpec
  ): Promise<{ rows: Record<string, unknown>[]; error?: string; truncated?: boolean }> => {
    const collected: Record<string, unknown>[] = []

    for (let page = 0; page < EXPORT_MAX_PAGES; page++) {
      const from = page * EXPORT_PAGE_SIZE
      const to = from + EXPORT_PAGE_SIZE - 1

      const { data, error } = await supabase
        .from(spec.name)
        .select('*')
        .order(spec.orderBy, { ascending: true })
        .range(from, to)

      if (error) {
        return { rows: collected, error: error.message }
      }

      const batch = (data as Record<string, unknown>[] | null) || []
      collected.push(...batch)

      if (batch.length < EXPORT_PAGE_SIZE) {
        return { rows: collected }
      }
    }

    return { rows: collected, truncated: true }
  }

  const handleExportBackup = async () => {
    if (!isAdmin || exporting || restoring) return
    const selectedSpecs = BACKUP_TABLES.filter((spec) =>
      shouldIncludeGroupForExport(spec.group, spec.name)
    )

    if (selectedSpecs.length === 0) {
      setFeedback({ type: 'err', text: 'Seleziona almeno una sezione da esportare.' })
      return
    }

    setExporting(true)
    setFeedback(null)
    setResults([])
    setLastMode('export')

    const exportedTables: Record<string, Record<string, unknown>[]> = {}
    const tableCounts: Record<string, number> = {}
    const opResults: TableOperationResult[] = []
    let errorCount = 0
    let totalRows = 0

    try {
      for (let i = 0; i < selectedSpecs.length; i++) {
        const spec = selectedSpecs[i]
        setProgressText(`Esportazione ${i + 1}/${selectedSpecs.length}: ${spec.name}...`)

        const { rows, error, truncated } = await fetchAllRows(spec)
        if (error) {
          errorCount += 1
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'error',
            count: rows.length,
            detail: error,
          })
          continue
        }

        exportedTables[spec.name] = rows
        tableCounts[spec.name] = rows.length
        totalRows += rows.length
        opResults.push({
          table: spec.name,
          label: spec.label,
          group: spec.group,
          status: 'ok',
          count: rows.length,
          detail: truncated ? `Raggiunto limite ${EXPORT_PAGE_SIZE * EXPORT_MAX_PAGES} righe` : undefined,
        })
      }

      const now = new Date()
      const payload: BackupFilePayload = {
        backup_version: '2.0',
        app: 'PRAESIDIUM',
        exported_at: now.toISOString(),
        exported_by: userEmail,
        excluded_tables: [...EXCLUDED_TABLES],
        table_counts: tableCounts,
        tables: exportedTables,
      }

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const fileName = `praesidium-backup-${formatBackupTimestamp(now)}.json`
      anchor.href = url
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      URL.revokeObjectURL(url)

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `BACKUP_FULL_EXPORT: ${Object.keys(exportedTables).length} tabelle, ${totalRows} record${
            errorCount > 0 ? ` (${errorCount} errori)` : ''
          } [${fileName}]`,
          status: errorCount > 0 ? 'WARN' : 'SUCCESS',
        },
      ])

      setResults(opResults)
      setFeedback({
        type: errorCount > 0 ? 'warn' : 'ok',
        text:
          errorCount > 0
            ? `Backup parziale scaricato (${totalRows} record, ${errorCount} tabelle con errore). Controlla il riepilogo qui sotto.`
            : `Backup completo scaricato (${Object.keys(exportedTables).length} tabelle, ${totalRows} record totali). Conserva il file in archivio cifrato.`,
      })
      onAuditUpdated?.()
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore imprevisto durante la generazione del backup.'),
      })
    } finally {
      setProgressText(null)
      setExporting(false)
    }
  }

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setFeedback(null)
    setResults([])
    setLastMode(null)
    setRestoreConfirm(false)

    try {
      const rawText = await file.text()
      const parsed: unknown = JSON.parse(rawText)
      if (!isRecord(parsed)) {
        throw new Error('Struttura JSON non valida: atteso oggetto radice.')
      }

      const knownNames = new Set(BACKUP_TABLES.map((t) => t.name))
      let sourceFormat: 'v2' | 'legacy' = 'legacy'
      let rawTablesContainer: Record<string, unknown> = parsed

      if (isRecord(parsed.tables)) {
        sourceFormat = 'v2'
        rawTablesContainer = parsed.tables
      } else if (isRecord(parsed.data)) {
        sourceFormat = 'legacy'
        rawTablesContainer = parsed.data
      }

      const extractedTables: Record<string, Record<string, unknown>[]> = {}
      const unknownKeys: string[] = []
      const metaKeys = new Set([
        'backup_version',
        'version',
        'app',
        'exported_at',
        'exportedAt',
        'exported_by',
        'exportedBy',
        'excluded_tables',
        'table_counts',
      ])

      for (const [key, value] of Object.entries(rawTablesContainer)) {
        if (metaKeys.has(key)) continue
        if (knownNames.has(key) && Array.isArray(value)) {
          extractedTables[key] = value.filter((item): item is Record<string, unknown> =>
            isRecord(item)
          )
        } else if (!knownNames.has(key)) {
          unknownKeys.push(key)
        }
      }

      if (Object.keys(extractedTables).length === 0) {
        throw new Error(
          'Nessuna tabella PRAESIDIUM riconosciuta nel file JSON selezionato.'
        )
      }

      setPreview({
        sourceFormat,
        version:
          typeof parsed.backup_version === 'string'
            ? parsed.backup_version
            : typeof parsed.version === 'string'
            ? parsed.version
            : 'legacy',
        exportedAt:
          typeof parsed.exported_at === 'string'
            ? parsed.exported_at
            : typeof parsed.exportedAt === 'string'
            ? parsed.exportedAt
            : null,
        exportedBy:
          typeof parsed.exported_by === 'string'
            ? parsed.exported_by
            : typeof parsed.exportedBy === 'string'
            ? parsed.exportedBy
            : null,
        fileName: file.name,
        tables: extractedTables,
        unknownKeys,
      })

      setFeedback({
        type: 'ok',
        text: `File "${file.name}" analizzato (${Object.keys(extractedTables).length} tabelle riconosciute). Nessun dato sul database e' stato ancora modificato.`,
      })
    } catch (err: unknown) {
      setPreview(null)
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Impossibile leggere il file di backup JSON.'),
      })
    }
  }

  const handleRestoreBackup = async () => {
    if (!isAdmin || !preview || restoring || exporting) return

    if (!restoreConfirm) {
      setRestoreConfirm(true)
      return
    }

    setRestoreConfirm(false)
    setRestoring(true)
    setFeedback(null)
    setResults([])
    setLastMode('restore')

    const opResults: TableOperationResult[] = []
    let restoredTotal = 0
    let errorCount = 0

    try {
      for (const spec of BACKUP_TABLES) {
        const rawRows = preview.tables[spec.name]
        if (!rawRows) continue

        if (spec.exportOnly) {
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'skipped',
            count: rawRows.length,
            detail: 'Esclusa dal ripristino per sicurezza (legata a auth.users)',
          })
          continue
        }

        if (!shouldIncludeGroupForRestore(spec.group, spec.name)) {
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'skipped',
            count: rawRows.length,
            detail: 'Sezione deselezionata',
          })
          continue
        }

        if (rawRows.length === 0) {
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'skipped',
            count: 0,
            detail: 'Nessun record nel file',
          })
          continue
        }

        const sanitizedRows = rawRows
          .map((row) => sanitizeRow(row, spec))
          .filter((row) => Object.keys(row).length > 0)

        let tableError: string | null = null
        let tableProcessed = 0

        for (let offset = 0; offset < sanitizedRows.length; offset += RESTORE_BATCH_SIZE) {
          const batch = sanitizedRows.slice(offset, offset + RESTORE_BATCH_SIZE)
          setProgressText(
            `Ripristino ${spec.name}: ${Math.min(
              offset + batch.length,
              sanitizedRows.length
            )}/${sanitizedRows.length}...`
          )

          const { error } = await supabase.from(spec.name).upsert(batch, {
            onConflict: spec.onConflict,
            ignoreDuplicates: Boolean(spec.ignoreDuplicates),
          })

          if (error) {
            tableError = error.message
            break
          }
          tableProcessed += batch.length
        }

        if (tableError) {
          errorCount += 1
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'error',
            count: tableProcessed,
            detail: tableError,
          })
        } else {
          restoredTotal += tableProcessed
          opResults.push({
            table: spec.name,
            label: spec.label,
            group: spec.group,
            status: 'ok',
            count: tableProcessed,
          })
        }
      }

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `BACKUP_FULL_RESTORE: ${restoredTotal} record elaborati${
            errorCount > 0 ? ` (${errorCount} tabelle con errore)` : ''
          } [${preview.fileName}]`,
          status: errorCount > 0 ? 'WARN' : 'SUCCESS',
        },
      ])

      setResults(opResults)
      setFeedback({
        type: errorCount > 0 ? 'warn' : 'ok',
        text:
          errorCount > 0
            ? `Ripristino completato con avvisi (${restoredTotal} record elaborati, ${errorCount} tabelle con errore). Verifica i dettagli sotto.`
            : `Ripristino completato senza errori (${restoredTotal} record elaborati in modalita non distruttiva). Ricarica la pagina per aggiornare tutte le viste.`,
      })
      onAuditUpdated?.()
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore imprevisto durante il ripristino.'),
      })
    } finally {
      setProgressText(null)
      setRestoring(false)
    }
  }

  if (!isAdmin) return null

  const totalPreviewRows = preview
    ? Object.values(preview.tables).reduce((acc, rows) => acc + rows.length, 0)
    : 0

  const countByGroup = (group: BackupGroup) =>
    BACKUP_TABLES.filter((t) => t.group === group).length

  return (
    <div
      className={
        'bg-neutral-900 border border-neutral-800 border-t-2 border-t-emerald-500 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ' +
          (isPanelOpen ? 'border-b border-neutral-800 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Backup &amp; Ripristino Completo
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen((prev) => !prev)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
            <span className="px-2 py-0.5 rounded border border-emerald-700/80 bg-emerald-950/60 text-emerald-300 text-[11px] font-bold uppercase">
              Solo Admin
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Dashboard Operativa ({countByGroup('dashboard')}), Schede Paesi (
            {countByGroup('countries')}), Intelligence &amp; Note ({countByGroup('intelligence')}) e
            Audit/Riferimento ({countByGroup('audit')}) &mdash; <code className="text-neutral-300">app_secrets</code> esclusa
          </p>
        </div>
      </div>

      {isPanelOpen && (
        <div className="space-y-5 text-sm">
          {/* Avviso OPSEC */}
          <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-700/60 text-xs text-amber-200 leading-relaxed space-y-1">
            <div>
              <strong className="uppercase">Avviso OPSEC file backup:</strong> il file JSON generato
              contiene dati operativi in chiaro, incluse le{' '}
              <strong>note di Intelligence invisibili a Executive</strong> e i contatti locali dei
              Paesi. Salvalo su archivio cifrato offline e non condividerlo con profili non{' '}
              <code>admin</code>.
            </div>
            <div className="text-amber-300/90">
              Nota RLS: <code>operator_training_plans</code> include solo le schede visibili dal
              tuo account; <code>profiles</code> viene esportata come riferimento ma saltata nel
              ripristino. Su piano Free Supabase non sono attivi i backup giornalieri automatici:
              affianca a questo strumento export periodici con <code>supabase db dump</code>.
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start justify-between gap-3 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
                  : feedback.type === 'warn'
                  ? 'bg-amber-950/60 border-amber-600 text-amber-200'
                  : 'bg-red-950/60 border-red-700 text-red-200'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs uppercase underline opacity-80 hover:opacity-100 shrink-0"
              >
                Chiudi
              </button>
            </div>
          )}

          {progressText && (
            <div className="p-3 rounded-lg bg-sky-950/50 border border-sky-700 text-sky-200 text-xs font-mono">
              {progressText}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* BLOCCO 1: ESPORTAZIONE */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  1. Esporta Backup Completo (.json)
                </div>
                <p className="text-xs text-neutral-400 mt-1">
                  Seleziona i moduli da includere nel file JSON di salvataggio.
                </p>
              </div>

              <div className="space-y-2 text-xs sm:text-sm text-neutral-200">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportDashboard}
                    onChange={(e) => setExportDashboard(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Dashboard Operativa completa (23 tabelle)</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportCountries}
                    onChange={(e) => setExportCountries(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Schede Paesi (`country_profiles`)</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportIntelligence}
                    onChange={(e) => setExportIntelligence(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Dossier Intelligence (`intelligence_dossiers`)</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer pl-6 text-amber-200">
                  <input
                    type="checkbox"
                    disabled={!exportIntelligence}
                    checked={exportIntelligence && exportIntelNotes}
                    onChange={(e) => setExportIntelNotes(e.target.checked)}
                    className="accent-amber-400 w-4 h-4 disabled:opacity-40"
                  />
                  <span>Includi Appunti Operativi (`intelligence_dossier_notes`)</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exportAudit}
                    onChange={(e) => setExportAudit(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Audit Log &amp; Profili Team (riferimento)</span>
                </label>
              </div>

              <button
                type="button"
                disabled={exporting || restoring}
                onClick={handleExportBackup}
                className="w-full min-h-[42px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50"
              >
                {exporting ? 'Esportazione in corso...' : 'Scarica Backup Completo (.json)'}
              </button>
            </div>

            {/* BLOCCO 2: IMPORTAZIONE / RIPRISTINO */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  2. Ripristina da File Backup (.json)
                </div>
                <p className="text-xs text-neutral-400 mt-1">
                  Ripristino non distruttivo (<code>upsert</code> senza cancellazioni): legge prima
                  il file e mostra i conteggi.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelected}
                className="hidden"
              />

              <button
                type="button"
                disabled={restoring || exporting}
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[42px] bg-neutral-900 hover:bg-neutral-800 text-sky-300 border border-sky-700/80 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50"
              >
                {preview ? 'Cambia File Backup (.json)' : 'Seleziona File Backup (.json)'}
              </button>

              {preview && (
                <div className="space-y-3 pt-2 border-t border-neutral-800">
                  <div className="text-xs text-neutral-300 space-y-1">
                    <div className="font-semibold text-white break-all">{preview.fileName}</div>
                    <div>
                      Formato: <span className="font-mono text-sky-300">{preview.version}</span>{' '}
                      ({Object.keys(preview.tables).length} tabelle, {totalPreviewRows} record)
                    </div>
                    {preview.exportedAt && (
                      <div>
                        Creato il: {new Date(preview.exportedAt).toLocaleString('it-IT')}
                        {preview.exportedBy ? ` da ${preview.exportedBy}` : ''}
                      </div>
                    )}
                    {preview.unknownKeys.length > 0 && (
                      <div className="text-amber-300">
                        Chiavi non riconosciute ignorate: {preview.unknownKeys.join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs text-neutral-200">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreDashboard}
                        onChange={(e) => setRestoreDashboard(e.target.checked)}
                        className="accent-sky-400 w-3.5 h-3.5"
                      />
                      <span>Ripristina Dashboard Operativa</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreCountries}
                        onChange={(e) => setRestoreCountries(e.target.checked)}
                        className="accent-sky-400 w-3.5 h-3.5"
                      />
                      <span>Ripristina Schede Paesi</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreIntelligence}
                        onChange={(e) => setRestoreIntelligence(e.target.checked)}
                        className="accent-sky-400 w-3.5 h-3.5"
                      />
                      <span>Ripristina Dossier Intelligence</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer pl-5 text-amber-200">
                      <input
                        type="checkbox"
                        disabled={!restoreIntelligence}
                        checked={restoreIntelligence && restoreIntelNotes}
                        onChange={(e) => setRestoreIntelNotes(e.target.checked)}
                        className="accent-amber-400 w-3.5 h-3.5 disabled:opacity-40"
                      />
                      <span>Ripristina Appunti Operativi Intelligence</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={restoreAudit}
                        onChange={(e) => setRestoreAudit(e.target.checked)}
                        className="accent-sky-400 w-3.5 h-3.5"
                      />
                      <span>Ripristina Audit Log (solo record mancanti)</span>
                    </label>
                  </div>

                  <div className="max-h-40 overflow-y-auto border border-neutral-800 rounded-lg divide-y divide-neutral-800/70 text-[11px]">
                    {BACKUP_TABLES.filter((t) => preview.tables[t.name]).map((spec) => (
                      <div
                        key={spec.name}
                        className="flex items-center justify-between px-2.5 py-1.5 text-neutral-300"
                      >
                        <span className="font-mono truncate">
                          {spec.name}
                          {spec.exportOnly ? ' (skip)' : ''}
                        </span>
                        <span className="font-mono text-sky-300 font-semibold shrink-0 ml-2">
                          {preview.tables[spec.name].length}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={restoring || exporting}
                      onClick={handleRestoreBackup}
                      className={
                        'flex-1 min-h-[40px] font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50 ' +
                        (restoreConfirm
                          ? 'bg-amber-400 hover:bg-amber-300 text-neutral-950 animate-pulse'
                          : 'bg-sky-400 hover:bg-sky-300 text-neutral-950')
                      }
                    >
                      {restoring
                        ? 'Ripristino in corso...'
                        : restoreConfirm
                        ? 'Conferma Ripristino!'
                        : 'Avvia Ripristino'}
                    </button>

                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => {
                        setPreview(null)
                        setRestoreConfirm(false)
                      }}
                      className="min-h-[40px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-2 rounded-lg"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIEPILOGO ULTIMA OPERAZIONE */}
          {results.length > 0 && (
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-300">
                Riepilogo {lastMode === 'restore' ? 'Ripristino' : 'Esportazione'} per Tabella
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-neutral-400 border-b border-neutral-800 uppercase">
                    <tr>
                      <th className="py-1.5 pr-3">Tabella</th>
                      <th className="py-1.5 pr-3">Modulo</th>
                      <th className="py-1.5 pr-3">Record</th>
                      <th className="py-1.5">Esito</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/70">
                    {results.map((r) => (
                      <tr key={r.table} className="text-neutral-200">
                        <td className="py-1.5 pr-3 font-mono">{r.table}</td>
                        <td className="py-1.5 pr-3 text-neutral-400">{GROUP_LABELS[r.group]}</td>
                        <td className="py-1.5 pr-3 font-mono">{r.count}</td>
                        <td className="py-1.5">
                          <span
                            className={
                              r.status === 'ok'
                                ? 'text-emerald-400 font-bold uppercase'
                                : r.status === 'skipped'
                                ? 'text-neutral-400 uppercase'
                                : 'text-red-400 font-bold uppercase'
                            }
                          >
                            {r.status}
                          </span>
                          {r.detail && (
                            <span className="ml-2 text-neutral-400">{r.detail}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
