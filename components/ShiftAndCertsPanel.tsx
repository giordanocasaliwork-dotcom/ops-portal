 'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ShiftHandover {
  id: string
  shift_date: string
  outgoing_operator_id: string | null
  outgoing_operator_name: string
  incoming_operator_id: string | null
  incoming_operator_name: string | null
  rs_current_status: string
  vehicle_and_keys_status: string
  equipment_comms_status: string
  open_issues_notes: string | null
  is_acknowledged: boolean
  acknowledged_by_id: string | null
  acknowledged_by_name: string | null
  acknowledged_at: string | null
  created_at: string
}

export type CertificationDocType =
  | 'PORTO_ARMI'
  | 'BLSD_PRIMO_SOCCORSO'
  | 'GUIDA_SICURA'
  | 'PASSAPORTO'
  | 'PATENTE_GUIDA'
  | 'ALTRO'

export interface OperatorCertification {
  id: string
  operator_id: string
  operator_name: string
  doc_type: CertificationDocType
  doc_label: string
  doc_number: string | null
  expiry_date: string
  notes: string | null
  created_at: string
  updated_at: string
}

interface TeamMemberOption {
  id: string
  full_name: string | null
  callsign: string | null
  email: string | null
  role: string | null
  is_active: boolean
}

interface ShiftAndCertsPanelProps {
  isAdmin: boolean
  userEmail: string
  userId: string
  onAuditUpdated?: () => void
}

const DOC_TYPE_LABELS: Record<CertificationDocType, string> = {
  PORTO_ARMI: "Porto d'Armi / Licenza",
  BLSD_PRIMO_SOCCORSO: 'Brevetto BLSD / Primo Soccorso',
  GUIDA_SICURA: 'Corso Guida Sicura / Evasiva',
  PASSAPORTO: 'Passaporto',
  PATENTE_GUIDA: 'Patente di Guida',
  ALTRO: 'Altro Documento / Abilitazione',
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

function formatMemberLabel(m: TeamMemberOption): string {
  const base = m.full_name || m.email || 'Operatore'
  return m.callsign ? `[${m.callsign}] ${base}` : base
}

function getDaysUntilExpiry(expiryDateStr: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const exp = new Date(`${expiryDateStr}T00:00:00`)
  if (Number.isNaN(exp.getTime())) return 999
  return Math.ceil((exp.getTime() - today.getTime()) / 86400000)
}

export default function ShiftAndCertsPanel({
  isAdmin,
  userEmail,
  userId,
  onAuditUpdated,
}: ShiftAndCertsPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const handoverFormRef = useRef<HTMLFormElement | null>(null)
  const certFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [activeTab, setActiveTab] = useState<'handovers' | 'certifications'>('handovers')

  const [handovers, setHandovers] = useState<ShiftHandover[]>([])
  const [certifications, setCertifications] = useState<OperatorCertification[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([])
  const [currentOperatorLabel, setCurrentOperatorLabel] = useState<string>(
    userEmail || 'Operatore'
  )

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  // Stati Modulo Cambio Turno
  const [showHandoverForm, setShowHandoverForm] = useState(false)
  const [shiftDate, setShiftDate] = useState(() => toLocalInputFormat())
  const [incomingOperatorId, setIncomingOperatorId] = useState('')
  const [incomingOperatorCustom, setIncomingOperatorCustom] = useState('')
  const [rsStatusInput, setRsStatusInput] = useState('')
  const [vehicleKeysInput, setVehicleKeysInput] = useState('')
  const [equipmentCommsInput, setEquipmentCommsInput] = useState('')
  const [openIssuesInput, setOpenIssuesInput] = useState('')

  // Stati Modulo & Filtri Scadenziario Documenti
  const [certSearch, setCertSearch] = useState('')
  const [certStatusFilter, setCertStatusFilter] = useState<
    'TUTTI' | 'SCADUTI' | 'IN_SCADENZA' | 'VALIDI'
  >('TUTTI')
  const [showCertForm, setShowCertForm] = useState(false)
  const [editingCertId, setEditingCertId] = useState<string | null>(null)
  const [certOperatorId, setCertOperatorId] = useState(userId)
  const [certDocType, setCertDocType] = useState<CertificationDocType>('PORTO_ARMI')
  const [certDocLabel, setCertDocLabel] = useState(DOC_TYPE_LABELS.PORTO_ARMI)
  const [certDocNumber, setCertDocNumber] = useState('')
  const [certExpiryDate, setCertExpiryDate] = useState('')
  const [certNotes, setCertNotes] = useState('')

  const loadAllData = useCallback(async () => {
    setLoading(true)
    try {
      const [handoversRes, certsRes, membersRes] = await Promise.all([
        supabase
          .from('shift_handovers')
          .select('*')
          .order('shift_date', { ascending: false })
          .limit(40),
        supabase
          .from('operator_certifications')
          .select('*')
          .order('expiry_date', { ascending: true }),
        supabase
          .from('profiles')
          .select('id, full_name, callsign, email, role, is_active')
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
      ])

      if (handoversRes.error) {
        setError(handoversRes.error.message)
      } else if (handoversRes.data) {
        setHandovers(handoversRes.data as ShiftHandover[])
      }

      if (!certsRes.error && certsRes.data) {
        setCertifications(certsRes.data as OperatorCertification[])
      }

      if (!membersRes.error && membersRes.data) {
        const operationalStaff = (membersRes.data as TeamMemberOption[]).filter((m) => {
          const r = String(m.role || '').toLowerCase().trim()
          return r === 'admin' || r === 'operator'
        })
        setTeamMembers(operationalStaff)

        const me = operationalStaff.find((m) => m.id === userId)
        if (me) {
          setCurrentOperatorLabel(formatMemberLabel(me))
        }
      }
    } finally {
      setLoading(false)
    }
  }, [supabase, userId])

  useEffect(() => {
    loadAllData()
  }, [loadAllData])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  const pendingHandoversCount = useMemo(
    () => handovers.filter((h) => !h.is_acknowledged).length,
    [handovers]
  )

  const criticalCertsCount = useMemo(
    () =>
      certifications.filter((c) => {
        const days = getDaysUntilExpiry(c.expiry_date)
        return days <= 30
      }).length,
    [certifications]
  )

  // Gestione Form Cambio Turno
  const resetHandoverForm = () => {
    setShiftDate(toLocalInputFormat())
    setIncomingOperatorId('')
    setIncomingOperatorCustom('')
    setRsStatusInput('')
    setVehicleKeysInput('')
    setEquipmentCommsInput('')
    setOpenIssuesInput('')
    setShowHandoverForm(false)
  }

  const handleSaveHandover = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    if (!rsStatusInput.trim() || !vehicleKeysInput.trim() || !equipmentCommsInput.trim()) {
      setError('Compila stato R.S., stato mezzi/chiavi e verifica radio/dotazioni.')
      return
    }

    setSaving(true)
    setError(null)
    setFeedback(null)

    try {
      const selectedIncoming = teamMembers.find((m) => m.id === incomingOperatorId)
      const incomingName = selectedIncoming
        ? formatMemberLabel(selectedIncoming)
        : incomingOperatorCustom.trim() || null

      const payload = {
        shift_date: shiftDate ? new Date(shiftDate).toISOString() : new Date().toISOString(),
        outgoing_operator_id: userId,
        outgoing_operator_name: currentOperatorLabel,
        incoming_operator_id: selectedIncoming ? selectedIncoming.id : null,
        incoming_operator_name: incomingName,
        rs_current_status: rsStatusInput.trim(),
        vehicle_and_keys_status: vehicleKeysInput.trim(),
        equipment_comms_status: equipmentCommsInput.trim(),
        open_issues_notes: openIssuesInput.trim() || null,
      }

      const { error: insErr } = await supabase.from('shift_handovers').insert([payload])
      if (insErr) throw insErr

      resetHandoverForm()
      setFeedback('Passaggio consegne registrato e reso disponibile al turno montante.')
      await loadAllData()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore durante la registrazione del cambio turno.'))
    } finally {
      setSaving(false)
    }
  }

  const handleAcknowledgeHandover = async (handover: ShiftHandover) => {
    if (acknowledgingId) return
    setAcknowledgingId(handover.id)
    setError(null)

    try {
      const { error: updErr } = await supabase
        .from('shift_handovers')
        .update({
          is_acknowledged: true,
          acknowledged_by_id: userId,
          acknowledged_by_name: currentOperatorLabel,
          acknowledged_at: new Date().toISOString(),
        })
        .eq('id', handover.id)

      if (updErr) throw updErr

      setFeedback(`Consegne di ${handover.outgoing_operator_name} prese in carico.`)
      await loadAllData()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Impossibile confermare la presa in carico.'))
    } finally {
      setAcknowledgingId(null)
    }
  }

  const handleDeleteHandover = async (id: string) => {
    if (!isAdmin) return
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id)
      return
    }
    setConfirmDeleteId(null)

    const { error: delErr } = await supabase.from('shift_handovers').delete().eq('id', id)
    if (delErr) {
      setError(delErr.message)
      return
    }

    setHandovers((prev) => prev.filter((h) => h.id !== id))
    onAuditUpdated?.()
  }

  const handleCopyHandover = async (h: ShiftHandover) => {
    const lines = [
      `PASSAGGIO CONSEGNE CAMBIO TURNO — ${new Date(h.shift_date).toLocaleString('it-IT')}`,
      `Operatore Smontante: ${h.outgoing_operator_name}`,
      h.incoming_operator_name ? `Operatore Montante: ${h.incoming_operator_name}` : null,
      `Stato Presa in Carico: ${
        h.is_acknowledged
          ? `CONFERMATO da ${h.acknowledged_by_name || 'Operatore'}`
          : 'IN ATTESA DI CONFERMA'
      }`,
      `\n1. STATO & POSIZIONE DOTT. R.S.:\n${h.rs_current_status}`,
      `\n2. MEZZI, CARBURANTE & CHIAVI:\n${h.vehicle_and_keys_status}`,
      `\n3. RADIO, DOTAZIONI & KIT PRIMO SOCCORSO:\n${h.equipment_comms_status}`,
      h.open_issues_notes ? `\n4. CRITICITÀ APERTE / SEGNALAZIONI:\n${h.open_issues_notes}` : null,
    ].filter(Boolean)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedId(h.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      setError('Impossibile copiare il passaggio consegne.')
    }
  }

  // Gestione Form Scadenziario Documenti
  const resetCertForm = () => {
    setEditingCertId(null)
    setCertOperatorId(userId)
    setCertDocType('PORTO_ARMI')
    setCertDocLabel(DOC_TYPE_LABELS.PORTO_ARMI)
    setCertDocNumber('')
    setCertExpiryDate('')
    setCertNotes('')
    setShowCertForm(false)
  }

  const handleEditCert = (cert: OperatorCertification) => {
    setError(null)
    setFeedback(null)
    setEditingCertId(cert.id)
    setCertOperatorId(cert.operator_id)
    setCertDocType(cert.doc_type)
    setCertDocLabel(cert.doc_label)
    setCertDocNumber(cert.doc_number || '')
    setCertExpiryDate(cert.expiry_date)
    setCertNotes(cert.notes || '')
    setShowCertForm(true)

    setTimeout(() => {
      certFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveCert = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    if (!certDocLabel.trim() || !certExpiryDate) {
      setError('Inserisci denominazione documento e data di scadenza.')
      return
    }

    setSaving(true)
    setError(null)
    setFeedback(null)

    try {
      const targetOpId = isAdmin ? certOperatorId || userId : userId
      const targetMember = teamMembers.find((m) => m.id === targetOpId)
      const targetOpName = targetMember ? formatMemberLabel(targetMember) : currentOperatorLabel

      const payload = {
        operator_id: targetOpId,
        operator_name: targetOpName,
        doc_type: certDocType,
        doc_label: certDocLabel.trim(),
        doc_number: certDocNumber.trim() || null,
        expiry_date: certExpiryDate,
        notes: certNotes.trim() || null,
        updated_at: new Date().toISOString(),
      }

      if (editingCertId) {
        const { error: updErr } = await supabase
          .from('operator_certifications')
          .update(payload)
          .eq('id', editingCertId)
        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SCADENZIARIO_DOC_AGGIORNATO: ${targetOpName} - ${certDocLabel.trim()} (Scad. ${certExpiryDate})`,
            status: 'SUCCESS',
          },
        ])
        setFeedback('Documento / brevetto aggiornato nello scadenziario.')
      } else {
        const { error: insErr } = await supabase
          .from('operator_certifications')
          .insert([payload])
        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SCADENZIARIO_DOC_INSERITO: ${targetOpName} - ${certDocLabel.trim()} (Scad. ${certExpiryDate})`,
            status: 'SUCCESS',
          },
        ])
        setFeedback('Documento / brevetto registrato nello scadenziario.')
      }

      resetCertForm()
      await loadAllData()
      onAuditUpdated?.()
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Errore durante il salvataggio del documento.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCert = async (cert: OperatorCertification) => {
    if (!isAdmin) return
    if (confirmDeleteId !== cert.id) {
      setConfirmDeleteId(cert.id)
      return
    }
    setConfirmDeleteId(null)

    const { error: delErr } = await supabase
      .from('operator_certifications')
      .delete()
      .eq('id', cert.id)

    if (delErr) {
      setError(delErr.message)
      return
    }

    setCertifications((prev) => prev.filter((c) => c.id !== cert.id))
    if (editingCertId === cert.id) resetCertForm()
    onAuditUpdated?.()
  }

  const filteredCertifications = useMemo(() => {
    return certifications.filter((c) => {
      const days = getDaysUntilExpiry(c.expiry_date)
      if (certStatusFilter === 'SCADUTI' && days >= 0) return false
      if (certStatusFilter === 'IN_SCADENZA' && (days < 0 || days > 30)) return false
      if (certStatusFilter === 'VALIDI' && days <= 30) return false

      if (!certSearch.trim()) return true
      const q = certSearch.toLowerCase()
      const hay = `${c.operator_name} ${c.doc_label} ${c.doc_number || ''} ${
        c.notes || ''
      }`.toLowerCase()
      return hay.includes(q)
    })
  }, [certifications, certStatusFilter, certSearch])

  return (
    <div
      className={
        'bg-orange-950/20 border border-orange-800/70 border-t-2 border-t-orange-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      {/* Intestazione Sezione */}
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-orange-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-400/50 text-xs font-bold uppercase">
              Turni &amp; Personale
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Registro Cambio Turno &amp; Scadenziario Operatori
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 mt-1">
            Passaggio consegne tra operatore smontante e montante e controllo scadenze porto d&apos;armi, BLSD e passaporti
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('handovers')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition flex items-center gap-2 ' +
                  (activeTab === 'handovers'
                    ? 'bg-orange-400 text-neutral-950 border-orange-400'
                    : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
                }
              >
                <span>Cambio Turno ({handovers.length})</span>
                {pendingHandoversCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                    {pendingHandoversCount} DA RITIRARE
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('certifications')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition flex items-center gap-2 ' +
                  (activeTab === 'certifications'
                    ? 'bg-orange-400 text-neutral-950 border-orange-400'
                    : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
                }
              >
                <span>Scadenziario ({certifications.length})</span>
                {criticalCertsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                    {criticalCertsCount}
                  </span>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsPanelOpen((prev) => !prev)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-orange-800/70 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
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

          {/* ================================================================ */}
          {/* TAB 1: REGISTRO CAMBIO TURNO (PASSAGGIO CONSEGNE)                */}
          {/* ================================================================ */}
          {activeTab === 'handovers' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-xs sm:text-sm text-neutral-300">
                  Operatore attivo: <strong className="text-orange-300">{currentOperatorLabel}</strong>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (showHandoverForm) {
                      resetHandoverForm()
                    } else {
                      setShiftDate(toLocalInputFormat())
                      setShowHandoverForm(true)
                      setTimeout(() => {
                        handoverFormRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        })
                      }, 50)
                    }
                  }}
                  className="min-h-[40px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                >
                  {showHandoverForm ? 'Chiudi Modulo' : '+ Nuovo Passaggio Consegne'}
                </button>
              </div>

              {showHandoverForm && (
                <form
                  ref={handoverFormRef}
                  onSubmit={handleSaveHandover}
                  className="p-4 sm:p-5 bg-neutral-950 border border-orange-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-orange-300 font-bold">
                      Verbale Rapido Cambio Turno
                    </div>
                    <button
                      type="button"
                      onClick={resetHandoverForm}
                      className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                    >
                      Chiudi Modulo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Data &amp; Ora Cambio Turno
                      </label>
                      <input
                        type="datetime-local"
                        value={shiftDate}
                        onChange={(e) => setShiftDate(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Operatore Montante (Destinatario)
                      </label>
                      <select
                        value={incomingOperatorId}
                        onChange={(e) => setIncomingOperatorId(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="">-- Qualsiasi operatore montante --</option>
                        {teamMembers
                          .filter((m) => m.id !== userId)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {formatMemberLabel(m)}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Oppure Nominativo Manuale
                      </label>
                      <input
                        type="text"
                        disabled={Boolean(incomingOperatorId)}
                        value={incomingOperatorCustom}
                        onChange={(e) => setIncomingOperatorCustom(e.target.value)}
                        placeholder="Es. Turno Notte / Squadra B"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white disabled:opacity-40"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs uppercase text-emerald-300 mb-1.5 font-semibold">
                        1. Posizione &amp; Stato Attuale Dott. R.S. *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={rsStatusInput}
                        onChange={(e) => setRsStatusInput(e.target.value)}
                        placeholder="Es. Dott. R.S. rientrato in residenza [RES-S] alle 20:15; nessun movimento previsto fino alle 08:30."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs uppercase text-orange-300 mb-1.5 font-semibold">
                        2. Stato Mezzi, Livello Carburante &amp; Consegna Chiavi *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={vehicleKeysInput}
                        onChange={(e) => setVehicleKeysInput(e.target.value)}
                        placeholder="Es. Vettura principale in autorimessa riservata, rifornimento effettuato (100%), due mazzi chiavi consegnati."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs uppercase text-sky-300 mb-1.5 font-semibold">
                        3. Verifica Radio, Telefoni Operativi &amp; Kit Primo Soccorso *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={equipmentCommsInput}
                        onChange={(e) => setEquipmentCommsInput(e.target.value)}
                        placeholder="Es. Apparati radio carichi al 100%, telefono di servizio consegnato, zaino medico/IFAC integro a bordo."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs uppercase text-red-300 mb-1.5 font-semibold">
                        4. Criticità Aperte / Allerte Watchlist / Note per il Turno Successivo
                      </label>
                      <textarea
                        rows={2}
                        value={openIssuesInput}
                        onChange={(e) => setOpenIssuesInput(e.target.value)}
                        placeholder="Es. Lavori stradali su uscita principale; prestare attenzione a veicolo segnalato in area."
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetHandoverForm}
                      className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[40px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                    >
                      {saving ? 'Registrazione...' : 'Registra Cambio Turno'}
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <p className="text-sm text-neutral-400 py-4 text-center">
                  Caricamento registro cambio turno...
                </p>
              ) : handovers.length === 0 ? (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-orange-900/60 rounded-xl">
                  Nessun passaggio consegne registrato.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {handovers.map((h) => {
                    const isPending = !h.is_acknowledged
                    const isBusyAck = acknowledgingId === h.id
                    const isConfirmDel = confirmDeleteId === h.id

                    return (
                      <div
                        key={h.id}
                        className={
                          'rounded-xl p-4 sm:p-5 border space-y-3 text-sm ' +
                          (isPending
                            ? 'bg-orange-950/30 border-orange-500 border-l-4 border-l-orange-400'
                            : 'bg-neutral-950 border-orange-900/50 border-l-4 border-l-emerald-500')
                        }
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-neutral-200">
                                {new Date(h.shift_date).toLocaleString('it-IT', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>

                              {isPending ? (
                                <span className="px-2.5 py-0.5 rounded bg-orange-400 text-neutral-950 text-xs font-extrabold uppercase animate-pulse">
                                  In Attesa di Presa in Carico
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-600 text-emerald-300 text-xs font-bold uppercase">
                                  Preso in Carico
                                </span>
                              )}
                            </div>

                            <div className="text-base font-bold text-white">
                              Smontante:{' '}
                              <span className="text-orange-300">{h.outgoing_operator_name}</span>
                              {h.incoming_operator_name && (
                                <span className="text-neutral-300 font-normal">
                                  {' '}
                                  &rarr; Montante: <strong>{h.incoming_operator_name}</strong>
                                </span>
                              )}
                            </div>

                            {!isPending && h.acknowledged_by_name && (
                              <div className="text-xs text-emerald-300">
                                Confermato da <strong>{h.acknowledged_by_name}</strong>
                                {h.acknowledged_at
                                  ? ` il ${new Date(h.acknowledged_at).toLocaleString('it-IT')}`
                                  : ''}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isPending && (
                              <button
                                type="button"
                                disabled={isBusyAck}
                                onClick={() => handleAcknowledgeHandover(h)}
                                className="min-h-[38px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-extrabold text-xs uppercase tracking-wider px-4 py-1.5 rounded-lg transition shadow-md disabled:opacity-50"
                              >
                                {isBusyAck ? 'Conferma...' : 'Conferma Presa in Carico'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCopyHandover(h)}
                              className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                            >
                              {copiedId === h.id ? 'Copiato' : 'Copia'}
                            </button>

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteHandover(h.id)}
                                className={
                                  'min-h-[38px] text-xs font-semibold uppercase px-3 py-1.5 rounded-lg border transition ' +
                                  (isConfirmDel
                                    ? 'bg-red-600 text-white border-red-400 animate-pulse'
                                    : 'bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border-neutral-800')
                                }
                              >
                                {isConfirmDel ? 'Conferma?' : 'Elimina'}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs sm:text-sm pt-1">
                          <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                            <span className="block text-[11px] uppercase font-bold text-emerald-400 mb-1">
                              1. Stato Dott. R.S.
                            </span>
                            <div className="text-neutral-100 whitespace-pre-line">
                              {h.rs_current_status}
                            </div>
                          </div>

                          <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                            <span className="block text-[11px] uppercase font-bold text-orange-300 mb-1">
                              2. Mezzi &amp; Chiavi
                            </span>
                            <div className="text-neutral-100 whitespace-pre-line">
                              {h.vehicle_and_keys_status}
                            </div>
                          </div>

                          <div className="p-3 rounded-lg bg-neutral-900 border border-neutral-800">
                            <span className="block text-[11px] uppercase font-bold text-sky-300 mb-1">
                              3. Radio &amp; Dotazioni
                            </span>
                            <div className="text-neutral-100 whitespace-pre-line">
                              {h.equipment_comms_status}
                            </div>
                          </div>
                        </div>

                        {h.open_issues_notes && (
                          <div className="p-3 rounded-lg bg-red-950/30 border border-red-800/70 text-xs sm:text-sm text-red-100">
                            <strong className="uppercase text-red-300">
                              Criticità / Segnalazioni Aperte:
                            </strong>{' '}
                            {h.open_issues_notes}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 2: SCADENZIARIO DOCUMENTI & BREVETTI OPERATORI               */}
          {/* ================================================================ */}
          {activeTab === 'certifications' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={certSearch}
                    onChange={(e) => setCertSearch(e.target.value)}
                    placeholder="Cerca operatore, documento, numero..."
                    className="bg-neutral-950 border border-orange-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-orange-400"
                  />

                  {(
                    [
                      { id: 'TUTTI', label: `Tutti (${certifications.length})` },
                      { id: 'SCADUTI', label: 'Scaduti' },
                      { id: 'IN_SCADENZA', label: 'In Scadenza (30gg)' },
                      { id: 'VALIDI', label: 'Validi' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setCertStatusFilter(st.id)}
                      className={
                        'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition font-semibold ' +
                        (certStatusFilter === st.id
                          ? 'bg-orange-300 text-neutral-950 border-orange-300 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-orange-900/60 hover:border-orange-500/70')
                      }
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (showCertForm) {
                      resetCertForm()
                    } else {
                      setEditingCertId(null)
                      setCertOperatorId(userId)
                      setShowCertForm(true)
                      setTimeout(() => {
                        certFormRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        })
                      }, 50)
                    }
                  }}
                  className="min-h-[40px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition self-start md:self-auto shrink-0"
                >
                  {showCertForm ? 'Chiudi Modulo' : '+ Aggiungi Documento'}
                </button>
              </div>

              {showCertForm && (
                <form
                  ref={certFormRef}
                  onSubmit={handleSaveCert}
                  className="p-4 sm:p-5 bg-neutral-950 border border-orange-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-orange-300 font-bold">
                      {editingCertId
                        ? 'Aggiorna / Rinnova Documento Operatore'
                        : 'Registra Nuovo Documento / Brevetto'}
                    </div>
                    <button
                      type="button"
                      onClick={resetCertForm}
                      className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                    >
                      Chiudi Modulo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Operatore Titolare *
                      </label>
                      {isAdmin ? (
                        <select
                          value={certOperatorId}
                          onChange={(e) => setCertOperatorId(e.target.value)}
                          className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                        >
                          {teamMembers.map((m) => (
                            <option key={m.id} value={m.id}>
                              {formatMemberLabel(m)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          disabled
                          value={currentOperatorLabel}
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-2.5 text-base sm:text-sm text-neutral-300"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Tipologia *
                      </label>
                      <select
                        value={certDocType}
                        onChange={(e) => {
                          const val = e.target.value as CertificationDocType
                          setCertDocType(val)
                          setCertDocLabel(DOC_TYPE_LABELS[val])
                        }}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        {(Object.keys(DOC_TYPE_LABELS) as CertificationDocType[]).map((key) => (
                          <option key={key} value={key}>
                            {DOC_TYPE_LABELS[key]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Data di Scadenza *
                      </label>
                      <input
                        type="date"
                        required
                        value={certExpiryDate}
                        onChange={(e) => setCertExpiryDate(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Denominazione / Dettaglio *
                      </label>
                      <input
                        type="text"
                        required
                        value={certDocLabel}
                        onChange={(e) => setCertDocLabel(e.target.value)}
                        placeholder="Es. Porto d'Armi Difesa Personale"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Numero Documento / Libretto
                      </label>
                      <input
                        type="text"
                        value={certDocNumber}
                        onChange={(e) => setCertDocNumber(e.target.value)}
                        placeholder="Es. YA0000000 / N. Brevetto"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 font-mono text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Note / Autorità Rilascio
                      </label>
                      <input
                        type="text"
                        value={certNotes}
                        onChange={(e) => setCertNotes(e.target.value)}
                        placeholder="Es. Prefettura di Roma / Rinnovo avviato"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetCertForm}
                      className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[40px] bg-orange-400 hover:bg-orange-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                    >
                      {saving
                        ? 'Salvataggio...'
                        : editingCertId
                        ? 'Salva Aggiornamento'
                        : 'Registra Scadenza'}
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <p className="text-sm text-neutral-400 py-4 text-center">
                  Caricamento scadenziario personale...
                </p>
              ) : filteredCertifications.length === 0 ? (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-orange-900/60 rounded-xl">
                  Nessun documento o brevetto registrato per il filtro selezionato.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-sm">
                  {filteredCertifications.map((c) => {
                    const days = getDaysUntilExpiry(c.expiry_date)
                    const isExpired = days < 0
                    const isExpiringSoon = days >= 0 && days <= 30
                    const canEditThis = isAdmin || c.operator_id === userId
                    const isConfirmDel = confirmDeleteId === c.id

                    return (
                      <div
                        key={c.id}
                        className={
                          'rounded-xl p-4 border flex flex-col justify-between gap-3 ' +
                          (isExpired
                            ? 'bg-red-950/25 border-red-600/80'
                            : isExpiringSoon
                            ? 'bg-amber-950/20 border-amber-600/70'
                            : 'bg-neutral-950 border-orange-900/50')
                        }
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-orange-300 text-xs uppercase">
                              {c.operator_name}
                            </span>

                            {isExpired ? (
                              <span className="px-2.5 py-0.5 rounded bg-red-600 text-white text-xs font-extrabold uppercase">
                                Scaduto da {Math.abs(days)} gg
                              </span>
                            ) : isExpiringSoon ? (
                              <span className="px-2.5 py-0.5 rounded bg-amber-500 text-neutral-950 text-xs font-extrabold uppercase">
                                Scade tra {days} gg
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-600 text-emerald-300 text-xs font-bold uppercase">
                                Valido ({days} gg)
                              </span>
                            )}
                          </div>

                          <div className="text-base font-bold text-white">{c.doc_label}</div>

                          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-neutral-300">
                            <span>
                              Scadenza:{' '}
                              <strong className="font-mono text-white">
                                {new Date(`${c.expiry_date}T00:00:00`).toLocaleDateString('it-IT')}
                              </strong>
                            </span>
                            {c.doc_number && (
                              <span className="font-mono text-neutral-400">
                                N. {c.doc_number}
                              </span>
                            )}
                          </div>

                          {c.notes && (
                            <div className="text-xs text-neutral-400 italic">{c.notes}</div>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-2 border-t border-neutral-800/80 pt-2.5">
                          {canEditThis && (
                            <button
                              type="button"
                              onClick={() => handleEditCert(c)}
                              className="min-h-[34px] px-3 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase"
                            >
                              Rinnova / Modifica
                            </button>
                          )}

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCert(c)}
                              className={
                                'min-h-[34px] px-3 py-1 rounded-md border text-xs font-semibold uppercase ' +
                                (isConfirmDel
                                  ? 'bg-red-600 text-white border-red-400 animate-pulse'
                                  : 'bg-neutral-900 hover:bg-red-950/70 border-neutral-800 text-neutral-400 hover:text-red-300')
                              }
                            >
                              {isConfirmDel ? 'Conferma?' : 'Elimina'}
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
        </>
      )}
    </div>
  )
}
