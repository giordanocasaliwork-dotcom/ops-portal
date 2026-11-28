 'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ExecutiveContact {
  id: string
  created_at: string
  full_name: string
  organization: string | null
  role_title: string | null
  category: string
  access_tier: 'ACCESSO DIRETTO' | 'FILTRO SEGRETERIA' | 'RISERVATO / BLOCCO'
  nda_status: 'ATTIVO' | 'IN CORSO' | 'NON RICHIESTO'
  phone: string | null
  email: string | null
  relationship_notes: string | null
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
}

export const SITE_CATEGORIES = [
  'FFOO',
  'DEA',
  'Sedi Lavorative',
  'Residenze',
  'Aeroporti',
  'Porti',
  'Stazioni Ferroviarie',
  'Sedi Esterne / Trasferte',
  'Hotel & Ristoranti',
  'Altro / Hub Logistico',
] as const

export type SiteCategory = (typeof SITE_CATEGORIES)[number]

export function normalizeSiteCategory(rawType?: string | null): SiteCategory {
  const val = String(rawType || '').trim().toLowerCase()
  if (val.includes('ffoo') || val.includes('safe haven') || val.includes('carabinieri') || val.includes('polizia')) {
    return 'FFOO'
  }
  if (val.includes('dea') || val.includes('sanitaria') || val.includes('ospedale')) {
    return 'DEA'
  }
  if (val.includes('residenz')) {
    return 'Residenze'
  }
  if (val.includes('aeroport') || val.includes('fbo') || val.includes('eliport')) {
    return 'Aeroporti'
  }
  if (val.includes('port') && !val.includes('aeroport')) {
    return 'Porti'
  }
  if (val.includes('stazion') || val.includes('ferrovi')) {
    return 'Stazioni Ferroviarie'
  }
  if (val.includes('estern') || val.includes('trasfert')) {
    return 'Sedi Esterne / Trasferte'
  }
  if (val.includes('hotel') || val.includes('ristorant') || val.includes('ospitalit')) {
    return 'Hotel & Ristoranti'
  }
  if (val.includes('sed') || val.includes('ufficio') || val.includes('filiale')) {
    return 'Sedi Lavorative'
  }
  return 'Altro / Hub Logistico'
}

interface ExecutiveHubProps {
  userEmail: string
  onAuditUpdated?: () => void
}

export default function ExecutiveHub({ userEmail, onAuditUpdated }: ExecutiveHubProps) {
  const supabase = useMemo(() => createClient(), [])
  const contactFormRef = useRef<HTMLFormElement | null>(null)
  const siteFormRef = useRef<HTMLFormElement | null>(null)
  const prefFormRef = useRef<HTMLFormElement | null>(null)

  const [activeTab, setActiveTab] = useState<'contacts' | 'preferences' | 'sites' | null>('sites')
  const [contacts, setContacts] = useState<ExecutiveContact[]>([])
  const [preferences, setPreferences] = useState<VipPreference[]>([])
  const [sites, setSites] = useState<OperationalSite[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [contactSearch, setContactSearch] = useState('')
  const [tierFilter, setTierFilter] = useState<
    'TUTTI' | 'ACCESSO DIRETTO' | 'FILTRO SEGRETERIA' | 'RISERVATO / BLOCCO'
  >('TUTTI')
  const [showContactForm, setShowContactForm] = useState(false)
  const [editingContactId, setEditingContactId] = useState<string | null>(null)
  const [contactName, setContactName] = useState('')
  const [contactOrg, setContactOrg] = useState('')
  const [contactRole, setContactRole] = useState('')
  const [contactCategory, setContactCategory] = useState('Cliente / Partner')
  const [contactTier, setContactTier] = useState<
    'ACCESSO DIRETTO' | 'FILTRO SEGRETERIA' | 'RISERVATO / BLOCCO'
  >('FILTRO SEGRETERIA')
  const [contactNda, setContactNda] = useState<'ATTIVO' | 'IN CORSO' | 'NON RICHIESTO'>(
    'NON RICHIESTO'
  )
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactNotes, setContactNotes] = useState('')

  const [prefCategoryFilter, setPrefCategoryFilter] = useState('TUTTE')
  const [showPrefForm, setShowPrefForm] = useState(false)
  const [editingPrefId, setEditingPrefId] = useState<string | null>(null)
  const [prefCategory, setPrefCategory] = useState('Protocollo & Sicurezza')
  const [prefTitle, setPrefTitle] = useState('')
  const [prefAddress, setPrefAddress] = useState('')
  const [prefMapsUrl, setPrefMapsUrl] = useState('')
  const [prefDetails, setPrefDetails] = useState('')

  const [siteSearch, setSiteSearch] = useState('')
  const [siteCategoryFilter, setSiteCategoryFilter] = useState<'TUTTE' | SiteCategory>('TUTTE')
  const [collapsedSiteGroups, setCollapsedSiteGroups] = useState<Record<string, boolean>>({})
  const [showSiteForm, setShowSiteForm] = useState(false)
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null)
  const [siteCallsign, setSiteCallsign] = useState('')
  const [siteName, setSiteName] = useState('')
  const [siteAddress, setSiteAddress] = useState('')
  const [siteType, setSiteType] = useState<SiteCategory>('Sedi Lavorative')
  const [siteMapsUrl, setSiteMapsUrl] = useState('')
  const [siteNotes, setSiteNotes] = useState('')

  const loadExecutiveData = useCallback(async () => {
    const [contactsRes, prefsRes, sitesRes] = await Promise.all([
      supabase.from('executive_contacts').select('*').order('full_name', { ascending: true }),
      supabase.from('vip_preferences').select('*').order('category', { ascending: true }),
      supabase.from('operational_sites').select('*').order('callsign', { ascending: true }),
    ])

    if (contactsRes.data) setContacts(contactsRes.data as ExecutiveContact[])
    if (prefsRes.data) setPreferences(prefsRes.data as VipPreference[])
    if (sitesRes.data) setSites(sitesRes.data as OperationalSite[])
  }, [supabase])

  useEffect(() => {
    loadExecutiveData()
  }, [loadExecutiveData])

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

  const toggleTab = (tab: 'contacts' | 'preferences' | 'sites') => {
    setActiveTab((prev) => (prev === tab ? null : tab))
  }

  const toggleSiteGroupCollapse = (cat: string) => {
    setCollapsedSiteGroups((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }))
  }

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
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('executive_contacts').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `CONTACT_ADD: ${contactName.trim()} [${contactTier}]`,
            status: 'SUCCESS',
          },
        ])
      }

      resetContactForm()
      await loadExecutiveData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: any) {
      setError(err.message || 'Errore salvataggio contatto in rubrica.')
    } finally {
      setLoading(false)
    }
  }

  const handleUpdateContactTier = async (
    contact: ExecutiveContact,
    newTier: ExecutiveContact['access_tier']
  ) => {
    const { error: updErr } = await supabase
      .from('executive_contacts')
      .update({ access_tier: newTier })
      .eq('id', contact.id)

    if (updErr) {
      setError('Impossibile aggiornare livello gatekeeping.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `CONTACT_TIER_UPDATE: ${contact.full_name} -> ${newTier}`,
        status: 'SUCCESS',
      },
    ])

    await loadExecutiveData()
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

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `CONTACT_DELETE: ${contact.full_name}`,
        status: 'SUCCESS',
      },
    ])

    await loadExecutiveData()
    if (onAuditUpdated) onAuditUpdated()
  }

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
    } catch (err: any) {
      setError(err.message || 'Errore salvataggio preferenza Direzione.')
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

  const resetSiteForm = () => {
    setEditingSiteId(null)
    setSiteCallsign('')
    setSiteName('')
    setSiteAddress('')
    setSiteType('Sedi Lavorative')
    setSiteMapsUrl('')
    setSiteNotes('')
    setShowSiteForm(false)
  }

  const handleEditSite = (site: OperationalSite) => {
    setError(null)
    setEditingSiteId(site.id)
    setSiteCallsign(site.callsign)
    setSiteName(site.name)
    setSiteAddress(site.address)
    setSiteType(normalizeSiteCategory(site.site_type))
    setSiteMapsUrl(site.maps_url || '')
    setSiteNotes(site.notes || '')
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
      const payload = {
        callsign: cleanCallsign,
        name: siteName.trim(),
        address: siteAddress.trim(),
        site_type: siteType,
        maps_url: siteMapsUrl.trim() || null,
        notes: siteNotes.trim() || null,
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
            action: `SITE_UPDATE: [${cleanCallsign}] ${siteName.trim()} (${siteType})`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('operational_sites').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SITE_ADD: [${cleanCallsign}] ${siteName.trim()} (${siteType})`,
            status: 'SUCCESS',
          },
        ])
      }

      resetSiteForm()
      await loadExecutiveData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: any) {
      setError(err.message || 'Errore salvataggio sede / callsign.')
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

    await loadExecutiveData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const filteredContacts = contacts.filter((c) => {
    if (tierFilter !== 'TUTTI' && c.access_tier !== tierFilter) return false
    if (!contactSearch.trim()) return true
    const q = contactSearch.toLowerCase()
    const hay = `${c.full_name} ${c.organization || ''} ${c.role_title || ''} ${c.category} ${
      c.phone || ''
    } ${c.email || ''} ${c.relationship_notes || ''}`.toLowerCase()
    return hay.includes(q)
  })

  const filteredPreferences = preferences.filter((p) =>
    prefCategoryFilter === 'TUTTE' ? true : p.category === prefCategoryFilter
  )

  const filteredSites = sites.filter((s) => {
    const normalizedCat = normalizeSiteCategory(s.site_type)
    if (siteCategoryFilter !== 'TUTTE' && normalizedCat !== siteCategoryFilter) return false
    if (!siteSearch.trim()) return true
    const q = siteSearch.toLowerCase()
    const hay = `${s.callsign} ${s.name} ${s.address} ${normalizedCat} ${s.notes || ''}`.toLowerCase()
    return hay.includes(q)
  })

  const siteCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const cat of SITE_CATEGORIES) counts[cat] = 0
    for (const s of sites) {
      const cat = normalizeSiteCategory(s.site_type)
      counts[cat] = (counts[cat] || 0) + 1
    }
    return counts
  }, [sites])

  const groupedFilteredSites = useMemo(() => {
    return SITE_CATEGORIES.map((cat) => ({
      category: cat,
      items: filteredSites.filter((s) => normalizeSiteCategory(s.site_type) === cat),
    })).filter((g) => g.items.length > 0)
  }, [filteredSites])

  const tierBadge = (tier: ExecutiveContact['access_tier']) => {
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
    const normalizedType = normalizeSiteCategory(s.site_type)
    return (
      <div
        key={s.id}
        className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between gap-3"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-amber-400 text-neutral-950 font-mono text-xs font-bold uppercase">
              {s.callsign}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${siteTypeBadge(
                normalizedType
              )}`}
            >
              {normalizedType}
            </span>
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
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-800/80 pt-2.5">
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
    <div className="bg-neutral-900 border border-neutral-800 border-t-2 border-t-amber-500 rounded-xl p-4 sm:p-6 shadow-xl space-y-5">
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (activeTab !== null ? 'border-b border-neutral-800 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 text-xs font-bold uppercase">
              Direzione
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Gatekeeping, Rubrica Strategica, Registro Sedi &amp; Preferenze VIP
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Regole filtro chiamate, registro sedi/luoghi suddiviso per categorie e standard operativi Direzione
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleTab('contacts')}
            className={
              'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
              (activeTab === 'contacts'
                ? 'bg-amber-400 text-neutral-950 border-amber-400'
                : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
            }
          >
            Rubrica ({contacts.length})
          </button>

          <button
            type="button"
            onClick={() => toggleTab('sites')}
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
            onClick={() => toggleTab('preferences')}
            className={
              'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
              (activeTab === 'preferences'
                ? 'bg-amber-400 text-neutral-950 border-amber-400'
                : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
            }
          >
            Preferenze VIP ({preferences.length})
          </button>

          {activeTab !== null && (
            <button
              type="button"
              onClick={() => setActiveTab(null)}
              className="min-h-[38px] px-3 py-2 rounded-lg text-xs uppercase tracking-wider font-semibold bg-neutral-950 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 transition"
            >
              Chiudi Menu
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
          {error}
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
                placeholder="Cerca nome, societa, telefono..."
                className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-amber-400"
              />

              {(
                [
                  'TUTTI',
                  'ACCESSO DIRETTO',
                  'FILTRO SEGRETERIA',
                  'RISERVATO / BLOCCO',
                ] as const
              ).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={
                    'min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs uppercase border transition ' +
                    (tierFilter === tier
                      ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                  }
                >
                  {tier}
                </button>
              ))}
            </div>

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
              className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition self-start md:self-auto shrink-0"
            >
              {showContactForm ? 'Chiudi Modulo' : '+ Nuovo Contatto'}
            </button>
          </div>

          {showContactForm && (
            <form
              ref={contactFormRef}
              onSubmit={handleSaveContact}
              className="p-4 sm:p-5 bg-neutral-950 border border-amber-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="text-sm uppercase tracking-wider text-amber-400 font-bold">
                {editingContactId
                  ? 'Modifica Profilo Rubrica Strategica & Gatekeeping'
                  : 'Nuovo Profilo Rubrica Strategica & Gatekeeping'}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Nome e Cognome *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Es. Avv. Marco Rossi"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Societa / Studio / Istituzione
                  </label>
                  <input
                    type="text"
                    value={contactOrg}
                    onChange={(e) => setContactOrg(e.target.value)}
                    placeholder="Denominazione organizzazione"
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
                    placeholder="Es. Managing Partner / Advisor"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Regola Gatekeeping *
                  </label>
                  <select
                    value={contactTier}
                    onChange={(e) =>
                      setContactTier(
                        e.target.value as
                          | 'ACCESSO DIRETTO'
                          | 'FILTRO SEGRETERIA'
                          | 'RISERVATO / BLOCCO'
                      )
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="ACCESSO DIRETTO">ACCESSO DIRETTO (Passare subito)</option>
                    <option value="FILTRO SEGRETERIA">FILTRO SEGRETERIA (Verificare oggetto)</option>
                    <option value="RISERVATO / BLOCCO">RISERVATO / BLOCCO (Non trasferire)</option>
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
                    Telefono Diretto / Segreteria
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
                    Note Relazionali / Nome Assistente
                  </label>
                  <input
                    type="text"
                    value={contactNotes}
                    onChange={(e) => setContactNotes(e.target.value)}
                    placeholder="Es. Assistente: Laura - Preferisce contatto mattutino"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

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
                  className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
              {filteredContacts.map((c) => (
                <div
                  key={c.id}
                  className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${tierBadge(
                          c.access_tier
                        )}`}
                      >
                        {c.access_tier}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${ndaBadge(
                          c.nda_status
                        )}`}
                      >
                        NDA: {c.nda_status}
                      </span>
                      <span className="text-xs text-neutral-400 font-medium">{c.category}</span>
                    </div>

                    <div className="text-base sm:text-lg font-bold text-white">
                      {c.full_name}
                      {c.organization && (
                        <span className="text-amber-300 font-medium"> — {c.organization}</span>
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

                    {c.relationship_notes && (
                      <div className="text-neutral-300 italic text-sm">{c.relationship_notes}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                    <select
                      aria-label="Livello gatekeeping"
                      value={c.access_tier}
                      onChange={(e) =>
                        handleUpdateContactTier(
                          c,
                          e.target.value as ExecutiveContact['access_tier']
                        )
                      }
                      className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold rounded-lg px-3 py-1.5"
                    >
                      <option value="ACCESSO DIRETTO">Accesso Diretto</option>
                      <option value="FILTRO SEGRETERIA">Filtro Segreteria</option>
                      <option value="RISERVATO / BLOCCO">Riservato / Blocco</option>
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
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
              Nessun contatto trovato in rubrica per il filtro selezionato.
            </div>
          )}
        </div>
      )}

      {activeTab === 'sites' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <input
              type="text"
              value={siteSearch}
              onChange={(e) => setSiteSearch(e.target.value)}
              placeholder="Cerca callsign, sede, aeroporto, indirizzo..."
              className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-80 focus:outline-none focus:border-amber-400"
            />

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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSiteCategoryFilter('TUTTE')}
              className={
                'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                (siteCategoryFilter === 'TUTTE'
                  ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                  : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
              }
            >
              Tutte ({sites.length})
            </button>

            {SITE_CATEGORIES.map((cat) => {
              const count = siteCategoryCounts[cat] || 0
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSiteCategoryFilter(cat)}
                  className={
                    'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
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
              <div className="text-sm uppercase tracking-wider text-amber-400 font-bold">
                {editingSiteId
                  ? 'Modifica Sede / Luogo Operativo'
                  : 'Registrazione Nuova Sede / Luogo nel Registro'}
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
                    placeholder="Es. HQ-EUR / FFOO-PS-EUR / FCO-VIP"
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
                    Categoria Luogo *
                  </label>
                  <select
                    value={siteType}
                    onChange={(e) => setSiteType(e.target.value as SiteCategory)}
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
            siteCategoryFilter === 'TUTTE' ? (
              <div className="space-y-4">
                {groupedFilteredSites.map((group) => {
                  const isCollapsed = Boolean(collapsedSiteGroups[group.category])
                  return (
                    <div
                      key={group.category}
                      className="bg-neutral-950/60 border border-neutral-800 rounded-xl p-3.5 sm:p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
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

                        <button
                          type="button"
                          onClick={() => toggleSiteGroupCollapse(group.category)}
                          className="min-h-[32px] px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs uppercase font-semibold text-neutral-300"
                        >
                          {isCollapsed ? 'Apri' : 'Chiudi'}
                        </button>
                      </div>

                      {!isCollapsed && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                          {group.items.map((s) => renderSiteCard(s))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                {filteredSites.map((s) => renderSiteCard(s))}
              </div>
            )
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
              Nessun luogo censito per il filtro selezionato. Clicca su &quot;+ Nuova Sede / Luogo&quot; per registrarlo.
            </div>
          )}
        </div>
      )}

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
              <div className="text-sm uppercase tracking-wider text-amber-400 font-bold">
                {editingPrefId
                  ? 'Modifica Standard / Preferenza Direzione'
                  : 'Nuovo Standard / Preferenza Permanente Direzione'}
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
                          setPrefAddress(`[${selected.callsign}] ${selected.name} — ${selected.address}`)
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
    </div>
  )
}
