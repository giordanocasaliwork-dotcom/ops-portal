 'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ExecutiveAppointment {
  id: string
  created_at: string
  updated_at: string
  title: string
  start_time: string
  end_time: string
  location_type: string
  location_details: string | null
  participants: string | null
  meeting_agenda: string | null
  prep_notes: string | null
  status: 'CONFERMATO' | 'DA CONFERMARE' | 'RINVIATO' | 'COMPLETATO'
}

interface DirectoryContactReference {
  id: string
  full_name: string
  organization: string | null
  access_tier: string
  is_unwanted?: boolean
  alert_level?: 'BASSO' | 'MEDIO' | 'ALTO' | 'CRITICO' | null
  known_locations?: string | null
}

interface SiteOption {
  id: string
  callsign: string
  name: string
  address: string
  site_type: string
}

interface ExecutiveAppointmentsProps {
  userEmail: string
  userId: string
  onAuditUpdated?: () => void
}

const SITE_CATEGORIES = [
  'Sedi Lavorative',
  'Residenze',
  'FFOO',
  'DEA',
  'Aeroporti',
  'Porti',
  'Stazioni Ferroviarie',
  'Sedi Esterne / Trasferte',
  'Hotel / Ristoranti',
  'Altro',
] as const

function normalizeSiteCategory(rawType: string): string {
  const t = (rawType || '').toLowerCase()
  if (
    t.includes('ffoo') ||
    t.includes('safe haven') ||
    t.includes('polizia') ||
    t.includes('carabinieri')
  ) {
    return 'FFOO'
  }
  if (t.includes('dea') || t.includes('sanitar') || t.includes('ospedale')) {
    return 'DEA'
  }
  if (t.includes('residenz')) {
    return 'Residenze'
  }
  if (t.includes('aeroport') || t.includes('fbo') || t.includes('eliport')) {
    return 'Aeroporti'
  }
  if (t.includes('port') && !t.includes('aeroport')) {
    return 'Porti'
  }
  if (t.includes('stazion') || t.includes('ferrovi')) {
    return 'Stazioni Ferroviarie'
  }
  if (t.includes('estern') || t.includes('trasfert')) {
    return 'Sedi Esterne / Trasferte'
  }
  if (t.includes('hotel') || t.includes('ristorant')) {
    return 'Hotel / Ristoranti'
  }
  if (t.includes('ufficio') || t.includes('sede') || t.includes('filiale')) {
    return 'Sedi Lavorative'
  }
  return 'Altro'
}

function isContactUnwanted(c: DirectoryContactReference): boolean {
  return Boolean(c.is_unwanted) || c.access_tier === 'NON GRADITO / DIVIETO ACCESSO'
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export default function ExecutiveAppointments({
  userEmail,
  userId,
  onAuditUpdated,
}: ExecutiveAppointmentsProps) {
  const supabase = useMemo(() => createClient(), [])
  const apptFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [appointments, setAppointments] = useState<ExecutiveAppointment[]>([])
  const [contacts, setContacts] = useState<DirectoryContactReference[]>([])
  const [sites, setSites] = useState<SiteOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [filter, setFilter] = useState<'PROSSIMI' | 'OGGI' | 'TUTTI' | 'COMPLETATI'>('PROSSIMI')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [locationType, setLocationType] = useState('Sedi Lavorative')
  const [locationDetails, setLocationDetails] = useState('')
  const [participants, setParticipants] = useState('')
  const [meetingAgenda, setMeetingAgenda] = useState('')
  const [prepNotes, setPrepNotes] = useState('')
  const [status, setStatus] = useState<'CONFERMATO' | 'DA CONFERMARE' | 'RINVIATO' | 'COMPLETATO'>(
    'CONFERMATO'
  )

  const toLocalInputFormat = (isoString: string) => {
    const d = new Date(isoString)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`
  }

  const loadData = useCallback(async () => {
    const [apptsRes, sitesRes, contactsRes] = await Promise.all([
      supabase
        .from('executive_appointments')
        .select('*')
        .order('start_time', { ascending: true }),
      supabase
        .from('operational_sites')
        .select('id, callsign, name, address, site_type')
        .order('callsign', { ascending: true }),
      supabase
        .from('executive_contacts')
        .select('id, full_name, organization, access_tier, is_unwanted, alert_level, known_locations')
        .order('full_name', { ascending: true }),
    ])

    if (apptsRes.error) {
      setError('Errore caricamento agenda appuntamenti Direzione.')
    } else if (apptsRes.data) {
      setAppointments(apptsRes.data as ExecutiveAppointment[])
    }

    if (sitesRes.data) {
      setSites(sitesRes.data as SiteOption[])
    }

    if (contactsRes.data) {
      setContacts(contactsRes.data as DirectoryContactReference[])
    }
  }, [supabase])

  useEffect(() => {
    loadData()
  }, [loadData])

  const groupedSiteOptions = useMemo(() => {
    const groups: { category: string; items: SiteOption[] }[] = []
    for (const cat of SITE_CATEGORIES) {
      const items = sites.filter((s) => normalizeSiteCategory(s.site_type) === cat)
      if (items.length > 0) {
        groups.push({ category: cat, items })
      }
    }
    return groups
  }, [sites])

  const unwantedContacts = useMemo(
    () => contacts.filter((c) => isContactUnwanted(c)),
    [contacts]
  )

  const regularContacts = useMemo(
    () => contacts.filter((c) => !isContactUnwanted(c)),
    [contacts]
  )

  // Rilevamento automatico di possibili incroci con soggetti non graditi durante la pianificazione meeting
  const appointmentConflictWarnings = useMemo(() => {
    if (unwantedContacts.length === 0) return []
    const warnings: string[] = []
    const partLower = participants.toLowerCase()
    const locLower = locationDetails.toLowerCase()

    for (const u of unwantedContacts) {
      const nameLower = u.full_name.trim().toLowerCase()
      if (nameLower.length >= 3 && partLower.includes(nameLower)) {
        warnings.push(
          `ATTENZIONE: "${u.full_name}" è registrato in Rubrica come NON GRADITO / DIVIETO ACCESSO (Allerta ${
            u.alert_level || 'ALTO'
          }).`
        )
      }
      if (u.known_locations && locLower.length >= 4) {
        const keywords = u.known_locations
          .split(/[,;\n-]+/)
          .map((k) => k.trim().toLowerCase())
          .filter((k) => k.length >= 4)
        const matchedZone = keywords.find((kw) => locLower.includes(kw))
        if (matchedZone) {
          warnings.push(
            `ALLERTA PROSSIMITÀ: La location selezionata coincide con una zona frequentata dal soggetto non gradito "${u.full_name}" (${u.known_locations}).`
          )
        }
      }
    }
    return warnings
  }, [unwantedContacts, participants, locationDetails])

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setStartTime('')
    setEndTime('')
    setLocationType('Sedi Lavorative')
    setLocationDetails('')
    setParticipants('')
    setMeetingAgenda('')
    setPrepNotes('')
    setStatus('CONFERMATO')
    setShowForm(false)
  }

  const formatIcsDate = (isoString: string) => {
    return new Date(isoString).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  }

  const escapeIcsText = (raw: string) => {
    return raw.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
  }

  const formatDateTime = (iso: string) => {
    return new Date(iso).toLocaleString('it-IT', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const formatTimeOnly = (iso: string) => {
    return new Date(iso).toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const handleDownloadIcs = (appt: ExecutiveAppointment) => {
    const locationStr = `${appt.location_type}${
      appt.location_details ? ' - ' + appt.location_details : ''
    }`
    const descParts = [
      appt.participants ? `Partecipanti: ${appt.participants}` : null,
      appt.meeting_agenda ? `Ordine del Giorno: ${appt.meeting_agenda}` : null,
      appt.prep_notes ? `Note Preparatorie: ${appt.prep_notes}` : null,
    ].filter(Boolean)

    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//PRAESIDIUM//Executive Control Room//IT',
      'BEGIN:VEVENT',
      `UID:appt-${appt.id}@praesidium`,
      `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
      `DTSTART:${formatIcsDate(appt.start_time)}`,
      `DTEND:${formatIcsDate(appt.end_time)}`,
      `SUMMARY:${escapeIcsText(appt.title)}`,
      `LOCATION:${escapeIcsText(locationStr)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n\n'))}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ]

    const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `incontro-${appt.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handlePrintAppointment = (appt: ExecutiveAppointment) => {
    const printWin = window.open('', '_blank', 'width=850,height=950')
    if (!printWin) {
      setError('Abilita i pop-up del browser per generare la scheda PDF/stampa.')
      return
    }

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>PRAESIDIUM • Scheda Incontro - ${escapeHtml(appt.title)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 40px; line-height: 1.5; }
          .header { border-bottom: 2px solid #111; padding-bottom: 14px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
          .tag { font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #555; }
          h1 { font-size: 22px; margin: 4px 0 0 0; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f7f7f7; border: 1px solid #ddd; padding: 16px; border-radius: 6px; margin-bottom: 24px; font-size: 13px; }
          .section { margin-bottom: 20px; }
          .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #444; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin-bottom: 8px; }
          .box { font-size: 14px; padding: 10px 12px; border-left: 3px solid #111; background: #fafafa; }
          .footer { margin-top: 40px; font-size: 11px; color: #666; border-top: 1px solid #ddd; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="tag">PRAESIDIUM &bull; RISERVATO DIREZIONE &bull; SCHEDA BRIEFING INCONTRO</div>
            <h1>${escapeHtml(appt.title)}</h1>
          </div>
          <div class="tag">STATO: ${escapeHtml(appt.status)}</div>
        </div>
        <div class="meta-grid">
          <div><strong>Data e Orario:</strong><br/>${escapeHtml(formatDateTime(appt.start_time))} &rarr; ${escapeHtml(formatTimeOnly(appt.end_time))}</div>
          <div><strong>Sede / Location:</strong><br/>${escapeHtml(appt.location_type)}${appt.location_details ? ' — ' + escapeHtml(appt.location_details) : ''}</div>
          <div style="grid-column: span 2;"><strong>Partecipanti / Interlocutori:</strong><br/>${appt.participants ? escapeHtml(appt.participants) : 'Non specificati'}</div>
        </div>
        <div class="section">
          <div class="section-title">Ordine del Giorno &amp; Dettagli Specifici</div>
          <div class="box">${appt.meeting_agenda ? escapeHtml(appt.meeting_agenda) : 'Nessun dettaglio specifico inserito.'}</div>
        </div>
        <div class="section">
          <div class="section-title">Materiali Preparatori &amp; Note Riservate</div>
          <div class="box">${appt.prep_notes ? escapeHtml(appt.prep_notes) : 'Nessuna nota preparatoria.'}</div>
        </div>
        <div class="footer">Documento generato da PRAESIDIUM &bull; Executive Control Room il ${new Date().toLocaleString('it-IT')}</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  const handleEditClick = (appt: ExecutiveAppointment) => {
    setEditingId(appt.id)
    setTitle(appt.title)
    setStartTime(toLocalInputFormat(appt.start_time))
    setEndTime(toLocalInputFormat(appt.end_time))
    setLocationType(appt.location_type || 'Sedi Lavorative')
    setLocationDetails(appt.location_details || '')
    setParticipants(appt.participants || '')
    setMeetingAgenda(appt.meeting_agenda || '')
    setPrepNotes(appt.prep_notes || '')
    setStatus(appt.status)
    setShowForm(true)
    setTimeout(() => {
      apptFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveAppointment = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const payload = {
        title: title.trim(),
        start_time: new Date(startTime).toISOString(),
        end_time: new Date(endTime).toISOString(),
        location_type: locationType,
        location_details: locationDetails.trim() || null,
        participants: participants.trim() || null,
        meeting_agenda: meetingAgenda.trim() || null,
        prep_notes: prepNotes.trim() || null,
        status,
        updated_at: new Date().toISOString(),
      }

      if (editingId) {
        const { error: updErr } = await supabase
          .from('executive_appointments')
          .update(payload)
          .eq('id', editingId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `EXEC_APPT_UPDATE: ${title.trim()}`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('executive_appointments').insert([
          {
            ...payload,
            created_by: userId,
          },
        ])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `EXEC_APPT_CREATE: ${title.trim()}`,
            status: 'SUCCESS',
          },
        ])
      }

      resetForm()
      await loadData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio appuntamento.'))
    } finally {
      setLoading(false)
    }
  }

  const handleStatusChange = async (
    appt: ExecutiveAppointment,
    newStatus: ExecutiveAppointment['status']
  ) => {
    const { error: updErr } = await supabase
      .from('executive_appointments')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', appt.id)

    if (updErr) {
      setError('Impossibile aggiornare lo stato dell appuntamento.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `EXEC_APPT_STATUS: ${appt.title} -> ${newStatus}`,
        status: 'SUCCESS',
      },
    ])

    await loadData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleDeleteAppointment = async (appt: ExecutiveAppointment) => {
    const { error: delErr } = await supabase
      .from('executive_appointments')
      .delete()
      .eq('id', appt.id)

    if (delErr) {
      setError('Errore eliminazione appuntamento.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `EXEC_APPT_DELETE: ${appt.title}`,
        status: 'SUCCESS',
      },
    ])

    await loadData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleCopySummary = async (appt: ExecutiveAppointment) => {
    const lines = [
      `PRAESIDIUM — SCHEDA INCONTRO DIREZIONE - ${appt.title.toUpperCase()}`,
      `Stato: ${appt.status}`,
      `Data e Ora: ${formatDateTime(appt.start_time)} -> ${formatTimeOnly(appt.end_time)}`,
      `Sede: ${appt.location_type}${appt.location_details ? ' - ' + appt.location_details : ''}`,
      appt.participants ? `Partecipanti: ${appt.participants}` : null,
      appt.meeting_agenda ? `Dettagli / Ordine del Giorno:\n${appt.meeting_agenda}` : null,
      appt.prep_notes ? `Note Preparatorie & Materiali:\n${appt.prep_notes}` : null,
    ].filter(Boolean)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedId(appt.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      setError('Impossibile copiare la scheda incontro.')
    }
  }

  const statusBadge = (s: ExecutiveAppointment['status']) => {
    if (s === 'CONFERMATO') return 'bg-teal-950/90 text-teal-300 border-teal-600'
    if (s === 'DA CONFERMARE') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    if (s === 'RINVIATO') return 'bg-red-950/80 text-red-300 border-red-600'
    return 'bg-neutral-800 text-neutral-400 border-neutral-700'
  }

  const todayKey = new Date().toDateString()
  const activeAppointmentsCount = appointments.filter((a) => a.status !== 'COMPLETATO').length
  const todayCount = appointments.filter(
    (a) => new Date(a.start_time).toDateString() === todayKey && a.status !== 'COMPLETATO'
  ).length

  const filteredAppointments = appointments.filter((a) => {
    if (filter === 'OGGI') {
      return new Date(a.start_time).toDateString() === todayKey
    }
    if (filter === 'PROSSIMI') {
      return a.status !== 'COMPLETATO'
    }
    if (filter === 'COMPLETATI') {
      return a.status === 'COMPLETATO'
    }
    return true
  })

  return (
    <div
      className={
        'bg-teal-950/20 border border-teal-800/70 border-t-2 border-t-teal-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-teal-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="px-3 py-1 rounded-md bg-teal-500/20 text-teal-300 border border-teal-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              AGENDA APPUNTAMENTI &amp; MEETING ({activeAppointmentsCount})
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen(!isPanelOpen)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-teal-800/70 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            Pianificazione incontri direzionali, sedi, partecipanti, ordine del giorno e materiali preparatori
          </p>
        </div>

        {isPanelOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm()
                } else {
                  setEditingId(null)
                  setShowForm(true)
                }
              }}
              className="min-h-[38px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showForm ? 'Chiudi Modulo' : '+ Nuovo Incontro'}
            </button>
          </div>
        )}
      </div>

      {isPanelOpen && (
        <>
          {error && (
            <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {(['PROSSIMI', 'OGGI', 'TUTTI', 'COMPLETATI'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={
                    'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                    (filter === tab
                      ? 'bg-teal-300 text-neutral-950 border-teal-300 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-teal-900/60 hover:border-teal-500/70')
                  }
                >
                  {tab === 'OGGI' ? `Oggi (${todayCount})` : tab}
                </button>
              ))}
            </div>
          </div>

          {showForm && (
            <form
              ref={apptFormRef}
              onSubmit={handleSaveAppointment}
              className="p-4 sm:p-5 bg-neutral-950 border border-teal-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-teal-300 font-bold">
                  {editingId
                    ? 'Modifica Appuntamento Direzione'
                    : 'Pianifica Nuovo Incontro / Meeting'}
                </div>
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                >
                  Chiudi Modulo
                </button>
              </div>

              {appointmentConflictWarnings.length > 0 && (
                <div className="p-3.5 bg-red-950/70 border-2 border-red-500 rounded-lg space-y-1 text-xs sm:text-sm text-red-100">
                  {appointmentConflictWarnings.map((w, i) => (
                    <div key={i} className="font-bold">
                      🚫 {w}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Oggetto / Titolo Incontro *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Es. Riunione Strategica / Incontro Avv. Rossi"
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Inizio *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Fine *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Tipologia Sede
                  </label>
                  <select
                    value={locationType}
                    onChange={(e) => setLocationType(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="Sedi Lavorative">Sedi Lavorative</option>
                    <option value="Residenze">Residenze</option>
                    <option value="Sedi Esterne / Trasferte">Sedi Esterne / Trasferte</option>
                    <option value="Hotel / Ristoranti">Hotel / Ristoranti</option>
                    <option value="Aeroporti">Aeroporti</option>
                    <option value="Porti">Porti</option>
                    <option value="Stazioni Ferroviarie">Stazioni Ferroviarie</option>
                    <option value="Video / Call Riservata">Video / Call Riservata</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Sede / Callsign Registrato oppure Indirizzo
                  </label>
                  {sites.length > 0 && (
                    <select
                      aria-label="Seleziona sede registrata"
                      value=""
                      onChange={(e) => {
                        const selected = sites.find((s) => s.id === e.target.value)
                        if (selected) {
                          setLocationType(normalizeSiteCategory(selected.site_type))
                          setLocationDetails(
                            `[${selected.callsign}] ${selected.name} — ${selected.address}`
                          )
                        }
                      }}
                      className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-teal-300"
                    >
                      <option value="">-- Selezione rapida da Registro Sedi / Luoghi --</option>
                      {groupedSiteOptions.map((grp) => (
                        <optgroup key={grp.category} label={grp.category}>
                          {grp.items.map((s) => (
                            <option key={s.id} value={s.id}>
                              [{s.callsign}] {s.name} ({s.address})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={locationDetails}
                    onChange={(e) => setLocationDetails(e.target.value)}
                    placeholder="Es. [HQ-EUR] Sede Direzionale — Indirizzo"
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Partecipanti / Interlocutori
                  </label>
                  {contacts.length > 0 && (
                    <select
                      aria-label="Aggiungi partecipante da Rubrica"
                      value=""
                      onChange={(e) => {
                        const selected = regularContacts.find((c) => c.id === e.target.value)
                        if (selected) {
                          const entry = selected.organization
                            ? `${selected.full_name} (${selected.organization})`
                            : selected.full_name
                          setParticipants((prev) =>
                            prev.trim() ? `${prev.trim()}, ${entry}` : entry
                          )
                        }
                      }}
                      className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-teal-300"
                    >
                      <option value="">-- Aggiungi contatto da Rubrica Strategica --</option>
                      <optgroup label="Contatti Autorizzati / Filtro">
                        {regularContacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name}
                            {c.organization ? ` (${c.organization})` : ''} — [{c.access_tier}]
                          </option>
                        ))}
                      </optgroup>
                      {unwantedContacts.length > 0 && (
                        <optgroup label="Soggetti NON Graditi (Bloccati)">
                          {unwantedContacts.map((u) => (
                            <option key={u.id} value={u.id} disabled>
                              🚫 {u.full_name} — [NON GRADITO / DIVIETO ACCESSO]
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  )}
                  <input
                    type="text"
                    value={participants}
                    onChange={(e) => setParticipants(e.target.value)}
                    placeholder="Nomi, qualifiche e societa presenti"
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Stato Conferma
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(
                        e.target.value as
                          | 'CONFERMATO'
                          | 'DA CONFERMARE'
                          | 'RINVIATO'
                          | 'COMPLETATO'
                      )
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="CONFERMATO">CONFERMATO</option>
                    <option value="DA CONFERMARE">DA CONFERMARE</option>
                    <option value="RINVIATO">RINVIATO</option>
                    <option value="COMPLETATO">COMPLETATO</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Ordine del Giorno &amp; Dettagli
                  </label>
                  <textarea
                    rows={3}
                    value={meetingAgenda}
                    onChange={(e) => setMeetingAgenda(e.target.value)}
                    placeholder="Punti da trattare, obiettivi, decisioni attese"
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Materiali Preparatori &amp; Note Riservate
                  </label>
                  <textarea
                    rows={3}
                    value={prepNotes}
                    onChange={(e) => setPrepNotes(e.target.value)}
                    placeholder="Documenti da portare, contratti in revisione, punti sensibili"
                    className="w-full bg-neutral-900 border border-neutral-700 focus:border-teal-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[40px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {loading
                    ? 'Salvataggio...'
                    : editingId
                    ? 'Aggiorna Appuntamento'
                    : 'Salva Appuntamento'}
                </button>
              </div>
            </form>
          )}

          {filteredAppointments.length > 0 ? (
            <div className="space-y-3.5">
              {filteredAppointments.map((appt) => {
                const isExpanded = expandedId === appt.id
                const isPhysicalLocation =
                  appt.location_details &&
                  appt.location_type !== 'Video / Call Riservata' &&
                  !appt.location_details.toLowerCase().startsWith('http')

                return (
                  <div
                    key={appt.id}
                    className="bg-neutral-950 border border-teal-900/50 border-l-4 border-l-teal-400 rounded-xl p-4 sm:p-5 space-y-3.5 text-sm shadow-md"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-teal-400 text-neutral-950 font-bold font-mono text-xs sm:text-sm">
                            {formatDateTime(appt.start_time)} &rarr; {formatTimeOnly(appt.end_time)}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${statusBadge(
                              appt.status
                            )}`}
                          >
                            {appt.status}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 text-xs text-neutral-300 font-medium">
                            {appt.location_type}
                          </span>
                        </div>

                        <div className="text-base sm:text-lg font-bold text-white leading-snug">
                          {appt.title}
                        </div>

                        {appt.location_details && (
                          <div className="flex flex-wrap items-center gap-2 text-neutral-200 text-sm">
                            <span className="text-neutral-400">Luogo:</span>
                            <span>{appt.location_details}</span>
                            {isPhysicalLocation && (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  appt.location_details.replace(/^\[[^\]]+\]\s*/, '')
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs uppercase font-bold px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-teal-300 border border-teal-700/70 transition"
                              >
                                Maps &nearr;
                              </a>
                            )}
                          </div>
                        )}

                        {appt.participants && (
                          <div className="text-neutral-300 text-sm">
                            <span className="text-neutral-400">Partecipanti:</span>{' '}
                            <span className="text-neutral-100">{appt.participants}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : appt.id)}
                          className={
                            'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase tracking-wider font-bold border transition ' +
                            (isExpanded
                              ? 'bg-teal-400 text-neutral-950 border-teal-400'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-teal-300 border-teal-700/80')
                          }
                        >
                          {isExpanded ? 'Chiudi Dettagli' : 'Dettagli'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadIcs(appt)}
                          title="Scarica evento per Google Calendar / Apple Calendar"
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                        >
                          .ICS
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePrintAppointment(appt)}
                          title="Apri versione stampabile / Salva PDF"
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                        >
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => handleEditClick(appt)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                        >
                          Modifica
                        </button>

                        <select
                          aria-label="Stato appuntamento"
                          value={appt.status}
                          onChange={(e) =>
                            handleStatusChange(
                              appt,
                              e.target.value as ExecutiveAppointment['status']
                            )
                          }
                          className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase rounded-lg px-3 py-1.5"
                        >
                          <option value="CONFERMATO">Confermato</option>
                          <option value="DA CONFERMARE">Da Confermare</option>
                          <option value="RINVIATO">Rinviato</option>
                          <option value="COMPLETATO">Completato</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => handleDeleteAppointment(appt)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-800 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                        >
                          Elimina
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-neutral-800 pt-3.5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5">
                          <div className="text-xs uppercase text-teal-400 font-bold mb-1.5">
                            Ordine del Giorno &amp; Dettagli Specifici
                          </div>
                          <div className="text-neutral-100 text-sm whitespace-pre-line leading-relaxed">
                            {appt.meeting_agenda || 'Nessun dettaglio specifico inserito.'}
                          </div>
                        </div>

                        <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5 flex flex-col justify-between gap-3">
                          <div>
                            <div className="text-xs uppercase text-amber-400 font-bold mb-1.5">
                              Materiali &amp; Note Preparatorie
                            </div>
                            <div className="text-neutral-100 text-sm whitespace-pre-line leading-relaxed">
                              {appt.prep_notes || 'Nessuna nota preparatoria allegata.'}
                            </div>
                          </div>

                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => handleCopySummary(appt)}
                              className="min-h-[36px] bg-neutral-950 hover:bg-neutral-800 text-teal-300 border border-teal-700/70 text-xs font-bold uppercase px-3.5 py-1.5 rounded-lg transition"
                            >
                              {copiedId === appt.id ? 'Scheda Copiata' : 'Copia Scheda Incontro'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-teal-900/60 rounded-xl">
              Nessun appuntamento in agenda per questo filtro.
            </div>
          )}
        </>
      )}
    </div>
  )
}
