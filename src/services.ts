import type { Exam, ExamResult, ExamSession, ManagedExam, Question, User } from './types'
import { supabase } from './supabase'

const storageKeys = {
  user: 'aviation-cbt-user',
  admin: 'aviation-cbt-admin',
  adminReadResults: 'aviation-cbt-admin-read-results',
  session: 'aviation-cbt-session',
  results: 'aviation-cbt-results',
  exams: 'aviation-cbt-managed-exams'
} as const

const read = <T>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

export const auth = {
  login(id: string, password: string): User | null {
    const normalizedId = id.trim()
    const validUsers = [
  { id: 'test-user', password: 'test1234' },
  { id: 'michio00', password: '1234' },
  { id: 'yuki00', password: '1234' },
  { id: '0000', password: '1234' }
]

const matchedUser = validUsers.find(
  user => user.id === normalizedId && user.password === password
)

if (!matchedUser) return null
    const user = { id: normalizedId, displayName: normalizedId }
    localStorage.setItem(storageKeys.user, JSON.stringify(user))
    return user
  },
  logout() {
    localStorage.removeItem(storageKeys.user)
  },
  current(): User | null {
    const user = read<User | null>(storageKeys.user, null)
    return user ? { ...user, displayName: user.id } : null
  }
}

export const cloudAuth = {
  async login(id: string, password: string): Promise<User | null> {
    if (!supabase) return null
    const candidateId = id.trim()
    const { data, error } = await supabase.auth.signInWithPassword({
      email: `${candidateId.toLowerCase()}@candidate.aviation-cbt.invalid`,
      password
    })
    if (error || !data.user) return null
    const { data: profile, error: profileError } = await supabase
      .from('candidate_profiles')
      .select('candidate_id, display_name, is_active')
      .eq('id', data.user.id)
      .single()
    if (profileError || !profile?.is_active) {
      await supabase.auth.signOut()
      return null
    }
    const user = { id: profile.candidate_id, displayName: profile.display_name }
    localStorage.setItem(storageKeys.user, JSON.stringify(user))
    const { data: savedResults, error: resultsError } = await supabase
      .from('exam_results')
      .select('result')
      .eq('user_id', user.id)
    if (resultsError) {
      await supabase.auth.signOut()
      auth.logout()
      return null
    }
    storage.mergeResults((savedResults || []).map(row => row.result as ExamResult))
    const { data: savedSessions, error: sessionsError } = await supabase
      .from('exam_sessions')
      .select('exam_id, session')
      .eq('user_id', user.id)
    if (sessionsError) {
      await supabase.auth.signOut()
      auth.logout()
      return null
    }
    storage.mergeSessions(savedSessions || [])
    await storage.loadCloudExams()
    return user
  },
  async logout() {
    if (supabase) await supabase.auth.signOut()
    auth.logout()
  }
}

export const adminAuth = {
  login(id: string, password: string): boolean {
    if (id.trim() !== 'admin' || password !== 'admin1234') return false
    localStorage.setItem(storageKeys.admin, 'true')
    return true
  },
  async logout() {
    if (supabase) await supabase.auth.signOut()
    localStorage.removeItem(storageKeys.admin)
  },
  async loginAsync(id: string, password: string): Promise<boolean> {
    if (!supabase) return this.login(id, password)
    const { data, error } = await supabase.auth.signInWithPassword({ email: id.trim(), password })
    if (error || data.user?.app_metadata?.role !== 'admin') {
      await supabase.auth.signOut()
      return false
    }
    localStorage.setItem(storageKeys.admin, 'true')
    const { data: savedResults, error: resultsError } = await supabase
      .from('exam_results')
      .select('result')
    if (resultsError) {
      await supabase.auth.signOut()
      localStorage.removeItem(storageKeys.admin)
      return false
    }
    storage.mergeResults((savedResults || []).map(row => row.result as ExamResult))
    await storage.loadCloudExams()
    return true
  },
  isAuthenticated() {
    return localStorage.getItem(storageKeys.admin) === 'true'
  }
}

export const adminNotifications = {
  unreadResultIds(): string[] {
    const readIds = new Set(read<string[]>(storageKeys.adminReadResults, []))
    return storage.allResults().filter(result => !readIds.has(result.id)).map(result => result.id)
  },
  markResultAsRead(id: string) {
    const readIds = read<string[]>(storageKeys.adminReadResults, [])
    if (!readIds.includes(id)) {
      localStorage.setItem(storageKeys.adminReadResults, JSON.stringify([...readIds, id]))
    }
  }
}

export const storage = {
  getSession: () => read<ExamSession | null>(storageKeys.session, null),
  async startExam(session: ExamSession): Promise<ExamSession> {
    if (!supabase) {
      storage.saveSession(session)
      return session
    }
    const { data, error } = await supabase.rpc('start_exam', {
      p_exam_id: session.examId,
      p_session: session
    })
    if (error) throw error
    const savedSession = data as ExamSession
    localStorage.setItem(storageKeys.session, JSON.stringify(savedSession))
    return savedSession
  },
  saveSession(session: ExamSession) {
    localStorage.setItem(storageKeys.session, JSON.stringify(session))
    if (supabase) {
      void supabase.rpc('save_exam_session', {
        p_exam_id: session.examId,
        p_session: session
      }).then(({ error }) => {
        if (error) window.alert(`受験状態をクラウドに保存できませんでした: ${error.message}`)
      })
    }
  },
  clearSession() {
    const session = read<ExamSession | null>(storageKeys.session, null)
    localStorage.removeItem(storageKeys.session)
    if (supabase && session) {
      void supabase.from('exam_sessions').delete()
        .eq('user_id', session.userId)
        .eq('exam_id', session.examId)
    }
  },
  mergeSessions(rows: Array<{ exam_id: string; session: ExamSession }>) {
    const current = read<ExamSession | null>(storageKeys.session, null)
    const active = rows
      .map(row => row.session)
      .filter(session => session && session.expiresAt > Date.now())
      .sort((a, b) => b.startedAt - a.startedAt)[0]
    if (active) {
      localStorage.setItem(storageKeys.session, JSON.stringify(active))
    } else if (!current) {
      localStorage.removeItem(storageKeys.session)
    }
  },
  results(userId: string) {
    return read<ExamResult[]>(storageKeys.results, [])
      .filter(result => result.userId === userId)
      .sort((a, b) => b.submittedAt - a.submittedAt)
  },
  allResults() {
    return read<ExamResult[]>(storageKeys.results, [])
      .sort((a, b) => b.submittedAt - a.submittedAt)
  },
  async loadCloudResults(): Promise<void> {
    if (!supabase) return
    const { data, error } = await supabase
      .from('exam_results')
      .select('result')
      .order('created_at', { ascending: false })
    if (error) throw error
    storage.mergeResults((data || []).map(row => row.result as ExamResult))
  },
  exams() {
    return read<ManagedExam[]>(storageKeys.exams, [])
      .sort((a, b) => b.exam.period.localeCompare(a.exam.period))
  },
  async loadCloudExams(): Promise<void> {
    if (!supabase) return
    const { data, error } = await supabase
      .from('managed_exams')
      .select('id, exam, questions, status, updated_at')
    if (error) throw error
    const exams = (data || []).map(row => ({
      exam: row.exam as Exam,
      questions: row.questions as Question[],
      status: row.status as ManagedExam['status'],
      updatedAt: new Date(row.updated_at).getTime()
    })) as ManagedExam[]
    localStorage.setItem(storageKeys.exams, JSON.stringify(exams))
  },
  mergeExams(exams: ManagedExam[]) {
    localStorage.setItem(storageKeys.exams, JSON.stringify(exams))
  },
  publishedExams() {
    return storage.exams().filter(item => item.status === 'published')
  },
  async saveExam(managedExam: ManagedExam): Promise<void> {
    const exams = read<ManagedExam[]>(storageKeys.exams, [])
    const next = exams.filter(item => item.exam.id !== managedExam.exam.id)
    localStorage.setItem(storageKeys.exams, JSON.stringify([managedExam, ...next]))
    if (supabase) {
      const { error } = await supabase.from('managed_exams').upsert({
        id: managedExam.exam.id,
        exam: managedExam.exam,
        questions: managedExam.questions,
        status: managedExam.status,
        updated_at: new Date(managedExam.updatedAt).toISOString()
      })
      if (error) throw error
    }
  },
  async updateExamStatus(id: string, status: ManagedExam['status']): Promise<void> {
    const managedExam = storage.exams().find(item => item.exam.id === id)
    if (managedExam) await storage.saveExam({ ...managedExam, status, updatedAt: Date.now() })
  },
  async saveResult(result: ExamResult): Promise<void> {
    if (supabase) {
      const { error } = await supabase.rpc('submit_exam', { p_result: result })
      if (error) throw error
    }
    const allResults = read<ExamResult[]>(storageKeys.results, [])
    localStorage.setItem(storageKeys.results, JSON.stringify([result, ...allResults]))
    storage.clearSession()
  },
  mergeResults(results: ExamResult[]) {
    const existing = read<ExamResult[]>(storageKeys.results, [])
    const merged = new Map(existing.map(result => [result.id, result]))
    results.forEach(result => merged.set(result.id, result))
    localStorage.setItem(storageKeys.results, JSON.stringify([...merged.values()]))
  },
  result(id: string, userId: string) {
    return read<ExamResult[]>(storageKeys.results, [])
      .find(result => result.id === id && result.userId === userId)
  }
}
