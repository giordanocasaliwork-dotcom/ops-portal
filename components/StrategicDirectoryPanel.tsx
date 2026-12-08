'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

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

interface StrategicDirectoryPanelProps {
  userEmail: string
  userId: string
  onAuditUpdated?: () => void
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

export default function StrategicDirectoryPanel({
  userEmail,
  userId,
  onAuditUpdated,
}: StrategicDirectoryPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const contactFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [contacts, setContacts] = useState<ExecutiveContact[]>([])
  const [sightings, setSightings] = useState<UnwantedContactSighting[]>([])
  const [sites, setSites] = useState<SiteOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const loadDirectoryData = useCallback(async () => {
    const [sitesRes, contactsRes, sightingsRes] = await Promise.all([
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

    if (sitesRes.data) {
      setSites(sitesRes.data as SiteOption[])
    }

    if (contactsRes.error) {
      setError('Errore caricamento Rubrica Strategica.')
    } else if (contactsRes.data) {
      setContacts(contactsRes.data as ExecutiveContact[])
    }

    if (!sightingsRes.error && sightingsRes.data) {
      setSightings(sightingsRes.data as UnwantedContactSighting[])
    }
  }, [supabase])

  useEffect(() => {
    loadDirectoryData()
  }, [loadDirectoryData])

  useEffect(() => {
    if (!confirmDeleteSightingId) return
    const timer = setTimeout(() => setConfirmDeleteSightingId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteSightingId])

  const unwantedContacts = useMemo(
    () => contacts.filter((c) => isContactUnwanted(c)),
    [contacts]
  )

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
      await loadDirectoryData()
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

    await loadDirectoryData()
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

    await loadDirectoryData()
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
      await loadDirectoryData()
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

  const tierBadge = (tier: ContactAccessTier) => {
    if (tier === 'NON GRADITO / DIVIETO ACCESSO') {
      return 'bg-red-600 text-white border-red-400 font-extrabold'
    }
    if (tier === 'ACCESSO DIRETTO') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
    }
    if (tier === 'RISERVATO / BLOCCO') {
      return 'bg-rose-950/80 text-rose-300 border-rose-600'
    }
    return 'bg-amber-950/80 text-amber-300 border-amber-600'
  }

  const ndaBadge = (nda: ExecutiveContact['nda_status']) => {
    if (nda === 'ATTIVO') return 'bg-sky-950/80 text-sky-300 border-sky-700'
    if (nda === 'IN CORSO') return 'bg-amber-950/60 text-amber-300 border-amber-700'
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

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
        'bg-rose-950/20 border border-rose-800/70 border-t-2 border-t-rose-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-rose-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="px-3 py-1 rounded-md bg-rose-500/20 text-rose-300 border border-rose-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              RUBRICA STRATEGICA &amp; WATCHLIST ({contacts.length})
            </h2>
            {unwantedContacts.length > 0 && (
              <span className="px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-extrabold uppercase">
                {unwantedContacts.length} NON GRADITI
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            Contatti direzionali, livelli di filtro, stato NDA, soggetti non graditi e tracciamento spostamenti
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                onClick={() => {
                  resetContactForm()
                  setContactTier('NON GRADITO / DIVIETO ACCESSO')
                  setContactCategory('Soggetto Non Gradito / Watchlist')
                  setShowContactForm(true)
                }}
                className="min-h-[38px] bg-red-600 hover:bg-red-500 text-white font-bold text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-lg transition"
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
                className="min-h-[38px] bg-rose-400 hover:bg-rose-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
              >
                {showContactForm ? 'Chiudi Modulo' : '+ Nuovo Contatto'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsPanelOpen(!isPanelOpen)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-rose-800/70 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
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

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Cerca nome, societa, targa, zone..."
                className="bg-neutral-950 border border-rose-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-rose-400"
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
                        : 'bg-rose-300 text-neutral-950 border-rose-300 font-bold'
                      : tab.id === 'NON GRADITO / DIVIETO ACCESSO'
                      ? 'bg-red-950/50 text-red-300 border-red-800 hover:border-red-500'
                      : 'bg-neutral-950 text-neutral-300 border-rose-900/60 hover:border-rose-500/70')
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {showContactForm && (
            <form
              ref={contactFormRef}
              onSubmit={handleSaveContact}
              className={
                'p-4 sm:p-5 bg-neutral-950 border rounded-xl space-y-4 text-sm ' +
                (isEditingUnwanted ? 'border-red-500' : 'border-rose-500/50')
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className={
                    'text-sm uppercase tracking-wider font-bold ' +
                    (isEditingUnwanted ? 'text-red-400' : 'text-rose-300')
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
                      : 'bg-rose-400 hover:bg-rose-300 text-neutral-950')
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
                        : 'bg-neutral-950 border-rose-900/50')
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
                            <span className="text-rose-300 font-medium">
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
                              className="inline-flex items-center gap-1.5 font-mono text-rose-300 hover:text-rose-200 underline decoration-rose-700"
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
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-rose-900/60 rounded-xl">
              Nessun contatto trovato in rubrica per il filtro selezionato.
            </div>
          )}
        </>
      )}
    </div>
  )
}
