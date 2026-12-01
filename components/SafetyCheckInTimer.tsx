'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '../utils/supabase/client'

interface SafetyCheckInSession {
  id: string
  operator_id: string
  operator_name: string
  operator_email: string | null
  duty_note: string | null
  interval_minutes: number
  grace_minutes: number
  status: 'ACTIVE' | 'OVERDUE' | 'STOPPED'
  started_at: string
  last_checkin_at: string
  next_deadline_at: string
  last_lat: number | null
  last_lng: number | null
  last_accuracy: number | null
  alert_sent: boolean
  alert_sent_at: string | null
  created_at: string
}

interface SafetyCheckInTimerProps {
  isAdmin: boolean
  userEmail: string
  userId: string
  onAuditUpdated?: () => void
}

interface GpsFix {
  lat: number | null
  lng: number | null
  accuracy: number | null
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  }
  return `${pad(minutes)}:${pad(seconds)}`
}

function captureCurrentGps(): Promise<GpsFix> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({ lat: null, lng: null, accuracy: null })
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        })
      },
      () => {
        resolve({ lat: null, lng: null, accuracy: null })
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 15000 }
    )
  })
}

export default function SafetyCheckInTimer({
  isAdmin,
  userEmail,
  userId,
  onAuditUpdated,
}: SafetyCheckInTimerProps) {
  const supabase = useMemo(() => createClient(), [])

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [sessions, setSessions] = useState<SafetyCheckInSession[]>([])
  const [operatorLabel, setOperatorLabel] = useState<string>(userEmail || 'Operatore')
  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Configurazione nuovo timer
  const [intervalMinutes, setIntervalMinutes] = useState<number>(60)
  const [dutyNote, setDutyNote] = useState<string>('')

  const loadSessions = useCallback(async () => {
    try {
      // Esegue anche il controllo watchdog lato DB per garantire tempestività
      await supabase.rpc('process_overdue_safety_checkins')

      const [sessionsRes, profileRes] = await Promise.all([
        supabase
          .from('safety_checkins')
          .select('*')
          .in('status', ['ACTIVE', 'OVERDUE'])
          .order('next_deadline_at', { ascending: true }),
        supabase
          .from('profiles')
          .select('full_name, callsign, email')
          .eq('id', userId)
          .maybeSingle(),
      ])

      if (!sessionsRes.error && sessionsRes.data) {
        setSessions(sessionsRes.data as SafetyCheckInSession[])
      }

      if (profileRes.data) {
        const base = profileRes.data.full_name || profileRes.data.email || userEmail || 'Operatore'
        setOperatorLabel(profileRes.data.callsign ? `[${profileRes.data.callsign}] ${base}` : base)
      }
    } finally {
      setLoading(false)
    }
  }, [supabase, userEmail, userId])

  useEffect(() => {
    loadSessions()

    const channel = supabase
      .channel('safety-checkins-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'safety_checkins' },
        () => {
          loadSessions()
        }
      )
      .subscribe()

    const syncInterval = setInterval(() => {
      loadSessions()
    }, 15000)

    return () => {
      supabase.removeChannel(channel)
      clearInterval(syncInterval)
    }
  }, [loadSessions, supabase])

  // Orologio ogni secondo per il countdown in tempo reale
  useEffect(() => {
    const tick = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(tick)
  }, [])

  const mySession = useMemo(
    () => sessions.find((s) => s.operator_id === userId) || null,
    [sessions, userId]
  )

  const otherSessions = useMemo(
    () => sessions.filter((s) => s.operator_id !== userId),
    [sessions, userId]
  )

  const overdueCount = useMemo(
    () => sessions.filter((s) => s.status === 'OVERDUE').length,
    [sessions]
  )

  const handleStartTimer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

    setSubmitting(true)
    setError(null)
    setFeedback(null)

    try {
      const gps = await captureCurrentGps()
      const now = new Date()
      const deadline = new Date(now.getTime() + intervalMinutes * 60 * 1000)

      // Chiude eventuali sessioni residue dello stesso operatore
      await supabase
        .from('safety_checkins')
        .update({
          status: 'STOPPED',
          stopped_at: now.toISOString(),
          stopped_by: operatorLabel,
        })
        .eq('operator_id', userId)
        .in('status', ['ACTIVE', 'OVERDUE'])

      const { error: insErr } = await supabase.from('safety_checkins').insert([
        {
          operator_id: userId,
          operator_name: operatorLabel,
          operator_email: userEmail,
          duty_note: dutyNote.trim() || null,
          interval_minutes: intervalMinutes,
          grace_minutes: 5,
          status: 'ACTIVE',
          started_at: now.toISOString(),
          last_checkin_at: now.toISOString(),
          next_deadline_at: deadline.toISOString(),
          last_lat: gps.lat,
          last_lng: gps.lng,
          last_accuracy: gps.accuracy,
        },
      ])

      if (insErr) throw insErr

      const gpsText =
        gps.lat !== null && gps.lng !== null
          ? ` @ ${gps.lat}, ${gps.lng} (${gps.accuracy ?? 0}m)`
          : ''

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `CHECKIN_SICUREZZA_ATTIVATO ${operatorLabel} (ogni ${intervalMinutes} min)${
            dutyNote.trim() ? ` - ${dutyNote.trim()}` : ''
          }${gpsText}`,
          status: 'CHECK-IN',
        },
      ])

      setDutyNote('')
      setFeedback(
        `Timer di sicurezza attivato: prossimo check-in entro le ${deadline.toLocaleTimeString(
          'it-IT',
          { hour: '2-digit', minute: '2-digit' }
        )}.`
      )
      await loadSessions()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore durante attivazione del timer di sicurezza.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmCheckIn = async (session: SafetyCheckInSession) => {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    setFeedback(null)

    try {
      const gps = await captureCurrentGps()
      const now = new Date()
      const nextDeadline = new Date(now.getTime() + session.interval_minutes * 60 * 1000)

      const { error: updErr } = await supabase
        .from('safety_checkins')
        .update({
          status: 'ACTIVE',
          last_checkin_at: now.toISOString(),
          next_deadline_at: nextDeadline.toISOString(),
          last_lat: gps.lat !== null ? gps.lat : session.last_lat,
          last_lng: gps.lng !== null ? gps.lng : session.last_lng,
          last_accuracy: gps.accuracy !== null ? gps.accuracy : session.last_accuracy,
          alert_sent: false,
          alert_sent_at: null,
        })
        .eq('id', session.id)

      if (updErr) throw updErr

      const finalLat = gps.lat !== null ? gps.lat : session.last_lat
      const finalLng = gps.lng !== null ? gps.lng : session.last_lng
      const finalAcc = gps.accuracy !== null ? gps.accuracy : session.last_accuracy
      const gpsText =
        finalLat !== null && finalLng !== null
          ? ` @ ${finalLat}, ${finalLng} (${finalAcc ?? 0}m)`
          : ''

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `CHECKIN_SICUREZZA_OK ${session.operator_name} — Situazione regolare${gpsText}`,
          status: 'CHECK-IN',
        },
      ])

      setFeedback(
        `Situazione regolare confermata. Prossimo check-in entro le ${nextDeadline.toLocaleTimeString(
          'it-IT',
          { hour: '2-digit', minute: '2-digit' }
        )}.`
      )
      await loadSessions()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Impossibile registrare la conferma di check-in.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleStopSession = async (session: SafetyCheckInSession) => {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    setFeedback(null)

    try {
      const { error: stopErr } = await supabase
        .from('safety_checkins')
        .update({
          status: 'STOPPED',
          stopped_at: new Date().toISOString(),
          stopped_by: operatorLabel,
        })
        .eq('id', session.id)

      if (stopErr) throw stopErr

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `CHECKIN_SICUREZZA_TERMINATO (${session.operator_name}) da ${operatorLabel}`,
          status: 'SUCCESS',
        },
      ])

      setFeedback('Timer di sicurezza disattivato regolarmente.')
      await loadSessions()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore durante la chiusura del timer.'))
    } finally {
      setSubmitting(false)
    }
  }

  // Calcolo stato temporale della sessione attiva dell'utente
  const myTimerState = useMemo(() => {
    if (!mySession) return null
    const deadlineMs = new Date(mySession.next_deadline_at).getTime()
    const graceMs = (mySession.grace_minutes || 5) * 60 * 1000
    const hardLimitMs = deadlineMs + graceMs

    const remainingToDeadline = deadlineMs - nowMs
    const remainingToAlarm = hardLimitMs - nowMs

    const isOverdue = mySession.status === 'OVERDUE' || remainingToAlarm <= 0
    const isGracePeriod = !isOverdue && remainingToDeadline <= 0

    return {
      remainingToDeadline,
      remainingToAlarm,
      isGracePeriod,
      isOverdue,
    }
  }, [mySession, nowMs])

  return (
    <div
      className={
        'bg-neutral-900 border rounded-xl p-4 sm:p-6 shadow-xl ' +
        (overdueCount > 0
          ? 'border-red-500 border-t-2 border-t-red-500'
          : 'border-neutral-800 border-t-2 border-t-emerald-500') +
        (isPanelOpen ? ' space-y-5' : '')
      }
    >
      {/* Intestazione Sezione */}
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-neutral-800 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-xs font-bold uppercase">
              Dead Man&apos;s Switch
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Check-In Periodico di Sicurezza Operatori
            </h2>
            {sessions.length > 0 && (
              <span
                className={
                  'px-2.5 py-0.5 rounded text-xs font-extrabold uppercase ' +
                  (overdueCount > 0
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-emerald-950 text-emerald-300 border border-emerald-600')
                }
              >
                {overdueCount > 0
                  ? `${overdueCount} ALLARME MANCATO CHECK-IN`
                  : `${sessions.length} Timer Attivi`}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Verifica periodica uomo a terra per servizi notturni, statici o isolati con allerta automatica Telegram dopo 5 min di mancata risposta
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsPanelOpen((prev) => !prev)}
          className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold self-start lg:self-auto"
        >
          {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
        </button>
      </div>

      {isPanelOpen && (
        <>
          {error && (
            <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
              {error}
            </div>
          )}

          {feedback && (
            <div className="p-3.5 bg-emerald-950/50 border border-emerald-800 text-emerald-200 text-sm rounded-lg flex items-center justify-between">
              <span>{feedback}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs uppercase underline"
              >
                Chiudi
              </button>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-neutral-400 py-3 text-center">
              Verifica timer di sicurezza attivi...
            </p>
          ) : mySession && myTimerState ? (
            /* ============================================================ */
            /* TIMER ATTIVO DELL'OPERATORE CONNESSO                         */
            /* ============================================================ */
            <div
              className={
                'rounded-xl p-4 sm:p-5 border-2 space-y-4 ' +
                (myTimerState.isOverdue
                  ? 'bg-red-950/70 border-red-500'
                  : myTimerState.isGracePeriod
                  ? 'bg-amber-950/50 border-amber-400'
                  : 'bg-neutral-950 border-emerald-600/80')
              }
            >
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {myTimerState.isOverdue ? (
                      <span className="px-2.5 py-0.5 rounded bg-red-600 text-white text-xs font-extrabold uppercase animate-pulse">
                        ALLARME INVIATO AL COMANDO (CHECK-IN SCADUTO)
                      </span>
                    ) : myTimerState.isGracePeriod ? (
                      <span className="px-2.5 py-0.5 rounded bg-amber-400 text-neutral-950 text-xs font-extrabold uppercase animate-pulse">
                        TEMPO SCADUTO — CONFERMA SUBITO!
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded bg-emerald-500 text-neutral-950 text-xs font-extrabold uppercase">
                        Monitoraggio Attivo ({operatorLabel})
                      </span>
                    )}

                    <span className="text-xs font-mono text-neutral-300">
                      Ciclo: ogni {mySession.interval_minutes} min
                    </span>
                  </div>

                  {mySession.duty_note && (
                    <div className="text-sm sm:text-base font-semibold text-white">
                      Servizio: <span className="text-amber-300">{mySession.duty_note}</span>
                    </div>
                  )}

                  <div className="text-xs text-neutral-400">
                    Ultimo check-in:{' '}
                    <strong className="text-neutral-200 font-mono">
                      {new Date(mySession.last_checkin_at).toLocaleTimeString('it-IT', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </strong>
                    {' • '}
                    Scadenza fissata alle:{' '}
                    <strong className="text-neutral-200 font-mono">
                      {new Date(mySession.next_deadline_at).toLocaleTimeString('it-IT', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                  </div>
                </div>

                {/* Conto alla rovescia gigante */}
                <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 text-center shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-400 font-bold">
                    {myTimerState.isOverdue
                      ? 'Stato Allerta'
                      : myTimerState.isGracePeriod
                      ? 'Allarme Telegram tra'
                      : 'Prossimo Check-In tra'}
                  </div>
                  <div
                    className={
                      'font-mono text-2xl sm:text-3xl font-extrabold tracking-wider mt-0.5 ' +
                      (myTimerState.isOverdue
                        ? 'text-red-400 animate-pulse'
                        : myTimerState.isGracePeriod
                        ? 'text-amber-400 animate-pulse'
                        : 'text-emerald-400')
                    }
                  >
                    {myTimerState.isOverdue
                      ? 'SCADUTO'
                      : myTimerState.isGracePeriod
                      ? formatCountdown(myTimerState.remainingToAlarm)
                      : formatCountdown(myTimerState.remainingToDeadline)}
                  </div>
                </div>
              </div>

              {/* Pulsante principale di conferma Check-In */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleConfirmCheckIn(mySession)}
                  className={
                    'flex-1 min-h-[48px] font-extrabold text-sm sm:text-base uppercase tracking-wider px-5 py-3 rounded-xl transition shadow-lg disabled:opacity-50 ' +
                    (myTimerState.isOverdue || myTimerState.isGracePeriod
                      ? 'bg-emerald-400 hover:bg-emerald-300 text-neutral-950 animate-pulse'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950')
                  }
                >
                  {submitting
                    ? 'Registrazione GPS & Conferma...'
                    : 'Conferma Situazione Regolare (Check-In)'}
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleStopSession(mySession)}
                  className="min-h-[48px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs sm:text-sm font-bold uppercase tracking-wider px-4 py-3 rounded-xl transition disabled:opacity-50"
                >
                  Termina Servizio
                </button>
              </div>
            </div>
          ) : (
            /* ============================================================ */
            /* MODULO AVVIO NUOVO TIMER DI SICUREZZA                        */
            /* ============================================================ */
            <form
              onSubmit={handleStartTimer}
              className="p-4 sm:p-5 bg-neutral-950 border border-neutral-800 rounded-xl space-y-3.5 text-sm"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Intervallo Controllo
                  </label>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value={5}>Ogni 5 minuti (Test rapido)</option>
                    <option value={15}>Ogni 15 minuti (Alto Rischio)</option>
                    <option value={30}>Ogni 30 minuti</option>
                    <option value={45}>Ogni 45 minuti</option>
                    <option value={60}>Ogni 60 minuti (Standard Notturno)</option>
                    <option value={90}>Ogni 90 minuti</option>
                    <option value={120}>Ogni 120 minuti</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Servizio / Postazione in Corso (Opzionale)
                  </label>
                  <input
                    type="text"
                    value={dutyNote}
                    onChange={(e) => setDutyNote(e.target.value)}
                    placeholder="Es. Piantonamento notturno Residenza [RES-S] / Sopralluogo esterno"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-neutral-400">
                  Operatore: <strong className="text-neutral-200">{operatorLabel}</strong> • Tolleranza scadenza: 5 min
                </span>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-extrabold text-xs sm:text-sm uppercase tracking-wider px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {submitting ? 'Attivazione GPS...' : 'Attiva Timer di Sicurezza'}
                </button>
              </div>
            </form>
          )}

          {/* ============================================================== */}
          {/* MONITORAGGIO ALTRI OPERATORI IN SERVIZIO                       */}
          {/* ============================================================== */}
          {otherSessions.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="text-xs uppercase font-bold tracking-wider text-neutral-400">
                Operatori in Monitoraggio Attivo ({otherSessions.length})
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
                {otherSessions.map((s) => {
                  const deadlineMs = new Date(s.next_deadline_at).getTime()
                  const remaining = deadlineMs - nowMs
                  const isOverdue = s.status === 'OVERDUE' || remaining <= -(s.grace_minutes || 5) * 60000
                  const hasGps = s.last_lat !== null && s.last_lng !== null

                  return (
                    <div
                      key={s.id}
                      className={
                        'p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ' +
                        (isOverdue
                          ? 'bg-red-950/40 border-red-500'
                          : 'bg-neutral-950 border-neutral-800')
                      }
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">{s.operator_name}</span>
                          <span
                            className={
                              'font-mono text-xs font-extrabold px-2 py-0.5 rounded ' +
                              (isOverdue
                                ? 'bg-red-600 text-white animate-pulse'
                                : 'bg-neutral-900 text-emerald-400 border border-neutral-700')
                            }
                          >
                            {isOverdue
                              ? 'ALLARME SCADUTO'
                              : remaining > 0
                              ? `-${formatCountdown(remaining)}`
                              : 'IN TOLLERANZA'}
                          </span>
                        </div>

                        {s.duty_note && (
                          <div className="text-neutral-300">{s.duty_note}</div>
                        )}

                        <div className="text-xs text-neutral-400">
                          Ultimo OK:{' '}
                          {new Date(s.last_checkin_at).toLocaleTimeString('it-IT', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          • Scadenza:{' '}
                          {new Date(s.next_deadline_at).toLocaleTimeString('it-IT', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800/80 pt-2">
                        {hasGps ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              `${s.last_lat},${s.last_lng}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold uppercase text-amber-300 hover:text-amber-200 underline"
                          >
                            Posizione GPS Maps &nearr;
                          </a>
                        ) : (
                          <span className="text-xs text-neutral-500">GPS non disponibile</span>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleStopSession(s)}
                            className="px-2.5 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 text-[11px] font-semibold uppercase"
                          >
                            Chiudi Timer (Comando)
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
