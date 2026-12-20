'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '../../utils/supabase/client'

type ThreatLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'
type UserRole = 'admin' | 'operator' | 'executive'

interface IntelligenceDossier {
  id: string
  topic_title: string
  topic_code: string | null
  category: string
  threat_level: ThreatLevel
  executive_summary: string | null
  threat_actors_tactics: string | null
  red_flags_indicators: string | null
  opsec_countermeasures: string | null
  field_application: string | null
  case_studies_context: string | null
  sources_references: string | null
  ai_updated_at: string | null
  updated_by_name: string | null
  created_at: string
  updated_at: string
}

interface IntelligenceNoteRecord {
  id: string
  dossier_id: string
  operational_notes: string | null
  updated_by_name: string | null
  updated_at: string
}

const CATEGORIES = [
  'Controspionaggio & HUMINT',
  'Cyberespionage & Dispositivi',
  'Spionaggio Economico & Insider Threat',
  'Minacce Ibride & Disinformazione',
  'Discipline Intelligence & Casi Storici',
  'OPSEC & Sicurezza Comunicazioni',
] as const

const SUGGESTED_TOPICS = [
  'Elicitazione e approcci ostili su network professionali',
  'Sicurezza dispositivi mobili e Wi-Fi in trasferta estera',
  'Indicatori precoci di Insider Threat aziendale',
  'Contro-sorveglianza difensiva di base per scorta',
] as const

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message
    if (typeof msg === 'string' && msg.trim()) return msg
  }
  return fallback
}

async function extractEdgeFunctionError(fnError: unknown, fallback: string): Promise<string> {
  if (typeof fnError === 'object' && fnError !== null && 'context' in fnError) {
    const ctx = (fnError as { context?: unknown }).context
    if (ctx instanceof Response) {
      try {
        const cloned = ctx.clone()
        const parsed = (await cloned.json()) as { error?: string }
        if (parsed?.error) return `${parsed.error} (HTTP ${ctx.status})`
      } catch {
        try {
          const textBody = await ctx.text()
          if (textBody.trim()) return `${textBody.slice(0, 180)} (HTTP ${ctx.status})`
        } catch {
          // ignora
        }
      }
      return `Errore Edge Function (HTTP ${ctx.status})`
    }
  }
  return getErrorMessage(fnError, fallback)
}

function escapeHtml(str: string | null): string {
  return (str || 'Nessun dato inserito.')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br/>')
}

export default function IntelligenceDossiersPage() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()

  const [loadingAuth, setLoadingAuth] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [operatorLabel, setOperatorLabel] = useState('Operatore')
  const [userRole, setUserRole] = useState<UserRole>('operator')

  const isAdmin = userRole === 'admin'
  const isExecutive = userRole === 'executive'
  const canViewNotes = userRole === 'admin' || userRole === 'operator'

  const [dossiers, setDossiers] = useState<IntelligenceDossier[]>([])
  const [notesByDossierId, setNotesByDossierId] = useState<Record<string, IntelligenceNoteRecord>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loadingList, setLoadingList] = useState(true)

  // Filtri elenco dossier
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('TUTTE')
  const [threatFilter, setThreatFilter] = useState<'TUTTI' | ThreatLevel>('TUTTI')

  // Box creazione nuovo dossier (solo Admin)
  const [showNewBox, setShowNewBox] = useState(false)
  const [newTopicTitle, setNewTopicTitle] = useState('')
  const [newTopicCategory, setNewTopicCategory] = useState<string>(CATEGORIES[0])
  const [newTopicFocus, setNewTopicFocus] = useState('')

  // Stati operativi AI / Modifica / Stampa
  const [runningAi, setRunningAi] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isEditingNote, setIsEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [copiedBanner, setCopiedBanner] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Campi modifica manuale dossier (solo Admin)
  const [editTitle, setEditTitle] = useState('')
  const [editCode, setEditCode] = useState('')
  const [editCategory, setEditCategory] = useState<string>(CATEGORIES[0])
  const [editThreat, setEditThreat] = useState<ThreatLevel>('MODERATE')
  const [editSummary, setEditSummary] = useState('')
  const [editActors, setEditActors] = useState('')
  const [editRedFlags, setEditRedFlags] = useState('')
  const [editOpsec, setEditOpsec] = useState('')
  const [editField, setEditField] = useState('')
  const [editCases, setEditCases] = useState('')
  const [editSources, setEditSources] = useState('')

  // Verifica accesso: visibile a tutti i ruoli attivi (admin, operator, executive)
  useEffect(() => {
    let active = true

    async function checkAccess() {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser()

      if (error || !user) {
        router.replace('/login')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, is_active, full_name, callsign')
        .eq('id', user.id)
        .single()

      if (!active) return

      if (!profile || !profile.is_active) {
        await supabase.auth.signOut()
        router.replace('/login')
        return
      }

      const normRole = String(profile.role || '').toLowerCase().trim()
      if (normRole !== 'admin' && normRole !== 'operator' && normRole !== 'executive') {
        router.replace('/dashboard')
        return
      }

      setUserEmail(user.email || '')
      setUserRole(normRole as UserRole)
      const baseName = profile.full_name || user.email || 'Operatore'
      setOperatorLabel(profile.callsign ? `[${profile.callsign}] ${baseName}` : baseName)
      setLoadingAuth(false)
    }

    checkAccess()
    return () => {
      active = false
    }
  }, [router, supabase])

  const loadData = useCallback(async () => {
    setLoadingList(true)
    try {
      const { data: dossierData, error: dossierErr } = await supabase
        .from('intelligence_dossiers')
        .select('*')
        .order('updated_at', { ascending: false })

      if (dossierErr) {
        setFeedback({ type: 'err', text: dossierErr.message })
        return
      }

      const list = (dossierData as IntelligenceDossier[]) || []
      setDossiers(list)
      setSelectedId((prev) =>
        prev && list.some((d) => d.id === prev) ? prev : list[0]?.id || null
      )

      // Gli appunti operativi vengono interrogati SOLO per Admin e Operator
      if (canViewNotes) {
        const { data: notesData, error: notesErr } = await supabase
          .from('intelligence_dossier_notes')
          .select('id, dossier_id, operational_notes, updated_by_name, updated_at')

        if (!notesErr && notesData) {
          const map: Record<string, IntelligenceNoteRecord> = {}
          ;(notesData as IntelligenceNoteRecord[]).forEach((row) => {
            map[row.dossier_id] = row
          })
          setNotesByDossierId(map)
        }
      } else {
        setNotesByDossierId({})
      }
    } finally {
      setLoadingList(false)
    }
  }, [supabase, canViewNotes])

  useEffect(() => {
    if (!loadingAuth) {
      loadData()
    }
  }, [loadingAuth, loadData])

  useEffect(() => {
    if (!confirmDeleteId) return
    const timer = setTimeout(() => setConfirmDeleteId(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmDeleteId])

  const selectedDossier = useMemo(
    () => dossiers.find((d) => d.id === selectedId) || null,
    [dossiers, selectedId]
  )

  const selectedNote = selectedDossier ? notesByDossierId[selectedDossier.id] || null : null

  const filteredDossiers = useMemo(() => {
    return dossiers.filter((d) => {
      if (categoryFilter !== 'TUTTE' && d.category !== categoryFilter) return false
      if (threatFilter !== 'TUTTI' && d.threat_level !== threatFilter) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      const noteText = canViewNotes ? notesByDossierId[d.id]?.operational_notes || '' : ''
      const hay = `${d.topic_title} ${d.topic_code || ''} ${d.category} ${
        d.executive_summary || ''
      } ${d.red_flags_indicators || ''} ${noteText}`.toLowerCase()
      return hay.includes(q)
    })
  }, [dossiers, categoryFilter, threatFilter, searchQuery, canViewNotes, notesByDossierId])

  function startEditing(dossier: IntelligenceDossier) {
    if (!isAdmin) return
    setFeedback(null)
    setIsEditingNote(false)
    setEditTitle(dossier.topic_title)
    setEditCode(dossier.topic_code || '')
    setEditCategory(dossier.category || CATEGORIES[0])
    setEditThreat(dossier.threat_level || 'MODERATE')
    setEditSummary(dossier.executive_summary || '')
    setEditActors(dossier.threat_actors_tactics || '')
    setEditRedFlags(dossier.red_flags_indicators || '')
    setEditOpsec(dossier.opsec_countermeasures || '')
    setEditField(dossier.field_application || '')
    setEditCases(dossier.case_studies_context || '')
    setEditSources(dossier.sources_references || '')
    setIsEditing(true)
  }

  function startEditingNote() {
    if (!isAdmin || !selectedDossier) return
    setFeedback(null)
    setNoteDraft(notesByDossierId[selectedDossier.id]?.operational_notes || '')
    setIsEditingNote(true)
  }

  async function handleSaveManualEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!isAdmin || !selectedDossier || savingEdit) return

    setSavingEdit(true)
    setFeedback(null)

    try {
      const payload = {
        topic_title: editTitle.trim(),
        topic_code: editCode.trim().toUpperCase().replace(/\s+/g, '-') || null,
        category: editCategory,
        threat_level: editThreat,
        executive_summary: editSummary.trim() || null,
        threat_actors_tactics: editActors.trim() || null,
        red_flags_indicators: editRedFlags.trim() || null,
        opsec_countermeasures: editOpsec.trim() || null,
        field_application: editField.trim() || null,
        case_studies_context: editCases.trim() || null,
        sources_references: editSources.trim() || null,
        updated_by_name: operatorLabel,
        updated_at: new Date().toISOString(),
      }

      const { data, error } = await supabase
        .from('intelligence_dossiers')
        .update(payload)
        .eq('id', selectedDossier.id)
        .select()
        .single()

      if (error) throw error

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `INTEL_DOSSIER_MANUAL_UPDATE: ${editTitle.trim()}`,
          status: 'SUCCESS',
        },
      ])

      if (data) {
        const updated = data as IntelligenceDossier
        setDossiers((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      }
      setIsEditing(false)
      setFeedback({ type: 'ok', text: `Dossier "${editTitle.trim()}" salvato correttamente.` })
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore durante il salvataggio del dossier.'),
      })
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleSaveOperationalNote(e: React.FormEvent) {
    e.preventDefault()
    if (!isAdmin || !selectedDossier || savingNote) return

    setSavingNote(true)
    setFeedback(null)

    try {
      const nowIso = new Date().toISOString()
      const { data, error } = await supabase
        .from('intelligence_dossier_notes')
        .upsert(
          {
            dossier_id: selectedDossier.id,
            operational_notes: noteDraft.trim() || null,
            updated_by_name: operatorLabel,
            updated_at: nowIso,
          },
          { onConflict: 'dossier_id' }
        )
        .select('id, dossier_id, operational_notes, updated_by_name, updated_at')
        .single()

      if (error) throw error

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `INTEL_NOTE_UPDATE: ${selectedDossier.topic_title}`,
          status: 'SUCCESS',
        },
      ])

      if (data) {
        const savedNote = data as IntelligenceNoteRecord
        setNotesByDossierId((prev) => ({
          ...prev,
          [savedNote.dossier_id]: savedNote,
        }))
      }
      setIsEditingNote(false)
      setFeedback({
        type: 'ok',
        text: 'Appunti operativi salvati e allineati per il team (Admin & Operatori).',
      })
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore salvataggio appunti operativi.'),
      })
    } finally {
      setSavingNote(false)
    }
  }

  async function invokeAiDossierAnalysis(
    topicTitle: string,
    targetDossierId?: string | null,
    category?: string,
    focusContext?: string
  ) {
    if (!isAdmin) return
    setRunningAi(true)
    setFeedback(null)

    try {
      const { data, error: fnErr } = await supabase.functions.invoke('analyze-intel-dossier', {
        body: {
          topic_title: topicTitle,
          dossier_id: targetDossierId || null,
          category: category || '',
          focus_context: focusContext || '',
        },
      })

      if (fnErr) {
        const detailedMsg = await extractEdgeFunctionError(
          fnErr,
          'Errore invocazione Edge Function analyze-intel-dossier.'
        )
        throw new Error(detailedMsg)
      }

      const responseData = data as {
        dossier?: IntelligenceDossier
        model?: string
        error?: string
      } | null

      if (responseData?.error) throw new Error(responseData.error)
      if (!responseData?.dossier) {
        throw new Error('Risposta vuota ricevuta dal motore AI.')
      }

      const savedDossier = responseData.dossier
      setDossiers((prev) => {
        const exists = prev.some((d) => d.id === savedDossier.id)
        const next = exists
          ? prev.map((d) => (d.id === savedDossier.id ? savedDossier : d))
          : [savedDossier, ...prev]
        return next.sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        )
      })

      setSelectedId(savedDossier.id)
      setIsEditing(false)
      setIsEditingNote(false)
      setShowNewBox(false)
      setNewTopicTitle('')
      setNewTopicFocus('')
      setFeedback({
        type: 'ok',
        text: `Dossier "${savedDossier.topic_title}" aggiornato con AI${
          responseData.model ? ` (${responseData.model})` : ''
        }. Gli appunti operativi esistenti sono stati preservati.`,
      })
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Impossibile generare o aggiornare il dossier tramite AI.'),
      })
    } finally {
      setRunningAi(false)
    }
  }

  async function handleCreateWithAi(e: React.FormEvent) {
    e.preventDefault()
    if (!isAdmin || !newTopicTitle.trim() || runningAi) return
    await invokeAiDossierAnalysis(
      newTopicTitle.trim(),
      null,
      newTopicCategory,
      newTopicFocus.trim()
    )
  }

  async function handleCreateEmptyDossier() {
    if (!isAdmin || !newTopicTitle.trim() || savingEdit) return
    setSavingEdit(true)
    setFeedback(null)

    try {
      const { data, error } = await supabase
        .from('intelligence_dossiers')
        .insert([
          {
            topic_title: newTopicTitle.trim(),
            category: newTopicCategory,
            threat_level: 'MODERATE',
            updated_by_name: operatorLabel,
          },
        ])
        .select()
        .single()

      if (error) throw error

      const created = data as IntelligenceDossier
      setDossiers((prev) => [created, ...prev])
      setSelectedId(created.id)
      setShowNewBox(false)
      setNewTopicTitle('')
      setNewTopicFocus('')
      startEditing(created)
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: getErrorMessage(err, 'Errore creazione dossier manuale.'),
      })
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDeleteDossier(dossier: IntelligenceDossier) {
    if (!isAdmin) return
    if (confirmDeleteId !== dossier.id) {
      setConfirmDeleteId(dossier.id)
      return
    }
    setConfirmDeleteId(null)

    const { error } = await supabase.from('intelligence_dossiers').delete().eq('id', dossier.id)
    if (error) {
      setFeedback({ type: 'err', text: error.message })
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `INTEL_DOSSIER_DELETE: ${dossier.topic_title}`,
        status: 'SUCCESS',
      },
    ])

    const remaining = dossiers.filter((d) => d.id !== dossier.id)
    setDossiers(remaining)
    setNotesByDossierId((prev) => {
      const copy = { ...prev }
      delete copy[dossier.id]
      return copy
    })
    setSelectedId(remaining[0]?.id || null)
    setIsEditing(false)
    setIsEditingNote(false)
    setFeedback({ type: 'ok', text: `Dossier "${dossier.topic_title}" eliminato.` })
  }

  function buildDossierText(d: IntelligenceDossier): string {
    const noteContent = canViewNotes ? notesByDossierId[d.id]?.operational_notes : null
    return [
      `PRAESIDIUM — INTELLIGENCE & CONTROSPIONAGGIO DIFENSIVO — ${d.topic_title.toUpperCase()} ${
        d.topic_code ? `(${d.topic_code})` : ''
      }`,
      `Categoria: ${d.category} | Priorità: ${d.threat_level}`,
      d.ai_updated_at
        ? `Ultima sintesi AI: ${new Date(d.ai_updated_at).toLocaleString('it-IT')}`
        : null,
      '==================================================',
      `1. SINTESI ESECUTIVA:\n${d.executive_summary || 'N/D'}`,
      `\n2. ATTORI & MODALITÀ OPERATIVE (PROFILO DIFENSIVO):\n${d.threat_actors_tactics || 'N/D'}`,
      `\n3. INDICATORI PRECOCI & RED FLAGS:\n${d.red_flags_indicators || 'N/D'}`,
      `\n4. CONTROMISURE OPSEC & MITIGAZIONE:\n${d.opsec_countermeasures || 'N/D'}`,
      `\n5. APPLICAZIONE IN SCORTA, TRASFERTA & EVENTI:\n${d.field_application || 'N/D'}`,
      `\n6. CASI STORICI, PRECEDENTI & LEZIONI APPRESE:\n${d.case_studies_context || 'N/D'}`,
      `\n7. FONTI ISTITUZIONALI & RIFERIMENTI:\n${d.sources_references || 'N/D'}`,
      canViewNotes && noteContent
        ? `\n8. APPUNTI OPERATIVI & ALLINEAMENTO CASI (SOLO TEAM):\n${noteContent}`
        : null,
    ]
      .filter(Boolean)
      .join('\n')
  }

  async function handleCopyDossier(d: IntelligenceDossier) {
    try {
      await navigator.clipboard.writeText(buildDossierText(d))
      setCopiedBanner(true)
      setTimeout(() => setCopiedBanner(false), 2500)
    } catch {
      setFeedback({ type: 'err', text: 'Impossibile copiare negli appunti.' })
    }
  }

  function handlePrintDossier(d: IntelligenceDossier) {
    const printWin = window.open('', '_blank', 'width=900,height=950')
    if (!printWin) {
      setFeedback({ type: 'err', text: 'Abilita i pop-up per esportare il PDF.' })
      return
    }

    const noteContent = canViewNotes ? notesByDossierId[d.id]?.operational_notes : null

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>PRAESIDIUM • Intel Dossier - ${escapeHtml(d.topic_title)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.45; font-size: 13px; }
          .head { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
          .tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.2px; color: #3730a3; }
          h1 { margin: 4px 0 0 0; font-size: 20px; text-transform: uppercase; }
          .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
          .sec { margin-bottom: 14px; page-break-inside: avoid; }
          .sec-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.9px; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px; color: #0f172a; }
          .box { background: #f8fafc; border-left: 3px solid #312e81; padding: 9px 12px; }
          .box-alert { background: #fef2f2; border-left: 3px solid #b91c1c; padding: 9px 12px; }
          .box-note { background: #fffbeb; border-left: 3px solid #b45309; padding: 9px 12px; }
          .footer { margin-top: 24px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 11px; color: #666; }
        </style>
      </head>
      <body>
        <div class="head">
          <div>
            <div class="tag">PRAESIDIUM &bull; PROTECTIVE INTELLIGENCE &amp; OPSEC</div>
            <h1>${escapeHtml(d.topic_title)} ${d.topic_code ? `(${escapeHtml(d.topic_code)})` : ''}</h1>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div class="tag">${escapeHtml(d.category)}</div>
            <div class="tag">PRIORITÀ: ${escapeHtml(d.threat_level)}</div>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title">1. Sintesi Esecutiva &amp; Rilevanza</div>
          <div class="box">${escapeHtml(d.executive_summary)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">2. Attori &amp; Modalità Operative (Profilo Difensivo)</div>
          <div class="box">${escapeHtml(d.threat_actors_tactics)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">3. Indicatori Precoci &amp; Red Flags</div>
          <div class="box-alert">${escapeHtml(d.red_flags_indicators)}</div>
        </div>

        <div class="grid2">
          <div class="sec">
            <div class="sec-title">4. Contromisure OPSEC &amp; Mitigazione</div>
            <div class="box">${escapeHtml(d.opsec_countermeasures)}</div>
          </div>
          <div class="sec">
            <div class="sec-title">5. Applicazione in Scorta, Trasferta &amp; Eventi</div>
            <div class="box">${escapeHtml(d.field_application)}</div>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title">6. Casi Storici, Precedenti &amp; Lezioni Apprese</div>
          <div class="box">${escapeHtml(d.case_studies_context)}</div>
        </div>

        <div class="sec">
          <div class="sec-title">7. Fonti Istituzionali &amp; Riferimenti di Verifica</div>
          <div class="box">${escapeHtml(d.sources_references)}</div>
        </div>

        ${
          canViewNotes && noteContent
            ? `<div class="sec"><div class="sec-title">8. Appunti Operativi &amp; Allineamento Casi (Solo Admin &amp; Operatori)</div><div class="box-note">${escapeHtml(
                noteContent
              )}</div></div>`
            : ''
        }

        <div class="footer">Generato da PRAESIDIUM il ${new Date().toLocaleString('it-IT')}${
      isExecutive ? ' &bull; Versione Direzione' : ' &bull; Versione Operativa Team'
    }</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  function threatBadge(level: ThreatLevel) {
    if (level === 'CRITICAL') return 'bg-red-600 text-white border-red-400'
    if (level === 'HIGH') return 'bg-orange-950/90 text-orange-300 border-orange-600'
    if (level === 'MODERATE') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-300 p-6 font-sans text-sm">
        PRAESIDIUM — Verifica clearance e caricamento Archivio Intelligence...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 p-3.5 sm:p-6 md:p-8 font-sans antialiased">
      <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
        {/* Header Pagina */}
        <div className="bg-neutral-900 border border-neutral-800 border-t-2 border-t-indigo-400 rounded-xl p-4 sm:p-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/praesidium-logo.png"
                alt="PRAESIDIUM"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border border-indigo-400/60 shadow-lg shrink-0"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-xs font-bold uppercase tracking-widest text-indigo-300">
                    PRAESIDIUM
                  </span>
                  <span className="text-neutral-600">&bull;</span>
                  <span className="px-2.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 text-xs font-bold uppercase">
                    Protective Intelligence &amp; OPSEC
                  </span>
                  <span className="text-xs text-neutral-400">
                    {isAdmin
                      ? 'Gestione Completa (Admin)'
                      : isExecutive
                      ? 'Sola Lettura • Direzione'
                      : 'Sola Lettura • Operatore (+ Note Team)'}
                  </span>
                </div>
                <h1 className="text-lg sm:text-2xl font-bold tracking-wide uppercase text-white">
                  Dossier Intelligence, Controspionaggio &amp; Casi
                </h1>
                <p className="text-xs sm:text-sm text-neutral-400 mt-1">
                  Threat awareness difensivo, HUMINT/cyberespionage, indicatori precoci, contromisure OPSEC e riferimenti istituzionali
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNewBox((prev) => !prev)
                    setFeedback(null)
                  }}
                  className="min-h-[40px] bg-indigo-400 hover:bg-indigo-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                >
                  {showNewBox ? 'Chiudi Nuovo Dossier' : '+ Nuovo Dossier'}
                </button>
              )}

              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="min-h-[40px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition font-semibold"
              >
                &larr; Dashboard
              </button>
            </div>
          </div>

          {/* Box Creazione Nuovo Dossier (solo Admin) */}
          {isAdmin && showNewBox && (
            <form
              onSubmit={handleCreateWithAi}
              className="mt-4 pt-4 border-t border-neutral-800 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs uppercase font-semibold text-indigo-300 mb-1.5">
                    Argomento / Titolo Dossier *
                  </label>
                  <input
                    type="text"
                    required
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="Es. Elicitazione in fiera, Spear-phishing esecutivi..."
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1.5">
                    Categoria
                  </label>
                  <select
                    value={newTopicCategory}
                    onChange={(e) => setNewTopicCategory(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1.5">
                    Focus Operativo / Caso (Opzionale)
                  </label>
                  <input
                    type="text"
                    value={newTopicFocus}
                    onChange={(e) => setNewTopicFocus(e.target.value)}
                    placeholder="Es. Trasferta extra-UE, protezione brevetti, hotel"
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-sm text-white focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] uppercase text-neutral-500 font-semibold mr-1">
                    Spunti rapidi:
                  </span>
                  {SUGGESTED_TOPICS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setNewTopicTitle(s)}
                      className="text-[11px] px-2 py-0.5 rounded bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 transition"
                    >
                      {s}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={runningAi || !newTopicTitle.trim()}
                    className="min-h-[40px] bg-sky-400 hover:bg-sky-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-lg transition disabled:opacity-50"
                  >
                    {runningAi ? 'Elaborazione AI...' : 'Crea & Genera con AI'}
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit || !newTopicTitle.trim()}
                    onClick={handleCreateEmptyDossier}
                    className="min-h-[40px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3.5 py-2 rounded-lg transition disabled:opacity-50"
                  >
                    Manuale
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-700 text-emerald-200'
                : 'bg-red-950/60 border-red-700 text-red-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs uppercase underline opacity-80 hover:opacity-100 shrink-0"
            >
              Chiudi
            </button>
          </div>
        )}

        {/* Layout Principale: Archivio Dossier (sinistra) + Scheda Completa (destra) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Colonna Sinistra: Filtri & Elenco */}
          <aside className="lg:col-span-4 bg-neutral-900 border border-neutral-800 rounded-xl p-4 space-y-3.5 shadow-xl">
            <div className="space-y-2.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca argomento, codice, red flag..."
                className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
              />

              <div className="grid grid-cols-1 gap-2">
                <select
                  aria-label="Filtra per categoria"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
                >
                  <option value="TUTTE">Tutte le Categorie</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtra per livello priorità"
                  value={threatFilter}
                  onChange={(e) => setThreatFilter(e.target.value as 'TUTTI' | ThreatLevel)}
                  className="bg-neutral-950 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-200"
                >
                  <option value="TUTTI">Tutte le Priorità</option>
                  <option value="LOW">LOW</option>
                  <option value="MODERATE">MODERATE</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            {loadingList ? (
              <p className="text-xs text-neutral-400 py-4 text-center">Caricamento dossier...</p>
            ) : filteredDossiers.length === 0 ? (
              <div className="text-xs text-neutral-400 py-6 text-center border border-dashed border-neutral-800 rounded-lg p-3">
                {isAdmin ? (
                  <>
                    Nessun dossier trovato. Usa <strong>+ Nuovo Dossier</strong> per crearne uno.
                  </>
                ) : (
                  'Nessun dossier presente per i filtri selezionati.'
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
                {filteredDossiers.map((d) => {
                  const active = d.id === selectedId
                  const hasNote =
                    canViewNotes && Boolean(notesByDossierId[d.id]?.operational_notes?.trim())
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(d.id)
                        setIsEditing(false)
                        setIsEditingNote(false)
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition space-y-1.5 ${
                        active
                          ? 'bg-neutral-800/90 border-indigo-400 shadow-md'
                          : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-sm text-white leading-snug">
                          {d.topic_title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase shrink-0 ${threatBadge(
                            d.threat_level
                          )}`}
                        >
                          {d.threat_level}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-neutral-400">
                        <span className="truncate">{d.category}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {d.topic_code && (
                            <span className="font-mono text-indigo-300 font-semibold">
                              {d.topic_code}
                            </span>
                          )}
                          {hasNote && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-700/70 text-amber-300 text-[9px] font-bold uppercase">
                              Note
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </aside>

          {/* Colonna Destra: Dossier Dettagliato */}
          <main className="lg:col-span-8">
            {!selectedDossier ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-8 text-center text-sm text-neutral-400">
                {isAdmin
                  ? 'Seleziona un dossier a sinistra oppure usa "+ Nuovo Dossier" per generare la prima scheda Intelligence.'
                  : 'Seleziona un dossier dall’archivio a sinistra per consultarlo.'}
              </div>
            ) : (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 sm:p-6 shadow-xl space-y-5">
                {/* Testata Dossier + Barra Azioni */}
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-neutral-800 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl sm:text-2xl font-bold tracking-wide text-white">
                        {selectedDossier.topic_title}
                      </h2>
                      {selectedDossier.topic_code && (
                        <span className="px-2.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 font-mono text-xs font-bold text-indigo-300">
                          {selectedDossier.topic_code}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${threatBadge(
                          selectedDossier.threat_level
                        )}`}
                      >
                        Priorità: {selectedDossier.threat_level}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-md bg-neutral-950 border border-neutral-800 text-indigo-200 font-semibold">
                        {selectedDossier.category}
                      </span>
                      <span className="text-neutral-400">
                        Aggiornato:{' '}
                        {new Date(selectedDossier.updated_at).toLocaleString('it-IT')}
                        {selectedDossier.updated_by_name
                          ? ` (${selectedDossier.updated_by_name})`
                          : ''}
                      </span>
                      {selectedDossier.ai_updated_at && (
                        <span className="text-sky-300">
                          Sintesi AI:{' '}
                          {new Date(selectedDossier.ai_updated_at).toLocaleString('it-IT')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Barra Azioni */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={runningAi}
                          onClick={() =>
                            invokeAiDossierAnalysis(
                              selectedDossier.topic_title,
                              selectedDossier.id,
                              selectedDossier.category
                            )
                          }
                          className="min-h-[38px] bg-sky-400 hover:bg-sky-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-lg transition disabled:opacity-50"
                        >
                          {runningAi ? 'Aggiornamento AI...' : 'Aggiorna con AI'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            isEditing ? setIsEditing(false) : startEditing(selectedDossier)
                          }
                          className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          {isEditing ? 'Annulla Modifica' : 'Modifica'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyDossier(selectedDossier)}
                      className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      {copiedBanner ? 'Copiato' : 'Copia'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePrintDossier(selectedDossier)}
                      className="min-h-[38px] bg-neutral-200 hover:bg-white text-neutral-950 font-bold text-xs uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      PDF
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDossier(selectedDossier)}
                        className={`min-h-[38px] text-xs font-semibold uppercase px-3 py-1.5 rounded-lg border transition ${
                          confirmDeleteId === selectedDossier.id
                            ? 'bg-red-600 text-white border-red-400 animate-pulse'
                            : 'bg-neutral-950 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border-neutral-800'
                        }`}
                      >
                        {confirmDeleteId === selectedDossier.id ? 'Conferma?' : 'Elimina'}
                      </button>
                    )}
                  </div>
                </div>

                {runningAi && (
                  <div className="p-3.5 bg-sky-950/60 border border-sky-700 text-sky-200 text-sm rounded-xl">
                    Analisi Intelligence AI in corso per{' '}
                    <strong>{selectedDossier.topic_title}</strong>: profilazione difensiva, red flags, contromisure OPSEC e riferimenti istituzionali...
                  </div>
                )}

                {/* Modifica Manuale (solo Admin) vs Lettura */}
                {isAdmin && isEditing ? (
                  <form onSubmit={handleSaveManualEdit} className="space-y-4 text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                      <div className="sm:col-span-5">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Titolo Dossier *
                        </label>
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Codice
                        </label>
                        <input
                          type="text"
                          maxLength={12}
                          value={editCode}
                          onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                          placeholder="HUM-01"
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 font-mono text-white uppercase"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Categoria
                        </label>
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          Priorità
                        </label>
                        <select
                          value={editThreat}
                          onChange={(e) => setEditThreat(e.target.value as ThreatLevel)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        >
                          <option value="LOW">LOW</option>
                          <option value="MODERATE">MODERATE</option>
                          <option value="HIGH">HIGH</option>
                          <option value="CRITICAL">CRITICAL</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          1. Sintesi Esecutiva &amp; Rilevanza
                        </label>
                        <textarea
                          rows={3}
                          value={editSummary}
                          onChange={(e) => setEditSummary(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          2. Attori &amp; Modalità Operative (Profilo Difensivo)
                        </label>
                        <textarea
                          rows={4}
                          value={editActors}
                          onChange={(e) => setEditActors(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs uppercase text-red-300 mb-1 font-semibold">
                          3. Indicatori Precoci &amp; Red Flags
                        </label>
                        <textarea
                          rows={4}
                          value={editRedFlags}
                          onChange={(e) => setEditRedFlags(e.target.value)}
                          className="w-full bg-neutral-950 border border-red-800/70 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          4. Contromisure OPSEC &amp; Mitigazione
                        </label>
                        <textarea
                          rows={4}
                          value={editOpsec}
                          onChange={(e) => setEditOpsec(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          5. Applicazione in Scorta, Trasferta &amp; Eventi
                        </label>
                        <textarea
                          rows={4}
                          value={editField}
                          onChange={(e) => setEditField(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          6. Casi Storici, Precedenti &amp; Lezioni Apprese
                        </label>
                        <textarea
                          rows={4}
                          value={editCases}
                          onChange={(e) => setEditCases(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                          7. Fonti Istituzionali &amp; Riferimenti di Verifica
                        </label>
                        <textarea
                          rows={4}
                          value={editSources}
                          onChange={(e) => setEditSources(e.target.value)}
                          className="w-full bg-neutral-950 border border-neutral-700 rounded-lg p-2.5 text-white"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="min-h-[40px] bg-neutral-950 text-neutral-300 border border-neutral-700 text-xs uppercase px-4 py-2 rounded-lg font-semibold"
                      >
                        Annulla
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="min-h-[40px] bg-emerald-400 hover:bg-emerald-300 text-neutral-950 font-bold text-xs uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                      >
                        {savingEdit ? 'Salvataggio...' : 'Salva Modifiche'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4 text-sm">
                    {/* 1. Sintesi Esecutiva */}
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                      <div className="text-xs uppercase font-bold text-indigo-300 mb-1.5">
                        1. Sintesi Esecutiva &amp; Rilevanza
                      </div>
                      <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                        {selectedDossier.executive_summary || 'Non specificato.'}
                      </div>
                    </div>

                    {/* 2. Attori & Modalità Operative */}
                    <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                      <div className="text-xs uppercase font-bold text-sky-400 mb-1.5">
                        2. Attori &amp; Modalità Operative (Profilo Difensivo)
                      </div>
                      <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                        {selectedDossier.threat_actors_tactics || 'Non specificato.'}
                      </div>
                    </div>

                    {/* 3. Indicatori Precoci & Red Flags */}
                    <div className="bg-red-950/20 border border-red-700/70 rounded-xl p-4">
                      <div className="text-xs uppercase font-extrabold text-red-300 mb-1.5">
                        3. Indicatori Precoci &amp; Red Flags
                      </div>
                      <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                        {selectedDossier.red_flags_indicators || 'Non specificato.'}
                      </div>
                    </div>

                    {/* 4 & 5: Contromisure OPSEC & Applicazione Operativa */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-emerald-400 mb-1.5">
                          4. Contromisure OPSEC &amp; Mitigazione
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedDossier.opsec_countermeasures || 'Non specificato.'}
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-amber-400 mb-1.5">
                          5. Applicazione in Scorta, Trasferta &amp; Eventi
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedDossier.field_application || 'Non specificato.'}
                        </div>
                      </div>
                    </div>

                    {/* 6 & 7: Casi Storici & Fonti */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-orange-300 mb-1.5">
                          6. Casi Storici, Precedenti &amp; Lezioni Apprese
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedDossier.case_studies_context || 'Non specificato.'}
                        </div>
                      </div>

                      <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4">
                        <div className="text-xs uppercase font-bold text-sky-300 mb-1.5">
                          7. Fonti Istituzionali &amp; Riferimenti di Verifica
                        </div>
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedDossier.sources_references || 'Non specificato.'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 8. Appunti Operativi & Allineamento Casi — SOLO Admin & Operatori (ESCLUSO Executive anche via DB RLS) */}
                {canViewNotes && (
                  <div className="bg-amber-950/15 border border-amber-700/60 rounded-xl p-4 space-y-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs uppercase font-bold text-amber-300">
                          8. Appunti Operativi &amp; Allineamento Casi
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-700/70 text-[10px] font-bold uppercase text-amber-200">
                          Solo Admin &amp; Operatori
                        </span>
                      </div>

                      {isAdmin && !isEditingNote && (
                        <button
                          type="button"
                          onClick={startEditingNote}
                          className="text-xs uppercase text-amber-300 hover:underline font-semibold"
                        >
                          {selectedNote?.operational_notes ? 'Modifica / Integra Note' : '+ Aggiungi Note'}
                        </button>
                      )}
                    </div>

                    {isAdmin && isEditingNote ? (
                      <form onSubmit={handleSaveOperationalNote} className="space-y-3">
                        <textarea
                          rows={5}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Inserisci direttive di allineamento team, note su casi recenti o procedure interne (invisibile al profilo Executive e preservato negli aggiornamenti AI)..."
                          className="w-full bg-neutral-950 border border-amber-700/70 rounded-lg p-3 text-white focus:border-amber-400 focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingNote(false)}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-neutral-300 text-xs uppercase font-semibold"
                          >
                            Annulla
                          </button>
                          <button
                            type="submit"
                            disabled={savingNote}
                            className="min-h-[36px] px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs uppercase font-bold transition disabled:opacity-50"
                          >
                            {savingNote ? 'Salvataggio...' : 'Salva Appunti'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-neutral-100 whitespace-pre-line leading-relaxed">
                          {selectedNote?.operational_notes ||
                            (isAdmin
                              ? 'Nessun appunto operativo inserito. Clicca "+ Aggiungi Note" per allineare il team operativo su questo dossier.'
                              : 'Nessuna nota operativa attualmente diramata dal Comando su questo dossier.')}
                        </div>
                        {selectedNote?.updated_at && (
                          <div className="text-[11px] text-amber-300/80">
                            Ultimo aggiornamento note:{' '}
                            {new Date(selectedNote.updated_at).toLocaleString('it-IT')}
                            {selectedNote.updated_by_name
                              ? ` (${selectedNote.updated_by_name})`
                              : ''}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
