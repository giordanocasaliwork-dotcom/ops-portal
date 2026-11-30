 'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '../utils/supabase/client'

interface SiteOption {
  id: string
  callsign: string
  name: string
  address: string
  site_type: string
}

interface TrafficCenter {
  lat: number
  lon: number
  label: string
  accuracy?: number
  source: 'gps' | 'site' | 'default'
}

export interface LocalTrafficIncident {
  severity: 'CRITICA' | 'ALTA' | 'MODERATA' | 'LIEVE'
  type: string
  road: string
  stretch: string
  details: string
  distance_estimate: string
}

export interface TrafficReport50Km {
  status_level: 'REGOLARE' | 'ATTENZIONE' | 'CRITICO'
  area_resolved: string
  summary: string
  incidents: LocalTrafficIncident[]
  alternative_routes: string
}

interface TrafficMonitorProps {
  userEmail?: string
}

const DEFAULT_CENTER: TrafficCenter = {
  lat: 41.8339,
  lon: 12.4706,
  label: '[HQ-EUR] Piazza Luigi Sturzo, 15 — Roma',
  source: 'default',
}

const RADIUS_KM = 50

export default function TrafficMonitor(_props: TrafficMonitorProps) {
  const supabase = useMemo(() => createClient(), [])

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [center, setCenter] = useState<TrafficCenter>(DEFAULT_CENTER)
  const [sites, setSites] = useState<SiteOption[]>([])
  const [selectedSiteId, setSelectedSiteId] = useState<string>('')
  const [locatingGps, setLocatingGps] = useState(false)
  const [geocodingSite, setGeocodingSite] = useState(false)

  const [showLiveMap, setShowLiveMap] = useState(true)
  const [analyzingTraffic, setAnalyzingTraffic] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [report, setReport] = useState<TrafficReport50Km | null>(null)
  const [reportModel, setReportModel] = useState<string | null>(null)
  const [reportGeneratedAt, setReportGeneratedAt] = useState<string | null>(null)
  const [copiedBulletin, setCopiedBulletin] = useState(false)

  useEffect(() => {
    const loadSites = async () => {
      const { data } = await supabase
        .from('operational_sites')
        .select('id, callsign, name, address, site_type')
        .order('callsign', { ascending: true })
      if (data) setSites(data as SiteOption[])
    }
    loadSites()
  }, [supabase])

  const acquireGpsLocation = useCallback((silent = false) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!silent) {
        setError('Geolocalizzazione GPS non supportata da questo browser.')
      }
      return
    }

    setLocatingGps(true)
    if (!silent) setError(null)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lon = Number(pos.coords.longitude.toFixed(6))
        const accuracy = Math.round(pos.coords.accuracy)
        setSelectedSiteId('')
        setCenter({
          lat,
          lon,
          label: `Posizione GPS Attuale (${lat}, ${lon})`,
          accuracy,
          source: 'gps',
        })
        setReport(null)
        setReportModel(null)
        setReportGeneratedAt(null)
        setLocatingGps(false)
      },
      (err) => {
        setLocatingGps(false)
        if (!silent) {
          if (err.code === 1) {
            setError(
              'Permesso GPS negato: autorizza la posizione nel browser oppure seleziona una sede dal menu.'
            )
          } else {
            setError('Impossibile rilevare la posizione GPS attuale. Uso coordinata di riferimento.')
          }
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    )
  }, [])

  useEffect(() => {
    acquireGpsLocation(true)
  }, [acquireGpsLocation])

  const handleSelectSite = async (siteId: string) => {
    setSelectedSiteId(siteId)
    if (!siteId) return

    const site = sites.find((s) => s.id === siteId)
    if (!site) return

    setGeocodingSite(true)
    setError(null)

    try {
      const cleanAddress = site.address.replace(/^\[[^\]]+\]\s*/, '').trim()
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          cleanAddress
        )}`,
        {
          headers: { Accept: 'application/json' },
        }
      )

      if (!res.ok) throw new Error('Geocodifica indirizzo non disponibile.')
      const results = (await res.json()) as Array<{ lat: string; lon: string }>

      if (results && results.length > 0) {
        const lat = Number(Number(results[0].lat).toFixed(6))
        const lon = Number(Number(results[0].lon).toFixed(6))
        setCenter({
          lat,
          lon,
          label: `[${site.callsign}] ${site.name} — ${site.address}`,
          source: 'site',
        })
        setReport(null)
        setReportModel(null)
        setReportGeneratedAt(null)
      } else {
        setError(`Coordinate non trovate per ${site.callsign}. Verifica l'indirizzo nel registro.`)
      }
    } catch {
      setError('Errore durante il centraggio geografico sulla sede selezionata.')
    } finally {
      setGeocodingSite(false)
    }
  }

  const handleAnalyzeLocalTraffic = async () => {
    setAnalyzingTraffic(true)
    setError(null)

    try {
      const { data, error: fnError } = await supabase.functions.invoke('analyze-route-risk', {
        body: {
          mode: 'local_traffic_50km',
          lat: center.lat,
          lon: center.lon,
          radius_km: RADIUS_KM,
          label: center.label,
        },
      })

      if (fnError) {
        throw new Error(fnError.message || 'Errore invocazione analisi viabilità 50 km.')
      }

      if (data?.error) {
        throw new Error(String(data.error))
      }

      if (!data?.traffic_report) {
        throw new Error('Risposta bollettino viabilità non valida.')
      }

      setReport(data.traffic_report as TrafficReport50Km)
      setReportModel(data.model ? String(data.model) : null)
      setReportGeneratedAt(
        data.generated_at
          ? new Date(String(data.generated_at)).toLocaleTimeString('it-IT', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          : new Date().toLocaleTimeString('it-IT', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
      )
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Errore durante l’analisi della viabilità locale.'
      setError(msg)
    } finally {
      setAnalyzingTraffic(false)
    }
  }

  const handleCopyBulletin = async () => {
    const lines = [
      `BOLLETTINO VIABILITA H24 (RAGGIO ${RADIUS_KM} KM)`,
      `Centro Monitoraggio: ${report?.area_resolved || center.label}`,
      `Coordinate: ${center.lat}, ${center.lon}${
        reportGeneratedAt ? ` | Aggiornato: ${reportGeneratedAt}` : ''
      }`,
      `Mappa Traffico Live: https://www.google.com/maps/@${center.lat},${center.lon},11z/data=!5m1!1e1`,
      '',
    ]

    if (!report) {
      lines.push(
        'Mappa traffico live attiva. Esegui "Analizza Viabilità 50 km" per generare il riepilogo testuale.'
      )
    } else {
      lines.push(`Stato Circolazione: ${report.status_level}`)
      if (report.summary) {
        lines.push(`Sintesi: ${report.summary}`)
      }
      if (report.incidents.length > 0) {
        lines.push('', `Criticità e Cantieri Rilevati (${report.incidents.length}):`)
        report.incidents.forEach((inc, idx) => {
          const stretch = inc.stretch ? ` (${inc.stretch})` : ''
          lines.push(
            `${idx + 1}. [${inc.severity}] ${inc.road} — ${inc.type}${stretch}: ${inc.details} [${inc.distance_estimate}]`
          )
        })
      } else {
        lines.push('', `Nessuna criticità grave segnalata entro ${RADIUS_KM} km.`)
      }
      if (report.alternative_routes) {
        lines.push('', `Direttrici Scorrevoli / Alternative: ${report.alternative_routes}`)
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedBulletin(true)
      setTimeout(() => setCopiedBulletin(false), 2200)
    } catch {
      setError('Impossibile copiare il bollettino negli appunti.')
    }
  }

  const statusBadge = (status: TrafficReport50Km['status_level']) => {
    if (status === 'CRITICO') return 'bg-red-950 text-red-300 border-red-600'
    if (status === 'ATTENZIONE') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    return 'bg-emerald-950/85 text-emerald-300 border-emerald-600'
  }

  const severityBadge = (sev: LocalTrafficIncident['severity']) => {
    if (sev === 'CRITICA') return 'bg-red-950 text-red-300 border-red-600'
    if (sev === 'ALTA') return 'bg-orange-950/90 text-orange-300 border-orange-600'
    if (sev === 'MODERATA') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  const wazeEmbedUrl = `https://embed.waze.com/iframe?zoom=10&lat=${center.lat}&lon=${center.lon}&ct=livemap`
  const googleTrafficUrl = `https://www.google.com/maps/@${center.lat},${center.lon},11z/data=!5m1!1e1`

  return (
    <div
      className={
        'bg-neutral-900 border border-neutral-800 border-t-2 border-t-orange-500 rounded-xl p-4 sm:p-6 shadow-xl ' +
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
            <span className="px-2.5 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/40 text-xs font-bold uppercase">
              Viabilità H24 • Raggio {RADIUS_KM} km
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Monitoraggio Traffico, Incidenti &amp; Chiusure Stradali
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Mappa live H24 e bollettino AI su richiesta entro {RADIUS_KM} km • Indipendente dall&apos;analisi missioni
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                disabled={locatingGps}
                onClick={() => acquireGpsLocation(false)}
                className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-orange-300 border border-orange-700/80 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold disabled:opacity-50"
              >
                {locatingGps ? 'Rilevamento GPS...' : 'Aggancia GPS'}
              </button>

              <button
                type="button"
                disabled={analyzingTraffic}
                onClick={handleAnalyzeLocalTraffic}
                className="min-h-[38px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50"
              >
                {analyzingTraffic ? 'Analisi in corso...' : `Analizza Viabilità ${RADIUS_KM} km`}
              </button>

              <button
                type="button"
                onClick={handleCopyBulletin}
                className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
              >
                {copiedBulletin ? 'Bollettino Copiato' : 'Copia Bollettino'}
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

          {/* BARRA CONTROLLO CENTRO GEOGRAFICO (50 KM) */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      'px-2.5 py-0.5 rounded text-xs font-bold uppercase border ' +
                      (center.source === 'gps'
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
                        : center.source === 'site'
                        ? 'bg-sky-950/80 text-sky-300 border-sky-600'
                        : 'bg-amber-950/80 text-amber-300 border-amber-600')
                    }
                  >
                    {center.source === 'gps'
                      ? 'GPS LIVE AGGANCIATO'
                      : center.source === 'site'
                      ? 'CENTRATO SU SEDE'
                      : 'RIFERIMENTO BASE'}
                  </span>
                  <span className="font-mono text-xs text-neutral-400">
                    {center.lat}, {center.lon}
                    {center.accuracy ? ` (±${center.accuracy}m)` : ''} • Raggio {RADIUS_KM} km
                  </span>
                  {reportGeneratedAt && (
                    <span className="font-mono text-xs text-orange-300">
                      • Bollettino {reportGeneratedAt}
                    </span>
                  )}
                </div>

                <div className="text-sm sm:text-base font-bold text-white">{center.label}</div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sites.length > 0 && (
                  <select
                    aria-label="Centra radar 50 km su sede registrata"
                    value={selectedSiteId}
                    disabled={geocodingSite}
                    onChange={(e) => handleSelectSite(e.target.value)}
                    className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold rounded-lg px-3 py-1.5"
                  >
                    <option value="">
                      {geocodingSite
                        ? 'Centraggio sede...'
                        : '-- Sposta centro 50 km su Sede --'}
                    </option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.callsign}] {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setShowLiveMap(!showLiveMap)}
                  className={
                    'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase border font-semibold transition ' +
                    (showLiveMap
                      ? 'bg-orange-500/20 text-orange-300 border-orange-500/60'
                      : 'bg-neutral-900 text-neutral-300 border-neutral-700')
                  }
                >
                  {showLiveMap ? 'Nascondi Mappa' : 'Mostra Mappa Live'}
                </button>
              </div>
            </div>

            {/* COLLEGAMENTI RAPIDI SALE OPERATIVE VIABILITA' */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-800/80 text-xs">
              <span className="text-neutral-400 uppercase font-semibold">Fonti Dirette:</span>
              <a
                href={googleTrafficUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-800/70 font-semibold transition"
              >
                Google Maps Traffic (50 km) ↗
              </a>
              <a
                href="https://www.cciss.it/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-sky-300 border border-sky-800/70 font-semibold transition"
              >
                CCISS Viaggiare Informati ↗
              </a>
              <a
                href="https://www.luceverde.it/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-amber-300 border border-amber-800/70 font-semibold transition"
              >
                Luceverde / Polizia Locale ↗
              </a>
              <a
                href="https://www.autostrade.it/it/traffico"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 text-orange-300 border border-orange-800/70 font-semibold transition"
              >
                Autostrade per l&apos;Italia ↗
              </a>
            </div>
          </div>

          {/* BOLLETTINO TESTUALE VIABILITA' 50 KM SU RICHIESTA */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm uppercase font-bold text-white">
                  Bollettino Viabilità &amp; Criticità entro {RADIUS_KM} km
                </span>
                {report && (
                  <span
                    className={`px-2.5 py-0.5 rounded border text-xs font-bold uppercase ${statusBadge(
                      report.status_level
                    )}`}
                  >
                    STATO: {report.status_level}
                  </span>
                )}
                {reportModel && (
                  <span className="font-mono text-[11px] text-neutral-400">
                    [{reportModel}]
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={analyzingTraffic}
                onClick={handleAnalyzeLocalTraffic}
                className="min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase font-bold bg-orange-400 hover:bg-orange-300 text-neutral-950 transition disabled:opacity-50 self-start sm:self-auto"
              >
                {analyzingTraffic
                  ? 'Interrogazione fonti viabilità...'
                  : report
                  ? 'Aggiorna Bollettino 50 km'
                  : `Analizza Viabilità ${RADIUS_KM} km`}
              </button>
            </div>

            {!report && !analyzingTraffic && (
              <div className="p-3.5 bg-neutral-900/80 border border-neutral-800 rounded-lg text-xs sm:text-sm text-neutral-300">
                Premi <strong className="text-orange-300">Analizza Viabilità {RADIUS_KM} km</strong> per interrogare in tempo reale le fonti stradali (ANAS, Autostrade, Luceverde, CCISS) e ottenere il riepilogo scritto di incidenti, cantieri e direttrici alternative nell&apos;area selezionata.
              </div>
            )}

            {analyzingTraffic && (
              <div className="p-4 bg-neutral-900/80 border border-orange-700/50 rounded-lg text-xs sm:text-sm text-orange-200 animate-pulse">
                Scansione in corso di incidenti, chiusure, cantieri e flussi nel raggio di {RADIUS_KM} km attorno a {center.label}...
              </div>
            )}

            {report && !analyzingTraffic && (
              <div className="space-y-3.5 text-xs sm:text-sm">
                <div className="p-3.5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-1.5">
                  <div className="text-xs uppercase font-bold text-orange-300">
                    Quadrante Analizzato: {report.area_resolved} (Raggio {RADIUS_KM} km)
                  </div>
                  <div className="text-neutral-100 leading-relaxed whitespace-pre-line">
                    {report.summary}
                  </div>
                </div>

                {report.incidents.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="text-xs uppercase font-bold text-neutral-400">
                      Segnalazioni, Cantieri &amp; Nodi Rilevati ({report.incidents.length}):
                    </div>
                    {report.incidents.map((inc, idx) => (
                      <div
                        key={idx}
                        className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded border text-xs font-bold uppercase ${severityBadge(
                              inc.severity
                            )}`}
                          >
                            {inc.severity}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-400 text-neutral-950 font-mono text-xs font-bold">
                            {inc.road}
                          </span>
                          <span className="font-bold text-white">{inc.type}</span>
                          {inc.distance_estimate && (
                            <span className="font-mono text-xs text-orange-300 font-semibold">
                              • {inc.distance_estimate}
                            </span>
                          )}
                        </div>

                        {inc.stretch && (
                          <div className="text-xs text-amber-200 font-medium">
                            Tratto: {inc.stretch}
                          </div>
                        )}

                        <div className="text-neutral-200 leading-relaxed">{inc.details}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 bg-neutral-900/70 border border-neutral-800 rounded-lg text-neutral-300">
                    Nessun incidente grave o chiusura straordinaria segnalata nel quadrante di {RADIUS_KM} km.
                  </div>
                )}

                {report.alternative_routes && (
                  <div className="p-3.5 bg-emerald-950/25 border border-emerald-800/60 rounded-lg space-y-1">
                    <div className="text-xs uppercase font-bold text-emerald-300">
                      Direttrici Scorrevoli &amp; Viabilità Alternativa Consigliata
                    </div>
                    <div className="text-neutral-200 leading-relaxed whitespace-pre-line">
                      {report.alternative_routes}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* MAPPA TRAFFICO LIVE INTERATTIVA */}
          {showLiveMap && (
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-neutral-900/90 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="uppercase font-bold text-orange-300">
                  Mappa Traffico Live &amp; Segnalazioni Tempo Reale (Raggio ~{RADIUS_KM} km)
                </span>
                <span className="text-neutral-400">
                  Zoom interattivo: flussi, incidenti, code e chiusure arterie principali
                </span>
              </div>
              <iframe
                src={wazeEmbedUrl}
                title="Mappa Traffico Live 50 km"
                className="w-full h-72 sm:h-96 border-0"
                loading="lazy"
                allowFullScreen
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
