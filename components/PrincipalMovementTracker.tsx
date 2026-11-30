'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { createClient } from '../utils/supabase/client'
import {
  MapPin,
  Navigation,
  Building2,
  Home,
  Plane,
  Car,
  Clock,
  Send,
  History,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  RefreshCw,
  UserCheck,
  Shield,
} from 'lucide-react'

type MovementStatusType = 'RESIDENZA' | 'SEDE_CENTRALE' | 'TRASFERTA' | 'SPOSTAMENTO'

interface PrincipalMovement {
  id: string
  subject_code: string
  status_type: MovementStatusType
  location_label: string
  origin_label: string | null
  destination_label: string | null
  eta_label: string | null
  vehicle_asset: string | null
  notes: string | null
  latitude: number | null
  longitude: number | null
  notify_telegram: boolean
  recorded_by_name: string | null
  created_at: string
}

interface PrincipalMovementTrackerProps {
  userRole?: string | null
}

const PRESET_LOCATIONS = {
  RESIDENZA: {
    label: 'Residenza Privata (Roma)',
    lat: 41.841,
    lon: 12.465,
  },
  SEDE_CENTRALE: {
    label: '[HQ-EUR] Seven Holding S.p.A. - Piazza Luigi Sturzo 15, Roma',
    lat: 41.8339,
    lon: 12.4706,
  },
}

const VEHICLE_ASSETS = [
  'Blindata',
  'Scorta',
  'Executive',
  'Low Profile',
  'Aereo / Treno',
  'Non specificato',
]

export default function PrincipalMovementTracker({ userRole }: PrincipalMovementTrackerProps) {
  const supabase = createClient()

  const [authorizedRole, setAuthorizedRole] = useState<'admin' | 'operator' | null>(null)
  const [operatorDisplayName, setOperatorDisplayName] = useState<string>('Operatore')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true)

  const [movements, setMovements] = useState<PrincipalMovement[]>([])
  const [loadingData, setLoadingData] = useState<boolean>(true)
  const [saving, setSaving] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Form states
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false)

  const [statusType, setStatusType] = useState<MovementStatusType>('SEDE_CENTRALE')
  const [trasfertaLocation, setTrasfertaLocation] = useState<string>('')
  const [originLabel, setOriginLabel] = useState<string>(PRESET_LOCATIONS.RESIDENZA.label)
  const [destinationLabel, setDestinationLabel] = useState<string>(PRESET_LOCATIONS.SEDE_CENTRALE.label)
  const [etaLabel, setEtaLabel] = useState<string>('')
  const [vehicleAsset, setVehicleAsset] = useState<string>('Executive')
  const [notes, setNotes] = useState<string>('')
  const [notifyTelegram, setNotifyTelegram] = useState<boolean>(false)

  // Verifica ruolo: blocca rigorosamente l'account executive (R.S.)
  useEffect(() => {
    let active = true

    async function verifyAccess() {
      try {
        const passedRole = (userRole || '').toLowerCase().trim()
        if (passedRole === 'executive') {
          if (active) {
            setAuthorizedRole(null)
            setCheckingAuth(false)
          }
          return
        }

        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          if (active) {
            setAuthorizedRole(null)
            setCheckingAuth(false)
          }
          return
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('role, is_active, full_name, callsign, email')
          .eq('id', user.id)
          .single()

        if (!active) return

        const dbRole = String(profile?.role || passedRole || '')
          .toLowerCase()
          .trim()
        const isActive = profile?.is_active !== false

        if (isActive && (dbRole === 'admin' || dbRole === 'operator')) {
          setAuthorizedRole(dbRole)
          setCurrentUserId(user.id)
          const name = profile?.full_name || profile?.email || user.email || 'Operatore'
          const label = profile?.callsign ? `[${profile.callsign}] ${name}` : name
          setOperatorDisplayName(label)
        } else {
          setAuthorizedRole(null)
        }
      } catch {
        if (active) setAuthorizedRole(null)
      } finally {
        if (active) setCheckingAuth(false)
      }
    }

    verifyAccess()
    return () => {
      active = false
    }
  }, [supabase, userRole])

  const fetchMovements = useCallback(async () => {
    if (!authorizedRole) return
    setLoadingData(true)
    try {
      const { data, error } = await supabase
        .from('principal_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10)

      if (!error && data) {
        setMovements(data as PrincipalMovement[])
      }
    } finally {
      setLoadingData(false)
    }
  }, [authorizedRole, supabase])

  useEffect(() => {
    if (!authorizedRole) return
    fetchMovements()

    const channel = supabase
      .channel('principal-movements-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'principal_movements' },
        () => {
          fetchMovements()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [authorizedRole, fetchMovements, supabase])

  // Geocodifica automatica per Trasferta o Destinazione Spostamento
  async function geocodePlace(placeQuery: string): Promise<{ lat: number; lon: number } | null> {
    try {
      const cleanQuery = placeQuery.split('-')[0].split(',')[0].trim()
      if (!cleanQuery || cleanQuery.length < 3) return null
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          cleanQuery
        )}&count=1&language=it&format=json`
      )
      if (!res.ok) return null
      const json = (await res.json()) as {
        results?: Array<{ latitude: number; longitude: number }>
      }
      const hit = json.results?.[0]
      if (hit && Number.isFinite(hit.latitude) && Number.isFinite(hit.longitude)) {
        return { lat: hit.latitude, lon: hit.longitude }
      }
    } catch {
      // Fallback silenzioso
    }
    return null
  }

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault()
    if (!authorizedRole || saving) return

    setFeedback(null)

    if (statusType === 'TRASFERTA' && !trasfertaLocation.trim()) {
      setFeedback({ type: 'err', text: 'Specifica la località o struttura della trasferta.' })
      return
    }

    if (statusType === 'SPOSTAMENTO' && (!originLabel.trim() || !destinationLabel.trim())) {
      setFeedback({ type: 'err', text: 'Inserisci sia il punto di partenza sia la destinazione.' })
      return
    }

    setSaving(true)
    try {
      let locationLabel = ''
      let lat: number | null = null
      let lon: number | null = null

      if (statusType === 'RESIDENZA') {
        locationLabel = PRESET_LOCATIONS.RESIDENZA.label
        lat = PRESET_LOCATIONS.RESIDENZA.lat
        lon = PRESET_LOCATIONS.RESIDENZA.lon
      } else if (statusType === 'SEDE_CENTRALE') {
        locationLabel = PRESET_LOCATIONS.SEDE_CENTRALE.label
        lat = PRESET_LOCATIONS.SEDE_CENTRALE.lat
        lon = PRESET_LOCATIONS.SEDE_CENTRALE.lon
      } else if (statusType === 'TRASFERTA') {
        locationLabel = trasfertaLocation.trim()
        const coords = await geocodePlace(locationLabel)
        if (coords) {
          lat = coords.lat
          lon = coords.lon
        }
      } else if (statusType === 'SPOSTAMENTO') {
        locationLabel = `${originLabel.trim()} → ${destinationLabel.trim()}`
        if (destinationLabel.includes('Sturzo') || destinationLabel.includes('HQ-EUR')) {
          lat = PRESET_LOCATIONS.SEDE_CENTRALE.lat
          lon = PRESET_LOCATIONS.SEDE_CENTRALE.lon
        } else if (destinationLabel.toLowerCase().includes('residenza')) {
          lat = PRESET_LOCATIONS.RESIDENZA.lat
          lon = PRESET_LOCATIONS.RESIDENZA.lon
        } else {
          const coords = await geocodePlace(destinationLabel)
          if (coords) {
            lat = coords.lat
            lon = coords.lon
          }
        }
      }

      const payload = {
        subject_code: 'R.S.',
        status_type: statusType,
        location_label: locationLabel,
        origin_label: statusType === 'SPOSTAMENTO' ? originLabel.trim() : null,
        destination_label: statusType === 'SPOSTAMENTO' ? destinationLabel.trim() : null,
        eta_label: statusType === 'SPOSTAMENTO' && etaLabel.trim() ? etaLabel.trim() : null,
        vehicle_asset: vehicleAsset || null,
        notes: notes.trim() || null,
        latitude: lat,
        longitude: lon,
        notify_telegram: notifyTelegram,
        recorded_by: currentUserId,
        recorded_by_name: operatorDisplayName,
      }

      const { error } = await supabase.from('principal_movements').insert([payload])

      if (error) {
        throw new Error(error.message)
      }

      setFeedback({
        type: 'ok',
        text: notifyTelegram
          ? 'Posizione R.S. aggiornata e flash inviato su Telegram.'
          : 'Posizione R.S. aggiornata nel registro operativo.',
      })
      setNotes('')
      setNotifyTelegram(false)
      setIsFormOpen(false)
      await fetchMovements()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Errore durante il salvataggio.'
      setFeedback({ type: 'err', text: msg })
    } finally {
      setSaving(false)
    }
  }

  // Nessun rendering se utente non verificato o se è l'account Executive (R.S.)
  if (checkingAuth || !authorizedRole) {
    return null
  }

  const latest = movements[0] || null

  function getStatusBadge(status: MovementStatusType) {
    switch (status) {
      case 'RESIDENZA':
        return {
          label: 'IN RESIDENZA',
          classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
          icon: <Home className="w-4 h-4 text-emerald-400" />,
        }
      case 'SEDE_CENTRALE':
        return {
          label: 'SEDE CENTRALE [HQ-EUR]',
          classes: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
          icon: <Building2 className="w-4 h-4 text-sky-400" />,
        }
      case 'SPOSTAMENTO':
        return {
          label: 'IN SPOSTAMENTO',
          classes: 'bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse',
          icon: <Navigation className="w-4 h-4 text-amber-400" />,
        }
      case 'TRASFERTA':
        return {
          label: 'IN TRASFERTA',
          classes: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
          icon: <Plane className="w-4 h-4 text-purple-400" />,
        }
    }
  }

  function formatRomeTimestamp(iso: string) {
    return new Date(iso).toLocaleString('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const currentBadge = latest ? getStatusBadge(latest.status_type) : null

  return (
    <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/90 shadow-lg overflow-hidden">
      {/* Header & Stato Attuale R.S. */}
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              Localizzazione & Movimenti R.S.
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
              Solo Admin & Operatori
            </span>
            {currentBadge && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${currentBadge.classes}`}
              >
                {currentBadge.icon}
                {currentBadge.label}
              </span>
            )}
          </div>

          {loadingData ? (
            <p className="text-sm text-slate-400">Caricamento stato attuale R.S...</p>
          ) : latest ? (
            <div>
              <p className="text-base sm:text-lg font-semibold text-white">
                {latest.status_type === 'SPOSTAMENTO'
                  ? `${latest.origin_label || 'Origine'} → ${
                      latest.destination_label || latest.location_label
                    }`
                  : latest.location_label}
                {latest.status_type === 'SPOSTAMENTO' && latest.eta_label && (
                  <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    <Clock className="w-3 h-3" />
                    ETA {latest.eta_label}
                  </span>
                )}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {latest.vehicle_asset && (
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <Car className="w-3.5 h-3.5 text-slate-400" />
                    Assetto: <strong>{latest.vehicle_asset}</strong>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                  Aggiornato: {formatRomeTimestamp(latest.created_at)}
                  {latest.recorded_by_name ? ` (${latest.recorded_by_name})` : ''}
                </span>
                {latest.notes && (
                  <span className="text-slate-300 italic">Note: {latest.notes}</span>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">Nessun movimento registrato.</p>
          )}
        </div>

        {/* Azioni rapide */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchMovements()}
            title="Aggiorna stato"
            className="p-2 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsHistoryOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            <History className="w-4 h-4 text-slate-400" />
            Storico ({movements.length})
            {isHistoryOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsFormOpen((prev) => !prev)
              setFeedback(null)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow-sm"
          >
            <MapPin className="w-4 h-4" />
            {isFormOpen ? 'Chiudi Modulo' : 'Registra Posizione / Movimento'}
          </button>
        </div>
      </div>

      {/* Messaggio conferma / errore */}
      {feedback && (
        <div
          className={`px-4 py-2.5 text-xs flex items-center justify-between border-b ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60'
              : 'bg-rose-950/50 text-rose-300 border-rose-800/60'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline opacity-80 hover:opacity-100"
          >
            Chiudi
          </button>
        </div>
      )}

      {/* Form Registrazione Nuovo Movimento */}
      {isFormOpen && (
        <form
          onSubmit={handleSaveMovement}
          className="p-4 sm:p-5 bg-slate-950/70 border-b border-slate-800 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Menu a tendina Stato / Posizione */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Stato / Posizione R.S.
              </label>
              <select
                value={statusType}
                onChange={(e) => setStatusType(e.target.value as MovementStatusType)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="RESIDENZA">Residenza</option>
                <option value="SEDE_CENTRALE">Sede centrale ([HQ-EUR])</option>
                <option value="TRASFERTA">Trasferta (specifica località)</option>
                <option value="SPOSTAMENTO">Spostamento (in transito)</option>
              </select>
            </div>

            {/* Assetto / Mezzo */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Assetto / Vettore
              </label>
              <select
                value={vehicleAsset}
                onChange={(e) => setVehicleAsset(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {VEHICLE_ASSETS.map((asset) => (
                  <option key={asset} value={asset}>
                    {asset}
                  </option>
                ))}
              </select>
            </div>

            {/* Note operative */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Note Operative (opzionale)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Es. Ingresso riservato, Volo AZ2045..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Campi condizionali: TRASFERTA */}
          {statusType === 'TRASFERTA' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-purple-300 mb-1.5">
                Località / Destinazione Trasferta *
              </label>
              <input
                type="text"
                required
                value={trasfertaLocation}
                onChange={(e) => setTrasfertaLocation(e.target.value)}
                placeholder="Es. Milano - Hotel Principe di Savoia / Londra / Aeroporto Linate FBO"
                className="w-full rounded-lg border border-purple-500/40 bg-slate-900 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                La località viene geocodificata automaticamente per allineare meteo e viabilità (50 km).
              </p>
            </div>
          )}

          {/* Campi condizionali: SPOSTAMENTO */}
          {statusType === 'SPOSTAMENTO' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-3 rounded-lg border border-amber-500/30 bg-amber-500/5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Partenza (Origine) *
                  </label>
                  <div className="flex gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setOriginLabel(PRESET_LOCATIONS.RESIDENZA.label)}
                      className="text-slate-400 hover:text-white underline"
                    >
                      Residenza
                    </button>
                    <button
                      type="button"
                      onClick={() => setOriginLabel(PRESET_LOCATIONS.SEDE_CENTRALE.label)}
                      className="text-slate-400 hover:text-white underline"
                    >
                      HQ-EUR
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  required
                  value={originLabel}
                  onChange={(e) => setOriginLabel(e.target.value)}
                  placeholder="Punto di partenza"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Destinazione *
                  </label>
                  <div className="flex gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setDestinationLabel(PRESET_LOCATIONS.RESIDENZA.label)}
                      className="text-slate-400 hover:text-white underline"
                    >
                      Residenza
                    </button>
                    <button
                      type="button"
                      onClick={() => setDestinationLabel(PRESET_LOCATIONS.SEDE_CENTRALE.label)}
                      className="text-slate-400 hover:text-white underline"
                    >
                      HQ-EUR
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  required
                  value={destinationLabel}
                  onChange={(e) => setDestinationLabel(e.target.value)}
                  placeholder="Destinazione prevista"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-amber-300 mb-1">
                  ETA (Orario Stimato Arrivo)
                </label>
                <input
                  type="time"
                  value={etaLabel}
                  onChange={(e) => setEtaLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Footer Form: Toggle Telegram + Conferma */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyTelegram}
                onChange={(e) => setNotifyTelegram(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-amber-500 focus:ring-amber-500"
              />
              <Send className="w-3.5 h-3.5 text-sky-400" />
              Invia flash immediato sul canale Telegram operativo
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition"
              >
                {saving ? 'Salvataggio...' : 'Conferma Aggiornamento'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Drawer Storico Movimenti */}
      {isHistoryOpen && (
        <div className="p-4 sm:p-5 bg-slate-950/50 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Cronologia ultimi spostamenti registrati
          </p>
          {movements.length === 0 ? (
            <p className="text-xs text-slate-500">Nessun record in archivio.</p>
          ) : (
            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden">
              {movements.map((item) => {
                const badge = getStatusBadge(item.status_type)
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-slate-900/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${badge.classes}`}
                        >
                          {badge.icon}
                          {badge.label}
                        </span>
                        <span className="font-medium text-slate-100">
                          {item.status_type === 'SPOSTAMENTO'
                            ? `${item.origin_label || ''} → ${
                                item.destination_label || item.location_label
                              }${item.eta_label ? ` (ETA ${item.eta_label})` : ''}`
                            : item.location_label}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-slate-400 pl-1">Note: {item.notes}</p>
                      )}
                    </div>

                    <div className="text-slate-400 sm:text-right shrink-0">
                      <div>{formatRomeTimestamp(item.created_at)}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.vehicle_asset ? `${item.vehicle_asset} • ` : ''}
                        {item.recorded_by_name || 'Operatore'}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
