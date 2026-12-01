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

export interface ExpenseLog {
  id: string
  created_at: string
  expense_date: string
  category: string
  description: string
  amount: number
  reimbursement_status: 'DA RENDICONTARE' | 'RIMBORSATA' | 'AZIENDALE'
  notes: string | null
}

interface OperationsControlProps {
  userEmail: string
  isAdmin?: boolean
  onAuditUpdated?: () => void
}

export default function OperationsControl({
  userEmail,
  isAdmin = true,
  onAuditUpdated,
}: OperationsControlProps) {
  const supabase = useMemo(() => createClient(), [])
  const taskFormRef = useRef<HTMLFormElement | null>(null)
  const expenseFormRef = useRef<HTMLFormElement | null>(null)

  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [activeTab, setActiveTab] = useState<'tasks' | 'expenses'>('tasks')
  const [tasks, setTasks] = useState<ActionItem[]>([])
  const [expenses, setExpenses] = useState<ExpenseLog[]>([])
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

  const [expenseFilter, setExpenseFilter] = useState<
    'TUTTE' | 'DA RENDICONTARE' | 'RIMBORSATA' | 'AZIENDALE'
  >('TUTTE')
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [expenseCategory, setExpenseCategory] = useState('Carburante / Pedaggi')
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseReimbursement, setExpenseReimbursement] = useState<
    'DA RENDICONTARE' | 'RIMBORSATA' | 'AZIENDALE'
  >('DA RENDICONTARE')
  const [expenseNotes, setExpenseNotes] = useState('')

  const loadOperationsData = useCallback(async () => {
    const tasksPromise = supabase
      .from('action_items')
      .select('*')
      .order('created_at', { ascending: false })

    if (isAdmin) {
      const [tasksRes, expRes] = await Promise.all([
        tasksPromise,
        supabase
          .from('expense_logs')
          .select('*')
          .order('expense_date', { ascending: false }),
      ])

      if (tasksRes.data) setTasks(tasksRes.data as ActionItem[])
      if (expRes.data) setExpenses(expRes.data as ExpenseLog[])
    } else {
      const tasksRes = await tasksPromise
      if (tasksRes.data) setTasks(tasksRes.data as ActionItem[])
    }
  }, [supabase, isAdmin])

  useEffect(() => {
    loadOperationsData()
  }, [loadOperationsData])

  useEffect(() => {
    if (!isAdmin && activeTab !== 'tasks') {
      setActiveTab('tasks')
    }
  }, [isAdmin, activeTab])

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
      await loadOperationsData()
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

    await loadOperationsData()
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

    await loadOperationsData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const resetExpenseForm = () => {
    setEditingExpenseId(null)
    setExpenseDate(new Date().toISOString().slice(0, 10))
    setExpenseCategory('Carburante / Pedaggi')
    setExpenseDescription('')
    setExpenseAmount('')
    setExpenseReimbursement('DA RENDICONTARE')
    setExpenseNotes('')
    setShowExpenseForm(false)
  }

  const handleEditExpense = (exp: ExpenseLog) => {
    setError(null)
    setEditingExpenseId(exp.id)
    setExpenseDate(exp.expense_date ? String(exp.expense_date).slice(0, 10) : new Date().toISOString().slice(0, 10))
    setExpenseCategory(exp.category || 'Carburante / Pedaggi')
    setExpenseDescription(exp.description)
    setExpenseAmount(String(exp.amount ?? ''))
    setExpenseReimbursement(exp.reimbursement_status || 'DA RENDICONTARE')
    setExpenseNotes(exp.notes || '')
    setShowExpenseForm(true)
    setTimeout(() => {
      expenseFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }, 50)
  }

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isAdmin) return
    setLoading(true)
    setError(null)

    try {
      const parsedAmount = Number(String(expenseAmount).replace(',', '.'))
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        throw new Error('Inserisci un importo valido in Euro.')
      }

      const payload = {
        expense_date: expenseDate,
        category: expenseCategory,
        description: expenseDescription.trim(),
        amount: parsedAmount,
        reimbursement_status: expenseReimbursement,
        notes: expenseNotes.trim() || null,
      }

      if (editingExpenseId) {
        const { error: updErr } = await supabase
          .from('expense_logs')
          .update(payload)
          .eq('id', editingExpenseId)

        if (updErr) throw updErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `EXPENSE_UPDATE: ${expenseDescription.trim()} (€ ${parsedAmount.toFixed(2)})`,
            status: 'SUCCESS',
          },
        ])
      } else {
        const { error: insErr } = await supabase.from('expense_logs').insert([payload])

        if (insErr) throw insErr

        await supabase.from('audit_logs').insert([
          {
            user_email: userEmail,
            action: `EXPENSE_ADD: ${expenseDescription.trim()} (€ ${parsedAmount.toFixed(2)})`,
            status: 'SUCCESS',
          },
        ])
      }

      resetExpenseForm()
      await loadOperationsData()
      if (onAuditUpdated) onAuditUpdated()
    } catch (err: any) {
      setError(err.message || 'Errore salvataggio voce nota spese.')
    } finally {
      setLoading(false)
    }
  }

  const handleExpenseStatusChange = async (
    exp: ExpenseLog,
    newStatus: ExpenseLog['reimbursement_status']
  ) => {
    if (!isAdmin) return
    const { error: updErr } = await supabase
      .from('expense_logs')
      .update({ reimbursement_status: newStatus })
      .eq('id', exp.id)

    if (updErr) {
      setError('Impossibile aggiornare stato rimborso.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `EXPENSE_STATUS: ${exp.description} -> ${newStatus}`,
        status: 'SUCCESS',
      },
    ])

    await loadOperationsData()
    if (onAuditUpdated) onAuditUpdated()
  }

  const handleDeleteExpense = async (exp: ExpenseLog) => {
    if (!isAdmin) return
    const { error: delErr } = await supabase
      .from('expense_logs')
      .delete()
      .eq('id', exp.id)

    if (delErr) {
      setError('Errore eliminazione voce di spesa.')
      return
    }

    if (editingExpenseId === exp.id) resetExpenseForm()

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `EXPENSE_DELETE: ${exp.description}`,
        status: 'SUCCESS',
      },
    ])

    await loadOperationsData()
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

  const filteredExpenses = expenses.filter((e) =>
    expenseFilter === 'TUTTE' ? true : e.reimbursement_status === expenseFilter
  )

  const pendingExpensesTotal = expenses
    .filter((e) => e.reimbursement_status === 'DA RENDICONTARE')
    .reduce((acc, e) => acc + Number(e.amount || 0), 0)

  const priorityBadge = (priority: ActionItem['priority']) => {
    if (priority === 'ALTA') return 'bg-red-950/90 text-red-300 border-red-600'
    if (priority === 'MEDIA') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    return 'bg-cyan-950/80 text-cyan-300 border-cyan-700'
  }

  const taskStatusBadge = (status: ActionItem['status']) => {
    if (status === 'COMPLETATO') return 'bg-emerald-950/80 text-emerald-300 border-emerald-600'
    if (status === 'IN CORSO') return 'bg-cyan-950/80 text-cyan-300 border-cyan-600'
    return 'bg-neutral-900 text-neutral-300 border-neutral-700'
  }

  const reimbursementBadge = (status: ExpenseLog['reimbursement_status']) => {
    if (status === 'DA RENDICONTARE') return 'bg-amber-950/90 text-amber-300 border-amber-600'
    if (status === 'RIMBORSATA') return 'bg-emerald-950/90 text-emerald-300 border-emerald-600'
    return 'bg-cyan-950/80 text-cyan-300 border-cyan-700'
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
        'bg-cyan-950/20 border border-cyan-800/70 border-t-2 border-t-cyan-400 rounded-xl p-4 sm:p-6 shadow-xl ' +
        (isPanelOpen ? 'space-y-5' : '')
      }
    >
      <div
        className={
          'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ' +
          (isPanelOpen ? 'border-b border-cyan-900/60 pb-4' : '')
        }
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 text-xs font-bold uppercase">
              {isAdmin ? 'Control Room' : 'Direzione'}
            </span>
            <h2 className="text-base sm:text-lg font-bold uppercase tracking-wide text-white">
              {isAdmin
                ? `Deleghe, Task & Nota Spese (${activeTasksCount} attivi)`
                : `Deleghe & Task Direzione (${activeTasksCount} attivi)`}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 mt-1">
            {isAdmin
              ? 'Assegnazione incarichi direzionali, scadenze prioritarie e rendicontazione spese operative'
              : 'Assegnazione task e disposizioni dirette al team operativo con tracciamento stato'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPanelOpen && isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('tasks')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'tasks'
                    ? 'bg-cyan-400 text-neutral-950 border-cyan-400'
                    : 'bg-neutral-950 text-neutral-300 border-cyan-900/60 hover:border-cyan-500/70')
                }
              >
                Deleghe &amp; Task ({activeTasksCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className={
                  'min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm uppercase tracking-wider font-bold border transition ' +
                  (activeTab === 'expenses'
                    ? 'bg-cyan-400 text-neutral-950 border-cyan-400'
                    : 'bg-neutral-950 text-neutral-300 border-cyan-900/60 hover:border-cyan-500/70')
                }
              >
                Nota Spese (&euro; {pendingExpensesTotal.toFixed(2)})
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsPanelOpen(!isPanelOpen)}
            className="min-h-[38px] bg-neutral-950 hover:bg-neutral-800 text-neutral-200 border border-cyan-800/70 text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition font-semibold"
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

          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    placeholder="Cerca delega, incaricato, note..."
                    className="bg-neutral-950 border border-cyan-900/60 rounded-lg px-3.5 py-2 text-base sm:text-sm text-white w-full sm:w-60 focus:outline-none focus:border-cyan-400"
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
                            ? 'bg-cyan-300 text-neutral-950 border-cyan-300 font-bold'
                            : 'bg-neutral-950 text-neutral-300 border-cyan-900/60 hover:border-cyan-500/70')
                        }
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>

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
                  className="min-h-[40px] bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition self-start md:self-auto shrink-0"
                >
                  {showTaskForm ? 'Chiudi Modulo' : '+ Nuova Delega / Task'}
                </button>
              </div>

              {showTaskForm && (
                <form
                  ref={taskFormRef}
                  onSubmit={handleSaveTask}
                  className="p-4 sm:p-5 bg-neutral-950 border border-cyan-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-cyan-300 font-bold">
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
                      className="min-h-[40px] bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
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
                          (overdue ? 'border-red-700/80' : 'border-cyan-900/50')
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
                            <div className="text-xs sm:text-sm text-cyan-300 font-medium">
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
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-cyan-900/60 rounded-xl">
                  Nessuna delega o task presente per questo filtro.
                </div>
              )}
            </div>
          )}

          {isAdmin && activeTab === 'expenses' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    ['TUTTE', 'DA RENDICONTARE', 'RIMBORSATA', 'AZIENDALE'] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setExpenseFilter(st)}
                      className={
                        'min-h-[36px] px-3 py-1.5 rounded-lg text-xs uppercase border transition ' +
                        (expenseFilter === st
                          ? 'bg-cyan-300 text-neutral-950 border-cyan-300 font-bold'
                          : 'bg-neutral-950 text-neutral-300 border-cyan-900/60 hover:border-cyan-500/70')
                      }
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (showExpenseForm) {
                      resetExpenseForm()
                    } else {
                      setEditingExpenseId(null)
                      setShowExpenseForm(true)
                    }
                  }}
                  className="min-h-[40px] bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition"
                >
                  {showExpenseForm ? 'Chiudi Modulo' : '+ Nuova Voce Spesa'}
                </button>
              </div>

              {showExpenseForm && (
                <form
                  ref={expenseFormRef}
                  onSubmit={handleSaveExpense}
                  className="p-4 sm:p-5 bg-neutral-950 border border-cyan-500/50 rounded-xl space-y-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm uppercase tracking-wider text-cyan-300 font-bold">
                      {editingExpenseId
                        ? 'Modifica Voce Nota Spese'
                        : 'Registrazione Nuova Spesa Operativa'}
                    </div>
                    <button
                      type="button"
                      onClick={resetExpenseForm}
                      className="min-h-[34px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1 rounded-lg"
                    >
                      Chiudi Modulo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Data Spesa *
                      </label>
                      <input
                        type="date"
                        required
                        value={expenseDate}
                        onChange={(e) => setExpenseDate(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Categoria
                      </label>
                      <select
                        value={expenseCategory}
                        onChange={(e) => setExpenseCategory(e.target.value)}
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="Carburante / Pedaggi">Carburante / Pedaggi</option>
                        <option value="Parcheggi / Autorimesse">Parcheggi / Autorimesse</option>
                        <option value="Vitto / Trasferta">Vitto / Trasferta</option>
                        <option value="Dotazioni / Sicurezza">Dotazioni / Sicurezza</option>
                        <option value="Biglietteria / Travel">Biglietteria / Travel</option>
                        <option value="Altro">Altro</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Importo (&euro;) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={expenseAmount}
                        onChange={(e) => setExpenseAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 font-mono text-base sm:text-sm text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Stato Rendicontazione
                      </label>
                      <select
                        value={expenseReimbursement}
                        onChange={(e) =>
                          setExpenseReimbursement(
                            e.target.value as 'DA RENDICONTARE' | 'RIMBORSATA' | 'AZIENDALE'
                          )
                        }
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      >
                        <option value="DA RENDICONTARE">DA RENDICONTARE</option>
                        <option value="RIMBORSATA">RIMBORSATA</option>
                        <option value="AZIENDALE">AZIENDALE (Carta/Fattura)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Causale / Descrizione *
                      </label>
                      <input
                        type="text"
                        required
                        value={expenseDescription}
                        onChange={(e) => setExpenseDescription(e.target.value)}
                        placeholder="Es. Rifornimento UNIT-01 / Telepass / Sosta FCO"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs uppercase text-neutral-400 mb-1.5 font-semibold">
                        Riferimento Ricevuta / Missione (Opzionale)
                      </label>
                      <input
                        type="text"
                        value={expenseNotes}
                        onChange={(e) => setExpenseNotes(e.target.value)}
                        placeholder="Numero scontrino, targa o missione collegata"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg p-2.5 text-base sm:text-sm text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetExpenseForm}
                      className="min-h-[40px] bg-neutral-900 text-neutral-300 border border-neutral-700 text-xs sm:text-sm uppercase px-4 py-2 rounded-lg font-semibold"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="min-h-[40px] bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-xs sm:text-sm uppercase px-5 py-2 rounded-lg transition disabled:opacity-50"
                    >
                      {loading
                        ? 'Salvataggio...'
                        : editingExpenseId
                        ? 'Aggiorna Spesa'
                        : 'Registra Spesa'}
                    </button>
                  </div>
                </form>
              )}

              {filteredExpenses.length > 0 ? (
                <div className="space-y-3 text-sm">
                  {filteredExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="bg-neutral-950 border border-cyan-900/50 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 font-mono text-xs text-neutral-200">
                            {new Date(exp.expense_date).toLocaleDateString('it-IT')}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${reimbursementBadge(
                              exp.reimbursement_status
                            )}`}
                          >
                            {exp.reimbursement_status}
                          </span>
                          <span className="text-xs text-neutral-400 font-medium">
                            {exp.category}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-3">
                          <span className="text-base sm:text-lg font-bold text-white">
                            {exp.description}
                          </span>
                          <span className="font-mono text-base font-bold text-emerald-300">
                            &euro; {Number(exp.amount || 0).toFixed(2)}
                          </span>
                        </div>

                        {exp.notes && (
                          <div className="text-neutral-300 italic text-xs sm:text-sm">
                            {exp.notes}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                        <select
                          aria-label="Stato rimborso"
                          value={exp.reimbursement_status}
                          onChange={(e) =>
                            handleExpenseStatusChange(
                              exp,
                              e.target.value as ExpenseLog['reimbursement_status']
                            )
                          }
                          className="min-h-[38px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-xs font-semibold uppercase rounded-lg px-3 py-1.5"
                        >
                          <option value="DA RENDICONTARE">Da Rendicontare</option>
                          <option value="RIMBORSATA">Rimborsata</option>
                          <option value="AZIENDALE">Aziendale</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => handleEditExpense(exp)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          Modifica
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp)}
                          className="min-h-[38px] bg-neutral-900 hover:bg-red-950/70 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-800 text-xs font-semibold uppercase px-3 py-1.5 rounded-lg transition"
                        >
                          Elimina
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-neutral-400 border border-dashed border-cyan-900/60 rounded-xl">
                  Nessuna spesa registrata per questo filtro.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
