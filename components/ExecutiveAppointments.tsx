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

export type ContactAccessTier =
  | 'ACCESSO DIRETTO'
  | 'FILTRO SEGRETERIA'
  | 'RISERVATO / BLOCCO'
  | 'NON GRADITO / DIVIETO ACCESSO'

export interface ExecutiveContact {
  id: string
  created_at: string
  full_name: string
  organization: string | null
  role_title: string | null
  category: string
  access_tier: ContactAccessTier
  nda_status: 'ATTIVO' | 'IN CORSO' | 'NON RICHIESTO'
  phone: string | null
  email: string | null
  relationship_notes: string | null
  is_unwanted?: boolean
  alert_level?: 'BASSO' | 'MEDIO' | 'ALTO' | 'CRITICO' | null
  physical_description?: string | null
  known_locations?: string | null
  security_directive?: string | null
}

export interface UnwantedContactSighting {
  id: string
  contact_id: string
  location_area: string
  movement_details: string
  vehicle_info: string | null
  risk_assessment: 'MONITORAGGIO' | 'ATTENZIONE' | 'ALLERTA_PROSSIMITA'
  notify_telegram: boolean
  reported_by_name: string | null
  observed_at: string
  created_at: string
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

function isContactUnwanted(c: ExecutiveContact): boolean {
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
  const contactFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [activeTab, setActiveTab] = useState<'appointments' | 'contacts'>('appointments')

  const [appointments, setAppointments] = useState<ExecutiveAppointment[]>([])
  const [contacts, setContacts] = useState<ExecutiveContact[]>([])
  const [sightings, setSightings] = useState<UnwantedContactSighting[]>([])
  const [sites, setSites] = useState<SiteOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Stati Agenda Appuntamenti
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

  // Stati Rubrica Strategica & Watchlist Non Graditi
  const [contactSearch, setContactSearch] = useState('')
  const [tierFilter, setTierFilter] = useState<'TUTTI' | ContactAccessTier>('TUTTI')
  const [showContactForm, setShowContactForm] = useState(false)
  const [editingContactId, setEditingContactId] = useState<string | null>(null)
  const [contactName, setContactName] = useState('')
  const [contactOrg, setContactOrg] = useState('')
  const [contactRole, setContactRole] = useState('')
  const [contactCategory, setContactCategory] = useState('Cliente / Partner')
  const [contactTier, setContactTier] = useState<ContactAccessTier>('FILTRO SEGRETERIA')
  const [contactNda, setContactNda] = useState<'ATTIVO' | 'IN CORSO' | 'NON RICHIESTO'>(
    'NON RICHIESTO'
  )
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactNotes, setContactNotes] = useState('')

  // Campi specifici Soggetto NON Gradito
  const [contactAlertLevel, setContactAlertLevel] = useState<
    'BASSO' | 'MEDIO' | 'ALTO' | 'CRITICO'
  >('ALTO')
  const [contactPhysicalDesc, setContactPhysicalDesc] = useState('')
  const [contactKnownLocations, setContactKnownLocations] = useState('')
  const [contactSecurityDirective, setContactSecurityDirective] = useState('')

  // Stati Monitoraggio Spostamenti / Avvistamenti per singolo Soggetto Non Gradito
  const [expandedWatchlistId, setExpandedWatchlistId] = useState<string | null>(null)
  const [sightingArea, setSightingArea] = useState('')
  const [sightingDetails, setSightingDetails] = useState('')
  const [sightingVehicle, setSightingVehicle] = useState('')
  const [sightingRisk, setSightingRisk] = useState<
    'MONITORAGGIO' | 'ATTENZIONE' | 'ALLERTA_PROSSIMITA'
  >('ATTENZIONE')
  const [sightingObservedAt, setSightingObservedAt] = useState('')
  const [sightingNotifyTelegram, setSightingNotifyTelegram] = useState(true)
  const [savingSighting, setSavingSighting] = useState(false)
  const [confirmDeleteSightingId, setConfirmDeleteSightingId] = useState<string | null>(null)

  const toLocalInputFormat = (isoString: string) => {
    const d = new Date(isoString)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`
  }

  const loadData = useCallback(async () => {
    const [apptsRes, sitesRes, contactsRes, sightingsRes] = await Promise.all([
      supabase
        .from('executive_appointments')
        .select('*')
        .order('start_time', { ascending: true }),
      supabase
        .from('operational_sites')
        .select('id, callsign, name, address, site_type')
        .order('callsign', { ascending: true }),
      supabase.from('executive_contacts').select('*').order('full_name', { ascending: true }),
      supabase
        .from('unwanted_contact_sightings')
        .select('*')
        .order('observed_at', { ascending: false })
        .limit(100),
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
      setContacts(contactsRes.data as ExecutiveContact[])
    }

    if (!sightingsRes.error && sightingsRes.data) {
      setSightings(sightingsRes.data as UnwantedContactSighting[])
    }
  }, [supabase])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (!confirmDeleteSightingId) return
    const timer = setTimeout(() => setConfirmDeleteSightingId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteSightingId])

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
      'PRODID:-//Ops Portal//Executive Control Room//IT',
      'BEGIN:VEVENT',
      `UID:appt-${appt.id}@ops-portal`,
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
        <title>Scheda Incontro - ${escapeHtml(appt.title)}</title>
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
            <div class="tag">RISERVATO DIREZIONE • SCHEDA BRIEFING INCONTRO</div>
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
        <div class="footer">Documento generato da Ops Portal • Executive Control Room il ${new Date().toLocaleString('it-IT')}</div>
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
      `SCHEDA INCONTRO DIREZIONE - ${appt.title.toUpperCase()}`,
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

  // Funzioni Rubrica Strategica & Watchlist Non Graditi
  const resetContactForm = () => {
    setEditingContactId(null)
    setContactName('')
    setContactOrg('')
    setContactRole('')
    setContactCategory('Cliente / Partner')
    setContactTier('FILTRO SEGRETERIA')
    setContactNda('NON RICHIESTO')
    setContactPhone('')
    setContactEmail('')
    setContactNotes('')
    setContactAlertLevel('ALTO')
    setContactPhysicalDesc('')
    setContactKnownLocations('')
    setContactSecurityDirective('')
    setShowContactForm(false)
  }

  const handleEditContact = (contact: ExecutiveContact) => {
    setError(null)
    setEditingContactId(contact.id)
    setContactName(contact.full_name)
    setContactOrg(contact.organization || '')
    setContactRole(contact.role_title || '')
    setContactCategory(contact.category || 'Cliente / Partner')
    setContactTier(contact.access_tier || 'FILTRO SEGRETERIA')
    setContactNda(contact.nda_status || 'NON RICHIESTO')
    setContactPhone(contact.phone || '')
    setContactEmail(contact.email || '')
    setContactNotes(contact.relationship_notes || '')
    setContactAlertLevel(contact.alert_level || 'ALTO')
    setContactPhysicalDesc(contact.physical_description || '')
    setContactKnownLocations(contact.known_locations || '')
    setContactSecurityDirective(contact.security_directive || '')
    setShowContactForm(true)
    setTimeout(() => {
      contactFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const unwantedFlag = contactTier === 'NON GRADITO / DIVIETO ACCESSO'

      const payload = {
        full_name: contactName.trim(),
        organization: contactOrg.trim() || null,
        role_title: contactRole.trim() || null,
        category: contactCategory,
        access_tier: contactTier,
        nda_status: contactNda,
        phone: contactPhone.trim() || null,
        email: contactEmail.trim() || null,
        relationship_notes: contactNotes.trim() || null,
        is_unwanted: unwantedFlag,
        alert_level: unwantedFlag ? contactAlertLevel : 'MEDIO',
        physical_description: unwantedFlag ? contactPhysicalDesc.trim() || null : null,
        known_locations: unwantedFlag ? contactKnownLocations.trim() || null : null,
        security_directive: unwantedFlag
          ? contactSecurityDirective.trim() ||
            'DIVIETO ASSOLUTO DI ACCESSO OVUNQUE. Respingere e avvisare immediatamente Scorta/Comando.'
          : null,
      }

      if (editingContactId) {
        const { error: updErr } = await supabase
          .from('executive_contacts')
          .update(payload)
          .eq('id', editingContactId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `CONTACT_UPDATE: ${contactName.trim()} [${contactTier}]`,
            status: unwantedFlag ? 'ALERT' : 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('executive_contacts').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `CONTACT_ADD: ${contactName.trim()} [${contactTier}]`,
            status: unwantedFlag ? 'ALERT' : 'SUCCESS',
          },
        ])
      }

      resetContactForm()
      await loadData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio contatto in rubrica.'))
    } finally {
      setLoading(false)
    }
  }

  const handleUpdateContactTier = async (
    contact: ExecutiveContact,
    newTier: ContactAccessTier
  ) => {
    const unwantedFlag = newTier === 'NON GRADITO / DIVIETO ACCESSO'
    const { error: updErr } = await supabase
      .from('executive_contacts')
      .update({
        access_tier: newTier,
        is_unwanted: unwantedFlag,
        ...(unwantedFlag && !contact.security_directive
          ? {
              security_directive:
                'DIVIETO ASSOLUTO DI ACCESSO OVUNQUE. Respingere e avvisare immediatamente Scorta/Comando.',
            }
          : {}),
      })
      .eq('id', contact.id)

    if (updErr) {
      setError('Impossibile aggiornare livello contatto.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `CONTACT_TIER_UPDATE: ${contact.full_name} -> ${newTier}`,
        status: unwantedFlag ? 'ALERT' : 'SUCCESS',
      },
    ])

    await loadData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleDeleteContact = async (contact: ExecutiveContact) => {
    const { error: delErr } = await supabase
      .from('executive_contacts')
      .delete()
      .eq('id', contact.id)

    if (delErr) {
      setError('Errore eliminazione contatto.')
      return
    }

    if (editingContactId === contact.id) resetContactForm()
    if (expandedWatchlistId === contact.id) setExpandedWatchlistId(null)

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `CONTACT_DELETE: ${contact.full_name}`,
        status: 'SUCCESS',
      },
    ])

    await loadData()
    if (onAuditUpdated) onAuditUpdated()
  }

  // Gestione Registro Spostamenti / Avvistamenti Soggetto Non Gradito
  const toggleWatchlistDrawer = (contact: ExecutiveContact) => {
    if (expandedWatchlistId === contact.id) {
      setExpandedWatchlistId(null)
      return
    }
    setExpandedWatchlistId(contact.id)
    setSightingArea('')
    setSightingDetails('')
    setSightingVehicle(contact.physical_description || '')
    setSightingRisk('ATTENZIONE')
    setSightingObservedAt(toLocalInputFormat(new Date().toISOString()))
    setSightingNotifyTelegram(true)
  }

  const handleSaveSighting = async (e: React.FormEvent, contact: ExecutiveContact) => {
    e.preventDefault()
    if (savingSighting) return

    if (!sightingArea.trim() || !sightingDetails.trim()) {
      setError('Specifica luogo/area e descrizione dello spostamento rilevato.')
      return
    }

    setSavingSighting(true)
    setError(null)

    try {
      const payload = {
        contact_id: contact.id,
        location_area: sightingArea.trim(),
        movement_details: sightingDetails.trim(),
        vehicle_info: sightingVehicle.trim() || null,
        risk_assessment: sightingRisk,
        notify_telegram: sightingNotifyTelegram,
        reported_by: userId,
        reported_by_name: userEmail,
        observed_at: sightingObservedAt
          ? new Date(sightingObservedAt).toISOString()
          : new Date().toISOString(),
      }

      const { error: insErr } = await supabase
        .from('unwanted_contact_sightings')
        .insert([payload])

      if (insErr) throw insErr

      setSightingArea('')
      setSightingDetails('')
      await loadData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore registrazione spostamento soggetto non gradito.'))
    } finally {
      setSavingSighting(false)
    }
  }

  const handleDeleteSighting = async (sightingId: string) => {
    if (confirmDeleteSightingId !== sightingId) {
      setConfirmDeleteSightingId(sightingId)
      return
    }
    setConfirmDeleteSightingId(null)
    await supabase.from('unwanted_contact_sightings').delete().eq('id', sightingId)
    setSightings((prev) => prev.filter((s) => s.id !== sightingId))
    if (onAuditUpdated) onAuditUpdated()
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

  const statusBadge = (s: ExecutiveAppointment['status']) => {
    if (s === 'CONFERMATO') return 'bg-emerald-950/90 text-emerald-300 border-emerald-600'
    if (s === 'DA CONFERMARE') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    if (s === 'RINVIATO') return 'bg-red-950/80 text-red-300 border-red-600'
    return 'bg-neutral-800 text-neutral-400 border-neutral-700'
  }

  const tierBadge = (tier: ContactAccessTier) => {
    if (tier === 'NON GRADITO / DIVIETO ACCESSO') {
      return 'bg-red-600 text-white border-red-400 font-extrabold'
    }
    if (tier === 'ACCESSO DIRETTO') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
    }
    if (tier === 'RISERVATO / BLOCCO') {
      return 'bg-red-950/80 text-red-300 border-red-600'
    }
    return 'bg-amber-950/80 text-amber-300 border-amber-600'
  }

  const ndaBadge = (nda: ExecutiveContact['nda_status']) => {
    if (nda === 'ATTIVO') return 'bg-sky-950/80 text-sky-300 border-sky-700'
    if (nda === 'IN CORSO') return 'bg-amber-950/60 text-amber-300 border-amber-700'
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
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

  const filteredContacts = contacts.filter((c) => {
    if (tierFilter !== 'TUTTI' && c.access_tier !== tierFilter) return false
    if (!contactSearch.trim()) return true
    const q = contactSearch.toLowerCase()
    const hay = `${c.full_name} ${c.organization || ''} ${c.role_title || ''} ${c.category} ${
      c.phone || ''
    } ${c.email || ''} ${c.relationship_notes || ''} ${c.physical_description || ''} ${
      c.known_locations || ''
    } ${c.security_directive || ''}`.toLowerCase()
    return hay.includes(q)
  })

  const isEditingUnwanted = contactTier === 'NON GRADITO / DIVIETO ACCESSO'

  return (
    <div
      className={
        'bg-neutral-900 border border-neutral-800 border-t-2 border-t-emerald-500 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-neutral-800 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-xs font-bold uppercase">
              Direzione
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Agenda Appuntamenti, Meeting &amp; Rubrica Strategica
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Pianificazione incontri, rubrica contatti direzionali e watchlist soggetti non graditi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('appointments')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'appointments'
                    ? 'bg-emerald-400 text-neutral-950 border-emerald-400'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                Agenda &amp; Meeting ({activeAppointmentsCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('contacts')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition flex items-center gap-2 ' +
                  (activeTab === 'contacts'
                    ? 'bg-emerald-400 text-neutral-950 border-emerald-400'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                <span>Rubrica ({contacts.length})</span>
                {unwantedContacts.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                    {unwantedContacts.length} NON GRADITI
                  </span>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsPanelOpen(!isPanelOpen)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
          >
            {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
          </button>
        </div>
      </div>

      {isPanelOpen && (
        <>
          {error && (
            <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
              {error}
            </div>
          )}

          {activeTab === 'appointments' && (
            <div className="space-y-4">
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
                          ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                      }
                    >
                      {tab === 'OGGI' ? `Oggi (${todayCount})` : tab}
                    </button>
                  ))}
                </div>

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
                  className="min-h-[40px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                >
                  {showForm ? 'Chiudi Modulo' : '+ Nuovo Incontro'}
                </button>
              </div>

              {showForm && (
                <form
                  ref={apptFormRef}
                  onSubmit={handleSaveAppointment}
                  className="p-4 sm:p-5 bg-neutral-950 border border-emerald-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-emerald-400 font-bold">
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                          className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                          className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                          className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-emerald-300"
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
                        placeholder="Es. [HQ-EUR] Seven Holding S.p.A. — Piazza Luigi Sturzo, 15, Roma"
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                          className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-emerald-300"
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                        className="w-full bg-neutral-900 border border-neutral-700 focus:border-emerald-400 focus:outline-none rounded-lg p-2.5 text-base sm:text-sm text-white"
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
                      className="min-h-[40px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
                        className="bg-neutral-950 border border-neutral-800 border-l-4 border-l-emerald-500 rounded-xl p-4 sm:p-5 space-y-3.5 text-sm shadow-md"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-1 rounded-md bg-emerald-400 text-neutral-950 font-bold font-mono text-xs sm:text-sm">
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
                                    className="text-xs uppercase font-bold px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 transition"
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
                                  ? 'bg-emerald-400 text-neutral-950 border-emerald-400'
                                  : 'bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border-emerald-700/80')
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
                              <div className="text-xs uppercase text-emerald-400 font-bold mb-1.5">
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
                                  className="min-h-[36px] bg-neutral-950 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 text-xs font-bold uppercase px-3.5 py-1.5 rounded-lg transition"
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
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
                  Nessun appuntamento in agenda per questo filtro.
                </div>
              )}
            </div>
          )}

          {activeTab === 'contacts' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder="Cerca nome, societa, targa, zone..."
                    className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-emerald-400"
                  />

                  {(
                    [
                      { id: 'TUTTI', label: 'TUTTI' },
                      { id: 'ACCESSO DIRETTO', label: 'ACCESSO DIRETTO' },
                      { id: 'FILTRO SEGRETERIA', label: 'FILTRO SEGRETERIA' },
                      { id: 'RISERVATO / BLOCCO', label: 'RISERVATO / BLOCCO' },
                      {
                        id: 'NON GRADITO / DIVIETO ACCESSO',
                        label: `NON GRADITI (${unwantedContacts.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTierFilter(tab.id)}
                      className={
                        'min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs uppercase border transition font-semibold ' +
                        (tierFilter === tab.id
                          ? tab.id === 'NON GRADITO / DIVIETO ACCESSO'
                            ? 'bg-red-600 text-white border-red-400 font-extrabold'
                            : 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                          : tab.id === 'NON GRADITO / DIVIETO ACCESSO'
                          ? 'bg-red-950/50 text-red-300 border-red-800 hover:border-red-500'
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                      }
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      resetContactForm()
                      setContactTier('NON GRADITO / DIVIETO ACCESSO')
                      setContactCategory('Soggetto Non Gradito / Watchlist')
                      setShowContactForm(true)
                    }}
                    className="min-h-[40px] bg-red-600 hover:bg-red-500 text-white font-bold text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition"
                  >
                    + Segnala Non Gradito
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (showContactForm) {
                        resetContactForm()
                      } else {
                        setEditingContactId(null)
                        setShowContactForm(true)
                      }
                    }}
                    className="min-h-[40px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                  >
                    {showContactForm ? 'Chiudi Modulo' : '+ Nuovo Contatto'}
                  </button>
                </div>
              </div>

              {showContactForm && (
                <form
                  ref={contactFormRef}
                  onSubmit={handleSaveContact}
                  className={
                    'p-4 sm:p-5 bg-neutral-950 border rounded-xl space-y-4 text-sm ' +
                    (isEditingUnwanted ? 'border-red-500' : 'border-emerald-500/50')
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className={
                        'text-sm uppercase tracking-wider font-bold ' +
                        (isEditingUnwanted ? 'text-red-400' : 'text-emerald-400')
                      }
                    >
                      {editingContactId
                        ? isEditingUnwanted
                          ? 'Modifica Scheda Soggetto NON Gradito / Watchlist'
                          : 'Modifica Profilo Rubrica Strategica'
                        : isEditingUnwanted
                        ? 'Registrazione Soggetto NON Gradito / Divieto di Accesso'
                        : 'Nuovo Profilo Rubrica Strategica'}
                    </div>
                    <button
                      type="button"
                      onClick={resetContactForm}
                      className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                    >
                      Chiudi Modulo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Nome e Cognome / Alias *
                      </label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Es. Nome Cognome / Soggetto segnalato"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Societa / Studio / Provenienza
                      </label>
                      <input
                        type="text"
                        value={contactOrg}
                        onChange={(e) => setContactOrg(e.target.value)}
                        placeholder="Denominazione organizzazione o contesto"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Ruolo / Qualifica
                      </label>
                      <input
                        type="text"
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value)}
                        placeholder="Es. Ex collaboratore / Giornalista / Controparte"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Livello Contatto &amp; Accesso *
                      </label>
                      <select
                        value={contactTier}
                        onChange={(e) => setContactTier(e.target.value as ContactAccessTier)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="ACCESSO DIRETTO">ACCESSO DIRETTO (Passare subito)</option>
                        <option value="FILTRO SEGRETERIA">FILTRO SEGRETERIA (Verificare oggetto)</option>
                        <option value="RISERVATO / BLOCCO">RISERVATO / BLOCCO (Non trasferire)</option>
                        <option value="NON GRADITO / DIVIETO ACCESSO">
                          NON GRADITO / DIVIETO ACCESSO (Evitare ovunque + Watchlist)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Categoria
                      </label>
                      <select
                        value={contactCategory}
                        onChange={(e) => setContactCategory(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="Cliente / Partner">Cliente / Partner</option>
                        <option value="Legale / Fiscale">Legale / Fiscale</option>
                        <option value="Istituzionale">Istituzionale</option>
                        <option value="Famiglia / Privato">Famiglia / Privato</option>
                        <option value="Soggetto Non Gradito / Watchlist">
                          Soggetto Non Gradito / Watchlist
                        </option>
                        <option value="Altro">Altro</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Stato NDA
                      </label>
                      <select
                        value={contactNda}
                        onChange={(e) =>
                          setContactNda(
                            e.target.value as 'ATTIVO' | 'IN CORSO' | 'NON RICHIESTO'
                          )
                        }
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="NON RICHIESTO">NON RICHIESTO</option>
                        <option value="IN CORSO">IN CORSO</option>
                        <option value="ATTIVO">ATTIVO (Firmato)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Telefono / Recapiti Noti
                      </label>
                      <input
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+39 ..."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Email
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="nome@dominio.it"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Note Generali / Motivazione
                      </label>
                      <input
                        type="text"
                        value={contactNotes}
                        onChange={(e) => setContactNotes(e.target.value)}
                        placeholder="Contesto relazionale o motivo segnalazione"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  {/* Sezione dedicata Sicurezza & Watchlist se Soggetto NON Gradito */}
                  {isEditingUnwanted && (
                    <div className="p-4 rounded-xl border border-red-600/80 bg-red-950/30 space-y-3.5">
                      <div className="text-xs uppercase font-extrabold tracking-wider text-red-300">
                        Protocollo Sicurezza &amp; Monitoraggio Spostamenti (Anti-Contatto Dott. R.S.)
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        <div>
                          <label className="block text-xs uppercase text-red-200 mb-1.5 font-semibold">
                            Grado Allerta Sicurezza *
                          </label>
                          <select
                            value={contactAlertLevel}
                            onChange={(e) =>
                              setContactAlertLevel(
                                e.target.value as 'BASSO' | 'MEDIO' | 'ALTO' | 'CRITICO'
                              )
                            }
                            className="w-full bg-neutral-900 border border-red-700/70 rounded-lg p-2.5 text-base sm:text-sm text-white"
                          >
                            <option value="BASSO">BASSO — Solo filtro ingresso</option>
                            <option value="MEDIO">MEDIO — Monitoraggio discreto</option>
                            <option value="ALTO">ALTO — Evitare ogni contatto con R.S.</option>
                            <option value="CRITICO">CRITICO — Allerta massima scorta/FFOO</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs uppercase text-red-200 mb-1.5 font-semibold">
                            Identificativi Fisici / Veicolo &amp; Targa
                          </label>
                          <input
                            type="text"
                            value={contactPhysicalDesc}
                            onChange={(e) => setContactPhysicalDesc(e.target.value)}
                            placeholder="Es. Altezza 1.80, barba, BMW Serie 3 nera tg. XX000YY"
                            className="w-full bg-neutral-900 border border-red-700/70 rounded-lg p-2.5 text-base sm:text-sm text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs uppercase text-red-200 mb-1.5 font-semibold">
                            Luoghi / Zone Abituali da Evitare
                          </label>
                          <input
                            type="text"
                            value={contactKnownLocations}
                            onChange={(e) => setContactKnownLocations(e.target.value)}
                            placeholder="Es. Zona EUR, Viale Europa, Hotel Cavalieri, Parioli"
                            className="w-full bg-neutral-900 border border-red-700/70 rounded-lg p-2.5 text-base sm:text-sm text-white"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-xs uppercase text-red-200 mb-1.5 font-semibold">
                            Disposizione Operativa per Reception, Portineria &amp; Scorta
                          </label>
                          <input
                            type="text"
                            value={contactSecurityDirective}
                            onChange={(e) => setContactSecurityDirective(e.target.value)}
                            placeholder="Es. Divieto assoluto ingresso in tutte le sedi; se avvistato nei pressi, deviare percorso R.S. e avvisare Comando."
                            className="w-full bg-neutral-900 border border-red-700/70 rounded-lg p-2.5 text-base sm:text-sm text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetContactForm}
                      className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className={
                        'min-h-[40px] font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50 ' +
                        (isEditingUnwanted
                          ? 'bg-red-600 hover:bg-red-500 text-white'
                          : 'bg-emerald-400 hover:bg-emerald-300 text-neutral-950')
                      }
                    >
                      {loading
                        ? 'Salvataggio...'
                        : editingContactId
                        ? 'Aggiorna Contatto'
                        : 'Salva in Rubrica'}
                    </button>
                  </div>
                </form>
              )}

              {filteredContacts.length > 0 ? (
                <div className="space-y-3 text-sm">
                  {filteredContacts.map((c) => {
                    const unwanted = isContactUnwanted(c)
                    const contactSightings = sightings.filter((s) => s.contact_id === c.id)
                    const isWatchlistOpen = expandedWatchlistId === c.id

                    return (
                      <div
                        key={c.id}
                        className={
                          'border rounded-xl p-4 space-y-3.5 ' +
                          (unwanted
                            ? 'bg-red-950/20 border-red-600/80 border-l-4 border-l-red-500'
                            : 'bg-neutral-950 border-neutral-800')
                        }
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${tierBadge(
                                  c.access_tier
                                )}`}
                              >
                                {c.access_tier}
                              </span>
                              {unwanted && c.alert_level && (
                                <span className="px-2.5 py-0.5 rounded-md border border-red-500/70 bg-red-950 text-red-200 text-xs font-extrabold uppercase">
                                  Allerta: {c.alert_level}
                                </span>
                              )}
                              {!unwanted && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${ndaBadge(
                                    c.nda_status
                                  )}`}
                                >
                                  NDA: {c.nda_status}
                                </span>
                              )}
                              <span className="text-xs text-neutral-400 font-medium">
                                {c.category}
                              </span>
                            </div>

                            <div className="text-base sm:text-lg font-bold text-white">
                              {c.full_name}
                              {c.organization && (
                                <span className="text-amber-300 font-medium">
                                  {' '}
                                  — {c.organization}
                                </span>
                              )}
                              {c.role_title && (
                                <span className="text-neutral-400 font-normal text-sm">
                                  {' '}
                                  ({c.role_title})
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-neutral-200 text-sm">
                              {c.phone && (
                                <a
                                  href={`tel:${c.phone.replace(/\s+/g, '')}`}
                                  className="inline-flex items-center gap-1.5 font-mono text-emerald-300 hover:text-emerald-200 underline decoration-emerald-700"
                                >
                                  <span className="text-neutral-400 font-sans">Tel:</span> {c.phone}
                                </a>
                              )}
                              {c.email && (
                                <a
                                  href={`mailto:${c.email}`}
                                  className="text-neutral-200 hover:text-white underline decoration-neutral-600"
                                >
                                  <span className="text-neutral-400">Email:</span> {c.email}
                                </a>
                              )}
                            </div>

                            {unwanted && (
                              <div className="pt-1 space-y-1 text-xs sm:text-sm">
                                {c.physical_description && (
                                  <div className="text-amber-200">
                                    <strong>Identificativi / Veicolo:</strong>{' '}
                                    {c.physical_description}
                                  </div>
                                )}
                                {c.known_locations && (
                                  <div className="text-red-200">
                                    <strong>Zone Habituali da Evitare:</strong> {c.known_locations}
                                  </div>
                                )}
                                {c.security_directive && (
                                  <div className="text-white bg-red-950/60 border border-red-800/80 rounded-lg px-3 py-1.5 mt-1">
                                    <strong>Disposizione Sicurezza:</strong>{' '}
                                    {c.security_directive}
                                  </div>
                                )}
                              </div>
                            )}

                            {c.relationship_notes && (
                              <div className="text-neutral-300 italic text-sm">
                                {c.relationship_notes}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                            {unwanted && (
                              <button
                                type="button"
                                onClick={() => toggleWatchlistDrawer(c)}
                                className={
                                  'min-h-[38px] text-xs font-extrabold uppercase px-3 py-1.5 rounded-lg border transition ' +
                                  (isWatchlistOpen
                                    ? 'bg-red-600 text-white border-red-400'
                                    : 'bg-red-950/80 hover:bg-red-900 text-red-200 border-red-600')
                                }
                              >
                                {isWatchlistOpen
                                  ? 'Chiudi Spostamenti'
                                  : `Spostamenti (${contactSightings.length})`}
                              </button>
                            )}

                            <select
                              aria-label="Livello contatto"
                              value={c.access_tier}
                              onChange={(e) =>
                                handleUpdateContactTier(
                                  c,
                                  e.target.value as ContactAccessTier
                                )
                              }
                              className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold rounded-lg px-3 py-1.5"
                            >
                              <option value="ACCESSO DIRETTO">Accesso Diretto</option>
                              <option value="FILTRO SEGRETERIA">Filtro Segreteria</option>
                              <option value="RISERVATO / BLOCCO">Riservato / Blocco</option>
                              <option value="NON GRADITO / DIVIETO ACCESSO">
                                Non Gradito / Divieto Accesso
                              </option>
                            </select>

                            <button
                              type="button"
                              onClick={() => handleEditContact(c)}
                              className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                            >
                              Modifica
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteContact(c)}
                              className="min-h-[38px] bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-800 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                            >
                              Elimina
                            </button>
                          </div>
                        </div>

                        {/* Drawer Monitoraggio Spostamenti & Avvistamenti Soggetto Non Gradito */}
                        {unwanted && isWatchlistOpen && (
                          <div className="border-t border-red-800/70 pt-3.5 space-y-3.5 bg-neutral-950/80 rounded-xl p-3.5 sm:p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-extrabold uppercase tracking-wider text-red-300">
                                Registro Spostamenti &amp; Avvistamenti — {c.full_name}
                              </span>
                              <span className="text-[11px] text-neutral-400">
                                Tracciamento preventivo per evitare incroci con Dott. R.S.
                              </span>
                            </div>

                            <form
                              onSubmit={(e) => handleSaveSighting(e, c)}
                              className="p-3 rounded-lg border border-red-800/60 bg-neutral-900/90 space-y-3 text-xs"
                            >
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                  <label className="block uppercase font-semibold text-neutral-300 mb-1">
                                    Luogo / Area Rilevata *
                                  </label>
                                  {sites.length > 0 && (
                                    <select
                                      aria-label="Sede vicina rilevamento"
                                      value=""
                                      onChange={(e) => {
                                        const s = sites.find((item) => item.id === e.target.value)
                                        if (s) {
                                          setSightingArea(`Nei pressi di [${s.callsign}] ${s.name}`)
                                        }
                                      }}
                                      className="w-full mb-1.5 bg-neutral-950 border border-neutral-700 rounded p-1.5 text-amber-300"
                                    >
                                      <option value="">-- Seleziona vicinanza Sede R.S. --</option>
                                      {sites.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          [{s.callsign}] {s.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <input
                                    type="text"
                                    required
                                    value={sightingArea}
                                    onChange={(e) => setSightingArea(e.target.value)}
                                    placeholder="Es. Viale Europa / Hall Hotel / Aeroporto FCO"
                                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2 text-white"
                                  />
                                </div>

                                <div>
                                  <label className="block uppercase font-semibold text-neutral-300 mb-1">
                                    Spostamento / Direzione / Condotta *
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={sightingDetails}
                                    onChange={(e) => setSightingDetails(e.target.value)}
                                    placeholder="Es. Avvistato in sosta davanti varco, poi diretto verso centro"
                                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2 text-white"
                                  />
                                </div>

                                <div>
                                  <label className="block uppercase font-semibold text-neutral-300 mb-1">
                                    Livello Prossimità &amp; Orario *
                                  </label>
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={sightingRisk}
                                      onChange={(e) => {
                                        const val = e.target.value as
                                          | 'MONITORAGGIO'
                                          | 'ATTENZIONE'
                                          | 'ALLERTA_PROSSIMITA'
                                        setSightingRisk(val)
                                        if (val === 'ALLERTA_PROSSIMITA') {
                                          setSightingNotifyTelegram(true)
                                        }
                                      }}
                                      className="bg-neutral-950 border border-neutral-700 rounded-lg p-2 text-white"
                                    >
                                      <option value="MONITORAGGIO">Monitoraggio</option>
                                      <option value="ATTENZIONE">Attenzione</option>
                                      <option value="ALLERTA_PROSSIMITA">Allerta Prossimità</option>
                                    </select>
                                    <input
                                      type="datetime-local"
                                      value={sightingObservedAt}
                                      onChange={(e) => setSightingObservedAt(e.target.value)}
                                      className="bg-neutral-950 border border-neutral-700 rounded-lg p-2 text-white"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                                <div className="flex flex-wrap items-center gap-3">
                                  <input
                                    type="text"
                                    value={sightingVehicle}
                                    onChange={(e) => setSightingVehicle(e.target.value)}
                                    placeholder="Veicolo / Targa osservata (opzionale)"
                                    className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-white w-64"
                                  />
                                  <label className="inline-flex items-center gap-1.5 text-red-200 cursor-pointer select-none font-semibold">
                                    <input
                                      type="checkbox"
                                      checked={sightingNotifyTelegram}
                                      onChange={(e) =>
                                        setSightingNotifyTelegram(e.target.checked)
                                      }
                                      className="accent-red-500"
                                    />
                                    Invia Alert Telegram immediato a Scorta &amp; Comando
                                  </label>
                                </div>

                                <button
                                  type="submit"
                                  disabled={savingSighting}
                                  className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold uppercase transition disabled:opacity-50"
                                >
                                  {savingSighting
                                    ? 'Registrazione...'
                                    : '+ Registra Spostamento'}
                                </button>
                              </div>
                            </form>

                            {contactSightings.length > 0 ? (
                              <div className="divide-y divide-neutral-800 border border-neutral-800 rounded-lg overflow-hidden">
                                {contactSightings.map((s) => (
                                  <div
                                    key={s.id}
                                    className="p-2.5 bg-neutral-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span
                                          className={
                                            'px-2 py-0.5 rounded font-bold uppercase text-[10px] ' +
                                            (s.risk_assessment === 'ALLERTA_PROSSIMITA'
                                              ? 'bg-red-600 text-white'
                                              : s.risk_assessment === 'ATTENZIONE'
                                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                              : 'bg-neutral-800 text-neutral-300')
                                          }
                                        >
                                          {s.risk_assessment.replace('_', ' ')}
                                        </span>
                                        <span className="font-bold text-white">
                                          {s.location_area}
                                        </span>
                                      </div>
                                      <div className="text-neutral-200">{s.movement_details}</div>
                                      {s.vehicle_info && (
                                        <div className="text-amber-300">
                                          Mezzo/Dettagli: {s.vehicle_info}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0">
                                      <div className="text-neutral-400 sm:text-right">
                                        <div>{formatDateTime(s.observed_at)}</div>
                                        {s.reported_by_name && (
                                          <div className="text-[11px] text-neutral-500">
                                            {s.reported_by_name}
                                          </div>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSighting(s.id)}
                                        className={
                                          'px-2 py-1 rounded border text-[11px] font-semibold uppercase ' +
                                          (confirmDeleteSightingId === s.id
                                            ? 'bg-red-600 text-white border-red-400'
                                            : 'bg-neutral-950 text-neutral-400 hover:text-red-300 border-neutral-800')
                                        }
                                      >
                                        {confirmDeleteSightingId === s.id ? 'Conferma?' : 'Elimina'}
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-neutral-500">
                                Nessuno spostamento o avvistamento registrato per questo soggetto.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
                  Nessun contatto trovato in rubrica per il filtro selezionato.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
