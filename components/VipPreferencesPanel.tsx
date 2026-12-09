 'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface VipPreference {
  id: string
  created_at: string
  category: string
  title: string
  details: string
  address?: string | null
  maps_url?: string | null
}

interface OperationalSiteOption {
  id: string
  callsign: string
  name: string
  address: string
  maps_url?: string | null
}

interface VipPreferencesPanelProps {
  userEmail: string
  onAuditUpdated?: () => void
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export default function VipPreferencesPanel({
  userEmail,
  onAuditUpdated,
}: VipPreferencesPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const prefFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [preferences, setPreferences] = useState<VipPreference[]>([])
  const [sites, setSites] = useState<OperationalSiteOption[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [prefCategoryFilter, setPrefCategoryFilter] = useState('TUTTE')
  const [showPrefForm, setShowPrefForm] = useState(false)
  const [editingPrefId, setEditingPrefId] = useState<string | null>(null)
  const [prefCategory, setPrefCategory] = useState('Protocollo & Sicurezza')
  const [prefTitle, setPrefTitle] = useState('')
  const [prefAddress, setPrefAddress] = useState('')
  const [prefMapsUrl, setPrefMapsUrl] = useState('')
  const [prefDetails, setPrefDetails] = useState('')

  const loadPreferencesData = useCallback(async () => {
    const [prefsRes, sitesRes] = await Promise.all([
      supabase.from('vip_preferences').select('*').order('category', { ascending: true }),
      supabase
        .from('operational_sites')
        .select('id, callsign, name, address, maps_url')
        .order('callsign', { ascending: true }),
    ])

    if (prefsRes.error) {
      setError('Errore caricamento Preferenze VIP.')
    } else if (prefsRes.data) {
      setPreferences(prefsRes.data as VipPreference[])
    }

    if (sitesRes.data) {
      setSites(sitesRes.data as OperationalSiteOption[])
    }
  }, [supabase])

  useEffect(() => {
    loadPreferencesData()
  }, [loadPreferencesData])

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
            className="inline-flex items-center gap-1 text-fuchsia-300 hover:text-fuchsia-200 underline decoration-fuchsia-700 break-all font-medium"
          >
            Apri Link Maps ↗
          </a>
        )
      }
      return <span key={idx}>{part}</span>
    })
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
      await loadPreferencesData()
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

    await loadPreferencesData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const filteredPreferences = preferences.filter((p) =>
    prefCategoryFilter === 'TUTTE' ? true : p.category === prefCategoryFilter
  )

  return (
    <div
      className={
        'bg-fuchsia-950/20 border border-fuchsia-800/70 border-t-2 border-t-fuchsia-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-fuchsia-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="px-3 py-1 rounded-md bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              PREFERENZE VIP ({preferences.length})
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen(!isPanelOpen)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-fuchsia-800/70 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            Standard permanenti Direzione, protocolli viaggio, ospitalità, food &amp; allergie e presidi dedicati
          </p>
        </div>

        {isPanelOpen && (
          <div className="flex flex-wrap items-center gap-2">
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
              className="min-h-[38px] bg-fuchsia-400 hover:bg-fuchsia-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showPrefForm ? 'Chiudi Modulo' : '+ Nuova Preferenza'}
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
                    ? 'bg-fuchsia-300 text-neutral-950 border-fuchsia-300 font-bold'
                    : 'bg-neutral-950 text-neutral-300 border-fuchsia-900/60 hover:border-fuchsia-500/70')
                }
              >
                {cat}
              </button>
            ))}
          </div>

          {showPrefForm && (
            <form
              ref={prefFormRef}
              onSubmit={handleSavePreference}
              className="p-4 sm:p-5 bg-neutral-950 border border-fuchsia-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-fuchsia-300 font-bold">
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
                    placeholder="Es. SITE SECURITY & EMERGENCY — [HQ-EUR]"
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
                      className="w-full mb-2 bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-base sm:text-xs text-fuchsia-300"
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
                  className="min-h-[40px] bg-fuchsia-400 hover:bg-fuchsia-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
                    className="bg-neutral-950 border border-fuchsia-900/50 rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/40 text-xs font-bold uppercase">
                          {p.category}
                        </span>
                        {mapsHref && (
                          <a
                            href={mapsHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs uppercase font-bold px-2.5 py-0.5 rounded-md bg-neutral-900 hover:bg-neutral-800 text-fuchsia-300 border border-fuchsia-700/70 transition"
                          >
                            Maps ↗
                          </a>
                        )}
                      </div>

                      <div className="text-base font-bold text-white">{p.title}</div>

                      {p.address && (
                        <div className="text-xs sm:text-sm text-fuchsia-200 font-medium">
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
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-fuchsia-900/60 rounded-xl">
              Nessuna preferenza registrata per questa categoria.
            </div>
          )}
        </>
      )}
    </div>
  )
}
