'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { createClient } from '../utils/supabase/client'

type ReminderCategory =
  | 'TAGLIANDO'
  | 'REVISIONE'
  | 'ASSICURAZIONE'
  | 'BOLLO'
  | 'CAMBIO_GOMME'
  | 'CONTROLLO_SOP'
  | 'DOTAZIONI_SICUREZZA'
  | 'ALTRO'

interface ChecklistSubItem {
  id: string
  label: string
  done: boolean
}

interface VehicleRow {
  id: string
  callsign?: string | null
  model?: string | null
  plate?: string | null
  category?: string | null
  status?: string | null
}

interface VehicleReminder {
  id: string
  vehicle_id: string
  reminder_type: ReminderCategory
  title: string
  due_date: string | null
  due_km: number | null
  checklist_items: ChecklistSubItem[]
  is_completed: boolean
  completed_at: string | null
  completed_by_name: string | null
  notes: string | null
  created_at: string
}

interface VehicleRemindersPanelProps {
  isAdmin: boolean
  userEmail?: string
  onAuditUpdated?: () => void
}

const REMINDER_LABELS: Record<ReminderCategory, string> = {
  TAGLIANDO: 'Tagliando / Service',
  REVISIONE: 'Revisione Ministeriale',
  ASSICURAZIONE: 'Assicurazione RCA / Kasko',
  BOLLO: 'Bollo / Tassa Automobilistica',
  CAMBIO_GOMME: 'Cambio Gomme (Estive/Invernali)',
  CONTROLLO_SOP: 'Checklist Controlli SOP',
  DOTAZIONI_SICUREZZA: 'Dotazioni Sicurezza / Kit Emergenza',
  ALTRO: 'Altra Scadenza / Nota',
}

const SOP_VEHICLE_TEMPLATE = [
  'Controllo livelli (olio motore, liquido refrigerante, lavavetri)',
  'Pressione e stato usura pneumatici + ruotino/kit gonfiaggio',
  'Verifica funzionamento luci, tergi e dispositivi acustici/lampeggianti',
  'Presenza e scadenza kit primo soccorso ed estintore omologato',
  'Documenti di bordo, certificato assicurativo e carta carburante',
  'Pulizia abitacolo, sanificazione e dotazioni confort VIP',
]

function IconWrench({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  )
}

function IconPlus({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

function IconCheck({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function IconRotate({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="1 4 1 10 7 10" />
      <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
    </svg>
  )
}

function IconTrash({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}

function IconChevronDown({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function IconChevronUp({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="18 15 12 9 6 15" />
    </svg>
  )
}

function getDaysUntilDue(dueDateStr: string | null): number | null {
  if (!dueDateStr) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(`${dueDateStr}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

function addMonthsToDate(baseDateStr: string | null, monthsToAdd: number): string {
  const base = baseDateStr ? new Date(`${baseDateStr}T12:00:00`) : new Date()
  const ref = Number.isNaN(base.getTime()) ? new Date() : base
  ref.setMonth(ref.getMonth() + monthsToAdd)
  return ref.toISOString().slice(0, 10)
}

export default function VehicleRemindersPanel({
  isAdmin,
  userEmail = '',
  onAuditUpdated,
}: VehicleRemindersPanelProps) {
  const supabase = useMemo(() => createClient(), [])

  const [isOpen, setIsOpen] = useState<boolean>(false)
  const [showNewForm, setShowNewForm] = useState<boolean>(false)
  const [vehicles, setVehicles] = useState<VehicleRow[]>([])
  const [reminders, setReminders] = useState<VehicleReminder[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [saving, setSaving] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Filtri
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'URGENT' | 'OPEN' | 'DONE'>('ALL')

  // Campi nuovo reminder (solo Admin)
  const [formVehicleId, setFormVehicleId] = useState<string>('')
  const [formType, setFormType] = useState<ReminderCategory>('TAGLIANDO')
  const [formTitle, setFormTitle] = useState<string>('')
  const [formDueDate, setFormDueDate] = useState<string>('')
  const [formDueKm, setFormDueKm] = useState<string>('')
  const [formNotes, setFormNotes] = useState<string>('')
  const [formChecklistText, setFormChecklistText] = useState<string>('')

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [vehRes, remRes] = await Promise.all([
        supabase.from('vehicles').select('*').order('created_at', { ascending: true }),
        supabase
          .from('vehicle_reminders')
          .select('*')
          .order('is_completed', { ascending: true })
          .order('due_date', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false }),
      ])

      const loadedVehicles = (vehRes.data as VehicleRow[]) || []
      setVehicles(loadedVehicles)
      if (loadedVehicles.length > 0 && !formVehicleId) {
        setFormVehicleId(loadedVehicles[0].id)
      }

      const loadedReminders = ((remRes.data as VehicleReminder[]) || []).map((r) => ({
        ...r,
        checklist_items: Array.isArray(r.checklist_items) ? r.checklist_items : [],
      }))
      setReminders(loadedReminders)

      // Apri automaticamente il pannello se ci sono scadenze superate o entro 15 giorni
      const hasUrgent = loadedReminders.some((r) => {
        if (r.is_completed) return false
        const days = getDaysUntilDue(r.due_date)
        return days !== null && days <= 15
      })
      if (hasUrgent) {
        setIsOpen(true)
      }
    } finally {
      setLoading(false)
    }
  }, [supabase, formVehicleId])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  const vehicleMap = useMemo(() => {
    const map = new Map<string, VehicleRow>()
    for (const v of vehicles) map.set(v.id, v)
    return map
  }, [vehicles])

  function formatVehicleName(v?: VehicleRow): string {
    if (!v) return 'Veicolo'
    const cs = v.callsign ? `[${v.callsign}] ` : ''
    const mod = v.model || 'Mezzo'
    const pl = v.plate ? ` (${v.plate})` : ''
    return `${cs}${mod}${pl}`
  }

  const stats = useMemo(() => {
    let overdue = 0
    let soon = 0
    let open = 0

    for (const r of reminders) {
      if (r.is_completed) continue
      open += 1
      const days = getDaysUntilDue(r.due_date)
      if (days !== null) {
        if (days < 0) overdue += 1
        else if (days <= 15) soon += 1
      }
    }

    return { overdue, soon, open }
  }, [reminders])

  const filteredReminders = useMemo(() => {
    return reminders.filter((r) => {
      if (selectedVehicleFilter !== 'ALL' && r.vehicle_id !== selectedVehicleFilter) {
        return false
      }
      if (statusFilter === 'DONE') return r.is_completed
      if (statusFilter === 'OPEN') return !r.is_completed
      if (statusFilter === 'URGENT') {
        if (r.is_completed) return false
        const days = getDaysUntilDue(r.due_date)
        return days !== null && days <= 15
      }
      return true
    })
  }, [reminders, selectedVehicleFilter, statusFilter])

  function applySopTemplate() {
    setFormType('CONTROLLO_SOP')
    if (!formTitle.trim()) {
      setFormTitle('Controllo Periodico & Pre-Missione SOP')
    }
    setFormChecklistText(SOP_VEHICLE_TEMPLATE.join('\n'))
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault()
    if (!isAdmin || saving) return

    if (!formVehicleId) {
      setFeedback({ type: 'err', text: 'Seleziona un veicolo dal parco auto.' })
      return
    }
    if (!formTitle.trim()) {
      setFeedback({ type: 'err', text: 'Inserisci il titolo del reminder o controllo.' })
      return
    }

    setSaving(true)
    setFeedback(null)

    try {
      const checklistItems: ChecklistSubItem[] = formChecklistText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((label, idx) => ({
          id: `chk-${Date.now()}-${idx}`,
          label,
          done: false,
        }))

      const parsedKm = formDueKm.trim() ? Number(formDueKm.trim()) : null

      const { error } = await supabase.from('vehicle_reminders').insert([
        {
          vehicle_id: formVehicleId,
          reminder_type: formType,
          title: formTitle.trim(),
          due_date: formDueDate || null,
          due_km: parsedKm && Number.isFinite(parsedKm) ? parsedKm : null,
          checklist_items: checklistItems,
          notes: formNotes.trim() || null,
        },
      ])

      if (error) throw new Error(error.message)

      setFormTitle('')
      setFormDueDate('')
      setFormDueKm('')
      setFormNotes('')
      setFormChecklistText('')
      setShowNewForm(false)
      setFeedback({ type: 'ok', text: 'Scadenza / Checklist veicolo salvata.' })
      await loadData()
      onAuditUpdated?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Errore durante il salvataggio.'
      setFeedback({ type: 'err', text: msg })
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleSubItem(reminder: VehicleReminder, subId: string) {
    const updatedList = reminder.checklist_items.map((item) =>
      item.id === subId ? { ...item, done: !item.done } : item
    )
    const allDone = updatedList.length > 0 && updatedList.every((i) => i.done)

    setReminders((prev) =>
      prev.map((r) =>
        r.id === reminder.id
          ? {
              ...r,
              checklist_items: updatedList,
              is_completed: allDone ? true : r.is_completed,
              completed_at: allDone ? new Date().toISOString() : r.completed_at,
              completed_by_name: allDone ? userEmail || 'Operatore' : r.completed_by_name,
            }
          : r
      )
    )

    await supabase
      .from('vehicle_reminders')
      .update({
        checklist_items: updatedList,
        ...(allDone
          ? {
              is_completed: true,
              completed_at: new Date().toISOString(),
              completed_by_name: userEmail || 'Operatore',
            }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', reminder.id)

    if (allDone) onAuditUpdated?.()
  }

  async function handleToggleComplete(reminder: VehicleReminder) {
    const nextCompleted = !reminder.is_completed
    const resetChecklist = reminder.checklist_items.map((i) => ({
      ...i,
      done: nextCompleted ? true : false,
    }))

    const payload = {
      is_completed: nextCompleted,
      completed_at: nextCompleted ? new Date().toISOString() : null,
      completed_by_name: nextCompleted ? userEmail || 'Operatore' : null,
      checklist_items: resetChecklist,
      updated_at: new Date().toISOString(),
    }

    setReminders((prev) =>
      prev.map((r) => (r.id === reminder.id ? { ...r, ...payload } : r))
    )

    await supabase.from('vehicle_reminders').update(payload).eq('id', reminder.id)
    onAuditUpdated?.()
  }

  async function handleRenewCycle(reminder: VehicleReminder, months: number) {
    const nextDue = addMonthsToDate(reminder.due_date, months)
    const resetChecklist = reminder.checklist_items.map((i) => ({ ...i, done: false }))

    const payload = {
      due_date: nextDue,
      is_completed: false,
      completed_at: null,
      completed_by_name: null,
      checklist_items: resetChecklist,
      updated_at: new Date().toISOString(),
    }

    setReminders((prev) =>
      prev.map((r) => (r.id === reminder.id ? { ...r, ...payload } : r))
    )
    setFeedback({
      type: 'ok',
      text: `Scadenza rinnovata al ${new Date(`${nextDue}T12:00:00`).toLocaleDateString('it-IT')}.`,
    })

    await supabase.from('vehicle_reminders').update(payload).eq('id', reminder.id)
  }

  async function handleDeleteReminder(reminderId: string) {
    if (!isAdmin) return
    if (confirmDeleteId !== reminderId) {
      setConfirmDeleteId(reminderId)
      return
    }
    setConfirmDeleteId(null)
    await supabase.from('vehicle_reminders').delete().eq('id', reminderId)
    setReminders((prev) => prev.filter((r) => r.id !== reminderId))
    onAuditUpdated?.()
  }

  return (
    <div className="mt-4 rounded-xl border border-neutral-800 bg-neutral-950/90 overflow-hidden">
      {/* Barra superiore riepilogo scadenze */}
      <div className="p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold uppercase tracking-wider text-amber-400">
            <IconWrench className="w-4 h-4" />
            Scadenziario &amp; Controlli SOP Parco Auto
          </span>

          {stats.overdue > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-600/90 text-white text-[11px] font-bold animate-pulse">
              {stats.overdue} {stats.overdue === 1 ? 'SCADUTO' : 'SCADUTI'}
            </span>
          )}
          {stats.soon > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] font-semibold">
              {stats.soon} in scadenza (&le;15gg)
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-neutral-900 text-neutral-400 border border-neutral-800 text-[11px]">
            {stats.open} attivi
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(true)
                setShowNewForm((prev) => !prev)
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition"
            >
              <IconPlus className="w-3.5 h-3.5" />
              {showNewForm ? 'Chiudi Form' : 'Nuovo Reminder'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold transition"
          >
            <span>{isOpen ? 'Comprimi' : 'Apri Scadenziario'}</span>
            {isOpen ? <IconChevronUp className="w-3.5 h-3.5" /> : <IconChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between border-b ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60'
              : 'bg-red-950/50 text-red-300 border-red-800/60'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline">
            Chiudi
          </button>
        </div>
      )}

      {isOpen && (
        <div className="p-4 space-y-4">
          {/* Form inserimento nuovo reminder / checklist SOP (solo Admin) */}
          {isAdmin && showNewForm && (
            <form
              onSubmit={handleCreateReminder}
              className="p-4 rounded-xl border border-amber-500/40 bg-neutral-900/90 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Aggiungi Scadenza o Checklist Manutenzione Veicolo
                </span>
                <button
                  type="button"
                  onClick={applySopTemplate}
                  className="text-xs px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-neutral-700 font-medium"
                >
                  + Carica Template SOP Pre-Missione
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Veicolo *
                  </label>
                  <select
                    value={formVehicleId}
                    onChange={(e) => setFormVehicleId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {vehicles.length === 0 && <option value="">Nessun veicolo in flotta</option>}
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {formatVehicleName(v)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Categoria *
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as ReminderCategory)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {(Object.keys(REMINDER_LABELS) as ReminderCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {REMINDER_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Titolo / Descrizione *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Es. Tagliando 60.000 km / Polizza RCA / Gomme Invernali"
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white placeholder-neutral-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Data Scadenza (opzionale per SOP)
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Soglia Km (opzionale)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formDueKm}
                    onChange={(e) => setFormDueKm(e.target.value)}
                    placeholder="Es. 75000"
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white placeholder-neutral-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                    Note Officina / Polizza
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Es. Officina autorizzata EUR / Compagnia..."
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs sm:text-sm text-white placeholder-neutral-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-neutral-400 mb-1">
                  Voci Checklist stile SOP (una per riga — opzionale)
                </label>
                <textarea
                  rows={3}
                  value={formChecklistText}
                  onChange={(e) => setFormChecklistText(e.target.value)}
                  placeholder={'Controllo livello olio e liquidi\nPressione pneumatici\nVerifica kit medico ed estintore'}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-neutral-700 text-xs text-neutral-300 hover:bg-neutral-800"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold disabled:opacity-50"
                >
                  {saving ? 'Salvataggio...' : 'Salva Reminder'}
                </button>
              </div>
            </form>
          )}

          {/* Barra filtri per veicolo e urgenza */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedVehicleFilter}
                onChange={(e) => setSelectedVehicleFilter(e.target.value)}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="ALL">Tutti i veicoli ({vehicles.length})</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {formatVehicleName(v)}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'ALL', label: 'Tutti' },
                    { id: 'URGENT', label: 'Urgenti / Scaduti' },
                    { id: 'OPEN', label: 'Da Eseguire' },
                    { id: 'DONE', label: 'Completati' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition ${
                      statusFilter === tab.id
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                        : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-neutral-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lista Reminder & Checklist */}
          {loading ? (
            <p className="text-xs text-neutral-400">Caricamento scadenze parco auto...</p>
          ) : filteredReminders.length === 0 ? (
            <p className="text-xs text-neutral-500 py-2">
              Nessun reminder o checklist trovata per i filtri selezionati.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredReminders.map((rem) => {
                const vehicle = vehicleMap.get(rem.vehicle_id)
                const daysLeft = getDaysUntilDue(rem.due_date)
                const isOverdue = !rem.is_completed && daysLeft !== null && daysLeft < 0
                const isSoon = !rem.is_completed && daysLeft !== null && daysLeft >= 0 && daysLeft <= 15
                const doneSubCount = rem.checklist_items.filter((i) => i.done).length
                const totalSubCount = rem.checklist_items.length

                return (
                  <div
                    key={rem.id}
                    className={`p-3.5 rounded-xl border space-y-2.5 transition ${
                      rem.is_completed
                        ? 'bg-neutral-900/40 border-neutral-800/70 opacity-75'
                        : isOverdue
                        ? 'bg-red-950/25 border-red-600/70'
                        : isSoon
                        ? 'bg-amber-950/20 border-amber-500/60'
                        : 'bg-neutral-900/90 border-neutral-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-neutral-800 text-amber-300 text-[11px] font-bold">
                            {formatVehicleName(vehicle)}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-neutral-950 text-neutral-300 border border-neutral-700 text-[10px] uppercase font-semibold">
                            {REMINDER_LABELS[rem.reminder_type]}
                          </span>
                        </div>
                        <h4
                          className={`text-sm font-bold ${
                            rem.is_completed ? 'line-through text-neutral-400' : 'text-white'
                          }`}
                        >
                          {rem.title}
                        </h4>
                      </div>

                      {rem.due_date && (
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                            rem.is_completed
                              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
                              : isOverdue
                              ? 'bg-red-600 text-white'
                              : isSoon
                              ? 'bg-amber-500 text-neutral-950'
                              : 'bg-neutral-800 text-neutral-200'
                          }`}
                        >
                          {new Date(`${rem.due_date}T12:00:00`).toLocaleDateString('it-IT')}
                          {!rem.is_completed && daysLeft !== null && (
                            <>
                              {' '}
                              ({daysLeft < 0 ? `-${Math.abs(daysLeft)}gg` : `${daysLeft}gg`})
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    {(rem.due_km || rem.notes) && (
                      <div className="text-xs text-neutral-400 flex flex-wrap gap-x-3 gap-y-1">
                        {rem.due_km && <span>Soglia: {rem.due_km.toLocaleString('it-IT')} km</span>}
                        {rem.notes && <span>Note: {rem.notes}</span>}
                      </div>
                    )}

                    {/* Voci Checklist stile SOP */}
                    {totalSubCount > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-neutral-800/80">
                        <div className="flex items-center justify-between text-[11px] text-neutral-400">
                          <span>Checklist Verifiche SOP</span>
                          <span className="font-mono">
                            {doneSubCount}/{totalSubCount}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {rem.checklist_items.map((sub) => (
                            <label
                              key={sub.id}
                              className="flex items-start gap-2 text-xs text-neutral-200 cursor-pointer select-none hover:text-white"
                            >
                              <input
                                type="checkbox"
                                checked={sub.done}
                                onChange={() => handleToggleSubItem(rem, sub.id)}
                                className="mt-0.5 rounded border-neutral-600 bg-neutral-800 text-amber-500 focus:ring-amber-500"
                              />
                              <span className={sub.done ? 'line-through text-neutral-500' : ''}>
                                {sub.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {rem.is_completed && rem.completed_at && (
                      <div className="text-[11px] text-emerald-400">
                        Verificato il{' '}
                        {new Date(rem.completed_at).toLocaleString('it-IT', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {rem.completed_by_name ? ` (${rem.completed_by_name})` : ''}
                      </div>
                    )}

                    {/* Azioni */}
                    <div className="pt-2 border-t border-neutral-800/80 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(rem)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition ${
                          rem.is_completed
                            ? 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                        }`}
                      >
                        <IconCheck className="w-3.5 h-3.5" />
                        {rem.is_completed ? 'Riapri Controllo' : 'Segna Eseguito'}
                      </button>

                      <div className="flex items-center gap-1.5">
                        {rem.due_date && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRenewCycle(rem, 6)}
                              title="Rinnova scadenza di 6 mesi e azzera spunte"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 text-[11px]"
                            >
                              <IconRotate className="w-3 h-3" />
                              +6m
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRenewCycle(rem, 12)}
                              title="Rinnova scadenza di 1 anno e azzera spunte"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 text-[11px]"
                            >
                              <IconRotate className="w-3 h-3" />
                              +1a
                            </button>
                          </>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteReminder(rem.id)}
                            title="Elimina reminder (solo Admin)"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition ${
                              confirmDeleteId === rem.id
                                ? 'bg-red-600 text-white border-red-400 animate-pulse'
                                : 'bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border-neutral-700'
                            }`}
                          >
                            <IconTrash className="w-3.5 h-3.5" />
                            {confirmDeleteId === rem.id ? 'Conferma?' : ''}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
