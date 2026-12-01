'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '../utils/supabase/client'

interface ProximityConflictAlert {
  id: string
  source_type: 'SIGHTING' | 'MOVEMENT_RS' | 'APPOINTMENT' | 'MISSION'
  unwanted_contact_id: string | null
  unwanted_subject_name: string
  alert_level: string
  matched_area: string
  rs_context: string
  sighting_context: string
  security_directive: string | null
  is_acknowledged: boolean
  created_at: string
}

interface ProximityConflictBannerProps {
  userEmail: string
  userRole: string
  onAuditUpdated?: () => void
}

function sourceLabel(sourceType: ProximityConflictAlert['source_type']): string {
  switch (sourceType) {
    case 'SIGHTING':
      return 'Segnalazione Watchlist'
    case 'MOVEMENT_RS':
      return 'Aggiornamento Posizione R.S.'
    case 'APPOINTMENT':
      return 'Agenda Appuntamenti'
    case 'MISSION':
      return 'Pianificazione Missione'
    default:
      return 'Controllo Automatico'
  }
}

export default function ProximityConflictBanner({
  userEmail,
  userRole,
  onAuditUpdated,
}: ProximityConflictBannerProps) {
  const supabase = useMemo(() => createClient(), [])
  const [alerts, setAlerts] = useState<ProximityConflictAlert[]>([])
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null)

  const normalizedRole = (userRole || '').toLowerCase().trim()
  const isAuthorized = normalizedRole === 'admin' || normalizedRole === 'operator'

  const fetchActiveAlerts = useCallback(async () => {
    if (!isAuthorized) return

    const { data, error } = await supabase
      .from('proximity_conflict_alerts')
      .select('*')
      .eq('is_acknowledged', false)
      .order('created_at', { ascending: false })
      .limit(5)

    if (!error && data) {
      setAlerts(data as ProximityConflictAlert[])
    }
  }, [isAuthorized, supabase])

  useEffect(() => {
    if (!isAuthorized) return

    fetchActiveAlerts()

    const channel = supabase
      .channel('proximity-conflict-alerts-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'proximity_conflict_alerts' },
        () => {
          fetchActiveAlerts()
        }
      )
      .subscribe()

    const interval = setInterval(() => {
      fetchActiveAlerts()
    }, 15000)

    return () => {
      supabase.removeChannel(channel)
      clearInterval(interval)
    }
  }, [fetchActiveAlerts, isAuthorized, supabase])

  const handleAcknowledge = async (alertItem: ProximityConflictAlert) => {
    if (acknowledgingId) return
    setAcknowledgingId(alertItem.id)

    try {
      const { error } = await supabase
        .from('proximity_conflict_alerts')
        .update({
          is_acknowledged: true,
          acknowledged_by: userEmail,
          acknowledged_at: new Date().toISOString(),
        })
        .eq('id', alertItem.id)

      if (!error) {
        setAlerts((prev) => prev.filter((a) => a.id !== alertItem.id))

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `ALLERTA_ANTI_INCROCIO_ARCHIVIATA [${alertItem.unwanted_subject_name} - Area: ${alertItem.matched_area}]`,
            status: 'SUCCESS',
          },
        ])

        onAuditUpdated?.()
      }
    } finally {
      setAcknowledgingId(null)
    }
  }

  if (!isAuthorized || alerts.length === 0) {
    return null
  }

  return (
    <div className="space-y-3">
      {alerts.map((item) => {
        const isBusy = acknowledgingId === item.id
        return (
          <div
            key={item.id}
            className="bg-red-950/95 border-2 border-red-500 rounded-xl p-4 sm:p-5 shadow-2xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-red-600 text-white text-xs font-extrabold uppercase tracking-wider animate-pulse">
                  ALLERTA ANTI-INCROCIO WATCHLIST
                </span>
                <span className="px-2.5 py-0.5 rounded bg-neutral-950 border border-red-500/70 text-red-200 text-xs font-bold uppercase">
                  Allerta {item.alert_level}
                </span>
                <span className="px-2.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold uppercase">
                  Area: {item.matched_area}
                </span>
                <span className="text-xs font-mono text-red-200">
                  {new Date(item.created_at).toLocaleString('it-IT', {
                    timeZone: 'Europe/Rome',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  • {sourceLabel(item.source_type)}
                </span>
              </div>

              <div className="text-base sm:text-lg font-bold text-white">
                Soggetto Non Gradito: <span className="text-amber-300">{item.unwanted_subject_name}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs sm:text-sm">
                <div className="p-2.5 rounded-lg bg-neutral-950/80 border border-red-800/70 text-neutral-100">
                  <span className="block text-[11px] uppercase font-bold text-amber-300 mb-0.5">
                    Situazione / Agenda Dott. R.S.:
                  </span>
                  {item.rs_context}
                </div>

                <div className="p-2.5 rounded-lg bg-neutral-950/80 border border-red-800/70 text-neutral-100">
                  <span className="block text-[11px] uppercase font-bold text-red-300 mb-0.5">
                    Rilevamento Soggetto Non Gradito:
                  </span>
                  {item.sighting_context}
                </div>
              </div>

              {item.security_directive && (
                <div className="p-2.5 rounded-lg bg-red-900/50 border border-red-500/60 text-xs sm:text-sm text-white">
                  <strong className="uppercase text-red-200">Disposizione Operativa:</strong>{' '}
                  {item.security_directive}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAcknowledge(item)}
                className="min-h-[42px] bg-white hover:bg-neutral-200 text-red-950 font-extrabold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition shadow-md disabled:opacity-50"
              >
                {isBusy ? 'Archiviazione...' : 'Presa Visione / Archivia'}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
