 'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '../utils/supabase/client'

export interface ActionItem {
  id: string
  created_at: string
  title: string
  assigned_to: string | null
  due_date: string | null
  priority: 'ALTA' | 'MEDIA' | 'BASSA'
  status: 'DA FARE' | 'IN CORSO' | 'COMPLETATO'
  notes: string | null
}

interface DelegationsTasksPanelProps {
  userEmail: string
  isAdmin?: boolean
  onAuditUpdated?: () => void
}

export default function DelegationsTasksPanel({
  userEmail,
  isAdmin = true,
  onAuditUpdated,
}: DelegationsTasksPanelProps) {
  const supabase = useMemo(() => createClient(), [])
  const taskFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [tasks, setTasks] = useState<ActionItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [taskStatusFilter, setTaskStatusFilter] = useState<
    'ATTIVI' | 'DA FARE' | 'IN CORSO' | 'COMPLETATO' | 'TUTTI'
  >('ATTIVI')
  const [taskSearch, setTaskSearch] = useState('')
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskAssignedTo, setTaskAssignedTo] = useState('')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [taskPriority, setTaskPriority] = useState<'ALTA' | 'MEDIA' | 'BASSA'>('MEDIA')
  const [taskStatus, setTaskStatus] = useState<'DA FARE' | 'IN CORSO' | 'COMPLETATO'>('DA FARE')
  const [taskNotes, setTaskNotes] = useState('')

  const loadTasksData = useCallback(async () => {
    const { data, error: tasksErr } = await supabase
      .from('action_items')
      .select('*')
      .order('created_at', { ascending: false })

    if (tasksErr) {
      setError('Errore caricamento deleghe e task operativi.')
    } else if (data) {
      setTasks(data as ActionItem[])
    }
  }, [supabase])

  useEffect(() => {
    loadTasksData()
  }, [loadTasksData])

  const resetTaskForm = () => {
    setEditingTaskId(null)
    setTaskTitle('')
    setTaskAssignedTo('')
    setTaskDueDate('')
    setTaskPriority('MEDIA')
    setTaskStatus('DA FARE')
    setTaskNotes('')
    setShowTaskForm(false)
  }

  const handleEditTask = (task: ActionItem) => {
    setError(null)
    setEditingTaskId(task.id)
    setTaskTitle(task.title)
    setTaskAssignedTo(task.assigned_to || '')
    setTaskDueDate(task.due_date ? String(task.due_date).slice(0, 10) : '')
    setTaskPriority(task.priority || 'MEDIA')
    setTaskStatus(task.status || 'DA FARE')
    setTaskNotes(task.notes || '')
    setShowTaskForm(true)
    setTimeout(() => {
      taskFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const payload = {
        title: taskTitle.trim(),
        assigned_to: taskAssignedTo.trim() || null,
        due_date: taskDueDate || null,
        priority: taskPriority,
        status: taskStatus,
        notes: taskNotes.trim() || null,
      }

      if (editingTaskId) {
        const { error: updErr } = await supabase
          .from('action_items')
          .update(payload)
          .eq('id', editingTaskId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `TASK_UPDATE: ${taskTitle.trim()} [${taskPriority}]`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('action_items').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `TASK_DELEGATE: ${taskTitle.trim()} [${taskPriority}]`,
            status: 'SUCCESS',
          },
        ])
      }

      resetTaskForm()
      await loadTasksData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: any) {
      setError(err.message || 'Errore salvataggio delega / task operativo.')
    } finally {
      setLoading(false)
    }
  }

  const handleTaskStatusChange = async (
    task: ActionItem,
    newStatus: ActionItem['status']
  ) => {
    const { error: updErr } = await supabase
      .from('action_items')
      .update({ status: newStatus })
      .eq('id', task.id)

    if (updErr) {
      setError('Impossibile aggiornare lo stato del task.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `TASK_STATUS: ${task.title} -> ${newStatus}`,
        status: 'SUCCESS',
      },
    ])

    await loadTasksData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleDeleteTask = async (task: ActionItem) => {
    const { error: delErr } = await supabase
      .from('action_items')
      .delete()
      .eq('id', task.id)

    if (delErr) {
      setError('Errore eliminazione delega / task.')
      return
    }

    if (editingTaskId === task.id) resetTaskForm()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `TASK_DELETE: ${task.title}`,
        status: 'SUCCESS',
      },
    ])

    await loadTasksData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const activeTasksCount = tasks.filter((t) => t.status !== 'COMPLETATO').length

  const filteredTasks = tasks.filter((t) => {
    if (taskStatusFilter === 'ATTIVI' && t.status === 'COMPLETATO') return false
    if (
      taskStatusFilter !== 'ATTIVI' &&
      taskStatusFilter !== 'TUTTI' &&
      t.status !== taskStatusFilter
    ) {
      return false
    }
    if (!taskSearch.trim()) return true
    const q = taskSearch.toLowerCase()
    const hay = `${t.title} ${t.assigned_to || ''} ${t.priority} ${t.notes || ''}`.toLowerCase()
    return hay.includes(q)
  })

  const priorityBadge = (priority: ActionItem['priority']) => {
    if (priority === 'ALTA') return 'bg-red-950/90 text-red-300 border-red-600'
    if (priority === 'MEDIA') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    return 'bg-lime-950/80 text-lime-300 border-lime-700'
  }

  const taskStatusBadge = (status: ActionItem['status']) => {
    if (status === 'COMPLETATO') return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
    if (status === 'IN CORSO') return 'bg-lime-950/80 text-lime-300 border-lime-600'
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  const isOverdue = (task: ActionItem) => {
    if (!task.due_date || task.status === 'COMPLETATO') return false
    const due = new Date(task.due_date)
    due.setHours(23, 59, 59, 999)
    return due.getTime() < Date.now()
  }

  return (
    <div
      className={
        'bg-lime-950/20 border border-lime-800/70 border-t-2 border-t-lime-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-lime-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="px-3 py-1 rounded-md bg-lime-500/20 text-lime-300 border border-lime-400/50 text-sm sm:text-base font-bold uppercase tracking-wider">
              DELEGHE &amp; TASKS ({activeTasksCount} attivi)
            </h2>
            <button
              type="button"
              onClick={() => setIsPanelOpen(!isPanelOpen)}
              className="min-h-[34px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-lime-800/70 text-xs uppercase tracking-wider px-3 py-1 rounded-lg transition font-semibold"
            >
              {isPanelOpen ? 'Chiudi Sezione' : 'Apri Sezione'}
            </button>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 mt-1.5">
            {isAdmin
              ? 'Assegnazione incarichi direzionali, scadenze prioritarie e tracciamento stato avanzamento'
              : 'Assegnazione task e disposizioni dirette al team operativo con tracciamento stato'}
          </p>
        </div>

        {isPanelOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (showTaskForm) {
                  resetTaskForm()
                } else {
                  setEditingTaskId(null)
                  setShowTaskForm(true)
                }
              }}
              className="min-h-[38px] bg-lime-400 hover:bg-lime-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-1.5 rounded-lg transition"
            >
              {showTaskForm ? 'Chiudi Modulo' : '+ Nuova Delega / Task'}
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

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="Cerca delega, incaricato, note..."
                className="bg-neutral-950 border border-lime-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-60 focus:outline-none focus:border-lime-400"
              />

              {(['ATTIVI', 'DA FARE', 'IN CORSO', 'COMPLETATO', 'TUTTI'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTaskStatusFilter(st)}
                    className={
                      'min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs uppercase border transition ' +
                      (taskStatusFilter === st
                        ? 'bg-lime-300 text-neutral-950 border-lime-300 font-bold'
                        : 'bg-neutral-950 text-neutral-300 border-lime-900/60 hover:border-lime-500/70')
                    }
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>

          {showTaskForm && (
            <form
              ref={taskFormRef}
              onSubmit={handleSaveTask}
              className="p-4 sm:p-5 bg-neutral-950 border border-lime-500/50 rounded-xl space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm uppercase tracking-wider text-lime-300 font-bold">
                  {editingTaskId
                    ? 'Modifica Delega / Task Operativo'
                    : 'Nuova Delega / Disposizione Direzione'}
                </div>
                <button
                  type="button"
                  onClick={resetTaskForm}
                  className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                >
                  Chiudi Modulo
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="md:col-span-2">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Oggetto Delega / Task *
                  </label>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Es. Verificare pass ZTL e accredito reception HQ-EUR"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Incaricato / Referente
                  </label>
                  <input
                    type="text"
                    value={taskAssignedTo}
                    onChange={(e) => setTaskAssignedTo(e.target.value)}
                    placeholder="Es. Team Sicurezza / Callsign / Nome"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Priorita *
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) =>
                      setTaskPriority(e.target.value as 'ALTA' | 'MEDIA' | 'BASSA')
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="ALTA">ALTA (Urgente)</option>
                    <option value="MEDIA">MEDIA (Ordinaria)</option>
                    <option value="BASSA">BASSA (Programmata)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Scadenza (Opzionale)
                  </label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Stato Avanzamento
                  </label>
                  <select
                    value={taskStatus}
                    onChange={(e) =>
                      setTaskStatus(
                        e.target.value as 'DA FARE' | 'IN CORSO' | 'COMPLETATO'
                      )
                    }
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  >
                    <option value="DA FARE">DA FARE</option>
                    <option value="IN CORSO">IN CORSO</option>
                    <option value="COMPLETATO">COMPLETATO</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                    Istruzioni &amp; Dettagli Operativi
                  </label>
                  <textarea
                    rows={2}
                    value={taskNotes}
                    onChange={(e) => setTaskNotes(e.target.value)}
                    placeholder="Eventuali specifiche, contatti di riferimento o riscontri richiesti"
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={resetTaskForm}
                  className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[40px] bg-lime-400 hover:bg-lime-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                >
                  {loading
                    ? 'Salvataggio...'
                    : editingTaskId
                    ? 'Aggiorna Delega'
                    : 'Assegna Delega'}
                </button>
              </div>
            </form>
          )}

          {filteredTasks.length > 0 ? (
            <div className="space-y-3 text-sm">
              {filteredTasks.map((t) => {
                const overdue = isOverdue(t)
                return (
                  <div
                    key={t.id}
                    className={
                      'bg-neutral-950 border rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 ' +
                      (overdue ? 'border-red-700/80' : 'border-lime-900/50')
                    }
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${priorityBadge(
                            t.priority
                          )}`}
                        >
                          Priorita {t.priority}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${taskStatusBadge(
                            t.status
                          )}`}
                        >
                          {t.status}
                        </span>
                        {t.due_date && (
                          <span
                            className={
                              'px-2.5 py-0.5 rounded-md border text-xs font-mono font-semibold ' +
                              (overdue
                                ? 'bg-red-950 text-red-300 border-red-700'
                                : 'bg-neutral-900 text-neutral-300 border-neutral-700')
                            }
                          >
                            Scadenza:{' '}
                            {new Date(t.due_date).toLocaleDateString('it-IT', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}
                            {overdue ? ' (SCADUTO)' : ''}
                          </span>
                        )}
                      </div>

                      <div className="text-base sm:text-lg font-bold text-white">{t.title}</div>

                      {t.assigned_to && (
                        <div className="text-xs sm:text-sm text-lime-300 font-medium">
                          Incaricato: {t.assigned_to}
                        </div>
                      )}

                      {t.notes && (
                        <div className="text-neutral-300 italic text-xs sm:text-sm">
                          {t.notes}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                      <select
                        aria-label="Stato delega"
                        value={t.status}
                        onChange={(e) =>
                          handleTaskStatusChange(
                            t,
                            e.target.value as ActionItem['status']
                          )
                        }
                        className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase rounded-lg px-3 py-1.5"
                      >
                        <option value="DA FARE">Da Fare</option>
                        <option value="IN CORSO">In Corso</option>
                        <option value="COMPLETATO">Completato</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleEditTask(t)}
                        className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                      >
                        Modifica
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTask(t)}
                        className="min-h-[38px] bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-800 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                      >
                        Elimina
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-lime-900/60 rounded-xl">
              Nessuna delega o task presente per questo filtro.
            </div>
          )}
        </>
      )}
    </div>
  )
}
