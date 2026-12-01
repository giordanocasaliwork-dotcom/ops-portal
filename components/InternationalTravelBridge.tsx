'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '../utils/supabase/client'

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
  updated_at: string
}

interface PrincipalMovementRow {
  id: string
  status_type: string
  location_label: string
  origin_label: string | null
  destination_label: string | null
  created_at: string
}

interface MissionRow {
  id: string
  client_vip: string
  pickup_point: string
  dropoff_point: string
  start_time: string
  end_time: string
  status: string
}

interface AppointmentRow {
  id: string
  title: string
  location_details: string | null
  start_time: string
  status: string
}

interface DetectedTravelContext {
  countryName: string
  sourceBadge: string
  sourceDescription: string
  eventDateLabel: string
}

interface InternationalTravelBridgeProps {
  userEmail: string
  userRole: string
  onAuditUpdated?: () => void
}

const FOREIGN_COUNTRY_RULES: { country: string; keywords: string[]; iataCodes?: string[] }[] = [
  {
    country: 'Svizzera',
    keywords: [
      'svizzera',
      'switzerland',
      'suisse',
      'schweiz',
      'ginevra',
      'geneva',
      'geneve',
      'zurigo',
      'zurich',
      'lugano',
      'berna',
      'bern',
      'basilea',
      'basel',
      'davos',
      'st. moritz',
      'saint moritz',
      'losanna',
      'lausanne',
      'chiasso',
      'mendrisio',
      'bellinzona',
      'locarno',
      'zug',
    ],
    iataCodes: ['ZRH', 'GVA', 'LUG', 'BSL'],
  },
  {
    country: 'Francia',
    keywords: [
      'francia',
      'france',
      'parigi',
      'paris',
      'nizza',
      'nice',
      'lione',
      'lyon',
      'marsiglia',
      'marseille',
      'cannes',
      'saint-tropez',
      'saint tropez',
      'antibes',
      'strasburgo',
      'strasbourg',
      'bordeaux',
      'tolosa',
    ],
    iataCodes: ['CDG', 'ORY', 'NCE', 'LYS', 'MRS'],
  },
  {
    country: 'Principato di Monaco',
    keywords: ['principato di monaco', 'monte carlo', 'montecarlo', 'monaco-ville'],
    iataCodes: ['MCM'],
  },
  {
    country: 'Regno Unito',
    keywords: [
      'regno unito',
      'united kingdom',
      'gran bretagna',
      'inghilterra',
      'londra',
      'london',
      'manchester',
      'edimburgo',
      'edinburgh',
      'birmingham',
      'oxford',
      'cambridge',
    ],
    iataCodes: ['LHR', 'LGW', 'LCY', 'LTN', 'STN', 'MAN', 'EDI'],
  },
  {
    country: 'Emirati Arabi Uniti',
    keywords: [
      'emirati arabi',
      'united arab emirates',
      'dubai',
      'abu dhabi',
      'sharjah',
      'ras al khaimah',
    ],
    iataCodes: ['DXB', 'DWC', 'AUH'],
  },
  {
    country: 'Stati Uniti',
    keywords: [
      'stati uniti',
      'united states',
      'new york',
      'manhattan',
      'washington',
      'miami',
      'los angeles',
      'beverly hills',
      'san francisco',
      'boston',
      'chicago',
      'las vegas',
      'houston',
      'dallas',
    ],
    iataCodes: ['JFK', 'EWR', 'LGA', 'MIA', 'LAX', 'SFO', 'IAD', 'ORD', 'BOS'],
  },
  {
    country: 'Germania',
    keywords: [
      'germania',
      'germany',
      'deutschland',
      'berlino',
      'berlin',
      'monaco di baviera',
      'munich',
      'munchen',
      'francoforte',
      'frankfurt',
      'amburgo',
      'hamburg',
      'dusseldorf',
      'colonia',
      'stoccarda',
    ],
    iataCodes: ['FRA', 'MUC', 'BER', 'DUS', 'HAM'],
  },
  {
    country: 'Spagna',
    keywords: [
      'spagna',
      'spain',
      'espana',
      'madrid',
      'barcellona',
      'barcelona',
      'ibiza',
      'marbella',
      'malaga',
      'valencia',
      'siviglia',
      'maiorca',
      'palma de mallorca',
    ],
    iataCodes: ['MAD', 'BCN', 'IBZ', 'AGP', 'PMI'],
  },
  {
    country: 'Austria',
    keywords: ['austria', 'vienna', 'wien', 'salisburgo', 'salzburg', 'innsbruck', 'graz'],
    iataCodes: ['VIE', 'SZG', 'INN'],
  },
  {
    country: 'Belgio',
    keywords: ['belgio', 'belgium', 'bruxelles', 'brussels', 'anversa', 'antwerp'],
    iataCodes: ['BRU', 'CRL'],
  },
  {
    country: 'Paesi Bassi',
    keywords: ['paesi bassi', 'olanda', 'netherlands', 'amsterdam', 'rotterdam', 'l aja'],
    iataCodes: ['AMS', 'RTM'],
  },
  {
    country: 'Portogallo',
    keywords: ['portogallo', 'portugal', 'lisbona', 'lisbon', 'cascais', 'algarve'],
    iataCodes: ['LIS', 'OPO', 'FAO'],
  },
  {
    country: 'Grecia',
    keywords: ['grecia', 'greece', 'atene', 'athens', 'mykonos', 'santorini', 'salonicco'],
    iataCodes: ['ATH', 'JMK', 'JTR'],
  },
  {
    country: 'Qatar',
    keywords: ['qatar', 'doha'],
    iataCodes: ['DOH'],
  },
  {
    country: 'Arabia Saudita',
    keywords: ['arabia saudita', 'saudi arabia', 'riad', 'riyadh', 'gedda', 'jeddah', 'neom'],
    iataCodes: ['RUH', 'JED'],
  },
  {
    country: 'Turchia',
    keywords: ['turchia', 'turkey', 'turkiye', 'istanbul', 'ankara', 'bodrum'],
    iataCodes: ['IST', 'SAW', 'ESB'],
  },
  {
    country: 'Giappone',
    keywords: ['giappone', 'japan', 'tokyo', 'osaka', 'kyoto'],
    iataCodes: ['HND', 'NRT', 'KIX'],
  },
  {
    country: 'Singapore',
    keywords: ['singapore'],
    iataCodes: ['SIN'],
  },
  {
    country: 'Brasile',
    keywords: ['brasile', 'brazil', 'san paolo', 'sao paulo', 'rio de janeiro', 'brasilia'],
    iataCodes: ['GRU', 'GIG'],
  },
  {
    country: 'Canada',
    keywords: ['canada', 'toronto', 'montreal', 'vancouver', 'ottawa'],
    iataCodes: ['YYZ', 'YUL', 'YVR'],
  },
  {
    country: 'Egitto',
    keywords: ['egitto', 'egypt', 'il cairo', 'cairo', 'sharm el sheikh'],
    iataCodes: ['CAI', 'SSH'],
  },
  {
    country: 'Marocco',
    keywords: ['marocco', 'morocco', 'marrakech', 'casablanca', 'rabat', 'tangeri'],
    iataCodes: ['RAK', 'CMN'],
  },
]

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function detectCountryFromText(
  rawText: string,
  savedProfiles: CountryProfile[]
): string | null {
  if (!rawText || !rawText.trim()) return null
  const lowerText = rawText.toLowerCase()

  // 1. Controllo prioritario contro le Schede Paesi già salvate in Supabase
  for (const prof of savedProfiles) {
    const cName = prof.country_name.trim()
    if (cName.length >= 4) {
      const rx = new RegExp(`\\b${escapeRegex(cName.toLowerCase())}\\b`, 'i')
      if (rx.test(lowerText)) {
        return prof.country_name
      }
    }
    if (prof.country_code && prof.country_code.trim().length >= 2) {
      const code = prof.country_code.trim().toUpperCase()
      if (
        rawText.includes(`(${code})`) ||
        rawText.includes(`[${code}]`) ||
        new RegExp(`\\b${escapeRegex(code)}\\b`).test(rawText)
      ) {
        return prof.country_name
      }
    }
  }

  // 2. Controllo contro dizionario città estere, Paesi e codici aeroportuali IATA
  for (const rule of FOREIGN_COUNTRY_RULES) {
    for (const kw of rule.keywords) {
      const rx = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i')
      if (rx.test(lowerText)) {
        return rule.country
      }
    }
    if (rule.iataCodes) {
      for (const iata of rule.iataCodes) {
        if (
          rawText.includes(`(${iata})`) ||
          rawText.includes(`[${iata}]`) ||
          new RegExp(`\\b${escapeRegex(iata)}\\b`).test(rawText)
        ) {
          return rule.country
        }
      }
    }
  }

  return null
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

export default function InternationalTravelBridge({
  userEmail,
  userRole,
  onAuditUpdated,
}: InternationalTravelBridgeProps) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()

  const normalizedRole = (userRole || '').toLowerCase().trim()
  const isAuthorized = normalizedRole === 'admin' || normalizedRole === 'operator'

  const [countryProfiles, setCountryProfiles] = useState<CountryProfile[]>([])
  const [latestMovement, setLatestMovement] = useState<PrincipalMovementRow | null>(null)
  const [activeMissions, setActiveMissions] = useState<MissionRow[]>([])
  const [upcomingAppts, setUpcomingAppts] = useState<AppointmentRow[]>([])

  const [runningAi, setRunningAi] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [showAllDetails, setShowAllDetails] = useState(false)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)

  const loadBridgeData = useCallback(async () => {
    if (!isAuthorized) return

    const [profilesRes, movRes, missionsRes, apptsRes] = await Promise.all([
      supabase
        .from('country_profiles')
        .select('*')
        .order('country_name', { ascending: true }),
      supabase
        .from('principal_movements')
        .select('id, status_type, location_label, origin_label, destination_label, created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('missions')
        .select('id, client_vip, pickup_point, dropoff_point, start_time, end_time, status')
        .neq('status', 'chiusa')
        .order('start_time', { ascending: true })
        .limit(15),
      supabase
        .from('executive_appointments')
        .select('id, title, location_details, start_time, status')
        .neq('status', 'COMPLETATO')
        .order('start_time', { ascending: true })
        .limit(15),
    ])

    if (!profilesRes.error && profilesRes.data) {
      setCountryProfiles(profilesRes.data as CountryProfile[])
    }
    if (!movRes.error) {
      setLatestMovement((movRes.data as PrincipalMovementRow) || null)
    }
    if (!missionsRes.error && missionsRes.data) {
      setActiveMissions(missionsRes.data as MissionRow[])
    }
    if (!apptsRes.error && apptsRes.data) {
      setUpcomingAppts(apptsRes.data as AppointmentRow[])
    }
  }, [isAuthorized, supabase])

  useEffect(() => {
    if (!isAuthorized) return

    loadBridgeData()

    const channel = supabase
      .channel('intl-travel-bridge-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'principal_movements' },
        () => loadBridgeData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'missions' },
        () => loadBridgeData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'country_profiles' },
        () => loadBridgeData()
      )
      .subscribe()

    const interval = setInterval(() => {
      loadBridgeData()
    }, 20000)

    return () => {
      supabase.removeChannel(channel)
      clearInterval(interval)
    }
  }, [isAuthorized, loadBridgeData, supabase])

  // Rileva automaticamente l'eventuale destinazione estera attiva (Tracker R.S. -> Missioni -> Agenda)
  const detectedTravel = useMemo<DetectedTravelContext | null>(() => {
    // 1. Priorità massima: stato attuale nel Tracker di R.S.
    if (latestMovement) {
      const movText = `${latestMovement.location_label || ''} ${
        latestMovement.origin_label || ''
      } ${latestMovement.destination_label || ''}`
      const matchedCountry = detectCountryFromText(movText, countryProfiles)
      if (matchedCountry) {
        return {
          countryName: matchedCountry,
          sourceBadge: `Tracker R.S. • ${latestMovement.status_type}`,
          sourceDescription: latestMovement.location_label,
          eventDateLabel: new Date(latestMovement.created_at).toLocaleString('it-IT', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
        }
      }
    }

    // 2. Missioni attive / pianificate verso destinazione estera
    for (const m of activeMissions) {
      const mText = `${m.pickup_point || ''} ${m.dropoff_point || ''}`
      const matchedCountry = detectCountryFromText(mText, countryProfiles)
      if (matchedCountry) {
        return {
          countryName: matchedCountry,
          sourceBadge: `Missione ${m.status.toUpperCase()}`,
          sourceDescription: `${m.pickup_point} → ${m.dropoff_point}`,
          eventDateLabel: new Date(m.start_time).toLocaleString('it-IT', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
        }
      }
    }

    // 3. Appuntamenti in agenda verso sede/città estera
    for (const a of upcomingAppts) {
      const aText = `${a.title || ''} ${a.location_details || ''}`
      const matchedCountry = detectCountryFromText(aText, countryProfiles)
      if (matchedCountry) {
        return {
          countryName: matchedCountry,
          sourceBadge: `Agenda • ${a.status}`,
          sourceDescription: `${a.title}${a.location_details ? ` — ${a.location_details}` : ''}`,
          eventDateLabel: new Date(a.start_time).toLocaleString('it-IT', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          }),
        }
      }
    }

    return null
  }, [latestMovement, activeMissions, upcomingAppts, countryProfiles])

  const matchedProfile = useMemo(() => {
    if (!detectedTravel) return null
    return (
      countryProfiles.find(
        (p) => p.country_name.toLowerCase().trim() === detectedTravel.countryName.toLowerCase().trim()
      ) || null
    )
  }, [detectedTravel, countryProfiles])

  const handleGenerateOrUpdateWithAi = async (
    targetCountryName: string,
    targetCountryId?: string | null,
    focusContext?: string
  ) => {
    if (runningAi) return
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
        let detailedMsg = fnErr.message || 'Errore invocazione motore AI.'
        const ctx = (fnErr as { context?: Response }).context
        if (ctx && typeof ctx.text === 'function') {
          try {
            const rawText = await ctx.text()
            const parsed = JSON.parse(rawText) as { error?: string }
            if (parsed?.error) detailedMsg = parsed.error
          } catch {
            // Mantieni messaggio base
          }
        }
        throw new Error(detailedMsg)
      }

      const resData = data as { profile?: CountryProfile; error?: string } | null
      if (resData?.error) throw new Error(resData.error)
      if (!resData?.profile) throw new Error('Risposta vuota ricevuta dal motore AI.')

      await loadBridgeData()
      setShowAllDetails(true)
      setFeedback({
        type: 'ok',
        text: `Scheda operativa "${resData.profile.country_name}" aggiornata con AI.`,
      })
      onAuditUpdated?.()
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Impossibile aggiornare la Scheda Paese tramite AI.'),
      })
    } finally {
      setRunningAi(false)
    }
  }

  const handlePrintTravelBriefing = (
    context: DetectedTravelContext,
    profile: CountryProfile
  ) => {
    const printWin = window.open('', '_blank', 'width=900,height=950')
    if (!printWin) {
      setFeedback({ type: 'err', text: 'Abilita i pop-up del browser per generare il PDF.' })
      return
    }

    const esc = (str: string | null) =>
      (str || 'Non specificato.')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>Briefing Trasferta Estera - ${esc(profile.country_name)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.45; font-size: 13px; }
          .head { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
          .tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.1px; color: #444; }
          h1 { margin: 4px 0 0 0; font-size: 21px; text-transform: uppercase; }
          .trip-box { background: #eff6ff; border: 1px solid #93c5fd; padding: 12px; border-radius: 6px; margin-bottom: 16px; }
          .sec { margin-bottom: 14px; page-break-inside: avoid; }
          .sec-title { font-size: 11px; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px; }
          .box { background: #fafafa; border-left: 3px solid #1e293b; padding: 9px 12px; }
          .box-alert { background: #fef2f2; border-left: 3px solid #b91c1c; padding: 9px 12px; }
          .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          .footer { margin-top: 24px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 11px; color: #666; }
        </style>
      </head>
      <body>
        <div class="head">
          <div>
            <div class="tag">BRIEFING OPERATIVO TRASFERTA ESTERA • DOTT. R.S.</div>
            <h1>${esc(profile.country_name)} ${profile.country_code ? `(${esc(profile.country_code)})` : ''}</h1>
          </div>
          <div style="text-align:right;">
            <div class="tag">RISCHIO PAESE: ${esc(profile.threat_level)}</div>
            <div class="tag">AREA: ${esc(profile.region)}</div>
          </div>
        </div>

        <div class="trip-box">
          <strong>Movimento / Missione Rilevata:</strong> ${esc(context.sourceBadge)} — ${esc(context.sourceDescription)}<br/>
          <strong>Riferimento Temporale:</strong> ${esc(context.eventDateLabel)}
        </div>

        <div class="grid2">
          <div class="sec">
            <div class="sec-title">Lingua &amp; Comunicazione</div>
            <div class="box">${esc(profile.language_info)}</div>
          </div>
          <div class="sec">
            <div class="sec-title">Valuta &amp; Pagamenti</div>
            <div class="box">${esc(profile.currency_info)}</div>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title">Leggi Difesa Personale, Armi, Equipaggiamento &amp; Dogana</div>
          <div class="box-alert">${esc(profile.self_defense_weapons_law)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">Emergenze, Sanità &amp; Ambasciata d'Italia</div>
          <div class="box">${esc(profile.emergency_medical_diplomatic)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">Frontiere, Visti &amp; Viabilità Locale</div>
          <div class="box">${esc(profile.borders_mobility_law)}</div>
        </div>

        <div class="grid2">
          <div class="sec">
            <div class="sec-title">Situazione Socio-Politica Attuale</div>
            <div class="box">${esc(profile.sociopolitical_situation)}</div>
          </div>
          <div class="sec">
            <div class="sec-title">OpSec &amp; Protocollo FFOO Locali</div>
            <div class="box">${esc(profile.opsec_comms_protocol)}</div>
          </div>
        </div>

        ${
          profile.local_contacts_notes
            ? `<div class="sec"><div class="sec-title">Contatti Locali Fiduciari &amp; Note Team</div><div class="box">${esc(
                profile.local_contacts_notes
              )}</div></div>`
            : ''
        }

        <div class="footer">Generato da Ops Portal il ${new Date().toLocaleString('it-IT')} (Operatore: ${esc(
      userEmail
    )})</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  if (!isAuthorized || !detectedTravel) {
    return null
  }

  const contextKey = `${detectedTravel.countryName}:${detectedTravel.sourceDescription}`
  if (dismissedKey === contextKey) {
    return null
  }

  const threatBadge = (level: ThreatLevel) => {
    if (level === 'CRITICAL') return 'bg-red-600 text-white border-red-400'
    if (level === 'HIGH') return 'bg-orange-950/90 text-orange-300 border-orange-600'
    if (level === 'MODERATE') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
  }

  return (
    <div className="bg-sky-950/25 border-2 border-sky-500/80 rounded-xl p-4 sm:p-5 shadow-xl space-y-4">
      {/* Intestazione Collegamento Automatico Trasferta <-> Paese */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 border-b border-sky-800/60 pb-3.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-sky-500 text-neutral-950 text-xs font-extrabold uppercase tracking-wider">
              Trasferta Estera Rilevata
            </span>
            <span className="px-2.5 py-0.5 rounded bg-neutral-950 border border-sky-700 text-sky-200 text-xs font-bold uppercase">
              {detectedTravel.sourceBadge}
            </span>
            {matchedProfile && (
              <span
                className={`px-2.5 py-0.5 rounded border text-xs font-extrabold uppercase ${threatBadge(
                  matchedProfile.threat_level
                )}`}
              >
                Rischio {matchedProfile.threat_level}
              </span>
            )}
            <span className="text-xs font-mono text-neutral-400">
              {detectedTravel.eventDateLabel}
            </span>
          </div>

          <div className="text-base sm:text-lg font-bold text-white">
            Destinazione: <span className="text-sky-300 uppercase">{detectedTravel.countryName}</span>
            {matchedProfile?.country_code ? (
              <span className="ml-1.5 font-mono text-xs text-amber-300">
                [{matchedProfile.country_code}]
              </span>
            ) : null}
            <span className="text-neutral-300 font-normal text-xs sm:text-sm">
              {' '}
              — {detectedTravel.sourceDescription}
            </span>
          </div>
        </div>

        {/* Azioni Rapide */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {matchedProfile ? (
            <>
              <button
                type="button"
                disabled={runningAi}
                onClick={() =>
                  handleGenerateOrUpdateWithAi(
                    matchedProfile.country_name,
                    matchedProfile.id,
                    detectedTravel.sourceDescription
                  )
                }
                className="min-h-[38px] bg-sky-400 hover:bg-sky-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-lg transition disabled:opacity-50"
              >
                {runningAi ? 'Aggiornamento AI...' : 'Aggiorna Dati AI'}
              </button>

              <button
                type="button"
                onClick={() => setShowAllDetails((prev) => !prev)}
                className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-sky-200 border border-sky-700/80 text-xs font-bold uppercase px-3 py-1.5 rounded-lg transition"
              >
                {showAllDetails ? 'Riduci' : 'Espandi Tutto'}
              </button>

              <button
                type="button"
                onClick={() => handlePrintTravelBriefing(detectedTravel, matchedProfile)}
                className="min-h-[38px] bg-neutral-200 hover:bg-white text-neutral-950 font-bold text-xs uppercase px-3 py-1.5 rounded-lg transition"
              >
                PDF Briefing
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={runningAi}
              onClick={() =>
                handleGenerateOrUpdateWithAi(
                  detectedTravel.countryName,
                  null,
                  detectedTravel.sourceDescription
                )
              }
              className="min-h-[38px] bg-amber-400 hover:bg-amber-300 text-neutral-950 font-extrabold text-xs uppercase tracking-wider px-4 py-1.5 rounded-lg transition disabled:opacity-50"
            >
              {runningAi
                ? 'Generazione Scheda AI...'
                : `+ Genera Scheda ${detectedTravel.countryName} con AI`}
            </button>
          )}

          <button
            type="button"
            onClick={() => router.push('/countries')}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
          >
            Archivio Paesi &nearr;
          </button>

          <button
            type="button"
            onClick={() => setDismissedKey(contextKey)}
            title="Nascondi temporaneamente questo riquadro"
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-800 text-xs uppercase px-2.5 py-1.5 rounded-lg transition"
          >
            &times;
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs sm:text-sm flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
              : 'bg-red-950/60 border-red-700 text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs uppercase underline"
          >
            Chiudi
          </button>
        </div>
      )}

      {matchedProfile ? (
        <div className="space-y-3 text-xs sm:text-sm">
          {/* Sintesi Operativa Immediata (Difesa/Armi + Emergenze/Ambasciata) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-700/70">
              <div className="text-[11px] uppercase font-extrabold text-red-300 mb-1">
                Leggi Difesa Personale, Armi, Equipaggiamento &amp; Dogana
              </div>
              <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                {matchedProfile.self_defense_weapons_law || 'Nessun dato inserito.'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-neutral-800">
              <div className="text-[11px] uppercase font-bold text-emerald-400 mb-1">
                Emergenze, Sanità &amp; Ambasciata d&apos;Italia
              </div>
              <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                {matchedProfile.emergency_medical_diplomatic || 'Nessun dato inserito.'}
              </div>
            </div>
          </div>

          {/* Dettagli Estesi su richiesta */}
          {showAllDetails && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-neutral-800">
                <div className="text-[11px] uppercase font-bold text-amber-300 mb-1">
                  Lingua &amp; Valuta Locale
                </div>
                <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                  <strong>Lingua:</strong> {matchedProfile.language_info || 'N/D'}
                  {'\n'}
                  <strong>Valuta:</strong> {matchedProfile.currency_info || 'N/D'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-neutral-800">
                <div className="text-[11px] uppercase font-bold text-sky-300 mb-1">
                  Frontiere, Visti &amp; Viabilità Locale
                </div>
                <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                  {matchedProfile.borders_mobility_law || 'Nessun dato inserito.'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-neutral-800">
                <div className="text-[11px] uppercase font-bold text-orange-300 mb-1">
                  Situazione Socio-Politica &amp; Criminalità
                </div>
                <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                  {matchedProfile.sociopolitical_situation || 'N/D'}
                  {matchedProfile.threat_crime_landscape
                    ? `\n\nCriticità: ${matchedProfile.threat_crime_landscape}`
                    : ''}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-neutral-800">
                <div className="text-[11px] uppercase font-bold text-sky-300 mb-1">
                  OpSec, Connettività &amp; Contatti Locali Fiduciari
                </div>
                <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                  {matchedProfile.opsec_comms_protocol || 'N/D'}
                  {matchedProfile.local_contacts_notes
                    ? `\n\nContatti Fiduciari: ${matchedProfile.local_contacts_notes}`
                    : ''}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-neutral-950/90 border border-amber-600/60 text-xs sm:text-sm text-amber-100">
          Il Paese <strong>{detectedTravel.countryName}</strong> non è ancora presente nella banca dati <strong>Schede Paesi</strong>. Premi il pulsante giallo in alto a destra per generare subito tutte le informazioni operative con l&apos;AI.
        </div>
      )}
    </div>
  )
}
