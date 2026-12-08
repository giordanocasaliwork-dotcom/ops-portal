'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ExecutiveContactOption {
  id: string
  full_name: string
  organization: string | null
  role_title: string | null
  access_tier:
    | 'ACCESSO DIRETTO'
    | 'FILTRO SEGRETERIA'
    | 'RISERVATO / BLOCCO'
    | 'NON GRADITO / DIVIETO ACCESSO'
  is_unwanted?: boolean
  alert_level?: 'BASSO' | 'MEDIO' | 'ALTO' | 'CRITICO' | null
  physical_description?: string | null
  known_locations?: string | null
  security_directive?: string | null
}

export interface OperationalSite {
  id: string
  created_at: string
  callsign: string
  name: string
  address: string
  site_type: string
  maps_url?: string | null
  notes: string | null
  gatekeeping_level?: string | null
  gatekeeping_rules?: string | null
  gatekeeping_contact_ids?: string[] | null
}

interface GatekeepingPanelProps {
  userEmail: string
  onAuditUpdated?: () => void
}

const GATEKEEPING_ELIGIBLE_CATEGORIES = [
  'Sedi Lavorative',
  'Residenze',
  'Sedi Esterne / Trasferte',
  'Hotel / Ristoranti',
  'Aeroporti',
  'Porti',
  'Stazioni Ferroviarie',
] as const

const GATEKEEPING_LEVELS = [
  'ACCESSO CONTROLLATO / ACCREDITO',
  'ACCESSO RISTRETTO / SCORTA',
  'PROTOCOLLO VIP / FAST TRACK',
  'INTERDIZIONE / SOLO AUTORIZZATI',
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

function isSiteGatekeepingEligible(rawType: string): boolean {
  const normalized = normalizeSiteCategory(rawType)
  return (GATEKEEPING_ELIGIBLE_CATEGORIES as readonly string[]).includes(normalized)
}

function isContactUnwanted(c: ExecutiveContactOption): boolean {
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

export default function GatekeepingPanel({
  userEmail,
  onAuditUpdated,
}: GatekeepingPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const gkFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [sites, setSites] = useState<OperationalSite[]>([])
  const [contacts, setContacts] = useState<ExecutiveContactOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [gkSearch, setGkSearch] = useState('')
  const [gkCategoryFilter, setGkCategoryFilter] = useState<string>('TUTTE')
  const [gkStatusFilter, setGkStatusFilter] = useState<'TUTTE' | 'CONFIGURATE' | 'DA CONFIGURARE'>(
    'TUTTE'
  )
  const [editingGkSiteId, setEditingGkSiteId] = useState<string | null>(null)
  const [gkLevelInput, setGkLevelInput] = useState<string>('')
  const [gkRulesInput, setGkRulesInput] = useState<string>('')
  const [gkContactIdsInput, setGkContactIdsInput] = useState<string[]>([])

  const loadGatekeepingData = useCallback(async () => {
    const [sitesRes, contactsExtRes] = await Promise.all([
      supabase.from('operational_sites').select('*').order('callsign', { ascending: true }),
      supabase
        .from('executive_contacts')
        .select(
          'id, full_name, organization, role_title, access_tier, is_unwanted, alert_level, physical_description, known_locations, security_directive'
        )
        .order('full_name', { ascending: true }),
    ])

    if (sitesRes.data) {
      setSites(sitesRes.data as OperationalSite[])
    }

    if (contactsExtRes.data) {
      setContacts(contactsExtRes.data as ExecutiveContactOption[])
    } else if (contactsExtRes.error) {
      const fallbackRes = await supabase
        .from('executive_contacts')
        .select('id, full_name, organization, role_title, access_tier')
        .order('full_name', { ascending: true })
      if (fallbackRes.data) {
        setContacts(fallbackRes.data as ExecutiveContactOption[])
      }
    }
  }, [supabase])

  useEffect(() => {
    loadGatekeepingData()
  }, [loadGatekeepingData])

  const unwantedContacts = useMemo(
    () => contacts.filter((c) => isContactUnwanted(c)),
    [contacts]
  )

  const getSiteMapsHref = (site: OperationalSite) => {
    if (site.maps_url && site.maps_url.trim().startsWith('http')) {
      return site.maps_url.trim()
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`
  }

  const getSiteLinkedContacts = (site: OperationalSite): ExecutiveContactOption[] => {
    const ids = Array.isArray(site.gatekeeping_contact_ids) ? site.gatekeeping_contact_ids : []
    if (ids.length === 0) return []
    return contacts.filter((c) => ids.includes(c.id))
  }

  const openGkEditorForSite = (site: OperationalSite) => {
    if (!isSiteGatekeepingEligible(site.site_type)) return
    setError(null)
    setEditingGkSiteId(site.id)
    setGkLevelInput(site.gatekeeping_level || 'ACCESSO CONTROLLATO / ACCREDITO')
    setGkRulesInput(site.gatekeeping_rules || '')
    setGkContactIdsInput(
      Array.isArray(site.gatekeeping_contact_ids) ? [...site.gatekeeping_contact_ids] : []
    )
    setTimeout(() => {
      gkFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const closeGkEditor = () => {
    setEditingGkSiteId(null)
    setGkLevelInput('')
    setGkRulesInput('')
    setGkContactIdsInput([])
  }

  const toggleGkContactSelection = (contactId: string) => {
    setGkContactIdsInput((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
    )
  }

  const handleSaveSiteGatekeeping = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingGkSiteId) return
    const targetSite = sites.find((s) => s.id === editingGkSiteId)
    if (!targetSite || !isSiteGatekeepingEligible(targetSite.site_type)) return

    setLoading(true)
    setError(null)

    try {
      const payload = {
        gatekeeping_level: gkLevelInput.trim() || null,
        gatekeeping_rules: gkRulesInput.trim() || null,
        gatekeeping_contact_ids: gkContactIdsInput,
      }

      const { error: updErr } = await supabase
        .from('operational_sites')
        .update(payload)
        .eq('id', editingGkSiteId)

      if (updErr) throw updErr

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `SITE_GATEKEEPING_UPDATE: [${targetSite.callsign}] ${targetSite.name}`,
          status: 'SUCCESS',
        },
      ])

      closeGkEditor()
      await loadGatekeepingData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio protocollo gatekeeping della sede.'))
    } finally {
      setLoading(false)
    }
  }

  const gatekeepingEligibleSites = useMemo(
    () => sites.filter((s) => isSiteGatekeepingEligible(s.site_type)),
    [sites]
  )

  const configuredGkSitesCount = useMemo(
    () =>
      gatekeepingEligibleSites.filter(
        (s) =>
          Boolean(s.gatekeeping_level) ||
          Boolean(s.gatekeeping_rules) ||
          (Array.isArray(s.gatekeeping_contact_ids) && s.gatekeeping_contact_ids.length > 0)
      ).length,
    [gatekeepingEligibleSites]
  )

  const filteredGatekeepingSites = gatekeepingEligibleSites.filter((s) => {
    const normalized = normalizeSiteCategory(s.site_type)
    if (gkCategoryFilter !== 'TUTTE' && normalized !== gkCategoryFilter) return false

    const isConfigured =
      Boolean(s.gatekeeping_level) ||
      Boolean(s.gatekeeping_rules) ||
      (Array.isArray(s.gatekeeping_contact_ids) && s.gatekeeping_contact_ids.length > 0)

    if (gkStatusFilter === 'CONFIGURATE' && !isConfigured) return false
    if (gkStatusFilter === 'DA CONFIGURARE' && isConfigured) return false

    if (!gkSearch.trim()) return true
    const q = gkSearch.toLowerCase()
    const linkedNames = getSiteLinkedContacts(s)
      .map((c) => `${c.full_name} ${c.organization || ''}`)
      .join(' ')
    const hay = `${s.callsign} ${s.name} ${s.address} ${normalized} ${
      s.gatekeeping_level || ''
    } ${s.gatekeeping_rules || ''} ${linkedNames}`.toLowerCase()
    return hay.includes(q)
  })

  const tierBadge = (tier: ExecutiveContactOption['access_tier']) => {
    if (tier === 'NON GRADITO / DIVIETO ACCESSO') {
      return 'bg-red-600/30 text-red-200 border-red-500 font-extrabold'
    }
    if (tier === 'ACCESSO DIRETTO') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
    }
    if (tier === 'RISERVATO / BLOCCO') {
      return 'bg-red-950/80 text-red-300 border-red-600'
    }
    return 'bg-amber-950/80 text-amber-300 border-amber-600'
  }

  const gkLevelBadge = (level?: string | null) => {
    if (!level) return 'bg-neutral-900 text-neutral-400 border-neutral-700'
    if (level.includes('INTERDIZIONE')) {
      return 'bg-red-950/85 text-red-300 border-red-600'
    }
    if (level.includes('RISTRETTO') || level.includes('SCORTA')) {
      return 'bg-orange-950/85 text-orange-300 border-orange-500'
    }
    if (level.includes('VIP') || level.includes('FAST TRACK')) {
      return 'bg-sky-950/85 text-sky-300 border-sky-600'
    }
    return 'bg-emerald-950/85 text-emerald-300 border-emerald-600'
  }

  const siteTypeBadge = (rawType: string) => {
    const type = normalizeSiteCategory(rawType)
    if (type === 'Residenze') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
    }
    if (type === 'Aeroporti' || type === 'Porti' || type === 'Stazioni Ferroviarie') {
      return 'bg-indigo-950/80 text-indigo-300 border-indigo-700'
    }
    if (type === 'Sedi Esterne / Trasferte') {
      return 'bg-amber-950/80 text-amber-300 border-amber-700'
    }
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  return (
    <div
      className={
        'bg-orange-950/20 border border-orange-800/70 border-t-2 border-t-orange-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-orange-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="px-3 py-1 rounded-md bg-orange-500/20 text-orange-300 border border-orange-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              GATEKEEPING SEDI ({configuredGkSitesCount}/{gatekeepingEligibleSites.length})
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            Protocolli di accesso, accredito varchi, disposizioni reception e soggetti interdetti per ogni sede o hub
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPanelOpen(!isPanelOpen)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-orange-800/70 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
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

          {/* Banner automatico Soggetti NON Graditi interdetti su TUTTE le sedi */}
          {unwantedContacts.length > 0 && (
            <div className="p-4 bg-red-950/45 border-2 border-red-600/80 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded bg-red-600 text-white text-xs font-extrabold uppercase tracking-wider">
                  Divieto di Accesso Permanente • Tutte le Sedi ({unwantedContacts.length})
                </span>
                <span className="text-xs text-red-200">
                  Respingere a qualsiasi varco/reception e segnalare immediatamente
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {unwantedContacts.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 rounded-lg bg-neutral-950/90 border border-red-800/70 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm text-white">{u.full_name}</span>
                      {u.alert_level && (
                        <span className="px-2 py-0.5 rounded bg-red-600/30 border border-red-500 text-red-200 font-bold uppercase text-[10px]">
                          Allerta {u.alert_level}
                        </span>
                      )}
                    </div>
                    {(u.organization || u.role_title) && (
                      <div className="text-neutral-300">
                        {[u.organization, u.role_title].filter(Boolean).join(' — ')}
                      </div>
                    )}
                    {u.physical_description && (
                      <div className="text-amber-200">
                        <strong>Identificativi / Mezzo:</strong> {u.physical_description}
                      </div>
                    )}
                    {u.security_directive && (
                      <div className="text-red-200">
                        <strong>Disposizione:</strong> {u.security_directive}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3.5 bg-neutral-950 border border-orange-800/50 rounded-xl text-xs sm:text-sm text-neutral-300">
            Il <strong>Gatekeeping per Luogo</strong> si applica esclusivamente a{' '}
            <span className="text-orange-300 font-semibold">
              Sedi Lavorative, Residenze, Sedi Esterne / Trasferte, Hotel / Ristoranti, Aeroporti, Porti e Stazioni Ferroviarie
            </span>{' '}
            (esclusi presidi FFOO e DEA).
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={gkSearch}
                onChange={(e) => setGkSearch(e.target.value)}
                placeholder="Cerca sede, callsign, regole o contatto..."
                className="bg-neutral-950 border border-orange-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-orange-400"
              />

              {(['TUTTE', 'CONFIGURATE', 'DA CONFIGURARE'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setGkStatusFilter(st)}
                  className={
                    'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                    (gkStatusFilter === st
                      ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
                  }
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGkCategoryFilter('TUTTE')}
              className={
                'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                (gkCategoryFilter === 'TUTTE'
                  ? 'bg-orange-400 text-neutral-950 border-orange-400 font-bold'
                  : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
              }
            >
              Tutte le Sedi Idonee ({gatekeepingEligibleSites.length})
            </button>

            {GATEKEEPING_ELIGIBLE_CATEGORIES.map((cat) => {
              const count = gatekeepingEligibleSites.filter(
                (s) => normalizeSiteCategory(s.site_type) === cat
              ).length
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGkCategoryFilter(cat)}
                  className={
                    'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                    (gkCategoryFilter === cat
                      ? 'bg-orange-400 text-neutral-950 border-orange-400 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
                  }
                >
                  {cat} ({count})
                </button>
              )
            })}
          </div>

          {editingGkSiteId && (() => {
            const targetSite = sites.find((s) => s.id === editingGkSiteId)
            if (!targetSite) return null

            return (
              <form
                ref={gkFormRef}
                onSubmit={handleSaveSiteGatekeeping}
                className="p-4 sm:p-5 bg-neutral-950 border border-orange-400 rounded-xl space-y-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs uppercase font-bold text-orange-400">
                      Configurazione Gatekeeping per Luogo
                    </span>
                    <div className="text-base font-bold text-white mt-0.5">
                      [{targetSite.callsign}] {targetSite.name} —{' '}
                      <span className="text-neutral-300 font-normal">{targetSite.address}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeGkEditor}
                    className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                  >
                    Chiudi Editor
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Livello Protocollo Gatekeeping *
                    </label>
                    <select
                      value={gkLevelInput}
                      onChange={(e) => setGkLevelInput(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                    >
                      {GATEKEEPING_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Disposizioni Reception / Portineria / Varchi / Concierge
                    </label>
                    <textarea
                      rows={3}
                      value={gkRulesInput}
                      onChange={(e) => setGkRulesInput(e.target.value)}
                      placeholder="Es. Accesso solo su pre-accredito Direzione; reception filtra chiamate e visite; varco carraio riservato."
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs uppercase text-neutral-400 font-semibold">
                    Soggetti dalla Rubrica Associati a questo Luogo (Accredito / Filtro / Blocco)
                  </label>
                  {contacts.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2.5 bg-neutral-900 border border-neutral-800 rounded-lg">
                      {contacts.map((c) => {
                        const checked = gkContactIdsInput.includes(c.id)
                        const unwanted = isContactUnwanted(c)
                        return (
                          <label
                            key={c.id}
                            className={
                              'flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition text-xs ' +
                              (unwanted
                                ? 'bg-red-950/35 border-red-700 text-red-100'
                                : checked
                                ? 'bg-orange-950/35 border-orange-500 text-white'
                                : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700')
                            }
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleGkContactSelection(c.id)}
                              className="mt-0.5 accent-orange-400 w-4 h-4 shrink-0"
                            />
                            <div className="space-y-0.5">
                              <div className="font-bold text-white">{c.full_name}</div>
                              {c.organization && (
                                <div className="text-neutral-400">{c.organization}</div>
                              )}
                              <span
                                className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-bold uppercase ${tierBadge(
                                  c.access_tier
                                )}`}
                              >
                                {c.access_tier}
                              </span>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-neutral-400">
                      Nessun contatto presente nella Rubrica Strategica.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={closeGkEditor}
                    className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[40px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                  >
                    {loading ? 'Salvataggio...' : 'Salva Gatekeeping Luogo'}
                  </button>
                </div>
              </form>
            )
          })()}

          {filteredGatekeepingSites.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
              {filteredGatekeepingSites.map((s) => {
                const normalizedCat = normalizeSiteCategory(s.site_type)
                const linkedContacts = getSiteLinkedContacts(s)
                const isConfigured =
                  Boolean(s.gatekeeping_level) ||
                  Boolean(s.gatekeeping_rules) ||
                  linkedContacts.length > 0

                return (
                  <div
                    key={s.id}
                    className={
                      'bg-neutral-950 border rounded-xl p-4 flex flex-col justify-between gap-3 ' +
                      (isConfigured ? 'border-orange-700/70' : 'border-neutral-800')
                    }
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-orange-400 text-neutral-950 font-mono text-xs font-bold uppercase">
                          {s.callsign}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${siteTypeBadge(
                            s.site_type
                          )}`}
                        >
                          {normalizedCat}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${gkLevelBadge(
                            s.gatekeeping_level
                          )}`}
                        >
                          {s.gatekeeping_level || 'GATEKEEPING NON IMPOSTATO'}
                        </span>
                      </div>

                      <div className="text-base sm:text-lg font-bold text-white">{s.name}</div>

                      <div className="flex flex-wrap items-center gap-2 text-neutral-300 text-xs sm:text-sm">
                        <span>{s.address}</span>
                        <a
                          href={getSiteMapsHref(s)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs uppercase font-bold px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 text-orange-300 border border-orange-700/70 transition"
                        >
                          Maps ↗
                        </a>
                      </div>

                      <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-lg space-y-2 text-xs sm:text-sm">
                        <div>
                          <div className="text-xs uppercase font-bold text-orange-400 mb-0.5">
                            Regole Accesso &amp; Filtro:
                          </div>
                          <div className="text-neutral-200 whitespace-pre-line">
                            {s.gatekeeping_rules ||
                              'Nessuna disposizione specifica inserita per questo luogo.'}
                          </div>
                        </div>

                        {linkedContacts.length > 0 && (
                          <div className="pt-1 border-t border-neutral-800">
                            <div className="text-xs uppercase font-bold text-neutral-400 mb-1.5">
                              Soggetti Associati al Luogo ({linkedContacts.length}):
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {linkedContacts.map((c) => (
                                <span
                                  key={c.id}
                                  className={`px-2 py-0.5 rounded border text-xs font-semibold ${tierBadge(
                                    c.access_tier
                                  )}`}
                                >
                                  {c.full_name} — {c.access_tier}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-neutral-800/80 pt-2.5">
                      <button
                        type="button"
                        onClick={() => openGkEditorForSite(s)}
                        className="min-h-[36px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs uppercase px-4 py-1.5 rounded-lg transition"
                      >
                        {isConfigured ? 'Modifica Gatekeeping' : 'Configura Gatekeeping'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-orange-900/60 rounded-xl">
              Nessuna sede idonea trovata per il filtro selezionato.
            </div>
          )}
        </>
      )}
    </div>
  )
}
