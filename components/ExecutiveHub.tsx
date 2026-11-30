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

export interface VipPreference {
  id: string
  created_at: string
  category: string
  title: string
  details: string
  address?: string | null
  maps_url?: string | null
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

interface ExecutiveHubProps {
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

export default function ExecutiveHub({ userEmail, onAuditUpdated }: ExecutiveHubProps) {
  const supabase = useMemo(() => createClient(), [])
  const siteFormRef = useRef<HTMLFormElement | null>(null)
  const gkFormRef = useRef<HTMLFormElement | null>(null)
  const prefFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [activeTab, setActiveTab] = useState<'gatekeeping' | 'sites' | 'preferences'>(
    'gatekeeping'
  )
  const [sites, setSites] = useState<OperationalSite[]>([])
  const [contacts, setContacts] = useState<ExecutiveContactOption[]>([])
  const [preferences, setPreferences] = useState<VipPreference[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Stati Tab Gatekeeping per Luogo
  const [gkSearch, setGkSearch] = useState('')
  const [gkCategoryFilter, setGkCategoryFilter] = useState<string>('TUTTE')
  const [gkStatusFilter, setGkStatusFilter] = useState<'TUTTE' | 'CONFIGURATE' | 'DA CONFIGURARE'>(
    'TUTTE'
  )
  const [editingGkSiteId, setEditingGkSiteId] = useState<string | null>(null)
  const [gkLevelInput, setGkLevelInput] = useState<string>('')
  const [gkRulesInput, setGkRulesInput] = useState<string>('')
  const [gkContactIdsInput, setGkContactIdsInput] = useState<string[]>([])

  // Stati Tab Registro Sedi / Luoghi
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

  // Stati Tab Preferenze VIP
  const [prefCategoryFilter, setPrefCategoryFilter] = useState('TUTTE')
  const [showPrefForm, setShowPrefForm] = useState(false)
  const [editingPrefId, setEditingPrefId] = useState<string | null>(null)
  const [prefCategory, setPrefCategory] = useState('Protocollo & Sicurezza')
  const [prefTitle, setPrefTitle] = useState('')
  const [prefAddress, setPrefAddress] = useState('')
  const [prefMapsUrl, setPrefMapsUrl] = useState('')
  const [prefDetails, setPrefDetails] = useState('')

  const loadExecutiveData = useCallback(async () => {
    const [sitesRes, contactsExtRes, prefsRes] = await Promise.all([
      supabase.from('operational_sites').select('*').order('callsign', { ascending: true }),
      supabase
        .from('executive_contacts')
        .select(
          'id, full_name, organization, role_title, access_tier, is_unwanted, alert_level, physical_description, known_locations, security_directive'
        )
        .order('full_name', { ascending: true }),
      supabase.from('vip_preferences').select('*').order('category', { ascending: true }),
    ])

    if (sitesRes.data) setSites(sitesRes.data as OperationalSite[])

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

    if (prefsRes.data) setPreferences(prefsRes.data as VipPreference[])
  }, [supabase])

  useEffect(() => {
    loadExecutiveData()
  }, [loadExecutiveData])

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

  const getPrefMapsHref = (pref: VipPreference) => {
    if (pref.maps_url && pref.maps_url.trim().startsWith('http')) {
      return pref.maps_url.trim()
    }
    if (pref.address && pref.address.trim().length > 0) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        pref.address.trim()
      )}`
    }
    return null
  }

  const renderDetailsWithLinks = (text: string) => {
    const parts = text.split(/(https?:\/\/[^\s]+)/g)
    return parts.map((part, idx) => {
      if (/^https?:\/\//.test(part)) {
        return (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 underline decoration-emerald-700 break-all font-medium"
          >
            Apri Link Maps ↗
          </a>
        )
      }
      return <span key={idx}>{part}</span>
    })
  }

  const getSiteLinkedContacts = (site: OperationalSite): ExecutiveContactOption[] => {
    const ids = Array.isArray(site.gatekeeping_contact_ids) ? site.gatekeeping_contact_ids : []
    if (ids.length === 0) return []
    return contacts.filter((c) => ids.includes(c.id))
  }

  // Gestione rapida Gatekeeping su Tab dedicato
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

  const toggleGkContactSelection = (contactId: string, target: 'gkTab' | 'siteForm') => {
    if (target === 'gkTab') {
      setGkContactIdsInput((prev) =>
        prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
      )
    } else {
      setSiteGkContactIds((prev) =>
        prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
      )
    }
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
      await loadExecutiveData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio protocollo gatekeeping della sede.'))
    } finally {
      setLoading(false)
    }
  }

  // Gestione Registro Sedi / Luoghi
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
      await loadExecutiveData()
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
    if (editingGkSiteId === site.id) closeGkEditor()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `SITE_DELETE: [${site.callsign}] ${site.name}`,
        status: 'SUCCESS',
      },
    ])

    await loadExecutiveData()
    if (onAuditUpdated) onAuditUpdated()
  }

  // Gestione Preferenze VIP
  const resetPrefForm = () => {
    setEditingPrefId(null)
    setPrefCategory('Protocollo & Sicurezza')
    setPrefTitle('')
    setPrefAddress('')
    setPrefMapsUrl('')
    setPrefDetails('')
    setShowPrefForm(false)
  }

  const handleEditPreference = (pref: VipPreference) => {
    setError(null)
    setEditingPrefId(pref.id)
    setPrefCategory(pref.category || 'Protocollo & Sicurezza')
    setPrefTitle(pref.title)
    setPrefAddress(pref.address || '')
    setPrefMapsUrl(pref.maps_url || '')
    setPrefDetails(pref.details)
    setShowPrefForm(true)
    setTimeout(() => {
      prefFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSavePreference = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const payload = {
        category: prefCategory,
        title: prefTitle.trim(),
        address: prefAddress.trim() || null,
        maps_url: prefMapsUrl.trim() || null,
        details: prefDetails.trim(),
      }

      if (editingPrefId) {
        const { error: updErr } = await supabase
          .from('vip_preferences')
          .update(payload)
          .eq('id', editingPrefId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `VIP_PREF_UPDATE: ${prefTitle.trim()} (${prefCategory})`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('vip_preferences').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `VIP_PREF_ADD: ${prefTitle.trim()} (${prefCategory})`,
            status: 'SUCCESS',
          },
        ])
      }

      resetPrefForm()
      await loadExecutiveData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore salvataggio preferenza Direzione.'))
    } finally {
      setLoading(false)
    }
  }

  const handleDeletePreference = async (pref: VipPreference) => {
    const { error: delErr } = await supabase
      .from('vip_preferences')
      .delete()
      .eq('id', pref.id)

    if (delErr) {
      setError('Errore rimozione preferenza.')
      return
    }

    if (editingPrefId === pref.id) resetPrefForm()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `VIP_PREF_DELETE: ${pref.title}`,
        status: 'SUCCESS',
      },
    ])

    await loadExecutiveData()
    if (onAuditUpdated) onAuditUpdated()
  }

  // Filtri e conteggi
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

  const filteredPreferences = preferences.filter((p) =>
    prefCategoryFilter === 'TUTTE' ? true : p.category === prefCategoryFilter
  )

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
      return 'bg-indigo-950/80 text-indigo-300 border-indigo-700'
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
        className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-3"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-amber-400 text-neutral-950 font-mono text-xs font-bold uppercase">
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
              className="text-xs uppercase font-bold px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 transition"
            >
              Maps ↗
            </a>
          </div>

          {s.notes && (
            <div className="text-neutral-300 italic text-xs sm:text-sm">{s.notes}</div>
          )}

          {eligibleGk && (s.gatekeeping_rules || linkedContacts.length > 0) && (
            <div className="mt-2 p-2.5 bg-neutral-900/90 border border-amber-800/50 rounded-lg space-y-1.5 text-xs">
              <div className="uppercase font-bold text-amber-300">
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
          {eligibleGk && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('gatekeeping')
                openGkEditorForSite(s)
              }}
              className="min-h-[34px] px-3 py-1 rounded-md bg-amber-950/70 hover:bg-amber-900/80 border border-amber-700/80 text-amber-200 text-xs font-semibold uppercase"
            >
              Gatekeeping
            </button>
          )}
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
        'bg-neutral-900 border border-neutral-800 border-t-2 border-t-amber-500 rounded-xl p-4 sm:p-6 shadow-xl ' +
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
            <span className="px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 text-xs font-bold uppercase">
              Direzione &amp; Sicurezza
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Gatekeeping Sedi, Registro Luoghi &amp; Preferenze VIP
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Protocolli di accesso e filtro per ogni sede/hub, registro luoghi per categoria e standard permanenti Direzione
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('gatekeeping')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'gatekeeping'
                    ? 'bg-amber-400 text-neutral-950 border-amber-400'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                Gatekeeping Sedi ({configuredGkSitesCount}/{gatekeepingEligibleSites.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('sites')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'sites'
                    ? 'bg-amber-400 text-neutral-950 border-amber-400'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                Registro Sedi/Luoghi ({sites.length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('preferences')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'preferences'
                    ? 'bg-amber-400 text-neutral-950 border-amber-400'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                Preferenze VIP ({preferences.length})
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

          {/* TAB 1: GATEKEEPING PER LUOGO */}
          {activeTab === 'gatekeeping' && (
            <div className="space-y-4">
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

              <div className="p-3.5 bg-neutral-950 border border-amber-800/50 rounded-xl text-xs sm:text-sm text-neutral-300">
                Il <strong>Gatekeeping per Luogo</strong> si applica esclusivamente a{' '}
                <span className="text-amber-300 font-semibold">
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
                    className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-amber-400"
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
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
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
                      ? 'bg-amber-400 text-neutral-950 border-amber-400 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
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
                          ? 'bg-amber-400 text-neutral-950 border-amber-400 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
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
                    className="p-4 sm:p-5 bg-neutral-950 border border-amber-400 rounded-xl space-y-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs uppercase font-bold text-amber-400">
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
                                    ? 'bg-amber-950/35 border-amber-600 text-white'
                                    : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-neutral-700')
                                }
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleGkContactSelection(c.id, 'gkTab')}
                                  className="mt-0.5 accent-amber-400 w-4 h-4 shrink-0"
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
                        className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
                          (isConfigured ? 'border-amber-700/70' : 'border-neutral-800')
                        }
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-md bg-amber-400 text-neutral-950 font-mono text-xs font-bold uppercase">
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
                              className="text-xs uppercase font-bold px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 transition"
                            >
                              Maps ↗
                            </a>
                          </div>

                          <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-lg space-y-2 text-xs sm:text-sm">
                            <div>
                              <div className="text-xs uppercase font-bold text-amber-400 mb-0.5">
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
                            className="min-h-[36px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs uppercase px-4 py-1.5 rounded-lg transition"
                          >
                            {isConfigured ? 'Modifica Gatekeeping' : 'Configura Gatekeeping'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
                  Nessuna sede idonea trovata per il filtro selezionato.
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REGISTRO SEDI / LUOGHI */}
          {activeTab === 'sites' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={siteSearch}
                    onChange={(e) => setSiteSearch(e.target.value)}
                    placeholder="Cerca callsign, nome luogo, indirizzo..."
                    className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-amber-400"
                  />

                  <button
                    type="button"
                    onClick={() => setGroupSitesByCategory(!groupSitesByCategory)}
                    className={
                      'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase border transition font-semibold ' +
                      (groupSitesByCategory
                        ? 'bg-sky-950/80 text-sky-300 border-sky-600'
                        : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                    }
                  >
                    {groupSitesByCategory ? 'Vista Raggruppata: ON' : 'Vista Raggruppata: OFF'}
                  </button>
                </div>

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
                  className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition self-start md:self-auto shrink-0"
                >
                  {showSiteForm ? 'Chiudi Modulo' : '+ Nuova Sede / Luogo'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSiteCategoryFilter('TUTTE')}
                  className={
                    'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                    (siteCategoryFilter === 'TUTTE'
                      ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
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
                          ? 'bg-amber-400 text-neutral-950 border-amber-400 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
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
                  className="p-4 sm:p-5 bg-neutral-950 border border-amber-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-amber-400 font-bold">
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
                        placeholder="Es. HQ-EUR / RES-S / APT-FCO"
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
                        placeholder="Es. Seven Holding S.p.A. — Sede Principale"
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
                        placeholder="Es. Reception piano terra, varco carraio laterale, DEA Sant'Eugenio"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  {isSiteGatekeepingEligible(siteType) && (
                    <div className="p-4 bg-neutral-900/90 border border-amber-700/60 rounded-xl space-y-3.5">
                      <div className="text-xs uppercase font-bold text-amber-400">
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
                                      ? 'bg-amber-950/50 border-amber-500 text-amber-200 font-semibold'
                                      : 'bg-neutral-900 border-neutral-800 text-neutral-300')
                                  }
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleGkContactSelection(c.id, 'siteForm')}
                                    className="accent-amber-400"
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
                      className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
                        <div className="flex items-center gap-2 border-b border-neutral-800 pb-1.5">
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
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
                  Nessuna sede trovata per questa categoria o ricerca.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PREFERENZE VIP */}
          {activeTab === 'preferences' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      'TUTTE',
                      'Protocollo & Sicurezza',
                      'Viaggi & Voli',
                      'Hotel & Ospitalita',
                      'Food & Allergie',
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPrefCategoryFilter(cat)}
                      className={
                        'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                        (prefCategoryFilter === cat
                          ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                      }
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (showPrefForm) {
                      resetPrefForm()
                    } else {
                      setEditingPrefId(null)
                      setShowPrefForm(true)
                    }
                  }}
                  className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                >
                  {showPrefForm ? 'Chiudi Modulo' : '+ Nuova Preferenza'}
                </button>
              </div>

              {showPrefForm && (
                <form
                  ref={prefFormRef}
                  onSubmit={handleSavePreference}
                  className="p-4 sm:p-5 bg-neutral-950 border border-amber-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-amber-400 font-bold">
                      {editingPrefId
                        ? 'Modifica Standard / Preferenza Direzione'
                        : 'Nuovo Standard / Preferenza Permanente Direzione'}
                    </div>
                    <button
                      type="button"
                      onClick={resetPrefForm}
                      className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                    >
                      Chiudi Modulo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Area Operativa
                      </label>
                      <select
                        value={prefCategory}
                        onChange={(e) => setPrefCategory(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="Protocollo & Sicurezza">Protocollo &amp; Sicurezza</option>
                        <option value="Viaggi & Voli">Viaggi &amp; Voli</option>
                        <option value="Hotel & Ospitalita">Hotel &amp; Ospitalita</option>
                        <option value="Food & Allergie">Food &amp; Allergie</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Titolo / Voce *
                      </label>
                      <input
                        type="text"
                        required
                        value={prefTitle}
                        onChange={(e) => setPrefTitle(e.target.value)}
                        placeholder="Es. SITE SECURITY & EMERGENCY — [HQ-EUR] SEVEN HOLDING S.P.A."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Indirizzo / Luogo Collegato (Opzionale)
                      </label>
                      {sites.length > 0 && (
                        <select
                          aria-label="Importa sede registrata"
                          value=""
                          onChange={(e) => {
                            const selected = sites.find((s) => s.id === e.target.value)
                            if (selected) {
                              setPrefAddress(
                                `[${selected.callsign}] ${selected.name} — ${selected.address}`
                              )
                              if (selected.maps_url) {
                                setPrefMapsUrl(selected.maps_url)
                              }
                            }
                          }}
                          className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-amber-300"
                        >
                          <option value="">-- Importa da Registro Sedi/Luoghi --</option>
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              [{s.callsign}] {s.name} ({s.address})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={prefAddress}
                        onChange={(e) => setPrefAddress(e.target.value)}
                        placeholder="Es. Piazza Luigi Sturzo, 15, Roma"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Link Diretto Google Maps (Opzionale — altrimenti generato dall&apos;indirizzo)
                      </label>
                      <input
                        type="url"
                        value={prefMapsUrl}
                        onChange={(e) => setPrefMapsUrl(e.target.value)}
                        placeholder="https://maps.google.com/..."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Dettagli &amp; Standard Richiesti (eventuali URL nel testo diventano cliccabili) *
                    </label>
                    <textarea
                      rows={5}
                      required
                      value={prefDetails}
                      onChange={(e) => setPrefDetails(e.target.value)}
                      placeholder="Specifiche esatte, presidi FFOO/DEA H24, codici accesso e link diretti"
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetPrefForm}
                      className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                    >
                      {loading
                        ? 'Salvataggio...'
                        : editingPrefId
                        ? 'Aggiorna Preferenza'
                        : 'Registra Preferenza'}
                    </button>
                  </div>
                </form>
              )}

              {filteredPreferences.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                  {filteredPreferences.map((p) => {
                    const mapsHref = getPrefMapsHref(p)

                    return (
                      <div
                        key={p.id}
                        className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40 text-xs font-bold uppercase">
                              {p.category}
                            </span>
                            {mapsHref && (
                              <a
                                href={mapsHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs uppercase font-bold px-2.5 py-0.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 transition"
                              >
                                Maps ↗
                              </a>
                            )}
                          </div>

                          <div className="text-base font-bold text-white">{p.title}</div>

                          {p.address && (
                            <div className="text-xs sm:text-sm text-amber-200 font-medium">
                              Luogo: {p.address}
                            </div>
                          )}

                          <div className="text-neutral-200 whitespace-pre-line leading-relaxed">
                            {renderDetailsWithLinks(p.details)}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 border-t border-neutral-800/80 pt-2.5">
                          <button
                            type="button"
                            onClick={() => handleEditPreference(p)}
                            className="min-h-[34px] px-3 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase"
                          >
                            Modifica
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreference(p)}
                            className="min-h-[34px] px-3 py-1 rounded-md bg-neutral-900 hover:bg-red-950/70 border border-neutral-800 hover:border-red-800 text-neutral-400 hover:text-red-300 text-xs font-semibold uppercase"
                          >
                            Rimuovi
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
                  Nessuna preferenza registrata per questa categoria.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
