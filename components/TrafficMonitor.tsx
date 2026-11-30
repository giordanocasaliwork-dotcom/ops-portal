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

export interface TrafficIncidentItem {
  id: string
  categoryCode: number
  categoryLabel: string
  severity: 'CRITICA' | 'ALTA' | 'MODERATA' | 'LIEVE'
  roadNumbers: string[]
  from: string
  to: string
  description: string
  delayMinutes: number
  lengthMeters: number
  distanceKm: number
  lat: number
  lon: number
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

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

function computeBoundingBox50Km(lat: number, lon: number) {
  const dLat = RADIUS_KM / 111.32
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180))
  const dLon = RADIUS_KM / (111.32 * cosLat)
  return {
    minLon: Number((lon - dLon).toFixed(6)),
    minLat: Number((lat - dLat).toFixed(6)),
    maxLon: Number((lon + dLon).toFixed(6)),
    maxLat: Number((lat + dLat).toFixed(6)),
  }
}

function mapTomTomCategory(code: number): string {
  switch (code) {
    case 1:
      return 'Incidente Stradale'
    case 2:
      return 'Nebbia / Visibilità Ridotta'
    case 3:
      return 'Condizioni Meteo Avverse'
    case 4:
      return 'Pioggia Intensa'
    case 5:
      return 'Ghiaccio / Neve'
    case 6:
      return 'Coda / Rallentamento'
    case 7:
      return 'Chiusura Corsia'
    case 8:
      return 'Strada Chiusa'
    case 9:
      return 'Lavori / Cantiere'
    case 10:
      return 'Vento Forte'
    case 11:
      return 'Allagamento'
    case 14:
      return 'Veicolo in Avaria'
    default:
      return 'Criticità Viabilità'
  }
}

function mapMagnitudeToSeverity(
  magnitude: number,
  categoryCode: number
): TrafficIncidentItem['severity'] {
  if (categoryCode === 8 || magnitude >= 4) return 'CRITICA'
  if (categoryCode === 1 || magnitude === 3) return 'ALTA'
  if (magnitude === 2) return 'MODERATA'
  return 'LIEVE'
}

export default function TrafficMonitor({ userEmail }: TrafficMonitorProps) {
  const supabase = useMemo(() => createClient(), [])

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [center, setCenter] = useState<TrafficCenter>(DEFAULT_CENTER)
  const [sites, setSites] = useState<SiteOption[]>([])
  const [selectedSiteId, setSelectedSiteId] = useState<string>('')
  const [locatingGps, setLocatingGps] = useState(false)
  const [geocodingSite, setGeocodingSite] = useState(false)

  const [showLiveMap, setShowLiveMap] = useState(true)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const [tomtomKey, setTomtomKey] = useState<string>(
    () => process.env.NEXT_PUBLIC_TOMTOM_API_KEY || ''
  )
  const [showKeyConfig, setShowKeyConfig] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')

  const [incidents, setIncidents] = useState<TrafficIncidentItem[]>([])
  const [loadingFeed, setLoadingFeed] = useState(false)
  const [feedError, setFeedError] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<
    'TUTTI' | 'INCIDENTI_CHIUSURE' | 'CODE' | 'CANTIERI'
  >('TUTTI')
  const [copiedBulletin, setCopiedBulletin] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedKey = window.localStorage.getItem('ops_tomtom_api_key')
      if (savedKey && !process.env.NEXT_PUBLIC_TOMTOM_API_KEY) {
        setTomtomKey(savedKey)
        setKeyDraft(savedKey)
      }
    }
  }, [])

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
        setFeedError('Geolocalizzazione GPS non supportata da questo browser.')
      }
      return
    }

    setLocatingGps(true)
    if (!silent) setFeedError(null)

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
        setLocatingGps(false)
      },
      (err) => {
        setLocatingGps(false)
        if (!silent) {
          if (err.code === 1) {
            setFeedError(
              'Permesso GPS negato: autorizza la posizione nel browser oppure seleziona una sede dal menu.'
            )
          } else {
            setFeedError('Impossibile rilevare la posizione GPS attuale. Uso coordinata di riferimento.')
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
    setFeedError(null)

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
      } else {
        setFeedError(`Coordinate non trovate per ${site.callsign}. Verifica l'indirizzo nel registro.`)
      }
    } catch {
      setFeedError('Errore durante il centraggio geografico sulla sede selezionata.')
    } finally {
      setGeocodingSite(false)
    }
  }

  const fetchTrafficIncidents = useCallback(async () => {
    const nowLabel = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })

    if (!tomtomKey.trim()) {
      setIncidents([])
      setLastUpdated(nowLabel)
      return
    }

    setLoadingFeed(true)
    setFeedError(null)

    try {
      const bbox = computeBoundingBox50Km(center.lat, center.lon)
      const bboxStr = `${bbox.minLon},${bbox.minLat},${bbox.maxLon},${bbox.maxLat}`
      const fields = encodeURIComponent(
        '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},from,to,length,delay,roadNumbers}}}'
      )

      const url = `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(
        tomtomKey.trim()
      )}&bbox=${bboxStr}&fields=${fields}&language=it-IT&timeValidityFilter=present`

      const res = await fetch(url)
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          throw new Error('Chiave API TomTom non valida o quota giornaliera esaurita.')
        }
        throw new Error(`Errore feed viabilità (${res.status}).`)
      }

      const data = await res.json()
      const rawList = Array.isArray(data?.incidents) ? data.incidents : []

      const parsed: TrafficIncidentItem[] = rawList
        .map((item: any, idx: number): TrafficIncidentItem | null => {
          const props = item?.properties || {}
          const geom = item?.geometry || {}
          let incLon = center.lon
          let incLat = center.lat

          if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
            incLon = Number(geom.coordinates[0])
            incLat = Number(geom.coordinates[1])
          } else if (
            geom.type === 'LineString' &&
            Array.isArray(geom.coordinates) &&
            geom.coordinates.length > 0
          ) {
            const mid = geom.coordinates[Math.floor(geom.coordinates.length / 2)]
            if (Array.isArray(mid)) {
              incLon = Number(mid[0])
              incLat = Number(mid[1])
            }
          }

          const distKm = Number(haversineKm(center.lat, center.lon, incLat, incLon).toFixed(1))
          if (distKm > RADIUS_KM) return null

          const catCode = Number(props.iconCategory || 0)
          const magnitude = Number(props.magnitudeOfDelay || 0)
          const eventsDesc = Array.isArray(props.events)
            ? props.events
                .map((ev: any) => ev?.description)
                .filter(Boolean)
                .join(' • ')
            : ''

          const delaySec = Number(props.delay || 0)
          const delayMinutes = delaySec > 0 ? Math.max(1, Math.round(delaySec / 60)) : 0

          return {
            id: String(props.id || `inc_${idx}`),
            categoryCode: catCode,
            categoryLabel: mapTomTomCategory(catCode),
            severity: mapMagnitudeToSeverity(magnitude, catCode),
            roadNumbers: Array.isArray(props.roadNumbers) ? props.roadNumbers : [],
            from: String(props.from || '').trim(),
            to: String(props.to || '').trim(),
            description: eventsDesc || mapTomTomCategory(catCode),
            delayMinutes,
            lengthMeters: Number(props.length || 0),
            distanceKm: distKm,
            lat: incLat,
            lon: incLon,
          }
        })
        .filter((x: TrafficIncidentItem | null): x is TrafficIncidentItem => x !== null)

      const severityRank: Record<TrafficIncidentItem['severity'], number> = {
        CRITICA: 4,
        ALTA: 3,
        MODERATA: 2,
        LIEVE: 1,
      }

      parsed.sort((a, b) => {
        const diffSev = severityRank[b.severity] - severityRank[a.severity]
        if (diffSev !== 0) return diffSev
        return a.distanceKm - b.distanceKm
      })

      setIncidents(parsed)
      setLastUpdated(nowLabel)
    } catch (err: any) {
      setFeedError(err.message || 'Errore aggiornamento bollettino viabilità 50 km.')
    } finally {
      setLoadingFeed(false)
    }
  }, [center.lat, center.lon, tomtomKey])

  useEffect(() => {
    fetchTrafficIncidents()
  }, [fetchTrafficIncidents])

  useEffect(() => {
    if (!autoRefresh) return
    const interval = setInterval(() => {
      fetchTrafficIncidents()
    }, 5 * 60 * 1000)
    return () => clearInterval(interval)
  }, [autoRefresh, fetchTrafficIncidents])

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = keyDraft.trim()
    setTomtomKey(clean)
    if (typeof window !== 'undefined') {
      if (clean) {
        window.localStorage.setItem('ops_tomtom_api_key', clean)
      } else {
        window.localStorage.removeItem('ops_tomtom_api_key')
      }
    }
    setShowKeyConfig(false)
  }

  const filteredIncidents = incidents.filter((inc) => {
    if (typeFilter === 'INCIDENTI_CHIUSURE') {
      return inc.categoryCode === 1 || inc.categoryCode === 7 || inc.categoryCode === 8
    }
    if (typeFilter === 'CODE') {
      return inc.categoryCode === 6
    }
    if (typeFilter === 'CANTIERI') {
      return inc.categoryCode === 9
    }
    return true
  })

  const criticalCount = incidents.filter(
    (i) => i.severity === 'CRITICA' || i.severity === 'ALTA'
  ).length

  const handleCopyBulletin = async () => {
    const lines = [
      `BOLLETTINO VIABILITA H24 (RAGGIO ${RADIUS_KM} KM)`,
      `Centro Monitoraggio: ${center.label}`,
      `Coordinate: ${center.lat}, ${center.lon} | Aggiornato: ${lastUpdated || 'Ora'}`,
      `Mappa Traffico Live: https://www.google.com/maps/@${center.lat},${center.lon},11z/data=!5m1!1e1`,
      '',
    ]

    if (!tomtomKey.trim()) {
      lines.push(
        'Mappa traffico live attiva. Configura chiave feed eventi per elenco automatico incidenti.'
      )
    } else if (filteredIncidents.length === 0) {
      lines.push(`Nessuna criticità rilevante segnalata nel raggio di ${RADIUS_KM} km.`)
    } else {
      lines.push(`Eventi rilevati (${filteredIncidents.length}):`)
      filteredIncidents.slice(0, 10).forEach((inc, idx) => {
        const road = inc.roadNumbers.length > 0 ? `[${inc.roadNumbers.join('/')}] ` : ''
        const stretch = inc.from || inc.to ? ` (${inc.from || '?'} -> ${inc.to || '?'})` : ''
        const delay = inc.delayMinutes > 0 ? ` | Ritardo: +${inc.delayMinutes} min` : ''
        lines.push(
          `${idx + 1}. [${inc.severity}] ${road}${inc.categoryLabel}${stretch} — ${inc.description} (${inc.distanceKm} km)${delay}`
        )
      })
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedBulletin(true)
      setTimeout(() => setCopiedBulletin(false), 2200)
    } catch {
      setFeedError('Impossibile copiare il bollettino negli appunti.')
    }
  }

  const severityBadge = (sev: TrafficIncidentItem['severity']) => {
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
            Radar locale entro {RADIUS_KM} km dalla posizione GPS o sede selezionata • Indipendente dall&apos;analisi AI di missione
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                disabled={locatingGps}
                onClick={() => acquireGpsLocation(false)}
                className="min-h-[38px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition disabled:opacity-50"
              >
                {locatingGps ? 'Rilevamento GPS...' : 'Aggancia Mia Posizione GPS'}
              </button>

              <button
                type="button"
                disabled={loadingFeed}
                onClick={fetchTrafficIncidents}
                className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-orange-300 border border-orange-700/80 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold disabled:opacity-50"
              >
                {loadingFeed ? 'Aggiornamento...' : 'Aggiorna Ora'}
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
          {feedError && (
            <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
              {feedError}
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
                  {lastUpdated && (
                    <span className="font-mono text-xs text-orange-300">
                      • Sync {lastUpdated}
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
                  onClick={() => setAutoRefresh(!autoRefresh)}
                  className={
                    'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase border font-semibold transition ' +
                    (autoRefresh
                      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700'
                      : 'bg-neutral-900 text-neutral-400 border-neutral-700')
                  }
                >
                  Auto-H24: {autoRefresh ? 'ON (5m)' : 'OFF'}
                </button>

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

          {/* MAPPA TRAFFICO LIVE INTERATTIVA */}
          {showLiveMap && (
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-neutral-900/90 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="uppercase font-bold text-orange-300">
                  Mappa Traffico Live &amp; Segnalazioni Tempo Reale (Raggio ~50 km)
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

          {/* RADAR TESTUALE EVENTI & INCIDENTI ENTRO 50 KM */}
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm uppercase font-bold text-white">
                  Radar Criticità &amp; Incidenti entro {RADIUS_KM} km
                </span>
                {tomtomKey.trim() && (
                  <span
                    className={
                      'px-2.5 py-0.5 rounded border text-xs font-bold uppercase ' +
                      (criticalCount > 0
                        ? 'bg-red-950 text-red-300 border-red-700'
                        : 'bg-emerald-950/70 text-emerald-300 border-emerald-700')
                    }
                  >
                    {criticalCount > 0
                      ? `${criticalCount} criticità elevate`
                      : `${incidents.length} eventi attivi`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {tomtomKey.trim() &&
                  (
                    [
                      { id: 'TUTTI', label: `Tutti (${incidents.length})` },
                      { id: 'INCIDENTI_CHIUSURE', label: 'Incidenti / Chiusure' },
                      { id: 'CODE', label: 'Code' },
                      { id: 'CANTIERI', label: 'Cantieri' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTypeFilter(tab.id)}
                      className={
                        'min-h-[32px] px-2.5 py-1 rounded-lg text-xs uppercase border transition ' +
                        (typeFilter === tab.id
                          ? 'bg-orange-400 text-neutral-950 border-orange-400 font-bold'
                          : 'bg-neutral-900 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                      }
                    >
                      {tab.label}
                    </button>
                  ))}

                {!process.env.NEXT_PUBLIC_TOMTOM_API_KEY && (
                  <button
                    type="button"
                    onClick={() => setShowKeyConfig(!showKeyConfig)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg text-xs uppercase border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-semibold"
                  >
                    {tomtomKey.trim() ? 'Chiave Feed API' : '+ Collega Feed Eventi API'}
                  </button>
                )}
              </div>
            </div>

            {showKeyConfig && (
              <form
                onSubmit={handleSaveApiKey}
                className="p-3.5 bg-neutral-900 border border-orange-700/60 rounded-lg space-y-2.5 text-xs sm:text-sm"
              >
                <div className="text-neutral-200">
                  Inserisci una chiave gratuita <strong>TomTom Traffic API</strong> (oppure impostala su Vercel come{' '}
                  <code className="text-orange-300">NEXT_PUBLIC_TOMTOM_API_KEY</code>) per ricevere automaticamente l&apos;elenco testuale degli incidenti e ritardi entro 50 km:
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="Incolla API Key TomTom..."
                    className="flex-1 bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-white font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs uppercase px-4 py-2 rounded-lg"
                  >
                    Salva Chiave
                  </button>
                </div>
              </form>
            )}

            {!tomtomKey.trim() ? (
              <div className="p-3.5 bg-neutral-900/80 border border-neutral-800 rounded-lg text-xs sm:text-sm text-neutral-300">
                La <strong>Mappa Traffico Live</strong> qui sopra è già attiva sul raggio di {RADIUS_KM} km attorno a{' '}
                <strong className="text-white">{center.label}</strong>. Per attivare anche la lista testuale automatica degli incidenti con distanza in km e minuti di ritardo, collega una chiave gratuita tramite il pulsante <strong>+ Collega Feed Eventi API</strong>.
              </div>
            ) : filteredIncidents.length > 0 ? (
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {filteredIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="bg-neutral-900 border border-neutral-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded border text-xs font-bold uppercase ${severityBadge(
                            inc.severity
                          )}`}
                        >
                          {inc.severity}
                        </span>
                        <span className="font-bold text-white">{inc.categoryLabel}</span>
                        {inc.roadNumbers.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-400 text-neutral-950 font-mono text-xs font-bold">
                            {inc.roadNumbers.join(' / ')}
                          </span>
                        )}
                        <span className="font-mono text-xs text-orange-300 font-semibold">
                          a {inc.distanceKm} km
                        </span>
                        {inc.delayMinutes > 0 && (
                          <span className="font-mono text-xs text-red-300 font-semibold">
                            +{inc.delayMinutes} min ritardo
                          </span>
                        )}
                      </div>

                      <div className="text-neutral-200">{inc.description}</div>

                      {(inc.from || inc.to) && (
                        <div className="text-xs text-neutral-400">
                          Tratto: <span className="text-neutral-200">{inc.from || 'N/D'}</span>{' '}
                          &rarr; <span className="text-neutral-200">{inc.to || 'N/D'}</span>
                        </div>
                      )}
                    </div>

                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${inc.lat},${inc.lon}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 self-start sm:self-center text-xs uppercase font-bold px-3 py-1.5 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-emerald-300 border border-emerald-800/70 transition"
                    >
                      Punto Maps ↗
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-5 text-center text-xs sm:text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-lg">
                Nessun incidente o chiusura stradale rilevante segnalata nel raggio di {RADIUS_KM} km.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
