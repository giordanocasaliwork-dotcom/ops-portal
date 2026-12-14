 'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ExerciseItem {
  block: 'WARMUP' | 'FORZA_POTENZA' | 'CONDITIONING' | 'CORE_PREHAB'
  name: string
  sets_reps: string
  rest: string
  rpe: string
  notes: string
  done: boolean
}

export interface TrainingDay {
  day_number: number
  day_title: string
  focus: string
  estimated_minutes: number
  readiness_note: string
  exercises: ExerciseItem[]
}

export interface TrainingPlanPayload {
  plan_title: string
  coach_overview: string
  autoregulation_rule: string
  days: TrainingDay[]
}

interface StoredTrainingRecord {
  id: string
  user_id: string
  title: string
  goal: string
  experience_level: string
  days_per_week: number
  session_minutes: number
  equipment: string
  recovery_status: string
  limitations: string | null
  plan_data: TrainingPlanPayload
  updated_at: string
}

interface OperatorTrainingPanelProps {
  userId: string
  userEmail: string
}

const GOALS = [
  'Ibrido Tattico (Forza + Fiato)',
  'Forza Operativa & Load Carriage',
  'Resistenza & Capacità Aerobica',
  'Ricondizionamento & Prevenzione Infortuni',
  'Mantenimento in Trasferta / Turni Intensi',
] as const

const EXPERIENCE_LEVELS = ['Base', 'Intermedio', 'Avanzato'] as const

const EQUIPMENT_PRESETS = [
  'Home Gym Tattica (Kettlebell, Manubri, Clava/Mace, Bande)',
  'Palestra Completa (Bilancieri, Manubri, Cavi, Cardio)',
  'Minimal / Camera d’Hotel (Corpo libero + Banda elastica)',
  'Outdoor / Campo (Corpo libero, Corsa, Sbarra/Parallele)',
] as const

const RECOVERY_STATES = [
  'Ottimale (Recupero regolare)',
  'Carico Lavorativo Medio (Volume bilanciato)',
  'Sonno Ridotto / Alta Fatica (Protocollo Auto-Scarico)',
] as const

async function extractEdgeFunctionError(fnError: unknown, fallback: string): Promise<string> {
  if (typeof fnError === 'object' && fnError !== null && 'context' in fnError) {
    const ctx = (fnError as { context?: unknown }).context
    if (ctx instanceof Response) {
      try {
        const cloned = ctx.clone()
        const jsonBody = await cloned.json()
        if (jsonBody && typeof jsonBody.error === 'string' && jsonBody.error.trim()) {
          return `${jsonBody.error} (HTTP ${ctx.status})`
        }
      } catch {
        try {
          const textBody = await ctx.text()
          if (textBody.trim()) {
            return `${textBody.slice(0, 180)} (HTTP ${ctx.status})`
          }
        } catch {
          // ignora
        }
      }
      return `Errore server Edge Function (HTTP ${ctx.status})`
    }
  }
  if (fnError instanceof Error && fnError.message) {
    return fnError.message
  }
  return fallback
}

export default function OperatorTrainingPanel({
  userId,
  userEmail,
}: OperatorTrainingPanelProps) {
  const supabase = useMemo(() => createClient(), [])

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [storedPlan, setStoredPlan] = useState<StoredTrainingRecord | null>(null)
  const [selectedDayIdx, setSelectedDayIdx] = useState(0)
  const [showBuilder, setShowBuilder] = useState(false)

  const [goal, setGoal] = useState<string>(GOALS[0])
  const [experienceLevel, setExperienceLevel] = useState<string>('Avanzato')
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4)
  const [sessionMinutes, setSessionMinutes] = useState<number>(40)
  const [equipment, setEquipment] = useState<string>(EQUIPMENT_PRESETS[0])
  const [recoveryStatus, setRecoveryStatus] = useState<string>(RECOVERY_STATES[0])
  const [limitations, setLimitations] = useState<string>('')

  const [showQuickAdapt, setShowQuickAdapt] = useState(false)
  const [adaptReason, setAdaptReason] = useState('Sonno ridotto / Fatica operativa — Riduci carico')
  const [adaptMinutes, setAdaptMinutes] = useState<number>(25)
  const [adaptEquipment, setAdaptEquipment] = useState<string>(EQUIPMENT_PRESETS[0])

  const [loadingPlan, setLoadingPlan] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [adaptingDay, setAdaptingDay] = useState(false)
  const [copiedDay, setCopiedDay] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadPersonalPlan = useCallback(async () => {
    setLoadingPlan(true)
    const { data, error: fetchErr } = await supabase
      .from('operator_training_plans')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    if (fetchErr) {
      setError('Impossibile caricare la scheda personale.')
      setLoadingPlan(false)
      return
    }

    if (data) {
      const rec = data as StoredTrainingRecord
      setStoredPlan(rec)
      setGoal(rec.goal)
      setExperienceLevel(rec.experience_level)
      setDaysPerWeek(rec.days_per_week)
      setSessionMinutes(rec.session_minutes)
      setEquipment(rec.equipment)
      setAdaptEquipment(rec.equipment)
      setRecoveryStatus(rec.recovery_status)
      setLimitations(rec.limitations || '')
      setShowBuilder(false)
    } else {
      setStoredPlan(null)
      setShowBuilder(true)
    }
    setLoadingPlan(false)
  }, [supabase, userId])

  useEffect(() => {
    loadPersonalPlan()
  }, [loadPersonalPlan])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const handleGenerateFullPlan = async (e: React.FormEvent) => {
    e.preventDefault()
    setGenerating(true)
    setError(null)
    setNotice(null)

    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'generate-training-plan',
        {
          body: {
            mode: 'full_plan',
            goal,
            experience_level: experienceLevel,
            days_per_week: daysPerWeek,
            session_minutes: sessionMinutes,
            equipment,
            recovery_status: recoveryStatus,
            limitations: limitations.trim() || 'Nessuna',
          },
        }
      )

      if (fnError) {
        const detailedMsg = await extractEdgeFunctionError(
          fnError,
          'Errore invocazione motore AI preparazione.'
        )
        throw new Error(detailedMsg)
      }
      if (fnData?.error) {
        throw new Error(String(fnData.error))
      }
      if (!fnData?.plan) {
        throw new Error('Risposta scheda AI non valida.')
      }

      const generatedPlan = fnData.plan as TrainingPlanPayload

      const { data: savedRow, error: saveErr } = await supabase
        .from('operator_training_plans')
        .upsert(
          {
            user_id: userId,
            title: generatedPlan.plan_title,
            goal,
            experience_level: experienceLevel,
            days_per_week: daysPerWeek,
            session_minutes: sessionMinutes,
            equipment,
            recovery_status: recoveryStatus,
            limitations: limitations.trim() || null,
            plan_data: generatedPlan,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        )
        .select('*')
        .single()

      if (saveErr) throw saveErr

      setStoredPlan(savedRow as StoredTrainingRecord)
      setSelectedDayIdx(0)
      setShowBuilder(false)
      setShowQuickAdapt(false)
      setNotice('Nuova scheda personale generata e salvata in area riservata.')
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Errore durante la generazione della scheda.'
      )
    } finally {
      setGenerating(false)
    }
  }

  const handleAdaptCurrentDay = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!storedPlan) return
    const currentDays = storedPlan.plan_data?.days || []
    const targetDay = currentDays[selectedDayIdx]
    if (!targetDay) return

    setAdaptingDay(true)
    setError(null)
    setNotice(null)

    try {
      const { data: fnData, error: fnError } = await supabase.functions.invoke(
        'generate-training-plan',
        {
          body: {
            mode: 'adapt_day',
            current_day: targetDay,
            adaptation_reason: adaptReason,
            target_minutes: adaptMinutes,
            equipment: adaptEquipment,
            limitations: limitations.trim() || 'Nessuna',
          },
        }
      )

      if (fnError) {
        const detailedMsg = await extractEdgeFunctionError(
          fnError,
          'Errore adattamento seduta odierna.'
        )
        throw new Error(detailedMsg)
      }
      if (fnData?.error) {
        throw new Error(String(fnData.error))
      }
      if (!fnData?.adapted_day) {
        throw new Error('Seduta adattata non valida.')
      }

      const updatedDays = currentDays.map((d, idx) =>
        idx === selectedDayIdx ? (fnData.adapted_day as TrainingDay) : d
      )
      const updatedPlanData: TrainingPlanPayload = {
        ...storedPlan.plan_data,
        days: updatedDays,
      }

      const { error: updErr } = await supabase
        .from('operator_training_plans')
        .update({
          plan_data: updatedPlanData,
          updated_at: new Date().toISOString(),
        })
        .eq('id', storedPlan.id)
        .eq('user_id', userId)

      if (updErr) throw updErr

      setStoredPlan({
        ...storedPlan,
        plan_data: updatedPlanData,
        updated_at: new Date().toISOString(),
      })
      setShowQuickAdapt(false)
      setNotice(`Seduta Giorno ${targetDay.day_number} rimodulata per le condizioni odierne.`)
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Impossibile rimodulare la seduta odierna.'
      )
    } finally {
      setAdaptingDay(false)
    }
  }

  const handleToggleExercise = async (exerciseIdx: number) => {
    if (!storedPlan) return
    const currentDays = storedPlan.plan_data?.days || []
    const targetDay = currentDays[selectedDayIdx]
    if (!targetDay) return

    const updatedExercises = targetDay.exercises.map((ex, idx) =>
      idx === exerciseIdx ? { ...ex, done: !ex.done } : ex
    )
    const updatedDays = currentDays.map((d, idx) =>
      idx === selectedDayIdx ? { ...d, exercises: updatedExercises } : d
    )
    const updatedPlanData: TrainingPlanPayload = {
      ...storedPlan.plan_data,
      days: updatedDays,
    }

    setStoredPlan({ ...storedPlan, plan_data: updatedPlanData })

    const { error: updErr } = await supabase
      .from('operator_training_plans')
      .update({
        plan_data: updatedPlanData,
        updated_at: new Date().toISOString(),
      })
      .eq('id', storedPlan.id)
      .eq('user_id', userId)

    if (updErr) {
      setError('Errore salvataggio spunta esercizio.')
      await loadPersonalPlan()
    }
  }

  const handleResetDayChecks = async () => {
    if (!storedPlan) return
    const currentDays = storedPlan.plan_data?.days || []
    const targetDay = currentDays[selectedDayIdx]
    if (!targetDay) return

    const resetExercises = targetDay.exercises.map((ex) => ({ ...ex, done: false }))
    const updatedDays = currentDays.map((d, idx) =>
      idx === selectedDayIdx ? { ...d, exercises: resetExercises } : d
    )
    const updatedPlanData: TrainingPlanPayload = {
      ...storedPlan.plan_data,
      days: updatedDays,
    }

    setStoredPlan({ ...storedPlan, plan_data: updatedPlanData })

    await supabase
      .from('operator_training_plans')
      .update({
        plan_data: updatedPlanData,
        updated_at: new Date().toISOString(),
      })
      .eq('id', storedPlan.id)
      .eq('user_id', userId)
  }

  const handleCopyDay = async (day: TrainingDay) => {
    const lines = [
      `PRAESIDIUM • PRONTEZZA FISICA OPERATORE`,
      `${day.day_title.toUpperCase()} (${day.estimated_minutes} min)`,
      `Focus: ${day.focus}`,
      day.readiness_note ? `Nota: ${day.readiness_note}` : null,
      '',
      ...day.exercises.map(
        (ex, idx) =>
          `${idx + 1}. [${ex.done ? 'X' : ' '}] [${ex.block}] ${ex.name} — ${ex.sets_reps} | Rec: ${ex.rest} (${ex.rpe})${ex.notes ? ` • ${ex.notes}` : ''}`
      ),
    ].filter((l) => l !== null)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedDay(true)
      setTimeout(() => setCopiedDay(false), 2000)
    } catch {
      setError('Impossibile copiare la seduta negli appunti.')
    }
  }

  const handlePrintDay = (day: TrainingDay) => {
    const printWin = window.open('', '_blank', 'width=850,height=950')
    if (!printWin) {
      setError('Abilita i pop-up del browser per esportare il PDF.')
      return
    }

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>')

    const rowsHtml = day.exercises
      .map(
        (ex, idx) => `
        <tr>
          <td style="text-align:center; font-weight:700;">${idx + 1}</td>
          <td style="font-size:11px; font-weight:700;">${escapeHtml(ex.block)}</td>
          <td><strong>${escapeHtml(ex.name)}</strong>${
          ex.notes ? `<br/><span style="color:#444; font-size:11px;">${escapeHtml(ex.notes)}</span>` : ''
        }</td>
          <td style="font-family:monospace;">${escapeHtml(ex.sets_reps)}</td>
          <td style="font-family:monospace;">${escapeHtml(ex.rest)}</td>
          <td style="font-family:monospace;">${escapeHtml(ex.rpe)}</td>
        </tr>`
      )
      .join('')

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="it">
      <head>
        <meta charset="utf-8" />
        <title>PRAESIDIUM - ${escapeHtml(day.day_title)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; padding: 36px; line-height: 1.45; font-size: 13px; }
          .header { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 18px; }
          .tag { font-size: 11px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; color: #0f766e; }
          h1 { font-size: 20px; margin: 4px 0 0 0; }
          .meta { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; margin-bottom: 18px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
          th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
          .footer { margin-top: 28px; font-size: 11px; color: #666; border-top: 1px solid #ddd; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="tag">PRAESIDIUM • SCHEDA RISERVATA OPERATORE (${escapeHtml(userEmail)})</div>
          <h1>${escapeHtml(day.day_title)} (${day.estimated_minutes} min)</h1>
        </div>
        <div class="meta">
          <strong>Focus:</strong> ${escapeHtml(day.focus)}<br/>
          ${day.readiness_note ? `<strong>Indicazione Operativa:</strong> ${escapeHtml(day.readiness_note)}` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Blocco</th>
              <th>Esercizio &amp; Note</th>
              <th>Serie / Rip</th>
              <th>Rec</th>
              <th>Carico</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="footer">Documento personale generato da PRAESIDIUM il ${new Date().toLocaleString('it-IT')} &mdash; Uso esclusivo dell'operatore.</div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `)
    printWin.document.close()
  }

  const blockBadge = (block: ExerciseItem['block']) => {
    if (block === 'WARMUP') return 'bg-sky-950/80 text-sky-300 border-sky-700'
    if (block === 'FORZA_POTENZA') return 'bg-teal-950/90 text-teal-300 border-teal-600'
    if (block === 'CONDITIONING') return 'bg-amber-950/80 text-amber-300 border-amber-600'
    return 'bg-purple-950/80 text-purple-300 border-purple-700'
  }

  const days = storedPlan?.plan_data?.days || []
  const activeDay = days[selectedDayIdx] || days[0] || null
  const completedToday = activeDay ? activeDay.exercises.filter((e) => e.done).length : 0
  const totalToday = activeDay ? activeDay.exercises.length : 0

  return (
    <div
      className={
        'bg-teal-950/20 border border-teal-800/70 border-t-2 border-t-teal-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-teal-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="px-3 py-1 rounded-md bg-teal-500/20 text-teal-300 border border-teal-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              PRONTEZZA FISICA &amp; CONDITIONING AI
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen((prev) => !prev)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-teal-800/70 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
            <span className="px-2.5 py-0.5 rounded-md border border-teal-700/80 bg-teal-950/70 text-teal-300 text-xs uppercase font-bold">
              Privato • Solo il Tuo Account
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1.5">
            {storedPlan
              ? `Protocollo attivo: ${storedPlan.title} (${storedPlan.days_per_week} gg/sett • ~${storedPlan.session_minutes} min)`
              : 'Programma individuale adattivo su turni, recupero e dotazione • Visibile esclusivamente al tuo profilo'}
          </p>
        </div>

        {isPanelOpen && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowQuickAdapt(false)
                setShowBuilder((prev) => !prev)
              }}
              className="min-h-[38px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showBuilder
                ? 'Chiudi Configuratore'
                : storedPlan
                ? 'Rigenera / Personalizza Scheda'
                : '+ Crea la Tua Scheda'}
            </button>
          </div>
        )}
      </div>

      {isPanelOpen && (
        <>
          {error && (
            <div className="p-3.5 bg-red-950/50 border border-red-800 text-red-200 text-sm rounded-lg">
              {error}
            </div>
          )}

          {notice && (
            <div className="p-3.5 bg-emerald-950/60 border border-emerald-700 text-emerald-200 text-sm rounded-lg">
              {notice}
            </div>
          )}

          {showBuilder && (
            <form
              onSubmit={handleGenerateFullPlan}
              className="p-4 sm:p-5 bg-neutral-950 border border-teal-600/60 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                <div>
                  <div className="text-sm uppercase tracking-wider text-teal-300 font-bold">
                    Configuratore Protocollo Fisico Personale (AI)
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    I parametri e la scheda generata sono cifrati e accessibili esclusivamente dal tuo login ({userEmail}).
                  </p>
                </div>
                {storedPlan && (
                  <button
                    type="button"
                    onClick={() => setShowBuilder(false)}
                    className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                  >
                    Annulla
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Obiettivo Operativo *
                  </label>
                  <select
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Livello Esperienza *
                  </label>
                  <select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {EXPERIENCE_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Sedute / Sett *
                    </label>
                    <select
                      value={daysPerWeek}
                      onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                    >
                      {[2, 3, 4, 5].map((d) => (
                        <option key={d} value={d}>
                          {d} giorni
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                      Durata *
                    </label>
                    <select
                      value={sessionMinutes}
                      onChange={(e) => setSessionMinutes(Number(e.target.value))}
                      className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                    >
                      {[30, 40, 45, 60].map((m) => (
                        <option key={m} value={m}>
                          {m} min
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Attrezzatura / Contesto Disponibile *
                  </label>
                  <select
                    value={equipment}
                    onChange={(e) => setEquipment(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {EQUIPMENT_PRESETS.map((eq) => (
                      <option key={eq} value={eq}>
                        {eq}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Stato Recupero &amp; Turni *
                  </label>
                  <select
                    value={recoveryStatus}
                    onChange={(e) => setRecoveryStatus(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    {RECOVERY_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Limitazioni Articolari / Aree da Proteggere (Opzionale e Privato)
                  </label>
                  <input
                    type="text"
                    value={limitations}
                    onChange={(e) => setLimitations(e.target.value)}
                    placeholder="Es. Evitare sovraccarico lombare / Proteggere cuffia rotatori destra / Nessuna"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={generating}
                  className="min-h-[42px] bg-teal-400 hover:bg-teal-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {generating
                    ? 'Elaborazione Protocollo AI...'
                    : 'Genera la Mia Scheda Personale'}
                </button>
              </div>
            </form>
          )}

          {!loadingPlan && storedPlan && activeDay && (
            <div className="space-y-4">
              <div className="bg-neutral-950 border border-teal-900/50 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base sm:text-lg font-bold text-white">
                    {storedPlan.plan_data.plan_title}
                  </div>
                  <span className="text-xs font-mono text-teal-300">
                    Aggiornata: {new Date(storedPlan.updated_at).toLocaleDateString('it-IT')}
                  </span>
                </div>
                {storedPlan.plan_data.coach_overview && (
                  <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                    {storedPlan.plan_data.coach_overview}
                  </p>
                )}
                {storedPlan.plan_data.autoregulation_rule && (
                  <div className="p-2.5 rounded-lg bg-teal-950/40 border border-teal-800/60 text-xs text-teal-200">
                    <strong>Regola Turni / Recupero:</strong>{' '}
                    {storedPlan.plan_data.autoregulation_rule}
                  </div>
                )}
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {days.map((d, idx) => {
                    const doneCount = d.exercises.filter((e) => e.done).length
                    const isComplete = d.exercises.length > 0 && doneCount === d.exercises.length
                    return (
                      <button
                        key={d.day_number}
                        type="button"
                        onClick={() => {
                          setSelectedDayIdx(idx)
                          setShowQuickAdapt(false)
                        }}
                        className={
                          'min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs uppercase font-bold border transition ' +
                          (selectedDayIdx === idx
                            ? 'bg-teal-400 text-neutral-950 border-teal-300'
                            : isComplete
                            ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700'
                            : 'bg-neutral-950 text-neutral-300 border-teal-900/60 hover:border-teal-500')
                        }
                      >
                        Giorno {d.day_number} ({doneCount}/{d.exercises.length})
                      </button>
                    )
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAdaptMinutes(Math.min(activeDay.estimated_minutes, 30))
                      setShowQuickAdapt((prev) => !prev)
                    }}
                    className={
                      'min-h-[38px] px-3 py-1.5 rounded-lg text-xs uppercase font-bold border transition ' +
                      (showQuickAdapt
                        ? 'bg-amber-400 text-neutral-950 border-amber-300'
                        : 'bg-neutral-950 hover:bg-neutral-800 text-amber-300 border-amber-700/80')
                    }
                  >
                    Adatta Seduta di Oggi (AI)
                  </button>

                  {completedToday > 0 && (
                    <button
                      type="button"
                      onClick={handleResetDayChecks}
                      className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                    >
                      Reset Spunte
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleCopyDay(activeDay)}
                    className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                  >
                    {copiedDay ? 'Copiata' : 'Copia'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrintDay(activeDay)}
                    className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                  >
                    PDF
                  </button>
                </div>
              </div>

              {showQuickAdapt && (
                <form
                  onSubmit={handleAdaptCurrentDay}
                  className="p-4 bg-neutral-950 border border-amber-600/70 rounded-xl space-y-3 text-xs sm:text-sm"
                >
                  <div className="font-bold uppercase text-amber-300">
                    Rimodula solo Giorno {activeDay.day_number} in base alle condizioni di oggi
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                        Condizione / Esigenza Odierna
                      </label>
                      <select
                        value={adaptReason}
                        onChange={(e) => setAdaptReason(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-white"
                      >
                        <option value="Sonno ridotto / Fatica operativa — Riduci carico">
                          Sonno ridotto / Fatica — Riduci carico
                        </option>
                        <option value="Poco tempo a disposizione — Seduta compatta">
                          Poco tempo — Seduta compatta
                        </option>
                        <option value="Servizio impegnativo nelle prossime 24h — Solo mobilità e attivazione">
                          Servizio pesante domani — Scarico / Mobilità
                        </option>
                        <option value="Trasferta / Camera d'hotel senza attrezzi">
                          Trasferta / Solo corpo libero
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                        Tempo Disponibile Oggi
                      </label>
                      <select
                        value={adaptMinutes}
                        onChange={(e) => setAdaptMinutes(Number(e.target.value))}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-white"
                      >
                        {[15, 20, 25, 30, 45].map((m) => (
                          <option key={m} value={m}>
                            {m} minuti
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1 font-semibold">
                        Attrezzatura Oggi
                      </label>
                      <select
                        value={adaptEquipment}
                        onChange={(e) => setAdaptEquipment(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2 text-white"
                      >
                        {EQUIPMENT_PRESETS.map((eq) => (
                          <option key={eq} value={eq}>
                            {eq}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowQuickAdapt(false)}
                      className="px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-700 text-neutral-300 text-xs uppercase font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={adaptingDay}
                      className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-neutral-950 text-xs uppercase font-bold transition disabled:opacity-50"
                    >
                      {adaptingDay ? 'Adattamento AI...' : 'Applica Adattamento Oggi'}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-neutral-950 border border-teal-900/50 border-l-4 border-l-teal-400 rounded-xl p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800 pb-3">
                  <div>
                    <div className="text-base sm:text-lg font-bold text-white">
                      {activeDay.day_title}
                    </div>
                    <div className="text-xs text-teal-300 font-semibold mt-0.5">
                      Focus: {activeDay.focus} • Durata stimata: ~{activeDay.estimated_minutes} min
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-neutral-900 border border-neutral-700 font-mono text-xs text-teal-300 font-bold">
                    {completedToday}/{totalToday} completati
                  </span>
                </div>

                {activeDay.readiness_note && (
                  <div className="text-xs text-neutral-300 italic">
                    {activeDay.readiness_note}
                  </div>
                )}

                <div className="space-y-2">
                  {activeDay.exercises.map((ex, idx) => (
                    <label
                      key={idx}
                      className={
                        'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition select-none ' +
                        (ex.done
                          ? 'bg-teal-950/25 border-teal-800/70 text-neutral-400 line-through'
                          : 'bg-neutral-900 border-neutral-800 hover:border-neutral-700 text-neutral-100')
                      }
                    >
                      <input
                        type="checkbox"
                        checked={ex.done}
                        onChange={() => handleToggleExercise(idx)}
                        className="mt-1 accent-teal-400 w-4 h-4 shrink-0"
                      />
                      <div className="flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${blockBadge(
                              ex.block
                            )}`}
                          >
                            {ex.block.replace('_', ' ')}
                          </span>
                          <span className="font-bold text-sm text-white">{ex.name}</span>
                          <span className="px-2 py-0.5 rounded bg-neutral-950 border border-neutral-700 font-mono text-xs text-teal-300 font-semibold">
                            {ex.sets_reps}
                          </span>
                          <span className="font-mono text-xs text-neutral-400">
                            Rec: {ex.rest} • {ex.rpe}
                          </span>
                        </div>
                        {ex.notes && (
                          <div className="text-xs text-neutral-300 leading-relaxed">
                            {ex.notes}
                          </div>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
