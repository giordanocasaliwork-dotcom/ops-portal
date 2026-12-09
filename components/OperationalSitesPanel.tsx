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

interface OperationalSitesPanelProps {
  userEmail: string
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

export default function OperationalSitesPanel({
  userEmail,
  onAuditUpdated,
}: OperationalSitesPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const siteFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [sites, setSites] = useState<OperationalSite[]>([])
  const [contacts, setContacts] = useState<ExecutiveContactOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [siteSearch, setSiteSearch] = useState('')
  const [siteCategoryFilter, setSiteCategoryFilter] = useState<string>('TUTTE')
  const [groupSitesByCategory, setGroupSitesByCategory] = useState(true)
  const [showSiteForm, setShowSiteForm] = useState(false)
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null)
  const [siteCallsign, setSiteCallsign] = useState('')
  const [siteName, setSiteName] = useState('')
  const [siteAddress, setSiteAddress] = useState('')
  const [siteType, setSiteType] = useState<string>('Sedi Lavorative')
  const [siteMapsUrl, setSiteMapsUrl] = useState('')
  const [siteNotes, setSiteNotes] = useState('')
  const [siteGkLevel, setSiteGkLevel] = useState<string>('')
  const [siteGkRules, setSiteGkRules] = useState<string>('')
  const [siteGkContactIds, setSiteGkContactIds] = useState<string[]>([])

  const loadSitesData = useCallback(async () => {
    const [sitesRes, contactsExtRes] = await Promise.all([
      supabase.from('operational_sites').select('*').order('callsign', { ascending: true }),
      supabase
        .from('executive_contacts')
        .select('id, full_name, organization, role_title, access_tier, is_unwanted')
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
    loadSitesData()
  }, [loadSitesData])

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

  const toggleGkContactSelection = (contactId: string) => {
    setSiteGkContactIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
    )
  }

  const resetSiteForm = () => {
    setEditingSiteId(null)
    setSiteCallsign('')
    setSiteName('')
    setSiteAddress('')
    setSiteType('Sedi Lavorative')
    setSiteMapsUrl('')
    setSiteNotes('')
    setSiteGkLevel('')
    setSiteGkRules('')
    setSiteGkContactIds([])
    setShowSiteForm(false)
  }

  const handleEditSite = (site: OperationalSite) => {
    setError(null)
    const normalized = normalizeSiteCategory(site.site_type)
    setEditingSiteId(site.id)
    setSiteCallsign(site.callsign)
    setSiteName(site.name)
    setSiteAddress(site.address)
    setSiteType(normalized)
    setSiteMapsUrl(site.maps_url || '')
    setSiteNotes(site.notes || '')
    if (isSiteGatekeepingEligible(normalized)) {
      setSiteGkLevel(site.gatekeeping_level || '')
      setSiteGkRules(site.gatekeeping_rules || '')
      setSiteGkContactIds(
        Array.isArray(site.gatekeeping_contact_ids) ? [...site.gatekeeping_contact_ids] : []
      )
    } else {
      setSiteGkLevel('')
      setSiteGkRules('')
      setSiteGkContactIds([])
    }
    setShowSiteForm(true)
    setTimeout(() => {
      siteFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const cleanCallsign = siteCallsign.trim().toUpperCase()
      const eligible = isSiteGatekeepingEligible(siteType)

      const payload = {
        callsign: cleanCallsign,
        name: siteName.trim(),
        address: siteAddress.trim(),
        site_type: siteType,
        maps_url: siteMapsUrl.trim() || null,
        notes: siteNotes.trim() || null,
        gatekeeping_level: eligible ? siteGkLevel.trim() || null : null,
        gatekeeping_rules: eligible ? siteGkRules.trim() || null : null,
        gatekeeping_contact_ids: eligible ? siteGkContactIds : [],
      }

      if (editingSiteId) {
        const { error: updErr } = await supabase
          .from('operational_sites')
          .update(payload)
          .eq('id', editingSiteId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SITE_UPDATE: [${cleanCallsign}] ${siteName.trim()}`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('operational_sites').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SITE_ADD: [${cleanCallsign}] ${siteName.trim()}`,
            status: 'SUCCESS',
          },
        ])
      }

      resetSiteForm()
      await loadSitesData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio sede / callsign.'))
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteSite = async (site: OperationalSite) => {
    const { error: delErr } = await supabase
      .from('operational_sites')
      .delete()
      .eq('id', site.id)

    if (delErr) {
      setError('Errore eliminazione sede.')
      return
    }

    if (editingSiteId === site.id) resetSiteForm()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `SITE_DELETE: [${site.callsign}] ${site.name}`,
        status: 'SUCCESS',
      },
    ])

    await loadSitesData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const filteredSites = sites.filter((s) => {
    const normalized = normalizeSiteCategory(s.site_type)
    if (siteCategoryFilter !== 'TUTTE' && normalized !== siteCategoryFilter) return false
    if (!siteSearch.trim()) return true
    const q = siteSearch.toLowerCase()
    const hay = `${s.callsign} ${s.name} ${s.address} ${normalized} ${s.notes || ''} ${
      s.gatekeeping_rules || ''
    }`.toLowerCase()
    return hay.includes(q)
  })

  const groupedSites = useMemo(() => {
    const groups: { category: string; items: OperationalSite[] }[] = []
    for (const cat of SITE_CATEGORIES) {
      const items = filteredSites.filter((s) => normalizeSiteCategory(s.site_type) === cat)
      if (items.length > 0) {
        groups.push({ category: cat, items })
      }
    }
    return groups
  }, [filteredSites])

  const siteCountByCategory = (cat: string) => {
    return sites.filter((s) => normalizeSiteCategory(s.site_type) === cat).length
  }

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
      return 'bg-amber-950/85 text-amber-300 border-amber-600'
    }
    if (level.includes('VIP') || level.includes('FAST TRACK')) {
      return 'bg-sky-950/85 text-sky-300 border-sky-600'
    }
    return 'bg-emerald-950/85 text-emerald-300 border-emerald-600'
  }

  const siteTypeBadge = (rawType: string) => {
    const type = normalizeSiteCategory(rawType)
    if (type === 'FFOO') {
      return 'bg-sky-950/80 text-sky-300 border-sky-700'
    }
    if (type === 'DEA') {
      return 'bg-red-950/80 text-red-300 border-red-700'
    }
    if (type === 'Residenze') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
    }
    if (type === 'Aeroporti' || type === 'Porti' || type === 'Stazioni Ferroviarie') {
      return 'bg-indigo-950/80 text-indigo-300 border-indigo-600'
    }
    if (type === 'Sedi Esterne / Trasferte') {
      return 'bg-amber-950/80 text-amber-300 border-amber-700'
    }
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  const renderSiteCard = (s: OperationalSite) => {
    const normalizedCat = normalizeSiteCategory(s.site_type)
    const eligibleGk = isSiteGatekeepingEligible(s.site_type)
    const linkedContacts = eligibleGk ? getSiteLinkedContacts(s) : []

    return (
      <div
        key={s.id}
        className="bg-neutral-950 border border-indigo-900/50 rounded-xl p-4 flex flex-col justify-between gap-3"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-400 text-neutral-950 font-mono text-xs font-bold uppercase">
              {s.callsign}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${siteTypeBadge(
                s.site_type
              )}`}
            >
              {normalizedCat}
            </span>
            {eligibleGk && s.gatekeeping_level && (
              <span
                className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${gkLevelBadge(
                  s.gatekeeping_level
                )}`}
              >
                {s.gatekeeping_level}
              </span>
            )}
          </div>

          <div className="text-base sm:text-lg font-bold text-white">{s.name}</div>

          <div className="flex flex-wrap items-center gap-2 text-neutral-200">
            <span>{s.address}</span>
            <a
              href={getSiteMapsHref(s)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs uppercase font-bold px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-indigo-300 border border-indigo-700/70 transition"
            >
              Maps ↗
            </a>
          </div>

          {s.notes && (
            <div className="text-neutral-300 italic text-xs sm:text-sm">{s.notes}</div>
          )}

          {eligibleGk && (s.gatekeeping_rules || linkedContacts.length > 0) && (
            <div className="mt-2 p-2.5 bg-neutral-900/90 border border-indigo-800/50 rounded-lg space-y-1.5 text-xs">
              <div className="uppercase font-bold text-indigo-300">
                Protocollo Gatekeeping Sito:
              </div>
              {s.gatekeeping_rules && (
                <div className="text-neutral-200 whitespace-pre-line">{s.gatekeeping_rules}</div>
              )}
              {linkedContacts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {linkedContacts.map((c) => (
                    <span
                      key={c.id}
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${tierBadge(
                        c.access_tier
                      )}`}
                    >
                      {c.full_name} ({c.access_tier})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-800/80 pt-2.5">
          <button
            type="button"
            onClick={() => handleEditSite(s)}
            className="min-h-[34px] px-3 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase"
          >
            Modifica
          </button>
          <button
            type="button"
            onClick={() => handleDeleteSite(s)}
            className="min-h-[34px] px-3 py-1 rounded-md bg-neutral-900 hover:bg-red-950/70 border border-neutral-800 hover:border-red-800 text-neutral-400 hover:text-red-300 text-xs font-semibold uppercase"
          >
            Elimina
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        'bg-indigo-950/20 border border-indigo-800/70 border-t-2 border-t-indigo-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-indigo-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="px-3 py-1 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              REGISTRO SEDI &amp; LUOGHI ({sites.length})
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen(!isPanelOpen)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-indigo-800/70 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            Anagrafica callsign, sedi lavorative, residenze, presidi FFOO, DEA ospedalieri, hub e link diretti Maps
          </p>
        </div>

        {isPanelOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (showSiteForm) {
                  resetSiteForm()
                } else {
                  setEditingSiteId(null)
                  setShowSiteForm(true)
                }
              }}
              className="min-h-[38px] bg-indigo-400 hover:bg-indigo-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showSiteForm ? 'Chiudi Modulo' : '+ Nuova Sede / Luogo'}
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

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={siteSearch}
                onChange={(e) => setSiteSearch(e.target.value)}
                placeholder="Cerca callsign, nome luogo, indirizzo..."
                className="bg-neutral-950 border border-indigo-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-indigo-400"
              />

              <button
                type="button"
                onClick={() => setGroupSitesByCategory(!groupSitesByCategory)}
                className={
                  'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase border transition font-semibold ' +
                  (groupSitesByCategory
                    ? 'bg-indigo-950/80 text-indigo-300 border-indigo-500'
                    : 'bg-neutral-950 text-neutral-300 border-indigo-900/60 hover:border-indigo-500/70')
                }
              >
                {groupSitesByCategory ? 'Vista Raggruppata: ON' : 'Vista Raggruppata: OFF'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSiteCategoryFilter('TUTTE')}
              className={
                'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                (siteCategoryFilter === 'TUTTE'
                  ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                  : 'bg-neutral-950 text-neutral-300 border-indigo-900/60 hover:border-indigo-500/70')
              }
            >
              Tutte ({sites.length})
            </button>

            {SITE_CATEGORIES.map((cat) => {
              const count = siteCountByCategory(cat)
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSiteCategoryFilter(cat)}
                  className={
                    'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                    (siteCategoryFilter === cat
                      ? 'bg-indigo-400 text-neutral-950 border-indigo-400 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-indigo-900/60 hover:border-indigo-500/70')
                  }
                >
                  {cat} ({count})
                </button>
              )
            })}
          </div>

          {showSiteForm && (
            <form
              ref={siteFormRef}
              onSubmit={handleSaveSite}
              className="p-4 sm:p-5 bg-neutral-950 border border-indigo-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-indigo-300 font-bold">
                  {editingSiteId
                    ? 'Modifica Sede / Luogo Operativo'
                    : 'Registrazione Nuova Sede / Luogo nel Registro'}
                </div>
                <button
                  type="button"
                  onClick={resetSiteForm}
                  className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                >
                  Chiudi Modulo
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Callsign Sito *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteCallsign}
                    onChange={(e) => setSiteCallsign(e.target.value.toUpperCase())}
                    placeholder="Es. HQ-EUR / RES-S / DEA-RM"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 font-mono text-base sm:text-sm text-white uppercase"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Denominazione Sede / Luogo *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="Es. Polo Ospedaliero / Sede Direzionale"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Categoria / Tipologia *
                  </label>
                  <select
                    value={siteType}
                    onChange={(e) => setSiteType(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {SITE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Indirizzo Esatto / Coordinate GPS *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteAddress}
                    onChange={(e) => setSiteAddress(e.target.value)}
                    placeholder="Es. Piazza Luigi Sturzo, 15, Roma"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Link Diretto Google Maps (Opzionale — altrimenti generato dall&apos;indirizzo)
                  </label>
                  <input
                    type="url"
                    value={siteMapsUrl}
                    onChange={(e) => setSiteMapsUrl(e.target.value)}
                    placeholder="https://maps.google.com/..."
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Note Sicurezza / Portineria / Accessi
                  </label>
                  <input
                    type="text"
                    value={siteNotes}
                    onChange={(e) => setSiteNotes(e.target.value)}
                    placeholder="Es. Reception piano terra, varco carraio laterale, pronto soccorso H24"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              {isSiteGatekeepingEligible(siteType) && (
                <div className="p-4 bg-neutral-900/90 border border-indigo-700/60 rounded-xl space-y-3.5">
                  <div className="text-xs uppercase font-bold text-indigo-300">
                    Protocollo Gatekeeping Associato al Luogo (Opzionale)
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Livello Gatekeeping Sito
                      </label>
                      <select
                        value={siteGkLevel}
                        onChange={(e) => setSiteGkLevel(e.target.value)}
                        className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="">-- Nessun protocollo specifico --</option>
                        {GATEKEEPING_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Regole Filtro Varchi / Reception / Concierge
                      </label>
                      <input
                        type="text"
                        value={siteGkRules}
                        onChange={(e) => setSiteGkRules(e.target.value)}
                        placeholder="Es. Solo accreditati; ingresso VIP dedicato; filtro portineria"
                        className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  {contacts.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs uppercase text-neutral-400 font-semibold">
                        Associa Contatti dalla Rubrica a questo Luogo
                      </label>
                      <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg">
                        {contacts.map((c) => {
                          const checked = siteGkContactIds.includes(c.id)
                          const unwanted = isContactUnwanted(c)
                          return (
                            <label
                              key={c.id}
                              className={
                                'inline-flex items-center gap-2 px-2.5 py-1 rounded-md border cursor-pointer text-xs ' +
                                (unwanted
                                  ? 'bg-red-950/50 border-red-600 text-red-200 font-bold'
                                  : checked
                                  ? 'bg-indigo-950/50 border-indigo-400 text-indigo-200 font-semibold'
                                  : 'bg-neutral-900 border-neutral-800 text-neutral-300')
                              }
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleGkContactSelection(c.id)}
                                className="accent-indigo-400"
                              />
                              <span>
                                {c.full_name} ({c.access_tier})
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={resetSiteForm}
                  className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[40px] bg-indigo-400 hover:bg-indigo-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {loading
                    ? 'Salvataggio...'
                    : editingSiteId
                    ? 'Aggiorna Sede'
                    : 'Salva nel Registro'}
                </button>
              </div>
            </form>
          )}

          {filteredSites.length > 0 ? (
            groupSitesByCategory && siteCategoryFilter === 'TUTTE' ? (
              <div className="space-y-5">
                {groupedSites.map((group) => (
                  <div key={group.category} className="space-y-2.5">
                    <div className="flex items-center gap-2 border-b border-indigo-900/50 pb-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${siteTypeBadge(
                          group.category
                        )}`}
                      >
                        {group.category}
                      </span>
                      <span className="text-xs font-mono text-neutral-400">
                        ({group.items.length})
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                      {group.items.map(renderSiteCard)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                {filteredSites.map(renderSiteCard)}
              </div>
            )
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-indigo-900/60 rounded-xl">
              Nessuna sede trovata per questa categoria o ricerca.
            </div>
          )}
        </>
      )}
    </div>
  )
}
