 'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

type ReconThreatRating = 'LOW' | 'MODERATE' | 'HIGH'
type CommsSignalStatus = 'OTTIMA' | 'DISCRETA' | "SCARSA / ZONA D'OMBRA"

export interface AdvanceReconSheet {
  id: string
  site_id: string | null
  venue_name: string
  venue_address: string | null
  recon_date: string
  threat_rating: ReconThreatRating
  dropoff_pickup_point: string
  exfiltration_route: string
  holding_room: string | null
  local_security_contact: string | null
  comms_signal_status: CommsSignalStatus
  chokepoints_notes: string | null
  photo_urls: string[]
  created_by: string | null
  created_by_name: string | null
  created_at: string
  updated_at: string
}

interface OperationalSiteOption {
  id: string
  callsign: string
  name: string
  address: string
  site_type: string
}

interface AdvanceReconPanelProps {
  isAdmin: boolean
  userEmail: string
  userId: string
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

function toLocalInputFormat(isoString?: string | null): string {
  const d = isoString ? new Date(isoString) : new Date()
  const valid = Number.isNaN(d.getTime()) ? new Date() : d
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}T${pad(
    valid.getHours()
  )}:${pad(valid.getMinutes())}`
}

export default function AdvanceReconPanel({
  isAdmin,
  userEmail,
  userId,
  onAuditUpdated,
}: AdvanceReconPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const formRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [sheets, setSheets] = useState<AdvanceReconSheet[]>([])
  const [sites, setSites] = useState<OperationalSiteOption[]>([])
  const [operatorLabel, setOperatorLabel] = useState<string>(userEmail || 'Operatore')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Filtri e ricerca
  const [searchQuery, setSearchQuery] = useState('')
  const [ratingFilter, setRatingFilter] = useState<'TUTTI' | ReconThreatRating>('TUTTI')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  // Stato Modulo Inserimento / Modifica
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [selectedSiteId, setSelectedSiteId] = useState<string>('')
  const [venueName, setVenueName] = useState('')
  const [venueAddress, setVenueAddress] = useState('')
  const [reconDate, setReconDate] = useState(() => toLocalInputFormat())
  const [threatRating, setThreatRating] = useState<ReconThreatRating>('LOW')
  const [dropoffPickup, setDropoffPickup] = useState('')
  const [exfiltrationRoute, setExfiltrationRoute] = useState('')
  const [holdingRoom, setHoldingRoom] = useState('')
  const [localSecurityContact, setLocalSecurityContact] = useState('')
  const [commsSignal, setCommsSignal] = useState<CommsSignalStatus>('OTTIMA')
  const [chokepointsNotes, setChokepointsNotes] = useState('')
  const [photoUrls, setPhotoUrls] = useState<string[]>([])

  const loadReconData = useCallback(async () => {
    setLoading(true)
    try {
      const [sheetsRes, sitesRes, profileRes] = await Promise.all([
        supabase
          .from('advance_recon_sheets')
          .select('*')
          .order('recon_date', { ascending: false })
          .limit(50),
        supabase
          .from('operational_sites')
          .select('id, callsign, name, address, site_type')
          .order('callsign', { ascending: true }),
        supabase
          .from('profiles')
          .select('full_name, callsign, email')
          .eq('id', userId)
          .maybeSingle(),
      ])

      if (sheetsRes.error) {
        setError(sheetsRes.error.message)
      } else if (sheetsRes.data) {
        const normalized = (sheetsRes.data as AdvanceReconSheet[]).map((item) => ({
          ...item,
          photo_urls: Array.isArray(item.photo_urls) ? item.photo_urls : [],
        }))
        setSheets(normalized)
      }

      if (sitesRes.data) {
        setSites(sitesRes.data as OperationalSiteOption[])
      }

      if (profileRes.data) {
        const name = profileRes.data.full_name || profileRes.data.email || userEmail || 'Operatore'
        setOperatorLabel(profileRes.data.callsign ? `[${profileRes.data.callsign}] ${name}` : name)
      }
    } finally {
      setLoading(false)
    }
  }, [supabase, userEmail, userId])

  useEffect(() => {
    loadReconData()
  }, [loadReconData])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  const resetForm = () => {
    setEditingId(null)
    setSelectedSiteId('')
    setVenueName('')
    setVenueAddress('')
    setReconDate(toLocalInputFormat())
    setThreatRating('LOW')
    setDropoffPickup('')
    setExfiltrationRoute('')
    setHoldingRoom('')
    setLocalSecurityContact('')
    setCommsSignal('OTTIMA')
    setChokepointsNotes('')
    setPhotoUrls([])
    setShowForm(false)
  }

  const handleEditSheet = (sheet: AdvanceReconSheet) => {
    setError(null)
    setFeedback(null)
    setEditingId(sheet.id)
    setSelectedSiteId(sheet.site_id || '')
    setVenueName(sheet.venue_name)
    setVenueAddress(sheet.venue_address || '')
    setReconDate(toLocalInputFormat(sheet.recon_date))
    setThreatRating(sheet.threat_rating || 'LOW')
    setDropoffPickup(sheet.dropoff_pickup_point)
    setExfiltrationRoute(sheet.exfiltration_route)
    setHoldingRoom(sheet.holding_room || '')
    setLocalSecurityContact(sheet.local_security_contact || '')
    setCommsSignal(sheet.comms_signal_status || 'OTTIMA')
    setChokepointsNotes(sheet.chokepoints_notes || '')
    setPhotoUrls(Array.isArray(sheet.photo_urls) ? [...sheet.photo_urls] : [])
    setShowForm(true)

    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setUploadingPhotos(true)
    setError(null)

    try {
      const uploaded: string[] = []

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const rawExt = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(rawExt) ? rawExt : 'jpg'
        const filePath = `${userId}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}.${safeExt}`

        const { error: upErr } = await supabase.storage
          .from('recon-attachments')
          .upload(filePath, file, { cacheControl: '3600', upsert: false })

        if (upErr) {
          throw new Error(`Errore caricamento foto (${file.name}): ${upErr.message}`)
        }

        const { data: pubData } = supabase.storage
          .from('recon-attachments')
          .getPublicUrl(filePath)

        if (pubData?.publicUrl) {
          uploaded.push(pubData.publicUrl)
        }
      }

      if (uploaded.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploaded])
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Impossibile caricare le fotografie del sopralluogo.'))
    } finally {
      setUploadingPhotos(false)
      e.target.value = ''
    }
  }

  const handleRemovePhotoUrl = (urlToRemove: string) => {
    setPhotoUrls((prev) => prev.filter((u) => u !== urlToRemove))
  }

  const handleSaveSheet = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving || uploadingPhotos) return

    if (!venueName.trim() || !dropoffPickup.trim() || !exfiltrationRoute.trim()) {
      setError('Compila Denominazione Luogo, Punto Drop-off/Pick-up e Via di Esfiltrazione.')
      return
    }

    setSaving(true)
    setError(null)
    setFeedback(null)

    try {
      const payload = {
        site_id: selectedSiteId || null,
        venue_name: venueName.trim(),
        venue_address: venueAddress.trim() || null,
        recon_date: reconDate ? new Date(reconDate).toISOString() : new Date().toISOString(),
        threat_rating: threatRating,
        dropoff_pickup_point: dropoffPickup.trim(),
        exfiltration_route: exfiltrationRoute.trim(),
        holding_room: holdingRoom.trim() || null,
        local_security_contact: localSecurityContact.trim() || null,
        comms_signal_status: commsSignal,
        chokepoints_notes: chokepointsNotes.trim() || null,
        photo_urls: photoUrls,
        updated_at: new Date().toISOString(),
      }

      if (editingId) {
        const { error: updErr } = await supabase
          .from('advance_recon_sheets')
          .update(payload)
          .eq('id', editingId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SOPRALLUOGO_PREVENTIVO_AGGIORNATO: ${venueName.trim()}`,
            status: 'SUCCESS',
          },
        ])

        setFeedback(`Scheda sopralluogo "${venueName.trim()}" aggiornata.`)
      } else {
        const { error: insErr } = await supabase.from('advance_recon_sheets').insert([
          {
            ...payload,
            created_by: userId,
            created_by_name: operatorLabel,
          },
        ])

        if (insErr) throw insErr

        setFeedback(`Scheda sopralluogo "${venueName.trim()}" registrata in archivio.`)
      }

      resetForm()
      await loadReconData()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore durante il salvataggio della scheda sopralluogo.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSheet = async (sheet: AdvanceReconSheet) => {
    if (!isAdmin) return
    if (confirmDeleteId !== sheet.id) {
      setConfirmDeleteId(sheet.id)
      return
    }
    setConfirmDeleteId(null)

    const { error: delErr } = await supabase
      .from('advance_recon_sheets')
      .delete()
      .eq('id', sheet.id)

    if (delErr) {
      setError(delErr.message)
      return
    }

    setSheets((prev) => prev.filter((s) => s.id !== sheet.id))
    if (editingId === sheet.id) resetForm()
    setFeedback(`Scheda "${sheet.venue_name}" eliminata.`)
    onAuditUpdated?.()
  }

  const formatDateTime = (iso: string) =>
    new Date(iso).toLocaleString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })

  const buildSheetSummaryText = (s: AdvanceReconSheet) => {
    return [
      `SCHEDA SOPRALLUOGO PREVENTIVO (ADVANCE RECON) — ${s.venue_name.toUpperCase()}`,
      `Data Rilievo: ${formatDateTime(s.recon_date)} | Rischio Sito: ${s.threat_rating}`,
      s.venue_address ? `Indirizzo: ${s.venue_address}` : null,
      `Copertura Radio / Cellulare: ${s.comms_signal_status}`,
      `\n1. PUNTO DROP-OFF / PICK-UP & SOSTA SCORTA:\n${s.dropoff_pickup_point}`,
      `\n2. VIA DI ESFILTRAZIONE SECONDARIA:\n${s.exfiltration_route}`,
      s.holding_room ? `\n3. HOLDING ROOM / AREA RISERVATA R.S.:\n${s.holding_room}` : null,
      s.local_security_contact
        ? `\n4. REFERENTE SICUREZZA / PORTINERIA LOCALE:\n${s.local_security_contact}`
        : null,
      s.chokepoints_notes ? `\n5. CHOKE POINTS & NOTE TATTICHE:\n${s.chokepoints_notes}` : null,
      s.photo_urls.length > 0 ? `\nAllegati Fotografici: ${s.photo_urls.length} foto in archivio` : null,
      `Rilevato da: ${s.created_by_name || 'Operatore'}`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  const handleCopySheet = async (s: AdvanceReconSheet) => {
    try {
      await navigator.clipboard.writeText(buildSheetSummaryText(s))
      setCopiedId(s.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      setError('Impossibile copiare la scheda negli appunti.')
    }
  }

  const handlePrintSheet = (s: AdvanceReconSheet) => {
    const printWin = window.open('', '_blank', 'width=900,height=950')
    if (!printWin) {
      setError('Abilita i pop-up del browser per generare il PDF/stampa.')
      return
    }

    const esc = (str: string | null) =>
      (str || 'Non specificato.')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    const photosHtml =
      s.photo_urls.length > 0
        ? `<div class="sec">
            <div class="sec-title">Documentazione Fotografica Varchi / Planimetrie (${s.photo_urls.length})</div>
            <div class="photos">
              ${s.photo_urls
                .map(
                  (url) =>
                    `<img src="${url.replace(/"/g, '&quot;')}" alt="Rilievo sopralluogo" />`
                )
                .join('')}
            </div>
          </div>`
        : ''

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>Advance Recon - ${esc(s.venue_name)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.45; font-size: 13px; }
          .head { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
          .tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.1px; color: #444; }
          h1 { margin: 4px 0 0 0; font-size: 20px; text-transform: uppercase; }
          .meta { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; margin-bottom: 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
          .sec { margin-bottom: 14px; page-break-inside: avoid; }
          .sec-title { font-size: 11px; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px; }
          .box { background: #fafafa; border-left: 3px solid #1e293b; padding: 9px 12px; }
          .box-esf { background: #fef2f2; border-left: 3px solid #b91c1c; padding: 9px 12px; }
          .photos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
          .photos img { width: 100%; max-height: 240px; object-fit: cover; border: 1px solid #cbd5e1; border-radius: 4px; }
          .footer { margin-top: 24px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 11px; color: #666; }
        </style>
      </head>
      <body>
        <div class="head">
          <div>
            <div class="tag">SCHEDA SOPRALLUOGO PREVENTIVO (ADVANCE RECON SHEET)</div>
            <h1>${esc(s.venue_name)}</h1>
          </div>
          <div style="text-align:right;">
            <div class="tag">RISCHIO SITO: ${esc(s.threat_rating)}</div>
            <div class="tag">SEGNALE: ${esc(s.comms_signal_status)}</div>
          </div>
        </div>

        <div class="meta">
          <div><strong>Indirizzo:</strong> ${esc(s.venue_address)}</div>
          <div><strong>Data Rilievo:</strong> ${esc(formatDateTime(s.recon_date))}</div>
          <div><strong>Operatore Avanscoperta:</strong> ${esc(s.created_by_name)}</div>
          <div><strong>Referente Sicurezza Locale:</strong> ${esc(s.local_security_contact)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">1. Punto Drop-Off / Pick-Up &amp; Posizionamento Vettura</div>
          <div class="box">${esc(s.dropoff_pickup_point)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">2. Via di Esfiltrazione Secondaria &amp; Uscite Emergenza</div>
          <div class="box-esf">${esc(s.exfiltration_route)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">3. Holding Room / Area Riservata R.S.</div>
          <div class="box">${esc(s.holding_room)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">4. Criticità Varchi, Choke Points &amp; Note Operative</div>
          <div class="box">${esc(s.chokepoints_notes)}</div>
        </div>

        ${photosHtml}

        <div class="footer">Documento generato da Ops Portal il ${new Date().toLocaleString('it-IT')}</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  const filteredSheets = useMemo(() => {
    return sheets.filter((s) => {
      if (ratingFilter !== 'TUTTI' && s.threat_rating !== ratingFilter) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      const hay = `${s.venue_name} ${s.venue_address || ''} ${s.dropoff_pickup_point} ${
        s.exfiltration_route
      } ${s.holding_room || ''} ${s.local_security_contact || ''} ${
        s.chokepoints_notes || ''
      }`.toLowerCase()
      return hay.includes(q)
    })
  }, [sheets, ratingFilter, searchQuery])

  const ratingBadge = (rating: ReconThreatRating) => {
    if (rating === 'HIGH') return 'bg-red-950/90 text-red-300 border-red-600'
    if (rating === 'MODERATE') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
  }

  const signalBadge = (sig: CommsSignalStatus) => {
    if (sig.includes('SCARSA')) return 'bg-red-950/80 text-red-300 border-red-700'
    if (sig === 'DISCRETA') return 'bg-amber-950/70 text-amber-300 border-amber-700'
    return 'bg-violet-950/80 text-violet-300 border-violet-700'
  }

  return (
    <div
      className={
        'bg-violet-950/20 border border-violet-800/70 border-t-2 border-t-violet-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      {/* Intestazione Sezione */}
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-violet-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-400/50 text-xs font-bold uppercase">
              Avanscoperta &amp; Varchi
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Schede Sopralluogo Preventivo (Advance Recon)
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Rilievo tattico varchi, drop-off/pick-up, vie di esfiltrazione, holding room, copertura radio e foto sul posto
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm()
                } else {
                  setEditingId(null)
                  setReconDate(toLocalInputFormat())
                  setShowForm(true)
                }
              }}
              className="min-h-[38px] bg-violet-400 hover:bg-violet-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showForm ? 'Chiudi Modulo' : '+ Nuovo Sopralluogo'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPanelOpen((prev) => !prev)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-violet-800/70 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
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

          {/* Modulo Compilazione / Modifica Sopralluogo */}
          {showForm && (
            <form
              ref={formRef}
              onSubmit={handleSaveSheet}
              className="p-4 sm:p-5 bg-neutral-950 border border-violet-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-violet-300 font-bold">
                  {editingId
                    ? 'Modifica Scheda Sopralluogo Preventivo'
                    : 'Compilazione Nuova Scheda Sopralluogo Preventivo'}
                </div>
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                >
                  Chiudi Modulo
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Importa da Registro Sedi (Opzionale)
                  </label>
                  <select
                    value={selectedSiteId}
                    onChange={(e) => {
                      const id = e.target.value
                      setSelectedSiteId(id)
                      const found = sites.find((s) => s.id === id)
                      if (found) {
                        setVenueName(`[${found.callsign}] ${found.name}`)
                        setVenueAddress(found.address)
                      }
                    }}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-violet-300"
                  >
                    <option value="">-- Luogo esterno / Nuovo target --</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.callsign}] {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Denominazione Luogo / Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    placeholder="Es. Hotel Hassler / Ristorante / Sede Cliente"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Indirizzo Esatto
                  </label>
                  <input
                    type="text"
                    value={venueAddress}
                    onChange={(e) => setVenueAddress(e.target.value)}
                    placeholder="Via, numero civico, città"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Data e Ora Sopralluogo
                  </label>
                  <input
                    type="datetime-local"
                    value={reconDate}
                    onChange={(e) => setReconDate(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Valutazione Esposizione / Rischio Sito
                  </label>
                  <select
                    value={threatRating}
                    onChange={(e) => setThreatRating(e.target.value as ReconThreatRating)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="LOW">LOW (Basso — Controllabile)</option>
                    <option value="MODERATE">MODERATE (Moderato — Affollamento/Varchi)</option>
                    <option value="HIGH">HIGH (Alto — Esposizione elevata)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Copertura Cellulare &amp; Radio
                  </label>
                  <select
                    value={commsSignal}
                    onChange={(e) => setCommsSignal(e.target.value as CommsSignalStatus)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="OTTIMA">OTTIMA (Segnale pieno ovunque)</option>
                    <option value="DISCRETA">DISCRETA (Cali nei locali interni)</option>
                    <option value="SCARSA / ZONA D'OMBRA">
                      SCARSA / ZONA D&apos;OMBRA (Interrati / schermature)
                    </option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase text-emerald-300 mb-1.5 font-semibold">
                    1. Punto Esatto Drop-Off / Pick-Up &amp; Sosta Sicura Vettura *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={dropoffPickup}
                    onChange={(e) => setDropoffPickup(e.target.value)}
                    placeholder="Es. Ingresso laterale da Via X; sosta autorizzata fronte portineria; evitare piazza principale per ZTL/pedoni."
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase text-red-300 mb-1.5 font-semibold">
                    2. Via di Esfiltrazione Secondaria &amp; Uscite Emergenza *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={exfiltrationRoute}
                    onChange={(e) => setExfiltrationRoute(e.target.value)}
                    placeholder="Es. Uscita di servizio sul cortile interno con accesso diretto su Via Y dove la vettura può attendere coperta."
                    className="w-full bg-neutral-900 border border-red-800/70 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    3. Holding Room / Area Riservata R.S.
                  </label>
                  <input
                    type="text"
                    value={holdingRoom}
                    onChange={(e) => setHoldingRoom(e.target.value)}
                    placeholder="Es. Sala Privé piano 1 / Ufficio Direzione"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    4. Referente Sicurezza / Portineria / Concierge Locale (Nome + Tel.)
                  </label>
                  <input
                    type="text"
                    value={localSecurityContact}
                    onChange={(e) => setLocalSecurityContact(e.target.value)}
                    placeholder="Es. Capo Sicurezza Sig. Bianchi — Tel. +39 333 0000000"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    5. Choke Points, Ascensori, Varchi &amp; Note Tattiche
                  </label>
                  <textarea
                    rows={2}
                    value={chokepointsNotes}
                    onChange={(e) => setChokepointsNotes(e.target.value)}
                    placeholder="Es. Ascensore riservato con chiave magnetica; scale di sicurezza lato est; telecamere attive."
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                {/* Caricamento Foto Varchi / Planimetrie da Smartphone */}
                <div className="md:col-span-3 p-3.5 rounded-xl bg-neutral-900 border border-neutral-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs uppercase font-bold text-violet-300">
                      6. Foto Varchi, Ingressi Carrai o Planimetrie (Fotocamera / Galleria)
                    </label>
                    <label className="min-h-[36px] inline-flex items-center px-3.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/50 text-xs font-bold uppercase cursor-pointer transition">
                      {uploadingPhotos ? 'Caricamento foto...' : '+ Scatta / Allega Foto'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={uploadingPhotos}
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {photoUrls.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                      {photoUrls.map((url, idx) => (
                        <div
                          key={idx}
                          className="relative rounded-lg overflow-hidden border border-neutral-700 bg-neutral-950"
                        >
                          <img
                            src={url}
                            alt={`Foto sopralluogo ${idx + 1}`}
                            className="w-full h-24 object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemovePhotoUrl(url)}
                            className="absolute top-1 right-1 px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase"
                          >
                            Rimuovi
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-400">
                      Nessuna foto allegata. Puoi caricare più immagini dei punti di accesso o delle vie di fuga.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingPhotos}
                  className="min-h-[40px] bg-violet-400 hover:bg-violet-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {saving
                    ? 'Salvataggio...'
                    : editingId
                    ? 'Aggiorna Sopralluogo'
                    : 'Salva Scheda Sopralluogo'}
                </button>
              </div>
            </form>
          )}

          {/* Barra Ricerca & Filtri */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca luogo, indirizzo, referente o note..."
              className="bg-neutral-950 border border-violet-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-72 focus:outline-none focus:border-violet-400"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {(['TUTTI', 'LOW', 'MODERATE', 'HIGH'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRatingFilter(r)}
                  className={
                    'min-h-[34px] px-3 py-1 rounded-lg text-xs uppercase border transition ' +
                    (ratingFilter === r
                      ? 'bg-violet-300 text-neutral-950 border-violet-300 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-violet-900/60 hover:border-violet-500/70')
                  }
                >
                  {r === 'TUTTI' ? `Tutti (${sheets.length})` : `Rischio ${r}`}
                </button>
              ))}
            </div>
          </div>

          {/* Elenco Schede Sopralluogo */}
          {loading ? (
            <p className="text-sm text-neutral-400 py-4 text-center">
              Caricamento schede sopralluogo...
            </p>
          ) : filteredSheets.length === 0 ? (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-violet-900/60 rounded-xl">
              Nessuna scheda sopralluogo presente per il filtro selezionato.
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredSheets.map((s) => {
                const isExpanded = expandedId === s.id
                const isConfirmDelete = confirmDeleteId === s.id

                return (
                  <div
                    key={s.id}
                    className="bg-neutral-950 border border-violet-900/50 border-l-4 border-l-violet-400 rounded-xl p-4 sm:p-5 space-y-3.5 text-sm"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${ratingBadge(
                              s.threat_rating
                            )}`}
                          >
                            Rischio Sito: {s.threat_rating}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold uppercase ${signalBadge(
                              s.comms_signal_status
                            )}`}
                          >
                            Segnale: {s.comms_signal_status}
                          </span>
                          {s.photo_urls.length > 0 && (
                            <span className="px-2.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 text-xs text-amber-300 font-semibold">
                              {s.photo_urls.length} Foto
                            </span>
                          )}
                          <span className="text-xs font-mono text-neutral-400">
                            Rilievo: {formatDateTime(s.recon_date)}
                            {s.created_by_name ? ` • ${s.created_by_name}` : ''}
                          </span>
                        </div>

                        <div className="text-base sm:text-lg font-bold text-white">
                          {s.venue_name}
                        </div>

                        {s.venue_address && (
                          <div className="flex flex-wrap items-center gap-2 text-neutral-300 text-xs sm:text-sm">
                            <span>{s.venue_address}</span>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                s.venue_address
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs uppercase font-bold px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 text-emerald-300 border border-emerald-700/70 transition"
                            >
                              Maps &nearr;
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : s.id)}
                          className={
                            'min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs uppercase tracking-wider font-bold border transition ' +
                            (isExpanded
                              ? 'bg-violet-400 text-neutral-950 border-violet-400'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-violet-300 border-violet-700/80')
                          }
                        >
                          {isExpanded ? 'Chiudi Scheda' : 'Apri Scheda'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopySheet(s)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          {copiedId === s.id ? 'Copiata' : 'Copia'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePrintSheet(s)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          PDF
                        </button>

                        <button
                          type="button"
                          onClick={() => handleEditSheet(s)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          Modifica
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSheet(s)}
                            className={
                              'min-h-[38px] text-xs font-semibold uppercase px-3 py-1.5 rounded-lg border transition ' +
                              (isConfirmDelete
                                ? 'bg-red-600 text-white border-red-400 animate-pulse'
                                : 'bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border-neutral-800')
                            }
                          >
                            {isConfirmDelete ? 'Conferma?' : 'Elimina'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dettagli Tattici Espansi */}
                    {isExpanded && (
                      <div className="border-t border-neutral-800 pt-3.5 space-y-3 text-sm">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5">
                            <div className="text-xs uppercase font-bold text-emerald-400 mb-1">
                              1. Punto Drop-Off / Pick-Up &amp; Sosta Scorta
                            </div>
                            <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                              {s.dropoff_pickup_point}
                            </div>
                          </div>

                          <div className="bg-red-950/20 border border-red-800/70 rounded-xl p-3.5">
                            <div className="text-xs uppercase font-bold text-red-300 mb-1">
                              2. Via di Esfiltrazione Secondaria
                            </div>
                            <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                              {s.exfiltration_route}
                            </div>
                          </div>

                          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5">
                            <div className="text-xs uppercase font-bold text-amber-300 mb-1">
                              3. Holding Room / Area Riservata R.S.
                            </div>
                            <div className="text-neutral-100">
                              {s.holding_room || 'Nessuna holding room dedicata.'}
                            </div>
                          </div>

                          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5">
                            <div className="text-xs uppercase font-bold text-violet-300 mb-1">
                              4. Referente Sicurezza / Portineria Locale
                            </div>
                            <div className="text-neutral-100">
                              {s.local_security_contact || 'Nessun referente locale indicato.'}
                            </div>
                          </div>
                        </div>

                        {s.chokepoints_notes && (
                          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5">
                            <div className="text-xs uppercase font-bold text-neutral-400 mb-1">
                              5. Choke Points, Varchi &amp; Note Operative
                            </div>
                            <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                              {s.chokepoints_notes}
                            </div>
                          </div>
                        )}

                        {s.photo_urls.length > 0 && (
                          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-3.5 space-y-2">
                            <div className="text-xs uppercase font-bold text-amber-300">
                              Documentazione Fotografica Sopralluogo ({s.photo_urls.length})
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {s.photo_urls.map((url, idx) => (
                                <a
                                  key={idx}
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block rounded-lg overflow-hidden border border-neutral-700 hover:border-violet-400 transition"
                                >
                                  <img
                                    src={url}
                                    alt={`Sopralluogo ${idx + 1}`}
                                    className="w-full h-28 object-cover"
                                  />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
