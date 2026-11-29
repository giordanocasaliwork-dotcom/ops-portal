 'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface SopStep {
  text: string
  done: boolean
}

export interface SopChecklist {
  id: string
  created_at: string
  title: string
  category: string
  steps: SopStep[] | string[] | null
  notes: string | null
}

interface SopChecklistsProps {
  userEmail: string
  isAdmin?: boolean
  onAuditUpdated?: () => void
}

const SOP_CATEGORIES = [
  'Sicurezza & Emergenze',
  'Accoglienza & Sede',
  'Movimentazioni & Scorta',
  'Viaggi & Trasferte',
  'Amministrazione & IT',
] as const

function normalizeSteps(raw: SopChecklist['steps']): SopStep[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      if (typeof item === 'string') {
        return { text: item.trim(), done: false }
      }
      if (item && typeof item === 'object' && 'text' in item) {
        return {
          text: String(item.text || '').trim(),
          done: Boolean(item.done),
        }
      }
      return null
    })
    .filter((s): s is SopStep => Boolean(s && s.text.length > 0))
}

export default function SopChecklists({
  userEmail,
  isAdmin = true,
  onAuditUpdated,
}: SopChecklistsProps) {
  const supabase = useMemo(() => createClient(), [])
  const formRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [sops, setSops] = useState<SopChecklist[]>([])
  const [categoryFilter, setCategoryFilter] = useState<string>('TUTTE')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [sopTitle, setSopTitle] = useState('')
  const [sopCategory, setSopCategory] = useState<string>('Sicurezza & Emergenze')
  const [sopStepsText, setSopStepsText] = useState('')
  const [sopNotes, setSopNotes] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadSops = useCallback(async () => {
    const { data, error: fetchErr } = await supabase
      .from('sop_checklists')
      .select('*')
      .order('created_at', { ascending: false })

    if (fetchErr) {
      setError('Errore caricamento Archivio SOP & Checklist.')
      return
    }
    if (data) {
      setSops(data as SopChecklist[])
    }
  }, [supabase])

  useEffect(() => {
    loadSops()
  }, [loadSops])

  const resetForm = () => {
    setEditingId(null)
    setSopTitle('')
    setSopCategory('Sicurezza & Emergenze')
    setSopStepsText('')
    setSopNotes('')
    setShowForm(false)
  }

  const handleEditClick = (sop: SopChecklist) => {
    setError(null)
    const steps = normalizeSteps(sop.steps)
    setEditingId(sop.id)
    setSopTitle(sop.title)
    setSopCategory(sop.category || 'Sicurezza & Emergenze')
    setSopStepsText(steps.map((s) => s.text).join('\n'))
    setSopNotes(sop.notes || '')
    setShowForm(true)
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveSop = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isAdmin) return
    setLoading(true)
    setError(null)

    try {
      const existingSop = editingId ? sops.find((s) => s.id === editingId) : null
      const existingStepsMap = new Map<string, boolean>()
      if (existingSop) {
        normalizeSteps(existingSop.steps).forEach((s) => {
          existingStepsMap.set(s.text.toLowerCase(), s.done)
        })
      }

      const parsedSteps: SopStep[] = sopStepsText
        .split('\n')
        .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter((line) => line.length > 0)
        .map((text) => ({
          text,
          done: existingStepsMap.get(text.toLowerCase()) ?? false,
        }))

      if (parsedSteps.length === 0) {
        throw new Error('Inserisci almeno un passaggio operativo nella checklist.')
      }

      const payload = {
        title: sopTitle.trim(),
        category: sopCategory,
        steps: parsedSteps,
        notes: sopNotes.trim() || null,
      }

      if (editingId) {
        const { error: updErr } = await supabase
          .from('sop_checklists')
          .update(payload)
          .eq('id', editingId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SOP_UPDATE: ${sopTitle.trim()} (${sopCategory})`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('sop_checklists').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `SOP_ADD: ${sopTitle.trim()} (${sopCategory})`,
            status: 'SUCCESS',
          },
        ])
      }

      resetForm()
      await loadSops()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: any) {
      setError(err.message || 'Errore durante il salvataggio della SOP.')
    } finally {
      setLoading(false)
    }
  }

  const handleToggleStep = async (sop: SopChecklist, stepIndex: number) => {
    const currentSteps = normalizeSteps(sop.steps)
    const updatedSteps = currentSteps.map((step, idx) =>
      idx === stepIndex ? { ...step, done: !step.done } : step
    )

    setSops((prev) =>
      prev.map((item) => (item.id === sop.id ? { ...item, steps: updatedSteps } : item))
    )

    const { error: updErr } = await supabase
      .from('sop_checklists')
      .update({ steps: updatedSteps })
      .eq('id', sop.id)

    if (updErr) {
      setError('Impossibile aggiornare la spunta sulla checklist.')
      await loadSops()
    }
  }

  const handleResetSteps = async (sop: SopChecklist) => {
    const currentSteps = normalizeSteps(sop.steps)
    const resetSteps = currentSteps.map((step) => ({ ...step, done: false }))

    setSops((prev) =>
      prev.map((item) => (item.id === sop.id ? { ...item, steps: resetSteps } : item))
    )

    const { error: updErr } = await supabase
      .from('sop_checklists')
      .update({ steps: resetSteps })
      .eq('id', sop.id)

    if (updErr) {
      setError('Impossibile azzerare le spunte.')
      await loadSops()
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `SOP_RESET_CHECKLIST: ${sop.title}`,
        status: 'SUCCESS',
      },
    ])
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleDeleteSop = async (sop: SopChecklist) => {
    if (!isAdmin) return
    const { error: delErr } = await supabase
      .from('sop_checklists')
      .delete()
      .eq('id', sop.id)

    if (delErr) {
      setError('Errore eliminazione procedura SOP.')
      return
    }

    if (editingId === sop.id) resetForm()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `SOP_DELETE: ${sop.title}`,
        status: 'SUCCESS',
      },
    ])

    await loadSops()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleCopySop = async (sop: SopChecklist) => {
    const steps = normalizeSteps(sop.steps)
    const lines = [
      `SOP OPERATIVA - ${sop.title.toUpperCase()}`,
      `Area: ${sop.category}`,
      sop.notes ? `Tempistiche / Note: ${sop.notes}` : null,
      '',
      ...steps.map((s, idx) => `${idx + 1}. [${s.done ? 'X' : ' '}] ${s.text}`),
    ].filter((l) => l !== null)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedId(sop.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      setError('Impossibile copiare la checklist negli appunti.')
    }
  }

  const handlePrintSop = (sop: SopChecklist) => {
    const printWin = window.open('', '_blank', 'width=850,height=950')
    if (!printWin) {
      setError('Abilita i pop-up del browser per generare il PDF/stampa.')
      return
    }

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    const steps = normalizeSteps(sop.steps)
    const rowsHtml = steps
      .map(
        (s, idx) => `
        <tr>
          <td style="width:36px; text-align:center; font-weight:700;">${idx + 1}</td>
          <td style="width:44px; text-align:center; font-size:16px;">${s.done ? '&#9745;' : '&#9744;'}</td>
          <td>${escapeHtml(s.text)}</td>
        </tr>`
      )
      .join('')

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>SOP - ${escapeHtml(sop.title)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.5; font-size: 13px; }
          .header { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 20px; }
          .tag { font-size: 11px; font-weight: 700; letter-spacing: 1.3px; text-transform: uppercase; color: #444; }
          h1 { font-size: 20px; margin: 4px 0 0 0; }
          .meta { background: #f6f6f6; border: 1px solid #d4d4d8; padding: 12px 14px; border-radius: 6px; margin-bottom: 20px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 9px 10px; text-align: left; }
          th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
          .footer { margin-top: 32px; font-size: 11px; color: #666; border-top: 1px solid #ddd; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="tag">STANDARD OPERATING PROCEDURE • ${escapeHtml(sop.category)}</div>
          <h1>${escapeHtml(sop.title)}</h1>
        </div>
        ${sop.notes ? `<div class="meta"><strong>Note / Tempistiche Standard:</strong> ${escapeHtml(sop.notes)}</div>` : ''}
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Check</th>
              <th>Attività / Verifica Operativa</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="footer">Documento generato da Ops Portal il ${new Date().toLocaleString('it-IT')} &mdash; Firma Operatore: ________________________</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  const filteredSops = sops.filter((s) => {
    if (categoryFilter !== 'TUTTE' && s.category !== categoryFilter) return false
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    const stepsText = normalizeSteps(s.steps)
      .map((st) => st.text)
      .join(' ')
    const hay = `${s.title} ${s.category} ${s.notes || ''} ${stepsText}`.toLowerCase()
    return hay.includes(q)
  })

  const categoryBadge = (cat: string) => {
    if (cat === 'Sicurezza & Emergenze') {
      return 'bg-red-950/80 text-red-300 border-red-700'
    }
    if (cat === 'Accoglienza & Sede') {
      return 'bg-amber-950/80 text-amber-300 border-amber-700'
    }
    if (cat === 'Movimentazioni & Scorta') {
      return 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
    }
    if (cat === 'Viaggi & Trasferte') {
      return 'bg-sky-950/80 text-sky-300 border-sky-700'
    }
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  return (
    <div
      className={
        'bg-neutral-900 border border-neutral-800 border-t-2 border-t-teal-500 rounded-xl p-4 sm:p-6 shadow-xl ' +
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
            <span className="px-2.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/40 text-xs font-bold uppercase">
              Protocolli
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              Archivio SOP &amp; Checklist Operative ({sops.length})
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Procedure standardizzate per sopralluoghi sedi, residenze, dotazioni emergenza e accoglienza VIP
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && isAdmin && (
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm()
                } else {
                  setEditingId(null)
                  setShowForm(true)
                }
              }}
              className="min-h-[38px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
            >
              {showForm ? 'Chiudi Modulo' : '+ Nuova SOP'}
            </button>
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

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca SOP, sede, dotazione..."
                className="bg-neutral-950 border border-neutral-700 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-64 focus:outline-none focus:border-teal-400"
              />

              <button
                type="button"
                onClick={() => setCategoryFilter('TUTTE')}
                className={
                  'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                  (categoryFilter === 'TUTTE'
                    ? 'bg-neutral-100 text-neutral-950 border-neutral-100 font-bold'
                    : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                }
              >
                Tutte ({sops.length})
              </button>

              {SOP_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={
                    'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                    (categoryFilter === cat
                      ? 'bg-teal-400 text-neutral-950 border-teal-400 font-bold'
                      : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-neutral-600')
                  }
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {isAdmin && showForm && (
            <form
              ref={formRef}
              onSubmit={handleSaveSop}
              className="p-4 sm:p-5 bg-neutral-950 border border-teal-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-teal-400 font-bold">
                  {editingId
                    ? 'Modifica Procedura SOP & Checklist'
                    : 'Nuova Procedura SOP & Checklist Operativa'}
                </div>
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                >
                  Chiudi Modulo
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Titolo Procedura *
                  </label>
                  <input
                    type="text"
                    required
                    value={sopTitle}
                    onChange={(e) => setSopTitle(e.target.value)}
                    placeholder="Es. Site Survey & Dotazioni — Seven Holding S.p.A."
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Area Operativa *
                  </label>
                  <select
                    value={sopCategory}
                    onChange={(e) => setSopCategory(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {SOP_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                  Passaggi della Checklist (una voce per riga) *
                </label>
                <textarea
                  rows={6}
                  required
                  value={sopStepsText}
                  onChange={(e) => setSopStepsText(e.target.value)}
                  placeholder="Incolla i passaggi operativi: ogni riga diventa automaticamente una voce spuntabile"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                  Note o Tempistiche Standard
                </label>
                <input
                  type="text"
                  value={sopNotes}
                  onChange={(e) => setSopNotes(e.target.value)}
                  placeholder="Es. Verifica periodica mensile / Da attivare 30 minuti prima dell'evento"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                />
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
                  disabled={loading}
                  className="min-h-[40px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {loading
                    ? 'Salvataggio...'
                    : editingId
                    ? 'Aggiorna SOP'
                    : 'Salva SOP'}
                </button>
              </div>
            </form>
          )}

          {filteredSops.length > 0 ? (
            <div className="space-y-3.5 text-sm">
              {filteredSops.map((sop) => {
                const steps = normalizeSteps(sop.steps)
                const completedCount = steps.filter((st) => st.done).length
                const totalCount = steps.length
                const progressPct =
                  totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
                const isExpanded = expandedId === sop.id

                return (
                  <div
                    key={sop.id}
                    className="bg-neutral-950 border border-neutral-800 border-l-4 border-l-teal-500 rounded-xl p-4 sm:p-5 space-y-3.5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${categoryBadge(
                              sop.category
                            )}`}
                          >
                            {sop.category}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 font-mono text-xs text-teal-300 font-semibold">
                            {completedCount}/{totalCount} verificati ({progressPct}%)
                          </span>
                        </div>

                        <div className="text-base sm:text-lg font-bold text-white">
                          {sop.title}
                        </div>

                        {sop.notes && (
                          <div className="text-neutral-300 italic text-xs sm:text-sm">
                            {sop.notes}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : sop.id)}
                          className={
                            'min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs uppercase tracking-wider font-bold border transition ' +
                            (isExpanded
                              ? 'bg-teal-400 text-neutral-950 border-teal-400'
                              : 'bg-neutral-900 hover:bg-neutral-800 text-teal-300 border-teal-700/80')
                          }
                        >
                          {isExpanded ? 'Chiudi Checklist' : 'Apri Checklist'}
                        </button>

                        {completedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleResetSteps(sop)}
                            className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-amber-300 border border-amber-700/70 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                          >
                            Reset Spunte
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopySop(sop)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          {copiedId === sop.id ? 'Copiata' : 'Copia'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePrintSop(sop)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          PDF
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleEditClick(sop)}
                              className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                            >
                              Modifica
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteSop(sop)}
                              className="min-h-[38px] bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-800 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                            >
                              Elimina
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-400 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>

                    {isExpanded && (
                      <div className="border-t border-neutral-800 pt-3.5 space-y-2">
                        {steps.map((step, idx) => (
                          <label
                            key={idx}
                            className={
                              'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition select-none ' +
                              (step.done
                                ? 'bg-teal-950/25 border-teal-800/70 text-neutral-400 line-through'
                                : 'bg-neutral-900 border-neutral-800 hover:border-neutral-700 text-neutral-100')
                            }
                          >
                            <input
                              type="checkbox"
                              checked={step.done}
                              onChange={() => handleToggleStep(sop, idx)}
                              className="mt-0.5 accent-teal-400 w-4 h-4 shrink-0"
                            />
                            <span className="text-sm leading-relaxed">
                              <strong className="font-mono text-xs text-teal-400 mr-2">
                                {String(idx + 1).padStart(2, '0')}.
                              </strong>
                              {step.text}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-neutral-800 rounded-xl">
              Nessuna procedura SOP trovata per il filtro selezionato.
            </div>
          )}
        </>
      )}
    </div>
  )
}
