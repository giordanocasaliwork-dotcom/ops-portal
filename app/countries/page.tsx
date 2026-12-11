 'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '../../utils/supabase/client'

type ThreatLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'

interface CountryProfile {
  id: string
  country_name: string
  country_code: string | null
  region: string
  threat_level: ThreatLevel
  language_info: string | null
  currency_info: string | null
  self_defense_weapons_law: string | null
  sociopolitical_situation: string | null
  borders_mobility_law: string | null
  emergency_medical_diplomatic: string | null
  threat_crime_landscape: string | null
  opsec_comms_protocol: string | null
  local_contacts_notes: string | null
  ai_updated_at: string | null
  updated_by_name: string | null
  created_at: string
  updated_at: string
}

const REGIONS = [
  'Europa',
  'Medio Oriente',
  'Nord America',
  'Centro/Sud America',
  'Asia',
  'Africa',
  'Oceania',
] as const

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export default function CountriesIntelligencePage() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()

  const [loadingAuth, setLoadingAuth] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [operatorLabel, setOperatorLabel] = useState('Operatore')
  const [isAdmin, setIsAdmin] = useState(false)

  const [countries, setCountries] = useState<CountryProfile[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loadingList, setLoadingList] = useState(true)

  // Filtri elenco Paesi
  const [searchQuery, setSearchQuery] = useState('')
  const [regionFilter, setRegionFilter] = useState('TUTTE')
  const [threatFilter, setThreatFilter] = useState<'TUTTI' | ThreatLevel>('TUTTI')

  // Nuovo Paese rapido (con AI o manuale)
  const [showNewCountryBox, setShowNewCountryBox] = useState(false)
  const [newCountryName, setNewCountryName] = useState('')
  const [newCountryFocus, setNewCountryFocus] = useState('')

  // Stati operativi AI / Modifica / Stampa
  const [runningAi, setRunningAi] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [copiedBanner, setCopiedBanner] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Campi form modifica manuale
  const [editName, setEditName] = useState('')
  const [editCode, setEditCode] = useState('')
  const [editRegion, setEditRegion] = useState('Europa')
  const [editThreat, setEditThreat] = useState<ThreatLevel>('LOW')
  const [editLanguage, setEditLanguage] = useState('')
  const [editCurrency, setEditCurrency] = useState('')
  const [editSelfDefense, setEditSelfDefense] = useState('')
  const [editSocioPol, setEditSocioPol] = useState('')
  const [editBorders, setEditBorders] = useState('')
  const [editEmergency, setEditEmergency] = useState('')
  const [editCrime, setEditCrime] = useState('')
  const [editOpsec, setEditOpsec] = useState('')
  const [editLocalNotes, setEditLocalNotes] = useState('')

  // Verifica ruolo: consente Admin & Operatori, blocca Executive (R.S.)
  useEffect(() => {
    let active = true

    async function checkAccess() {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser()

      if (error || !user) {
        router.replace('/login')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, is_active, full_name, callsign')
        .eq('id', user.id)
        .single()

      if (!active) return

      if (!profile || !profile.is_active) {
        await supabase.auth.signOut()
        router.replace('/login')
        return
      }

      const normRole = String(profile.role || '').toLowerCase().trim()
      if (normRole === 'executive') {
        router.replace('/dashboard')
        return
      }

      setUserEmail(user.email || '')
      setIsAdmin(normRole === 'admin')
      const baseName = profile.full_name || user.email || 'Operatore'
      setOperatorLabel(profile.callsign ? `[${profile.callsign}] ${baseName}` : baseName)
      setLoadingAuth(false)
    }

    checkAccess()
    return () => {
      active = false
    }
  }, [router, supabase])

  const loadCountries = useCallback(async () => {
    setLoadingList(true)
    try {
      const { data, error } = await supabase
        .from('country_profiles')
        .select('*')
        .order('country_name', { ascending: true })

      if (error) {
        setFeedback({ type: 'err', text: error.message })
        return
      }

      const list = (data as CountryProfile[]) || []
      setCountries(list)
      if (list.length > 0) {
        setSelectedId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : list[0].id
        )
      } else {
        setSelectedId(null)
      }
    } finally {
      setLoadingList(false)
    }
  }, [supabase])

  useEffect(() => {
    if (!loadingAuth) {
      loadCountries()
    }
  }, [loadingAuth, loadCountries])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  const selectedCountry = useMemo(
    () => countries.find((c) => c.id === selectedId) || null,
    [countries, selectedId]
  )

  const filteredCountries = useMemo(() => {
    return countries.filter((c) => {
      if (regionFilter !== 'TUTTE' && c.region !== regionFilter) return false
      if (threatFilter !== 'TUTTI' && c.threat_level !== threatFilter) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      const hay = `${c.country_name} ${c.country_code || ''} ${c.region} ${
        c.language_info || ''
      } ${c.currency_info || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [countries, regionFilter, threatFilter, searchQuery])

  function startEditing(country: CountryProfile) {
    setFeedback(null)
    setEditName(country.country_name)
    setEditCode(country.country_code || '')
    setEditRegion(country.region || 'Europa')
    setEditThreat(country.threat_level || 'LOW')
    setEditLanguage(country.language_info || '')
    setEditCurrency(country.currency_info || '')
    setEditSelfDefense(country.self_defense_weapons_law || '')
    setEditSocioPol(country.sociopolitical_situation || '')
    setEditBorders(country.borders_mobility_law || '')
    setEditEmergency(country.emergency_medical_diplomatic || '')
    setEditCrime(country.threat_crime_landscape || '')
    setEditOpsec(country.opsec_comms_protocol || '')
    setEditLocalNotes(country.local_contacts_notes || '')
    setIsEditing(true)
  }

  async function handleSaveManualEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedCountry || savingEdit) return

    setSavingEdit(true)
    setFeedback(null)

    try {
      const payload = {
        country_name: editName.trim(),
        country_code: editCode.trim().toUpperCase() || null,
        region: editRegion,
        threat_level: editThreat,
        language_info: editLanguage.trim() || null,
        currency_info: editCurrency.trim() || null,
        self_defense_weapons_law: editSelfDefense.trim() || null,
        sociopolitical_situation: editSocioPol.trim() || null,
        borders_mobility_law: editBorders.trim() || null,
        emergency_medical_diplomatic: editEmergency.trim() || null,
        threat_crime_landscape: editCrime.trim() || null,
        opsec_comms_protocol: editOpsec.trim() || null,
        local_contacts_notes: editLocalNotes.trim() || null,
        updated_by_name: operatorLabel,
        updated_at: new Date().toISOString(),
      }

      const { data, error } = await supabase
        .from('country_profiles')
        .update(payload)
        .eq('id', selectedCountry.id)
        .select()
        .single()

      if (error) throw error

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `COUNTRY_INTEL_MANUAL_UPDATE: ${editName.trim()}`,
          status: 'SUCCESS',
        },
      ])

      if (data) {
        const updated = data as CountryProfile
        setCountries((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      }
      setIsEditing(false)
      setFeedback({ type: 'ok', text: `Scheda ${editName.trim()} salvata correttamente.` })
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore durante il salvataggio della scheda Paese.'),
      })
    } finally {
      setSavingEdit(false)
    }
  }

  async function invokeAiCountryAnalysis(
    targetCountryName: string,
    targetCountryId?: string | null,
    focusContext?: string
  ) {
    setRunningAi(true)
    setFeedback(null)

    try {
      const { data, error: fnErr } = await supabase.functions.invoke('analyze-country-profile', {
        body: {
          country_name: targetCountryName,
          country_id: targetCountryId || null,
          focus_context: focusContext || '',
        },
      })

      if (fnErr) {
        let detailedMsg = fnErr.message || 'Errore chiamata Edge Function analyze-country-profile.'
        const ctx = (fnErr as { context?: Response }).context
        if (ctx && typeof ctx.text === 'function') {
          try {
            const rawErr = await ctx.text()
            const parsed = JSON.parse(rawErr) as { error?: string }
            if (parsed?.error) detailedMsg = parsed.error
          } catch {
            // Mantieni messaggio base
          }
        }
        throw new Error(detailedMsg)
      }

      const responseData = data as { profile?: CountryProfile; error?: string } | null
      if (responseData?.error) {
        throw new Error(responseData.error)
      }
      if (!responseData?.profile) {
        throw new Error('Risposta vuota ricevuta dal motore di analisi AI.')
      }

      const updatedProfile = responseData.profile
      setCountries((prev) => {
        const exists = prev.some((c) => c.id === updatedProfile.id)
        const next = exists
          ? prev.map((c) => (c.id === updatedProfile.id ? updatedProfile : c))
          : [...prev, updatedProfile]
        return next.sort((a, b) => a.country_name.localeCompare(b.country_name, 'it'))
      })

      setSelectedId(updatedProfile.id)
      setIsEditing(false)
      setShowNewCountryBox(false)
      setNewCountryName('')
      setNewCountryFocus('')
      setFeedback({
        type: 'ok',
        text: `Intelligence AI aggiornata per ${updatedProfile.country_name}.`,
      })
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Impossibile aggiornare la scheda Paese tramite AI.'),
      })
    } finally {
      setRunningAi(false)
    }
  }

  async function handleCreateCountryWithAi(e: React.FormEvent) {
    e.preventDefault()
    if (!newCountryName.trim() || runningAi) return
    await invokeAiCountryAnalysis(newCountryName.trim(), null, newCountryFocus.trim())
  }

  async function handleCreateEmptyCountry() {
    if (!newCountryName.trim() || savingEdit) return
    setSavingEdit(true)
    setFeedback(null)

    try {
      const { data, error } = await supabase
        .from('country_profiles')
        .insert([
          {
            country_name: newCountryName.trim(),
            region: 'Europa',
            threat_level: 'LOW',
            updated_by_name: operatorLabel,
          },
        ])
        .select()
        .single()

      if (error) throw error

      const created = data as CountryProfile
      setCountries((prev) =>
        [...prev, created].sort((a, b) => a.country_name.localeCompare(b.country_name, 'it'))
      )
      setSelectedId(created.id)
      setShowNewCountryBox(false)
      setNewCountryName('')
      setNewCountryFocus('')
      startEditing(created)
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore creazione scheda Paese.'),
      })
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDeleteCountry(country: CountryProfile) {
    if (!isAdmin) return
    if (confirmDeleteId !== country.id) {
      setConfirmDeleteId(country.id)
      return
    }
    setConfirmDeleteId(null)

    const { error } = await supabase.from('country_profiles').delete().eq('id', country.id)
    if (error) {
      setFeedback({ type: 'err', text: error.message })
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `COUNTRY_INTEL_DELETE: ${country.country_name}`,
        status: 'SUCCESS',
      },
    ])

    const remaining = countries.filter((c) => c.id !== country.id)
    setCountries(remaining)
    setSelectedId(remaining[0]?.id || null)
    setIsEditing(false)
    setFeedback({ type: 'ok', text: `Scheda ${country.country_name} eliminata.` })
  }

  function buildCountryText(c: CountryProfile): string {
    return [
      `PRAESIDIUM — COUNTRY INTELLIGENCE & TRAVEL RISK — ${c.country_name.toUpperCase()} ${
        c.country_code ? `(${c.country_code})` : ''
      }`,
      `Area: ${c.region} | Livello Rischio: ${c.threat_level}`,
      c.ai_updated_at
        ? `Ultimo aggiornamento AI: ${new Date(c.ai_updated_at).toLocaleString('it-IT')}`
        : null,
      '==================================================',
      `1. LINGUA:\n${c.language_info || 'N/D'}`,
      `\n2. MONETA & PAGAMENTI:\n${c.currency_info || 'N/D'}`,
      `\n3. LEGGI DIFESA PERSONALE, ARMI & DOGANA:\n${c.self_defense_weapons_law || 'N/D'}`,
      `\n4. SITUAZIONE SOCIO-POLITICA ATTUALE:\n${c.sociopolitical_situation || 'N/D'}`,
      `\n5. FRONTIERE, VISTI & VIABILITÀ LOCALE:\n${c.borders_mobility_law || 'N/D'}`,
      `\n6. EMERGENZE, SANITÀ & AMBASCIATA D'ITALIA:\n${c.emergency_medical_diplomatic || 'N/D'}`,
      `\n7. THREAT LANDSCAPE & CRIMINALITÀ RICORRENTE:\n${c.threat_crime_landscape || 'N/D'}`,
      `\n8. OPSEC, COMUNICAZIONI & PROTOCOLLO LOCALE:\n${c.opsec_comms_protocol || 'N/D'}`,
      c.local_contacts_notes
        ? `\n9. CONTATTI LOCALI FIDUCIARI & NOTE OPERATIVE:\n${c.local_contacts_notes}`
        : null,
    ]
      .filter(Boolean)
      .join('\n')
  }

  async function handleCopyCountry(c: CountryProfile) {
    try {
      await navigator.clipboard.writeText(buildCountryText(c))
      setCopiedBanner(true)
      setTimeout(() => setCopiedBanner(false), 2500)
    } catch {
      setFeedback({ type: 'err', text: 'Impossibile copiare negli appunti.' })
    }
  }

  function handlePrintCountry(c: CountryProfile) {
    const printWin = window.open('', '_blank', 'width=900,height=950')
    if (!printWin) {
      setFeedback({ type: 'err', text: 'Abilita i pop-up per esportare il PDF.' })
      return
    }

    const esc = (str: string | null) =>
      (str || 'Nessun dato inserito.')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>PRAESIDIUM • Country Profile - ${esc(c.country_name)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.45; font-size: 13px; }
          .head { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
          .tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.2px; color: #444; }
          h1 { margin: 4px 0 0 0; font-size: 22px; text-transform: uppercase; }
          .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
          .sec { margin-bottom: 14px; page-break-inside: avoid; }
          .sec-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.9px; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px; color: #0f172a; }
          .box { background: #f8fafc; border-left: 3px solid #1e293b; padding: 9px 12px; }
          .box-alert { background: #fef2f2; border-left: 3px solid #b91c1c; padding: 9px 12px; }
          .footer { margin-top: 24px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 11px; color: #666; }
        </style>
      </head>
      <body>
        <div class="head">
          <div>
            <div class="tag">PRAESIDIUM &bull; COUNTRY INTELLIGENCE &amp; TRAVEL RISK</div>
            <h1>${esc(c.country_name)} ${c.country_code ? `(${esc(c.country_code)})` : ''}</h1>
          </div>
          <div style="text-align:right;">
            <div class="tag">AREA: ${esc(c.region)}</div>
            <div class="tag">RISCHIO: ${esc(c.threat_level)}</div>
          </div>
        </div>

        <div class="grid2">
          <div class="sec">
            <div class="sec-title">1. Lingua &amp; Comunicazione</div>
            <div class="box">${esc(c.language_info)}</div>
          </div>
          <div class="sec">
            <div class="sec-title">2. Moneta &amp; Pagamenti</div>
            <div class="box">${esc(c.currency_info)}</div>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title">3. Leggi Difesa Personale, Armi, Equipaggiamento &amp; Dogana</div>
          <div class="box-alert">${esc(c.self_defense_weapons_law)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">4. Situazione Socio-Politica Attuale</div>
          <div class="box">${esc(c.sociopolitical_situation)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">5. Frontiere, Visti &amp; Viabilità Locale</div>
          <div class="box">${esc(c.borders_mobility_law)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">6. Emergenze, Sanità &amp; Rappresentanze Diplomatiche Italiane</div>
          <div class="box">${esc(c.emergency_medical_diplomatic)}</div>
        </div>

        <div class="grid2">
          <div class="sec">
            <div class="sec-title">7. Threat Landscape &amp; Criminalità</div>
            <div class="box">${esc(c.threat_crime_landscape)}</div>
          </div>
          <div class="sec">
            <div class="sec-title">8. OpSec, Connettività &amp; Protocollo Locale</div>
            <div class="box">${esc(c.opsec_comms_protocol)}</div>
          </div>
        </div>

        ${
          c.local_contacts_notes
            ? `<div class="sec"><div class="sec-title">9. Contatti Locali Fiduciari &amp; Note Operative</div><div class="box">${esc(
                c.local_contacts_notes
              )}</div></div>`
            : ''
        }

        <div class="footer">Generato da PRAESIDIUM il ${new Date().toLocaleString('it-IT')}</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  function threatBadge(level: ThreatLevel) {
    if (level === 'CRITICAL') return 'bg-red-600 text-white border-red-400'
    if (level === 'HIGH') return 'bg-orange-950/90 text-orange-300 border-orange-600'
    if (level === 'MODERATE') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-300 p-6 font-sans text-sm">
        PRAESIDIUM — Verifica clearance e caricamento Country Intelligence...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 p-3.5 sm:p-6 md:p-8 font-sans antialiased">
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
        {/* Header Pagina */}
        <div className="bg-neutral-900 border border-neutral-800 border-t-2 border-t-amber-500 rounded-xl p-4 sm:p-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/praesidium-logo.png"
                alt="PRAESIDIUM"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border border-amber-500/60 shadow-lg shrink-0"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-xs font-bold uppercase tracking-widest text-amber-400">
                    PRAESIDIUM
                  </span>
                  <span className="text-neutral-600">&bull;</span>
                  <span className="px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold uppercase">
                    Travel Risk Intelligence
                  </span>
                  <span className="text-xs text-neutral-400">
                    Operatori &amp; Comando • Aggiornamento AI On-Demand
                  </span>
                </div>
                <h1 className="text-lg sm:text-2xl font-bold tracking-wide uppercase text-white">
                  Schede Paesi &amp; Dossier Operativi Esteri
                </h1>
                <p className="text-xs sm:text-sm text-neutral-400 mt-1">
                  Normativa difesa personale/armi, situazione socio-politica, frontiere, sanità, diplomatica e OpSec per destinazione
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowNewCountryBox((prev) => !prev)
                  setFeedback(null)
                }}
                className="min-h-[40px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
              >
                {showNewCountryBox ? 'Chiudi Nuovo Paese' : '+ Aggiungi Paese'}
              </button>

              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="min-h-[40px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition font-semibold"
              >
                &larr; Dashboard
              </button>
            </div>
          </div>

          {/* Box Creazione Nuovo Paese (con AI immediata o manuale) */}
          {showNewCountryBox && (
            <form
              onSubmit={handleCreateCountryWithAi}
              className="mt-4 pt-4 border-t border-neutral-800 grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs uppercase font-semibold text-amber-300 mb-1.5">
                  Nome Paese da Censire *
                </label>
                <input
                  type="text"
                  required
                  value={newCountryName}
                  onChange={(e) => setNewCountryName(e.target.value)}
                  placeholder="Es. Regno Unito, Emirati Arabi Uniti, Francia..."
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1.5">
                  Focus Trasferta / Città (Opzionale)
                </label>
                <input
                  type="text"
                  value={newCountryFocus}
                  onChange={(e) => setNewCountryFocus(e.target.value)}
                  placeholder="Es. Londra City / Dubai / Vertice finanziario"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={runningAi || !newCountryName.trim()}
                  className="min-h-[42px] flex-1 bg-sky-400 hover:bg-sky-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {runningAi ? 'Elaborazione AI...' : 'Crea & Genera con AI'}
                </button>
                <button
                  type="button"
                  disabled={savingEdit || !newCountryName.trim()}
                  onClick={handleCreateEmptyCountry}
                  className="min-h-[42px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3.5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  Manuale
                </button>
              </div>
            </form>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-center justify-between ${
              feedback.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
                : 'bg-red-950/60 border-red-700 text-red-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs uppercase underline opacity-80 hover:opacity-100"
            >
              Chiudi
            </button>
          </div>
        )}

        {/* Layout Principale: Elenco Paesi (sinistra) + Dossier Completo (destra) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Colonna Sinistra: Ricerca & Elenco Schede Paesi */}
          <aside className="lg:col-span-4 bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-3.5 shadow-xl">
            <div className="space-y-2.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca Paese, codice ISO, lingua..."
                className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Filtra per area geografica"
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
                >
                  <option value="TUTTE">Tutte le Aree</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtra per livello rischio"
                  value={threatFilter}
                  onChange={(e) => setThreatFilter(e.target.value as 'TUTTI' | ThreatLevel)}
                  className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
                >
                  <option value="TUTTI">Tutti i Rischi</option>
                  <option value="LOW">LOW</option>
                  <option value="MODERATE">MODERATE</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            {loadingList ? (
              <p className="text-xs text-neutral-400 py-4 text-center">Caricamento Paesi...</p>
            ) : filteredCountries.length === 0 ? (
              <div className="text-xs text-neutral-400 py-6 text-center border border-dashed border-neutral-800 rounded-lg p-3">
                Nessun Paese trovato. Usa <strong>+ Aggiungi Paese</strong> per generare una nuova scheda.
              </div>
            ) : (
              <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
                {filteredCountries.map((c) => {
                  const active = c.id === selectedId
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id)
                        setIsEditing(false)
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition space-y-1 ${
                        active
                          ? 'bg-neutral-800/90 border-amber-400 shadow-md'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm sm:text-base text-white">
                          {c.country_name}
                          {c.country_code ? (
                            <span className="ml-1.5 text-xs font-mono text-amber-300">
                              [{c.country_code}]
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${threatBadge(
                            c.threat_level
                          )}`}
                        >
                          {c.threat_level}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-400">
                        <span>{c.region}</span>
                        {c.ai_updated_at && (
                          <span>
                            AI: {new Date(c.ai_updated_at).toLocaleDateString('it-IT')}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </aside>

          {/* Colonna Destra: Dossier Operativo Dettagliato */}
          <main className="lg:col-span-8">
            {!selectedCountry ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-8 text-center text-sm text-neutral-400">
                Seleziona un Paese dall&apos;elenco a sinistra oppure aggiungine uno nuovo per consultare il dossier.
              </div>
            ) : (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 shadow-xl space-y-5">
                {/* Testata Dossier Paese + Pulsante AI */}
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-neutral-800 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl sm:text-2xl font-bold uppercase tracking-wide text-white">
                        {selectedCountry.country_name}
                      </h2>
                      {selectedCountry.country_code && (
                        <span className="px-2.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 font-mono text-xs font-bold text-amber-300">
                          {selectedCountry.country_code}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${threatBadge(
                          selectedCountry.threat_level
                        )}`}
                      >
                        Rischio: {selectedCountry.threat_level}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-neutral-950 border border-neutral-800 text-xs text-neutral-300">
                        {selectedCountry.region}
                      </span>
                    </div>

                    <div className="text-xs text-neutral-400 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Ultimo aggiornamento:{' '}
                        {new Date(selectedCountry.updated_at).toLocaleString('it-IT')}
                        {selectedCountry.updated_by_name
                          ? ` (${selectedCountry.updated_by_name})`
                          : ''}
                      </span>
                      {selectedCountry.ai_updated_at && (
                        <span className="text-sky-300">
                          Ultima sintesi AI:{' '}
                          {new Date(selectedCountry.ai_updated_at).toLocaleString('it-IT')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Barra Azioni */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={runningAi}
                      onClick={() =>
                        invokeAiCountryAnalysis(
                          selectedCountry.country_name,
                          selectedCountry.id
                        )
                      }
                      className="min-h-[38px] bg-sky-400 hover:bg-sky-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-lg transition disabled:opacity-50"
                    >
                      {runningAi ? 'Aggiornamento AI...' : 'Aggiorna con AI'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setIsEditing(false) : startEditing(selectedCountry)
                      }
                      className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      {isEditing ? 'Annulla Modifica' : 'Modifica'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyCountry(selectedCountry)}
                      className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      {copiedBanner ? 'Copiato' : 'Copia'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePrintCountry(selectedCountry)}
                      className="min-h-[38px] bg-neutral-200 hover:bg-white text-neutral-950 font-bold text-xs uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      PDF
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCountry(selectedCountry)}
                        className={`min-h-[38px] text-xs font-semibold uppercase px-3 py-1.5 rounded-lg border transition ${
                          confirmDeleteId === selectedCountry.id
                            ? 'bg-red-600 text-white border-red-400 animate-pulse'
                            : 'bg-neutral-950 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border-neutral-800'
                        }`}
                      >
                        {confirmDeleteId === selectedCountry.id ? 'Conferma?' : 'Elimina'}
                      </button>
                    )}
                  </div>
                </div>

                {runningAi && (
                  <div className="p-3.5 bg-sky-950/60 border border-sky-700 text-sky-200 text-sm rounded-xl">
                    Analisi Intelligence in corso per <strong>{selectedCountry.country_name}</strong>: verifica normativa difesa personale/armi, stabilità socio-politica, requisiti doganali/viabilità, presidi diplomatici e protocolli OpSec...
                  </div>
                )}

                {/* Modalità Modifica Manuale vs Vista Lettura */}
                {isEditing ? (
                  <form onSubmit={handleSaveManualEdit} className="space-y-4 text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Nome Paese *
                        </label>
                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Codice ISO
                        </label>
                        <input
                          type="text"
                          maxLength={5}
                          value={editCode}
                          onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                          placeholder="CH"
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 font-mono text-white uppercase"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Livello Rischio
                        </label>
                        <select
                          value={editThreat}
                          onChange={(e) => setEditThreat(e.target.value as ThreatLevel)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        >
                          <option value="LOW">LOW</option>
                          <option value="MODERATE">MODERATE</option>
                          <option value="HIGH">HIGH</option>
                          <option value="CRITICAL">CRITICAL</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          1. Lingua &amp; Comunicazione
                        </label>
                        <textarea
                          rows={3}
                          value={editLanguage}
                          onChange={(e) => setEditLanguage(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          2. Moneta &amp; Pagamenti
                        </label>
                        <textarea
                          rows={3}
                          value={editCurrency}
                          onChange={(e) => setEditCurrency(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-red-300 mb-1 font-semibold">
                          3. Leggi Difesa Personale, Armi, Equipaggiamento &amp; Dogana
                        </label>
                        <textarea
                          rows={4}
                          value={editSelfDefense}
                          onChange={(e) => setEditSelfDefense(e.target.value)}
                          className="w-full bg-neutral-950 border border-red-800/70 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          4. Situazione Socio-Politica Attuale
                        </label>
                        <textarea
                          rows={3}
                          value={editSocioPol}
                          onChange={(e) => setEditSocioPol(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          5. Frontiere, Visti &amp; Viabilità Locale
                        </label>
                        <textarea
                          rows={4}
                          value={editBorders}
                          onChange={(e) => setEditBorders(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          6. Emergenze, Sanità &amp; Ambasciata d&apos;Italia
                        </label>
                        <textarea
                          rows={4}
                          value={editEmergency}
                          onChange={(e) => setEditEmergency(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          7. Threat Landscape &amp; Criminalità Ricorrente
                        </label>
                        <textarea
                          rows={4}
                          value={editCrime}
                          onChange={(e) => setEditCrime(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          8. OpSec, Connettività &amp; Protocollo Locale
                        </label>
                        <textarea
                          rows={4}
                          value={editOpsec}
                          onChange={(e) => setEditOpsec(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-amber-300 mb-1 font-semibold">
                          9. Contatti Locali Fiduciari &amp; Note Operative Team (Preservate negli aggiornamenti AI)
                        </label>
                        <textarea
                          rows={3}
                          value={editLocalNotes}
                          onChange={(e) => setEditLocalNotes(e.target.value)}
                          placeholder="Es. Autista locale fiduciario, società sicurezza partner, FBO, referenti hotel..."
                          className="w-full bg-neutral-950 border border-amber-700/60 rounded-lg p-2.5 text-white"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="min-h-[40px] bg-neutral-950 text-neutral-300 border border-neutral-700 text-xs uppercase px-4 py-2 rounded-lg font-semibold"
                      >
                        Annulla
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="min-h-[40px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                      >
                        {savingEdit ? 'Salvataggio...' : 'Salva Modifiche'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4 text-sm">
                    {/* Riga 1: Lingua & Moneta */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-amber-400 mb-1.5">
                          1. Lingua &amp; Comunicazione
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.language_info || 'Non specificato.'}
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-emerald-400 mb-1.5">
                          2. Moneta &amp; Pagamenti
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.currency_info || 'Non specificato.'}
                        </div>
                      </div>
                    </div>

                    {/* Riga 2: Leggi Difesa Personale, Armi & Dogana (Evidenziato Sicurezza) */}
                    <div className="bg-red-950/20 border border-red-700/70 rounded-xl p-4">
                      <div className="text-xs uppercase font-extrabold text-red-300 mb-1.5">
                        3. Leggi sulla Difesa Personale, Armi, Equipaggiamento &amp; Dogana
                      </div>
                      <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                        {selectedCountry.self_defense_weapons_law ||
                          'Nessuna informazione inserita. Premi "Aggiorna con AI" per generare il quadro normativo.'}
                      </div>
                    </div>

                    {/* Riga 3: Situazione Socio-Politica Attuale */}
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                      <div className="text-xs uppercase font-bold text-sky-400 mb-1.5">
                        4. Situazione Socio-Politica Attuale &amp; Stabilità
                      </div>
                      <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                        {selectedCountry.sociopolitical_situation || 'Non specificato.'}
                      </div>
                    </div>

                    {/* Riga 4: Frontiere/Viabilità & Emergenze/Sanità/Ambasciata */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-amber-400 mb-1.5">
                          5. Frontiere, Visti &amp; Viabilità Locale
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.borders_mobility_law || 'Non specificato.'}
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-emerald-400 mb-1.5">
                          6. Emergenze, Sanità &amp; Ambasciata d&apos;Italia
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.emergency_medical_diplomatic || 'Non specificato.'}
                        </div>
                      </div>
                    </div>

                    {/* Riga 5: Threat Landscape & OpSec */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-orange-300 mb-1.5">
                          7. Threat Landscape &amp; Criminalità Ricorrente
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.threat_crime_landscape || 'Non specificato.'}
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-sky-300 mb-1.5">
                          8. OpSec, Connettività &amp; Protocollo FFOO Locali
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedCountry.opsec_comms_protocol || 'Non specificato.'}
                        </div>
                      </div>
                    </div>

                    {/* Riga 6: Contatti Locali Fiduciari */}
                    <div className="bg-neutral-950 border border-amber-700/50 rounded-xl p-4">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs uppercase font-bold text-amber-300">
                          9. Contatti Locali Fiduciari &amp; Note Operative Team
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditing(selectedCountry)}
                          className="text-[11px] uppercase text-amber-300 hover:underline font-semibold"
                        >
                          Modifica Note
                        </button>
                      </div>
                      <div className="text-neutral-200 whitespace-pre-line leading-relaxed">
                        {selectedCountry.local_contacts_notes ||
                          'Nessun contatto locale fiduciario inserito. Usa "Modifica" per aggiungere autisti locali, società partner o referenti.'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
