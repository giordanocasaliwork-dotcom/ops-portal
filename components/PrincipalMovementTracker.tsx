 'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { createClient } from '../utils/supabase/client'

type MovementStatusType = 'RESIDENZA' | 'SEDE_CENTRALE' | 'TRASFERTA' | 'SPOSTAMENTO'

interface PrincipalMovement {
  id: string
  subject_code: string
  status_type: MovementStatusType
  location_label: string
  origin_label: string | null
  destination_label: string | null
  eta_label: string | null
  eta_alert_sent_at?: string | null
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

function IconShield({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  )
}

function IconHome({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  )
}

function IconBuilding({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
      <path d="M9 22v-4h6v4" />
      <path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01" />
    </svg>
  )
}

function IconNavigation({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polygon points="3 11 22 2 13 21 11 13 3 11" />
    </svg>
  )
}

function IconPlane({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
    </svg>
  )
}

function IconClock({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  )
}

function IconAlertTriangle({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  )
}

function IconCar({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  )
}

function IconUserCheck({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <polyline points="17 11 19 13 23 9" />
    </svg>
  )
}

function IconRefresh({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  )
}

function IconHistory({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  )
}

function IconChevronDown({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function IconChevronUp({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="18 15 12 9 6 15" />
    </svg>
  )
}

function IconMapPin({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

function IconCheckCircle({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  )
}

function IconSend({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  )
}

function IconTrash({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  )
}

function getRomeWallEpochMs(dateInput: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(dateInput)

  const getVal = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0)
  return Date.UTC(
    getVal('year'),
    getVal('month') - 1,
    getVal('day'),
    getVal('hour') === 24 ? 0 : getVal('hour'),
    getVal('minute'),
    getVal('second')
  )
}

function computeEtaWatchdogState(
  movement: PrincipalMovement | null,
  nowTick: number
): { state: 'NONE' | 'ACTIVE' | 'GRACE' | 'OVERDUE'; label: string } {
  if (!movement || movement.status_type !== 'SPOSTAMENTO' || !movement.eta_label) {
    return { state: 'NONE', label: '' }
  }

  const trimmedEta = movement.eta_label.trim()
  const match = trimmedEta.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return { state: 'NONE', label: '' }

  const etaHour = Number(match[1])
  const etaMin = Number(match[2])

  const createdDate = new Date(movement.created_at)
  const createdWallMs = getRomeWallEpochMs(createdDate)
  const createdWallDate = new Date(createdWallMs)

  let etaWallMs = Date.UTC(
    createdWallDate.getUTCFullYear(),
    createdWallDate.getUTCMonth(),
    createdWallDate.getUTCDate(),
    etaHour,
    etaMin,
    0
  )

  if (etaWallMs < createdWallMs - 2 * 3600_000) {
    etaWallMs += 24 * 3600_000
  }

  const deadlineWallMs = etaWallMs + 5 * 60_000
  const nowWallMs = getRomeWallEpochMs(new Date(nowTick))

  if (movement.eta_alert_sent_at || nowWallMs >= deadlineWallMs) {
    return {
      state: 'OVERDUE',
      label: `ALLERTA ETA ${trimmedEta} SUPERATO (+5m) — VERIFICA POSIZIONE`,
    }
  }

  if (nowWallMs >= etaWallMs) {
    const minsLeft = Math.max(1, Math.ceil((deadlineWallMs - nowWallMs) / 60_000))
    return {
      state: 'GRACE',
      label: `ETA ${trimmedEta} RAGGIUNTO • Alert Telegram tra ${minsLeft} min`,
    }
  }

  return {
    state: 'ACTIVE',
    label: `Watchdog ETA +5m attivo (${trimmedEta})`,
  }
}

export default function PrincipalMovementTracker({ userRole }: PrincipalMovementTrackerProps) {
  const supabase = useMemo(() => createClient(), [])

  const [authorizedRole, setAuthorizedRole] = useState<'admin' | 'operator' | null>(null)
  const [operatorDisplayName, setOperatorDisplayName] = useState<string>('Operatore')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true)

  const [movements, setMovements] = useState<PrincipalMovement[]>([])
  const [loadingData, setLoadingData] = useState<boolean>(true)
  const [saving, setSaving] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [nowTick, setNowTick] = useState<number>(() => Date.now())

  const [isFormOpen, setIsFormOpen] = useState<boolean>(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false)

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false)
  const [clearingAll, setClearingAll] = useState<boolean>(false)

  const [statusType, setStatusType] = useState<MovementStatusType>('SEDE_CENTRALE')
  const [trasfertaLocation, setTrasfertaLocation] = useState<string>('')
  const [originLabel, setOriginLabel] = useState<string>(PRESET_LOCATIONS.RESIDENZA.label)
  const [destinationLabel, setDestinationLabel] = useState<string>(PRESET_LOCATIONS.SEDE_CENTRALE.label)
  const [etaLabel, setEtaLabel] = useState<string>('')
  const [vehicleAsset, setVehicleAsset] = useState<string>('Executive')
  const [notes, setNotes] = useState<string>('')
  const [notifyTelegram, setNotifyTelegram] = useState<boolean>(false)

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])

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
          setAuthorizedRole(dbRole as 'admin' | 'operator')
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
        .limit(20)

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
        { event: '*', schema: 'public', table: 'principal_movements' },
        () => {
          fetchMovements()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [authorizedRole, fetchMovements, supabase])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  useEffect(() => {
    if (!confirmClearAll) return
    const timer = setTimeout(() => setConfirmClearAll(false), 5000)
    return () => clearTimeout(timer)
  }, [confirmClearAll])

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

  async function handleDeleteSingleMovement(movementId: string) {
    if (authorizedRole !== 'admin' || deletingId) return

    if (confirmDeleteId !== movementId) {
      setConfirmDeleteId(movementId)
      return
    }

    setConfirmDeleteId(null)
    setDeletingId(movementId)
    setFeedback(null)

    try {
      const { error } = await supabase
        .from('principal_movements')
        .delete()
        .eq('id', movementId)

      if (error) {
        throw new Error(error.message)
      }

      setMovements((prev) => prev.filter((m) => m.id !== movementId))
      setFeedback({
        type: 'ok',
        text: 'Voce eliminata dallo storico movimenti.',
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Errore durante eliminazione record.'
      setFeedback({ type: 'err', text: msg })
    } finally {
      setDeletingId(null)
    }
  }

  async function handleClearAllHistory() {
    if (authorizedRole !== 'admin' || clearingAll) return

    if (!confirmClearAll) {
      setConfirmClearAll(true)
      return
    }

    setConfirmClearAll(false)
    setClearingAll(true)
    setFeedback(null)

    try {
      const { error } = await supabase
        .from('principal_movements')
        .delete()
        .not('id', 'is', null)

      if (error) {
        throw new Error(error.message)
      }

      setMovements([])
      setFeedback({
        type: 'ok',
        text: 'Storico movimenti R.S. svuotato completamente.',
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Errore durante lo svuotamento dello storico.'
      setFeedback({ type: 'err', text: msg })
    } finally {
      setClearingAll(false)
    }
  }

  if (checkingAuth || !authorizedRole) {
    return null
  }

  const isAdmin = authorizedRole === 'admin'
  const latest = movements[0] || null
  const watchdog = computeEtaWatchdogState(latest, nowTick)

  function getStatusBadge(status: MovementStatusType) {
    switch (status) {
      case 'RESIDENZA':
        return {
          label: 'IN RESIDENZA',
          classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
          icon: <IconHome className="w-4 h-4 text-emerald-400" />,
        }
      case 'SEDE_CENTRALE':
        return {
          label: 'SEDE CENTRALE [HQ-EUR]',
          classes: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
          icon: <IconBuilding className="w-4 h-4 text-sky-400" />,
        }
      case 'SPOSTAMENTO':
        return {
          label: 'IN SPOSTAMENTO',
          classes: 'bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse',
          icon: <IconNavigation className="w-4 h-4 text-amber-400" />,
        }
      case 'TRASFERTA':
        return {
          label: 'IN TRASFERTA',
          classes: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
          icon: <IconPlane className="w-4 h-4 text-purple-400" />,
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
    <section
      className={`mb-6 rounded-xl border shadow-lg overflow-hidden ${
        watchdog.state === 'OVERDUE'
          ? 'border-rose-500 bg-rose-950/20'
          : 'border-slate-800 bg-slate-900/90'
      }`}
    >
      {watchdog.state === 'OVERDUE' && (
        <div className="px-4 py-2.5 bg-rose-600 text-white text-xs font-bold uppercase tracking-wide flex flex-wrap items-center justify-between gap-2 animate-pulse">
          <span className="inline-flex items-center gap-2">
            <IconAlertTriangle className="w-4 h-4 shrink-0" />
            {watchdog.label}
          </span>
          <span className="text-[11px] font-normal">
            Aggiorna la posizione all&apos;arrivo per disattivare l&apos;allerta
          </span>
        </div>
      )}

      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              <IconShield className="w-3.5 h-3.5 text-amber-400" />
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
            {watchdog.state === 'ACTIVE' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30">
                <IconClock className="w-3 h-3" />
                {watchdog.label}
              </span>
            )}
            {watchdog.state === 'GRACE' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/50 animate-pulse">
                <IconClock className="w-3 h-3" />
                {watchdog.label}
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
                    <IconClock className="w-3 h-3" />
                    ETA {latest.eta_label}
                  </span>
                )}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {latest.vehicle_asset && (
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <IconCar className="w-3.5 h-3.5 text-slate-400" />
                    Assetto: <strong>{latest.vehicle_asset}</strong>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <IconUserCheck className="w-3.5 h-3.5 text-slate-400" />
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchMovements()}
            title="Aggiorna stato"
            className="p-2 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <IconRefresh className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setIsHistoryOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            <IconHistory className="w-4 h-4 text-slate-400" />
            Storico ({movements.length})
            {isHistoryOpen ? (
              <IconChevronUp className="w-3.5 h-3.5" />
            ) : (
              <IconChevronDown className="w-3.5 h-3.5" />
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
            <IconMapPin className="w-4 h-4" />
            {isFormOpen ? 'Chiudi Modulo' : 'Registra Posizione / Movimento'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 text-xs flex items-center justify-between border-b ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60'
              : 'bg-rose-950/50 text-rose-300 border-rose-800/60'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <IconCheckCircle className="w-4 h-4 shrink-0" />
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

      {isFormOpen && (
        <form
          onSubmit={handleSaveMovement}
          className="p-4 sm:p-5 bg-slate-950/70 border-b border-slate-800 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                <p className="mt-1 text-[10px] text-amber-200/70">
                  Se superato di 5 min senza aggiornamento, parte alert Telegram automatico.
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyTelegram}
                onChange={(e) => setNotifyTelegram(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-amber-500 focus:ring-amber-500"
              />
              <IconSend className="w-3.5 h-3.5 text-sky-400" />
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

      {isHistoryOpen && (
        <div className="p-4 sm:p-5 bg-slate-950/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cronologia ultimi spostamenti registrati
            </p>

            {isAdmin && movements.length > 0 && (
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleClearAllHistory}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
                  confirmClearAll
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400 animate-pulse'
                    : 'bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border-rose-800/70'
                }`}
              >
                <IconTrash className="w-3.5 h-3.5" />
                {clearingAll
                  ? 'Eliminazione in corso...'
                  : confirmClearAll
                  ? 'Conferma Svuota Tutto?'
                  : 'Svuota Storico'}
              </button>
            )}
          </div>

          {movements.length === 0 ? (
            <p className="text-xs text-slate-500">Nessun record in archivio.</p>
          ) : (
            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden">
              {movements.map((item) => {
                const badge = getStatusBadge(item.status_type)
                const isConfirmingRow = confirmDeleteId === item.id
                const isDeletingRow = deletingId === item.id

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

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-slate-400 sm:text-right">
                        <div>{formatRomeTimestamp(item.created_at)}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.vehicle_asset ? `${item.vehicle_asset} • ` : ''}
                          {item.recorded_by_name || 'Operatore'}
                        </div>
                      </div>

                      {isAdmin && (
                        <button
                          type="button"
                          disabled={isDeletingRow}
                          onClick={() => handleDeleteSingleMovement(item.id)}
                          title="Elimina movimento (solo Admin)"
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md border text-[11px] font-semibold transition disabled:opacity-50 ${
                            isConfirmingRow
                              ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                              : 'bg-slate-800/80 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border-slate-700 hover:border-rose-800'
                          }`}
                        >
                          <IconTrash className="w-3.5 h-3.5" />
                          {isDeletingRow ? '...' : isConfirmingRow ? 'Conferma?' : ''}
                        </button>
                      )}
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
