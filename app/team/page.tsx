 'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '../../utils/supabase/client'
import ShiftAndCertsPanel from '../../components/ShiftAndCertsPanel'
import OperatorTrainingPanel from '../../components/OperatorTrainingPanel'

interface TeamProfile {
  id: string
  email: string
  full_name: string | null
  callsign: string | null
  role: string
  is_active: boolean
  created_at?: string
}

export default function TeamPage() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState('')
  const [userId, setUserId] = useState('')
  const [userRole, setUserRole] = useState('operator')
  const [callsign, setCallsign] = useState<string | null>(null)
  const [members, setMembers] = useState<TeamProfile[]>([])
  const [teamSyncKey, setTeamSyncKey] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [callsignDrafts, setCallsignDrafts] = useState<{ [id: string]: string }>({})
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const isAdmin = userRole === 'admin'

  const loadMembers = useCallback(async () => {
    const { data, error: listErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, callsign, role, is_active, created_at')
      .order('is_active', { ascending: true })
      .order('email', { ascending: true })

    if (listErr) {
      setError('Errore caricamento elenco personale.')
      return
    }

    if (data) {
      setMembers(data)
      const drafts: { [id: string]: string } = {}
      data.forEach((m) => {
        drafts[m.id] = m.callsign || ''
      })
      setCallsignDrafts(drafts)
      setTeamSyncKey((prev) => prev + 1)
    }
  }, [supabase])

  useEffect(() => {
    const initTeam = async () => {
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser()
      if (authErr || !user) {
        router.replace('/login')
        return
      }

      const { data: myProfile } = await supabase
        .from('profiles')
        .select('role, callsign, is_active')
        .eq('id', user.id)
        .single()

      if (!myProfile || !myProfile.is_active) {
        await supabase.auth.signOut()
        router.replace('/login')
        return
      }

      const normalizedRole = String(myProfile.role || 'operator').trim().toLowerCase()
      if (normalizedRole === 'executive') {
        router.replace('/dashboard')
        return
      }

      setUserEmail(user.email || '')
      setUserId(user.id)
      setUserRole(normalizedRole)
      setCallsign(myProfile.callsign || null)

      if (normalizedRole === 'admin') {
        await loadMembers()
      }

      setLoading(false)
    }

    initTeam()
  }, [supabase, router, loadMembers])

  useEffect(() => {
    if (!deleteConfirmId) return
    const timer = setTimeout(() => {
      setDeleteConfirmId(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [deleteConfirmId])

  const handleToggleActive = async (member: TeamProfile) => {
    if (!isAdmin) return
    if (member.id === userId) {
      setError('Non puoi disattivare il tuo stesso account amministratore.')
      return
    }

    setError(null)
    const nextState = !member.is_active

    const { error: updErr } = await supabase
      .from('profiles')
      .update({ is_active: nextState })
      .eq('id', member.id)

    if (updErr) {
      setError('Impossibile aggiornare lo stato di abilitazione.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `TEAM_ACCESS_${nextState ? 'APPROVED' : 'SUSPENDED'}: ${member.email}`,
        status: 'SUCCESS',
      },
    ])

    await loadMembers()
  }

  const handleRoleChange = async (member: TeamProfile, newRole: string) => {
    if (!isAdmin) return
    if (member.id === userId) {
      setError('Non puoi modificare il ruolo del tuo stesso account.')
      return
    }

    setError(null)

    const { error: updErr } = await supabase
      .from('profiles')
      .update({ role: newRole })
      .eq('id', member.id)

    if (updErr) {
      setError('Impossibile aggiornare il ruolo utente.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `TEAM_ROLE_UPDATE: ${member.email} -> ${newRole.toUpperCase()}`,
        status: 'SUCCESS',
      },
    ])

    await loadMembers()
  }

  const handleSaveCallsign = async (member: TeamProfile) => {
    if (!isAdmin) return
    setError(null)
    const cleanCallsign = (callsignDrafts[member.id] || '').trim().toUpperCase() || null

    const { error: updErr } = await supabase
      .from('profiles')
      .update({ callsign: cleanCallsign })
      .eq('id', member.id)

    if (updErr) {
      setError('Errore salvataggio callsign.')
      return
    }

    await supabase.from('audit_logs').insert([
      {
        user_email: userEmail,
        action: `TEAM_CALLSIGN_UPDATE: ${member.email} -> ${cleanCallsign || 'NESSUNO'}`,
        status: 'SUCCESS',
      },
    ])

    await loadMembers()
  }

  const handleDeleteUser = async (member: TeamProfile) => {
    if (!isAdmin) return
    if (member.id === userId) {
      setError('Non puoi eliminare il tuo stesso account amministratore.')
      return
    }

    if (deleteConfirmId !== member.id) {
      setDeleteConfirmId(member.id)
      return
    }

    setDeleteConfirmId(null)
    setDeletingId(member.id)
    setError(null)

    try {
      const { error: rpcErr } = await supabase.rpc('delete_portal_user', {
        target_user_id: member.id,
      })

      if (rpcErr) throw rpcErr

      await supabase.from('audit_logs').insert([
        {
          user_email: userEmail,
          action: `TEAM_USER_DELETED: ${member.email}`,
          status: 'SUCCESS',
        },
      ])

      await loadMembers()
    } catch (err: any) {
      setError(err.message || 'Impossibile eliminare definitivamente il profilo.')
    } finally {
      setDeletingId(null)
    }
  }

  if (loading || !userId) {
    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-300 p-6 font-sans text-sm">
        PRAESIDIUM — Verifica clearance e caricamento area personale...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 p-3.5 sm:p-6 md:p-8 font-sans antialiased">
      <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
        {isAdmin ? (
          /* 1. GESTIONE TEAM, CLEARANCE & RUOLI (SOLO ADMIN) */
          <div className="bg-neutral-900 border border-neutral-800 border-t-2 border-t-amber-500 rounded-xl p-4 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-800 pb-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/praesidium-logo.png"
                  alt="PRAESIDIUM"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border border-amber-500/60 shadow-lg shrink-0"
                />
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-0.5">
                    PRAESIDIUM &bull; Comando Personale
                  </div>
                  <h1 className="text-lg sm:text-2xl font-bold uppercase tracking-wide text-white">
                    Gestione Team, Clearance &amp; Ruoli
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-400 mt-1">
                    Approvazione registrazioni, assegnazione Callsign, ruoli e rimozione profili
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="min-h-[40px] self-start sm:self-auto bg-neutral-950 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs sm:text-sm uppercase tracking-wider font-semibold px-4 py-2 rounded-lg transition"
              >
                &larr; Torna alla Dashboard
              </button>
            </div>

            {error && (
              <div className="mt-4 p-3.5 bg-red-950/60 border border-red-800 text-red-200 text-sm rounded-lg">
                {error}
              </div>
            )}

            <div className="mt-5 space-y-3.5">
              {members.map((member) => {
                const isMe = member.id === userId
                const roleLower = String(member.role || 'operator').toLowerCase()
                const isConfirmingDelete = deleteConfirmId === member.id
                const isDeleting = deletingId === member.id

                return (
                  <div
                    key={member.id}
                    className={
                      'bg-neutral-950 border rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 text-sm ' +
                      (!member.is_active ? 'border-amber-600/80' : 'border-neutral-800')
                    }
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={
                            'px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ' +
                            (member.is_active
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700'
                              : 'bg-amber-950/80 text-amber-300 border-amber-600')
                          }
                        >
                          {member.is_active ? 'Attivo' : 'In Attesa Approvazione'}
                        </span>

                        <span
                          className={
                            'px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ' +
                            (roleLower === 'admin'
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700'
                              : roleLower === 'executive'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : 'bg-neutral-900 text-neutral-300 border-neutral-700')
                          }
                        >
                          {roleLower === 'executive' ? 'Executive • Direzione' : roleLower}
                        </span>

                        {member.callsign && (
                          <span className="px-2.5 py-0.5 rounded-md bg-neutral-900 border border-neutral-700 font-mono text-xs font-bold text-emerald-300">
                            {member.callsign}
                          </span>
                        )}
                      </div>

                      <div className="text-base sm:text-lg font-bold text-white">
                        {member.full_name || member.email}
                      </div>

                      <div className="text-neutral-300 text-sm break-all">
                        <span className="text-neutral-400">Email:</span> {member.email}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={callsignDrafts[member.id] ?? ''}
                          onChange={(e) =>
                            setCallsignDrafts((prev) => ({
                              ...prev,
                              [member.id]: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="Callsign"
                          className="min-h-[40px] w-28 bg-neutral-900 border border-neutral-700 focus:border-amber-400 focus:outline-none rounded-lg px-3 py-2 font-mono text-base sm:text-sm text-white uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCallsign(member)}
                          className="min-h-[40px] bg-neutral-900 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs font-bold uppercase px-3.5 py-2 rounded-lg transition"
                        >
                          Salva
                        </button>
                      </div>

                      <select
                        aria-label="Ruolo utente"
                        disabled={isMe}
                        value={roleLower}
                        onChange={(e) => handleRoleChange(member, e.target.value)}
                        className="min-h-[40px] bg-neutral-900 border border-neutral-700 text-neutral-100 text-base sm:text-sm font-semibold rounded-lg px-3 py-2 disabled:opacity-50"
                      >
                        <option value="operator">Operator (Campo)</option>
                        <option value="executive">Executive (Direzione)</option>
                        <option value="admin">Admin (Regia Completa)</option>
                      </select>

                      {!isMe && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(member)}
                            className={
                              'min-h-[40px] text-xs sm:text-sm uppercase font-bold px-3.5 py-2 rounded-lg border transition ' +
                              (member.is_active
                                ? 'bg-neutral-900 hover:bg-amber-950/70 text-amber-300 border-amber-700/80'
                                : 'bg-emerald-400 hover:bg-emerald-300 text-neutral-950 border-emerald-400')
                            }
                          >
                            {member.is_active ? 'Sospendi' : 'Approva Accesso'}
                          </button>

                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteUser(member)}
                            title="Doppio clic rapido per eliminare definitivamente il profilo"
                            className={
                              'min-h-[40px] text-xs sm:text-sm uppercase font-bold px-3.5 py-2 rounded-lg border transition ' +
                              (isConfirmingDelete
                                ? 'bg-red-600 hover:bg-red-500 text-white border-red-400 animate-pulse'
                                : 'bg-neutral-900 hover:bg-red-950/70 text-red-400 border-red-900/80') +
                              ' disabled:opacity-50'
                            }
                          >
                            {isDeleting
                              ? 'Eliminazione...'
                              : isConfirmingDelete
                              ? 'Conferma Elimina?'
                              : 'Elimina'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          /* INTESTAZIONE AREA PERSONALE (OPERATOR) */
          <div className="bg-neutral-900 border border-neutral-800 border-t-2 border-t-teal-400 rounded-xl p-4 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/praesidium-logo.png"
                  alt="PRAESIDIUM"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border border-teal-400/60 shadow-lg shrink-0"
                />
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-teal-300 mb-0.5">
                    PRAESIDIUM &bull; Area Riservata Operatore
                  </div>
                  <h1 className="text-lg sm:text-2xl font-bold uppercase tracking-wide text-white">
                    Gestione Personale
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-400 mt-1">
                    {userRole.toUpperCase()}
                    {callsign ? ` • ${callsign}` : ''} — Dati visibili esclusivamente al tuo account ({userEmail})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                className="min-h-[40px] self-start sm:self-auto bg-neutral-950 hover:bg-neutral-800 text-neutral-100 border border-neutral-700 text-xs sm:text-sm uppercase tracking-wider font-semibold px-4 py-2 rounded-lg transition"
              >
                &larr; Torna alla Dashboard
              </button>
            </div>
          </div>
        )}

        {/* 2. TURNI & PERSONALE (SOLO ADMIN) */}
        {isAdmin && (
          <ShiftAndCertsPanel
            key={teamSyncKey}
            isAdmin={true}
            userEmail={userEmail}
            userId={userId}
          />
        )}

        {/* 3. PRONTEZZA FISICA & CONDITIONING AI (PRIVATO PER SINGOLO ACCOUNT) */}
        <OperatorTrainingPanel userId={userId} userEmail={userEmail} />
      </div>
    </div>
  )
}
