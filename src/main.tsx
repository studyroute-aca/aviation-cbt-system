import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { exam, questions } from './data'
import { adminAuth, adminNotifications, auth, cloudAuth, storage } from './services'
import { isSupabaseConfigured, supabase } from './supabase'
import type { Answer, Exam, ExamResult, ExamSession, ManagedExam, Question, User } from './types'
import './styles.css'

const fmt = (ms: number) => `${String(Math.floor(Math.max(0,ms)/60000)).padStart(2,'0')}:${String(Math.floor(Math.max(0,ms)%60000/1000)).padStart(2,'0')}`
function Layout({ user, children, title }: { user: User; children: React.ReactNode; title?: string }) { const nav=useNavigate(); return <div className={`app-shell ${title ? '' : 'exam-app'} ${title === '模試を選択' ? 'dashboard-app' : ''}`}><header><Link to="/dashboard" className="brand">AVIATION CBT <span>TEST EDITION</span></Link><nav><span className="candidate-label">受験者：{user.id}</span><Link to="/history">受験履歴</Link><button className="link-button" onClick={()=>{void cloudAuth.logout();nav('/login')}}>ログアウト</button></nav></header><main><p className="eyebrow">受験者ID：{user.id}</p>{title&&<h1>{title}</h1>}{children}</main></div> }
function Guard({ children }: { children: React.ReactNode }) { return auth.current() ? <>{children}</> : <Navigate to="/login" replace /> }
function Login() {
  const nav = useNavigate()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const login = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!id.trim() || !pw) {
      setError('受験者IDとパスワードを入力してください。')
      return
    }

    setLoading(true)
    setError('')
    try {
      if (await adminAuth.loginAsync(id, pw)) {
        nav('/admin')
        return
      }

      const user = isSupabaseConfigured
        ? await cloudAuth.login(id, pw)
        : auth.login(id, pw)
      if (user) nav('/dashboard')
      else setError('受験者IDまたはパスワードが正しくありません。')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(`ログインを確認できませんでした: ${message}`)
    } finally {
      setLoading(false)
    }
  }

  return <div className="login-page"><div className="login-panel">
    <p className="eyebrow">AVIATION CBT / TEST EDITION</p>
    <h1>学びを、操縦する。</h1>
    <p className="lead">航空大学校受験生向け<br/>CBT模試プラットフォーム</p>
    <p className="hint">管理者アカウントでログインすると管理画面へ移動します。</p>
    <form onSubmit={login}>
      <label>受験者ID<input value={id} onChange={event => setId(event.target.value)} autoComplete="username"/></label>
      <label>パスワード<input type="password" value={pw} onChange={event => setPw(event.target.value)} autoComplete="current-password"/></label>
      {error && <p className="error">{error}</p>}
      <button className="primary full" disabled={loading}>{loading ? '確認中' : 'ログインする'}</button>
    </form>
    {!isSupabaseConfigured && <p className="hint">開発用アカウント：test-user / test1234、管理者：admin / admin1234</p>}
  </div></div>
}
function Dashboard() { const user=auth.current()!; const existing=storage.results(user.id).some(result=>result.examId===exam.id); const activeSession=storage.getSession(); const inProgress=activeSession?.userId===user.id && activeSession.examId===exam.id && activeSession.expiresAt>Date.now(); const publishedExams=storage.publishedExams(); return <Layout user={user} title="模試を選択"><section className="intro"><p className="eyebrow">AVAILABLE EXAM / {exam.period}</p><h2>{exam.name}</h2><p className="muted">{exam.subject}　/　全{exam.questionCount}問　/　制限時間 {exam.durationMinutes}分</p></section><section className="summary-grid"><div><strong>{exam.questionCount}</strong><span>問題数</span></div><div><strong>{exam.durationMinutes}<small>分</small></strong><span>制限時間</span></div><div><strong>{exam.questionCount*exam.pointsPerQuestion}<small>点</small></strong><span>満点</span></div></section><div className="notice"><h3>受験前に確認してください</h3><ul><li>開始後はタイマーが作動し、制限時間になると自動提出されます。</li><li>ブラウザを閉じると受験状況が失われる可能性があります。</li><li>同じ模試の受験は月1回までです。</li></ul></div><div className="actions">{existing?<><span className="completed-badge">今月は受験済みです</span><Link className="secondary" to="/history">結果を確認する</Link></>:inProgress?<><span className="completed-badge">受験中です</span><Link className="primary" to={`/exam/${exam.id}/take`}>受験を再開する →</Link></>:<Link className="primary" to={`/exam/${exam.id}/instructions`}>受験を開始する <span>→</span></Link>}<Link className="secondary" to="/history">受験履歴を見る</Link></div>{publishedExams.length>0&&<section className="published-exams"><h2>公開中の模試</h2>{publishedExams.map(item=>{const itemExisting=storage.results(user.id).some(result=>result.examId===item.exam.id);const itemSession=storage.getSession();const itemInProgress=itemSession?.userId===user.id&&itemSession.examId===item.exam.id&&itemSession.expiresAt>Date.now();return <article className="published-exam" key={item.exam.id}><div><strong>{item.exam.name}</strong><span>{item.exam.period} / 全{item.questions.length}問 / 制限時間 {item.exam.durationMinutes}分</span></div>{itemExisting?<span className="completed-badge">受験済み</span>:itemInProgress?<Link className="primary" to={`/exam/${item.exam.id}/take`}>受験を再開する →</Link>:<Link className="primary" to={`/exam/${item.exam.id}/instructions`}>受験する →</Link>}</article>})}</section>}</Layout> }
type Palette = { id: string; label: string; className: string }
const palettes: Palette[] = [
  { id: 'standard', label: '標準配色', className: 'palette-standard' },
  { id: 'cream', label: '文字色：黒　背景色：クリーム', className: 'palette-cream' },
  { id: 'black', label: '文字色：白　背景色：黒', className: 'palette-black' },
  { id: 'yellow', label: '文字色：黒　背景色：黄', className: 'palette-yellow' },
  { id: 'blue', label: '文字色：紺　背景色：白', className: 'palette-blue' },
  { id: 'cyan', label: '文字色：黒　背景色：ライトシアン', className: 'palette-cyan' }
]
function PaletteModal({ palette, setPalette, onClose }: { palette: string; setPalette: (id: string) => void; onClose: () => void }) { return <div className="palette-overlay"><section className="palette-modal" role="dialog" aria-labelledby="palette-title"><h2 id="palette-title">配色設定</h2><div className="palette-modal-body"><p>画面の配色を選択してください。</p><div className="palette-options">{palettes.map(item=><button key={item.id} className={`${item.className} ${palette===item.id?'active':''}`} onClick={()=>setPalette(item.id)}>{item.label}</button>)}</div><button className="palette-close" onClick={onClose}>閉じる</button></div></section></div> }
function HelpModal({ onClose }: { onClose: () => void }) { return <div className="help-overlay"><section className="help-window" role="dialog" aria-labelledby="help-title"><div className="help-head" id="help-title">ヘルプ</div><div className="help-content"><h1>{exam.name}（体験版）</h1><p>この試験は {exam.questionCount} 問で構成されており、制限時間は {exam.durationMinutes} 分です。</p><p>右下の「開始」ボタンをクリックして試験を開始してください。</p><h2>試験画面の操作について</h2><h3>問題の移動</h3><p>画面左側の問題番号をクリックすると、該当する問題へ移動できます。</p><h3>回答方法</h3><p>選択肢をクリックして回答します。回答は自動的に保存されます。</p><h3>見直しについて</h3><p>後で確認したい問題には「後で見直す」を設定できます。</p><h3>キーボード操作</h3><ul><li>数字キー 1〜4：選択肢を選択</li><li>左右矢印キー：前後の問題へ移動</li></ul><h2>注意事項</h2><ul><li>残り時間が0になると自動的に提出されます。</li><li>試験中はブラウザの戻るボタンを使用しないでください。</li><li>試験終了後、採点結果は画面に表示されません。</li></ul></div><div className="help-footer"><button onClick={onClose}>試験に戻る</button></div></section></div> }
function LegacyInstructions() { const nav=useNavigate(); const [ok,setOk]=useState(false); const [palette,setPalette]=useState('standard'); const [settingsOpen,setSettingsOpen]=useState(false); const [helpOpen,setHelpOpen]=useState(false); return <div className={`instruction-terminal ${palettes.find(p=>p.id===palette)?.className||''}`}><section className="instruction-window"><div className="instruction-head"><span>試験：{exam.name}（体験版）</span><b>受験者名：{auth.current()!.displayName}</b></div><div className="instruction-body"><div className="instruction-content"><h1>{exam.name}（体験版）</h1><p>この試験は {exam.questionCount} 問で構成されており、制限時間は {exam.durationMinutes} 分です。</p><p>下方の「開始」ボタンをクリックして試験を開始してください。</p><h2>受験にあたっての注意事項</h2><ul><li>開始後はタイマーが作動し、制限時間になると自動提出されます。</li><li>問題番号を選択すると、自由に問題を移動できます。</li><li>見直したい問題には、見直しフラグを付けられます。</li><li>ブラウザを閉じたり、戻るボタンを使用したりしないでください。</li><li>未回答の問題があっても提出できます。</li></ul><h2>試験情報</h2><dl><dt>科目</dt><dd>{exam.subject}</dd><dt>問題数</dt><dd>{exam.questionCount}問（各10点）</dd><dt>制限時間</dt><dd>{exam.durationMinutes}分</dd></dl><label className="instruction-check"><input type="checkbox" checked={ok} onChange={e=>setOk(e.target.checked)}/> 注意事項を確認しました</label></div></div><div className="instruction-footer"><button className="gear-button" aria-label="配色設定" onClick={()=>setSettingsOpen(true)}>⚙</button><span className="footer-divider">│</span><button className="help-button" aria-label="ヘルプ" onClick={()=>setHelpOpen(true)}>?</button><button disabled={!ok} onClick={()=>nav(`/exam/${exam.id}/confirm`)}>開始</button></div></section>{settingsOpen&&<PaletteModal palette={palette} setPalette={setPalette} onClose={()=>setSettingsOpen(false)}/>} {helpOpen&&<HelpModal onClose={()=>setHelpOpen(false)}/>}</div> }
function LegacyStartConfirmation() { const nav=useNavigate(); const user=auth.current()!; const begin=()=>{const now=Date.now();storage.saveSession({examId:exam.id,userId:user.id,answers:questions.map(q=>({questionId:q.id,markedForReview:false,startedAt:now})),currentIndex:0,startedAt:now,expiresAt:now+exam.durationMinutes*60000});nav(`/exam/${exam.id}/take`)}; return <div className="confirmation-page"><section className="confirmation-window" role="dialog" aria-labelledby="confirmation-title"><h1 id="confirmation-title">試験内容の確認</h1><div className="confirmation-body"><div className="confirmation-info"><p><span>ログインID：</span>{user.id}</p><p><span>受験者名：</span>{user.displayName}</p><p><span>試験名：</span>{exam.name}（体験版）</p><p><span>実施年月：</span>{exam.period}</p><p><span>言語：</span>Japanese</p></div><p className="confirmation-message">上記の内容が正しければ「確認」を、<br/>誤りがあれば「キャンセル」をクリックしてください。</p><div className="confirmation-actions"><button className="confirm-button" onClick={begin}>✓&nbsp; 確認</button><button className="cancel-button" onClick={()=>nav(`/exam/${exam.id}/instructions`)}>×&nbsp; キャンセル</button></div></div></section></div> }
function createResult(session: ExamSession, type: 'manual'|'timeout'): ExamResult { const answers=session.answers; const correct=answers.filter((answer,index)=>answer.choiceId===questions[index].correctChoiceId).length; const categories=[...new Set(questions.map(q=>q.category))].map(category=>{const categoryQuestions=questions.filter(q=>q.category===category); const categoryCorrect=categoryQuestions.filter(question=>answers[questions.indexOf(question)].choiceId===question.correctChoiceId).length; return {category,correct:categoryCorrect,total:categoryQuestions.length,percentage:Math.round(categoryCorrect/categoryQuestions.length*100)} }); return {id:`result-${Date.now()}`,examId:exam.id,examPeriod:exam.period,userId:session.userId,answers,score:correct*exam.pointsPerQuestion,correctCount:correct,unansweredCount:answers.filter(a=>!a.choiceId).length,submittedAt:Date.now(),startedAt:session.startedAt,submissionType:type,categories} }
function LegacyTake() { const nav=useNavigate(); const [session,setSession]=useState<ExamSession|null>(storage.getSession()); const [now,setNow]=useState(Date.now()); const [submitting,setSubmitting]=useState(false); const [palette,setPalette]=useState('standard'); const [settingsOpen,setSettingsOpen]=useState(false); const [helpOpen,setHelpOpen]=useState(false); const p=useParams(); const q=session?questions[session.currentIndex]:null; useEffect(()=>{if(!session||session.examId!==p.examId){nav('/dashboard');return} const timer=window.setInterval(()=>setNow(Date.now()),1000); return ()=>clearInterval(timer)},[session,p.examId,nav]); useEffect(()=>{if(!storage.getSession())return; const lockBackNavigation=()=>window.history.pushState(null,'',window.location.href); const warnBeforeLeaving=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}; window.history.pushState(null,'',window.location.href); window.addEventListener('popstate',lockBackNavigation); window.addEventListener('beforeunload',warnBeforeLeaving); return()=>{window.removeEventListener('popstate',lockBackNavigation);window.removeEventListener('beforeunload',warnBeforeLeaving)}},[p.examId]); const submit=(type:'manual'|'timeout')=>{if(!session||submitting)return;setSubmitting(true);const result=createResult(session,type);storage.saveResult(result);nav(`/results/${result.id}`)};useEffect(()=>{if(session&&now>=session.expiresAt)submit('timeout')},[now]); if(!session||!q)return null; const remaining=session.expiresAt-now; const update=(patch:Partial<Answer>)=>{const next={...session,answers:session.answers.map((a,i)=>i===session.currentIndex?{...a,...patch,answeredAt:patch.choiceId?Date.now():a.answeredAt}:a)};setSession(next);storage.saveSession(next)}; const answer=session.answers[session.currentIndex]; return <><Layout user={auth.current()!}><div className="exam-screen"><div className="exam-head"><div><p className="exam-product">設問：{session.currentIndex+1}</p><h1>セクション：体験版</h1></div><div className={`timer ${remaining<300000?'warning':''}`}><span>◷ 残り時間：</span><strong>{fmt(remaining)}</strong></div></div><div className="exam-greenbar"><span>試験：{exam.name}（体験版）</span><b>受験者名：{auth.current()!.displayName}</b></div><div className="exam-toolbar"></div><div className="exam-layout"><aside className="question-nav"><h3>設問一覧</h3><p className="nav-note">問題を選択</p><div className="number-grid">{questions.map((item,i)=><button key={item.id} className={`${i===session.currentIndex?'current ':''}${session.answers[i].choiceId?'answered ':''}${session.answers[i].markedForReview?'review':''}`} onClick={()=>{const next={...session,currentIndex:i};setSession(next);storage.saveSession(next)}}>{i+1}</button>)}</div><p className="legend"><span className="dot answered"></span>解答済み　<span className="dot review"></span>見直し</p><button className="secondary full" onClick={()=>submit('manual')} disabled={submitting}>試験を終了する</button></aside><section className="question"><div className="question-meta"><span>問題 {session.currentIndex+1}</span></div><h2>{q.questionText}</h2><div className="choices">{q.choices.map(c=><button key={c.id} className={answer.choiceId===c.id?'selected':''} onClick={()=>update({choiceId:c.id})}><span>{c.id}</span>{c.text}</button>)}</div><label className="review-check"><input type="checkbox" checked={answer.markedForReview} onChange={e=>update({markedForReview:e.target.checked})}/> 後で見直す</label><div className="question-actions"><button className="secondary" disabled={session.currentIndex===0} onClick={()=>{const next={...session,currentIndex:session.currentIndex-1};setSession(next);storage.saveSession(next)}}>戻る</button>{session.currentIndex<questions.length-1?<button className="primary" onClick={()=>{const next={...session,currentIndex:session.currentIndex+1};setSession(next);storage.saveSession(next)}}>次へ</button>:<button className="primary" onClick={()=>submit('manual')} disabled={submitting}>終了</button>}</div></section></div><div className="exam-footer"><span className="footer-tools"><button className="footer-gear" aria-label="配色設定" onClick={()=>setSettingsOpen(true)}>⚙</button><i></i><button className="footer-help" aria-label="ヘルプ" onClick={()=>setHelpOpen(true)}>?</button></span><span className="flag-footer">⚑</span></div></div></Layout>{settingsOpen&&<PaletteModal palette={palette} setPalette={setPalette} onClose={()=>setSettingsOpen(false)}/>} {helpOpen&&<HelpModal onClose={()=>setHelpOpen(false)}/>}</> }
function LegacySubmit() { const nav=useNavigate(); const session=storage.getSession(); if(!session)return <Navigate to="/dashboard" replace/>; const unanswered=session.answers.filter(a=>!a.choiceId).length; const confirm=()=>{const result=createResult(session,'manual');storage.saveResult(result);nav(`/results/${result.id}`)}; return <Layout user={auth.current()!} title="提出確認"><div className="instruction"><h2>回答を提出しますか？</h2><p>提出後は回答を変更できません。内容を確認してから提出してください。</p><div className="summary-grid"><div><strong>{session.answers.length-unanswered}</strong><span>回答済み</span></div><div><strong>{unanswered}</strong><span>未回答</span></div><div><strong>{session.answers.filter(a=>a.markedForReview).length}</strong><span>見直し</span></div></div>{unanswered>0&&<p className="error">未回答の問題が{unanswered}問あります。このまま提出できます。</p>}<div className="actions"><button className="secondary" onClick={()=>nav(`/exam/${exam.id}/take`)}>試験に戻る</button><button className="primary" onClick={confirm}>回答を提出する</button></div></div></Layout> }
function LegacyResults() { const user=auth.current()!; const result=storage.result(useParams().resultId!,user.id); if(!result)return <Navigate to="/dashboard" replace/>; return <div className="completion-terminal"><section className="completion-window"><header><span>CBT体験版</span><span>{exam.name}</span><span>受験者：{user.id}</span></header><div className="completion-title">試験終了</div><div className="completion-body"><div className="completion-icon">✓</div><h1>お疲れ様でした。</h1><p className="completion-copy">試験は終了しました。<br/>採点結果は運営側で確認後、必要に応じてご案内します。</p><div className="completion-divider"></div><p className="completion-note">この画面を閉じても問題ありません。</p><Link className="completion-exit" to="/dashboard">終了</Link></div><footer>試験システム　|　{exam.period}</footer></section></div> }
function History(){const user=auth.current()!;const results=storage.results(user.id);return <Layout user={user} title="受験履歴"><p className="muted">受験履歴を確認できます。</p>{results.length===0?<div className="empty">まだ受験履歴がありません。<br/><Link to="/dashboard">模試を受験する</Link></div>:<div className="history-table"><div className="history-row history-head"><span>受験日</span><span>模試名</span><span>受験状況</span></div>{results.map(r=><div className="history-row history-private" key={r.id}><span>{new Date(r.submittedAt).toLocaleString('ja-JP')}</span><span>{exam.name}</span><strong>受験済み</strong></div>)}</div>}</Layout>}
function AdminLogin() {
  const nav = useNavigate()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const login = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    const ok = await adminAuth.loginAsync(id, pw)
    setLoading(false)
    if (ok) nav('/admin')
    else setError('管理者IDまたはパスワードが正しくありません。')
  }
  const sendRecovery = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) {
      setError('パスワード再設定にはSupabaseの設定が必要です。')
      return
    }
    if (!id.trim()) {
      setError('管理者ID（メールアドレス）を入力してください。')
      return
    }
    setLoading(true)
    setError('')
    const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(id.trim(), {
      redirectTo: window.location.origin
    })
    setLoading(false)
    if (recoveryError) setError(recoveryError.message)
    else setMessage('登録されている場合、パスワード再設定メールを送信しました。メール内のリンクを開いて新しいパスワードを設定してください。')
  }
  return <div className="login-page admin-login"><div className="login-panel">
    <p className="eyebrow">AVIATION CBT / ADMIN</p>
    <h1>{recoveryMode ? 'パスワード再設定' : '管理者ログイン'}</h1>
    <p className="lead">{recoveryMode ? '管理者メールアドレスに再設定リンクを送信します。' : '受験結果の確認・分析'}</p>
    {recoveryMode ? <form onSubmit={sendRecovery}>
      <label>管理者ID（メールアドレス）<input type="email" required value={id} onChange={event => setId(event.target.value)} autoComplete="username"/></label>
      {error && <p className="error">{error}</p>}
      {message && <p className="admin-feedback">{message}</p>}
      <button className="primary full" disabled={loading}>{loading ? '送信中…' : '再設定メールを送信'}</button>
      <button className="admin-recovery-link" type="button" onClick={() => { setRecoveryMode(false); setError(''); setMessage('') }}>ログインに戻る</button>
    </form> : <form onSubmit={login}>
      <label>管理者ID<input value={id} onChange={event => setId(event.target.value)} autoComplete="username"/></label>
      <label>パスワード<input type="password" value={pw} onChange={event => setPw(event.target.value)} autoComplete="current-password"/></label>
      {error && <p className="error">{error}</p>}
      <button className="primary full" disabled={loading}>{loading ? '確認中…' : 'ログインする'}</button>
      {isSupabaseConfigured && <button className="admin-recovery-link" type="button" onClick={() => { setRecoveryMode(true); setError('') }}>パスワードを忘れた場合</button>}
    </form>}
    {!isSupabaseConfigured && <p className="hint">開発用アカウント：admin / admin1234</p>}
  </div></div>
}
const adminRecoveryFlag = 'aviation-cbt-admin-password-recovery'
function AdminRecoveryRedirect() {
  const nav = useNavigate()
  useEffect(() => {
    if (!supabase) return
    const urlHasRecoveryType = new URLSearchParams(window.location.search).get('type') === 'recovery'
      || new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
    if (urlHasRecoveryType) {
      sessionStorage.setItem(adminRecoveryFlag, 'true')
      nav('/admin/reset-password', { replace: true })
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') {
        sessionStorage.setItem(adminRecoveryFlag, 'true')
        nav('/admin/reset-password', { replace: true })
      }
    })
    return () => subscription.unsubscribe()
  }, [nav])
  return null
}
function AdminPasswordReset() {
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    const client = supabase
    if (!client) {
      setError('Supabaseの設定が必要です。')
      setLoading(false)
      return
    }
    const checkSession = async () => {
      if (sessionStorage.getItem(adminRecoveryFlag) !== 'true') {
        if (active) setError('有効な再設定リンクから開いてください。')
        setLoading(false)
        return
      }
      const { data, error: sessionError } = await client.auth.getSession()
      if (!active) return
      if (sessionError) setError(sessionError.message)
      else if (!data.session) setError('再設定セッションの有効期限が切れています。もう一度メールを送信してください。')
      else {
        const { data: userData, error: userError } = await client.auth.getUser()
        if (!active) return
        if (userError) setError(userError.message)
        else if (userData.user?.app_metadata?.role !== 'admin') setError('この再設定リンクは管理者アカウント用ではありません。')
        else {
          setError('')
          setReady(true)
        }
      }
      setLoading(false)
    }
    const { data: { subscription } } = client.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') {
        sessionStorage.setItem(adminRecoveryFlag, 'true')
        setLoading(true)
        window.setTimeout(() => { void checkSession() }, 0)
      }
    })
    void checkSession()
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    if (password.length < 12) {
      setError('パスワードは12文字以上で設定してください。')
      return
    }
    if (password !== confirmation) {
      setError('確認用パスワードが一致しません。')
      return
    }
    setLoading(true)
    setError('')
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }
    sessionStorage.removeItem(adminRecoveryFlag)
    setReady(false)
    setMessage('パスワードを変更しました。新しいパスワードでログインしてください。')
    await adminAuth.logout()
    setLoading(false)
  }
  return <div className="login-page admin-login"><div className="login-panel">
    <p className="eyebrow">AVIATION CBT / ADMIN</p>
    <h1>新しいパスワード</h1>
    {loading && !ready ? <p className="muted">再設定リンクを確認しています…</p> : ready ? <form onSubmit={submit}>
      <label>新しいパスワード<input type="password" required minLength={12} value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password"/></label>
      <label>新しいパスワード（確認）<input type="password" required minLength={12} value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="new-password"/></label>
      <p className="hint">12文字以上を設定してください。</p>
      {error && <p className="error">{error}</p>}
      <button className="primary full" disabled={loading}>{loading ? '変更中…' : 'パスワードを変更'}</button>
    </form> : <>
      {error && <p className="error">{error}</p>}
      {message && <p className="admin-feedback">{message}</p>}
      <Link className="primary full admin-reset-login-link" to="/admin/login">管理者ログインへ</Link>
    </>}
  </div></div>
}
function AdminAccountSettings() {
  const [currentEmail, setCurrentEmail] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase) {
        setError('Supabaseの設定が必要です。')
        return
      }
      const { data, error: userError } = await supabase.auth.getUser()
      if (!active) return
      if (userError) setError(userError.message)
      else if (data.user?.app_metadata?.role !== 'admin') setError('管理者セッションを確認できません。再ログインしてください。')
      else setCurrentEmail(data.user.email || '')
    }
    void load()
    return () => { active = false }
  }, [])
  const updateCredentials = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    const email = newEmail.trim()
    if (!email && !newPassword) {
      setError('新しいメールアドレスまたはパスワードを入力してください。')
      return
    }
    if (newPassword && newPassword.length < 12) {
      setError('新しいパスワードは12文字以上で設定してください。')
      return
    }
    if (newPassword && newPassword !== confirmation) {
      setError('確認用パスワードが一致しません。')
      return
    }
    setLoading(true)
    setError('')
    setMessage('')
    const { data, error: userError } = await supabase.auth.getUser()
    if (userError || data.user?.app_metadata?.role !== 'admin') {
      setError(userError?.message || '管理者セッションを確認できません。再ログインしてください。')
      setLoading(false)
      return
    }
    const updates: { email?: string; password?: string } = {}
    if (email && email !== currentEmail) updates.email = email
    if (newPassword) updates.password = newPassword
    if (Object.keys(updates).length === 0) {
      setError('変更内容がありません。')
      setLoading(false)
      return
    }
    const { error: updateError } = await supabase.auth.updateUser(updates)
    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }
    setNewEmail('')
    setNewPassword('')
    setConfirmation('')
    setMessage(updates.email && updates.password
      ? 'パスワードを変更しました。メールアドレスは確認完了後に切り替わります。'
      : updates.email
        ? 'メールアドレスの変更確認メールを送信しました。確認が完了するまでは現在のメールアドレスでログインしてください。'
        : 'パスワードを変更しました。次回から新しいパスワードでログインしてください。')
    setLoading(false)
  }
  return <div className="admin-page"><AdminHeader/><main>
    <Link className="admin-back-link" to="/admin">← 管理者トップ</Link>
    <p className="eyebrow">ADMIN CONSOLE / ACCOUNT</p>
    <h1>管理者アカウント設定</h1>
    <p className="muted">現在のログイン情報を変更します。新しいパスワードはここで入力し、チャットには送らないでください。</p>
    <section className="exam-import-panel admin-account-panel">
      <form className="admin-account-form" onSubmit={updateCredentials}>
        <label>現在の管理者ID（メールアドレス）<input value={currentEmail} readOnly/></label>
        <label>新しい管理者ID（メールアドレス）<input type="email" value={newEmail} onChange={event => setNewEmail(event.target.value)} autoComplete="email"/></label>
        <label>新しいパスワード<input type="password" minLength={12} value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password"/></label>
        <label>新しいパスワード（確認）<input type="password" minLength={12} value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="new-password"/></label>
        <p className="hint">変更する項目だけ入力してください。メール変更は確認メールの承認後に反映されます。パスワードは12文字以上です。</p>
        {error && <p className="error">{error}</p>}
        {message && <p className="admin-feedback">{message}</p>}
        <button className="primary" disabled={loading}>{loading ? '更新中…' : '変更を保存'}</button>
      </form>
    </section>
  </main></div>
}
type CandidateProfile = { id: string; candidate_id: string; display_name: string; contact_email: string | null; is_active: boolean; created_at: string }
function AdminCandidates() {
  const [profiles, setProfiles] = useState<CandidateProfile[]>([])
  const [candidateId, setCandidateId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [emailDrafts, setEmailDrafts] = useState<Record<string, string>>({})
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const load = async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('candidate_profiles')
      .select('id,candidate_id,display_name,contact_email,is_active,created_at')
      .order('created_at', { ascending: false })
    if (error) setMessage(error.message)
    else {
      const nextProfiles = data || []
      setProfiles(nextProfiles)
      setEmailDrafts(Object.fromEntries(nextProfiles.map(profile => [profile.id, profile.contact_email || ''])))
    }
  }
  useEffect(() => { void load() }, [])
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    setLoading(true)
    setMessage('')
    const { error } = await supabase.functions.invoke('admin-candidate', {
      body: { action: 'create', candidateId, displayName, contactEmail, password, isActive: true }
    })
    setLoading(false)
    if (error) {
      setMessage(error.message)
      return
    }
    setCandidateId('')
    setDisplayName('')
    setContactEmail('')
    setPassword('')
    setMessage('受験者アカウントを作成しました。')
    void load()
  }
  const updateProfile = async (profile: CandidateProfile, updates: { isActive?: boolean; password?: string; contactEmail?: string }) => {
    if (!supabase) return
    const { error } = await supabase.functions.invoke('admin-candidate', {
      body: {
        action: 'update',
        id: profile.id,
        candidateId: profile.candidate_id,
        displayName: profile.display_name,
        contactEmail: updates.contactEmail ?? profile.contact_email,
        isActive: updates.isActive ?? profile.is_active,
        password: updates.password
      }
    })
    setMessage(error ? error.message : '受験者情報を更新しました。')
    if (!error) void load()
  }
  const resetPassword = async (profile: CandidateProfile) => {
    const nextPassword = window.prompt(`${profile.candidate_id} の新しいパスワード（8文字以上）`)
    if (nextPassword) await updateProfile(profile, { password: nextPassword })
  }
  return <div className="admin-page"><AdminHeader/><main>
    <Link className="admin-back-link" to="/admin">← トップに戻る</Link>
    <p className="eyebrow">ADMIN CONSOLE / CANDIDATES</p>
    <h1>受験者アカウント管理</h1>
    <p className="muted">受験者IDはログイン用、メールアドレスは連絡用です。メールアドレスは任意で登録できます。</p>
    {!isSupabaseConfigured ? <div className="notice">Supabaseの環境変数が未設定です。.env.localを設定してから利用してください。</div> : <>
      <section className="exam-import-panel">
        <h2>新しい受験者を登録</h2>
        <form className="exam-form-grid" onSubmit={save}>
          <label>受験者ID<input required minLength={4} maxLength={40} pattern="[A-Za-z0-9_-]+" value={candidateId} onChange={event => setCandidateId(event.target.value)}/></label>
          <label>表示名<input required value={displayName} onChange={event => setDisplayName(event.target.value)}/></label>
          <label>メールアドレス<input type="email" value={contactEmail} onChange={event => setContactEmail(event.target.value)}/></label>
          <label>初期パスワード<input required minLength={8} type="password" value={password} onChange={event => setPassword(event.target.value)}/></label>
          <button className="primary" disabled={loading}>{loading ? '登録中…' : '受験者を登録'}</button>
        </form>
        {message && <p className="admin-feedback">{message}</p>}
      </section>
      <section className="managed-exams">
        <h2>受験者一覧</h2>
        {profiles.length === 0 ? <div className="empty">受験者アカウントはまだありません。</div> : profiles.map(profile => <article className="managed-exam candidate-profile-row" key={profile.id}>
          <div><strong>{profile.candidate_id}</strong><span>{profile.display_name} / 登録 {new Date(profile.created_at).toLocaleDateString('ja-JP')}</span></div>
          <label className="candidate-email-field">メールアドレス<input type="email" value={emailDrafts[profile.id] ?? ''} onChange={event => setEmailDrafts(current => ({ ...current, [profile.id]: event.target.value }))}/></label>
          <b className={profile.is_active ? 'status-published' : 'status-unpublished'}>{profile.is_active ? '有効' : '無効'}</b>
          <div className="managed-exam-actions">
            <button onClick={() => void updateProfile(profile, { contactEmail: emailDrafts[profile.id] || '' })}>メールを保存</button>
            <button onClick={() => void resetPassword(profile)}>パスワード再設定</button>
            <button onClick={() => void updateProfile(profile, { isActive: !profile.is_active })}>{profile.is_active ? '無効にする' : '有効にする'}</button>
          </div>
        </article>)}
      </section>
    </>}
  </main></div>
}
function AdminGuard({children}:{children:React.ReactNode}){return adminAuth.isAuthenticated()?<>{children}</>:<Navigate to="/admin/login" replace/>}
function useAdminContactEmails() {
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.from('candidate_profiles').select('candidate_id,contact_email').then(({ data, error: queryError }) => {
      if (!active) return
      if (queryError) {
        setError(queryError.message)
        return
      }
      setEmails(Object.fromEntries((data || []).map(profile => [profile.candidate_id, profile.contact_email || ''])))
    })
    return () => { active = false }
  }, [])
  return { emails, error }
}
type ExamContent = { exam: Exam; questions: Question[] }
const getExamContent = (examId: string | undefined, includeUnpublished = false): ExamContent | null => {
  if (!examId) return null
  if (examId === exam.id) return { exam, questions }
  const managed = storage.exams().find(item => item.exam.id === examId && (includeUnpublished || item.status === 'published'))
  return managed ? { exam: managed.exam, questions: managed.questions } : null
}
const createDynamicResult = (session: ExamSession, content: ExamContent, type: 'manual' | 'timeout'): ExamResult => {
  const answers = session.answers
  const correct = answers.filter((answer, index) => answer.choiceId === content.questions[index].correctChoiceId).length
  const categories = [...new Set(content.questions.map(question => question.category))].map(category => {
    const categoryQuestions = content.questions.filter(question => question.category === category)
    const categoryCorrect = categoryQuestions.filter(question => answers[content.questions.indexOf(question)].choiceId === question.correctChoiceId).length
    return { category, correct: categoryCorrect, total: categoryQuestions.length, percentage: Math.round(categoryCorrect / categoryQuestions.length * 100) }
  })
  return { id: `result-${Date.now()}`, examId: content.exam.id, examPeriod: content.exam.period, userId: session.userId, answers, questionSnapshot: content.questions.map(({ id, questionText, choices }) => ({ id, questionText, choices })), score: correct * content.exam.pointsPerQuestion, correctCount: correct, unansweredCount: answers.filter(answer => !answer.choiceId).length, submittedAt: Date.now(), startedAt: session.startedAt, submissionType: type, categories }
}
function Instructions() { const nav=useNavigate(); const {examId}=useParams(); const content=getExamContent(examId); const [ok,setOk]=useState(false); if(!content)return <Navigate to="/dashboard" replace/>; return <div className="instruction-terminal"><section className="instruction-window"><div className="instruction-head"><span>試験：{content.exam.name}（体験版）</span><b>受験者名：{auth.current()!.displayName}</b></div><div className="instruction-body"><div className="instruction-content"><h1>{content.exam.name}（体験版）</h1><p>この試験は {content.questions.length} 問で構成されており、制限時間は {content.exam.durationMinutes} 分です。</p><p>下方の「開始」ボタンをクリックして試験を開始してください。</p><h2>受験にあたっての注意事項</h2><ul><li>開始後はタイマーが作動し、制限時間になると自動提出されます。</li><li>問題番号を選択すると、自由に問題を移動できます。</li><li>見直したい問題には、見直しフラグを付けられます。</li><li>ブラウザを閉じたり、戻るボタンを使用したりしないでください。</li><li>未回答の問題があっても提出できます。</li></ul><h2>試験情報</h2><dl><dt>科目</dt><dd>{content.exam.subject}</dd><dt>問題数</dt><dd>{content.questions.length}問</dd><dt>制限時間</dt><dd>{content.exam.durationMinutes}分</dd></dl><label className="instruction-check"><input type="checkbox" checked={ok} onChange={event=>setOk(event.target.checked)}/> 注意事項を確認しました</label></div></div><div className="instruction-footer"><button disabled={!ok} onClick={()=>nav(`/exam/${content.exam.id}/confirm`)}>開始</button></div></section></div> }
function StartConfirmation() {
  const nav = useNavigate()
  const { examId } = useParams()
  const content = getExamContent(examId)
  const user = auth.current()!
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  if (!content) return <Navigate to="/dashboard" replace />
  const begin = async () => {
    if (starting) return
    setStarting(true)
    setError('')
    const now = Date.now()
    try {
      const session = await storage.startExam({
        examId: content.exam.id,
        userId: user.id,
        answers: content.questions.map(question => ({ questionId: question.id, markedForReview: false, startedAt: now })),
        currentIndex: 0,
        startedAt: now,
        expiresAt: now + content.exam.durationMinutes * 60000
      })
      nav(`/exam/${content.exam.id}/take`)
      if (session.startedAt !== now) storage.saveSession(session)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(message.includes('already been submitted') ? 'この模試は受験済みです。再受験できません。' : `受験を開始できませんでした: ${message}`)
      setStarting(false)
    }
  }
  return <div className="confirmation-page"><section className="confirmation-window" role="dialog" aria-labelledby="confirmation-title"><h1 id="confirmation-title">試験内容の確認</h1><div className="confirmation-body"><div className="confirmation-info"><p><span>ログインID：</span>{user.id}</p><p><span>受験者名：</span>{user.displayName}</p><p><span>試験名：</span>{content.exam.name}（体験版）</p><p><span>実施年月：</span>{content.exam.period}</p><p><span>言語：</span>Japanese</p></div><p className="confirmation-message">上記の内容が正しければ「確認」を、<br/>誤りがあれば「キャンセル」をクリックしてください。</p>{error&&<p className="error">{error}</p>}<div className="confirmation-actions"><button className="confirm-button" onClick={()=>void begin()} disabled={starting}>{starting?'開始中…':'✓　確認'}</button><button className="cancel-button" onClick={()=>nav(`/exam/${content.exam.id}/instructions`)}>×&nbsp; キャンセル</button></div></div></section></div>
}
function Take() {
  const nav = useNavigate()
  const { examId } = useParams()
  const content = getExamContent(examId)
  const [session, setSession] = useState<ExamSession | null>(storage.getSession())
  const [now, setNow] = useState(Date.now())
  const [submitting, setSubmitting] = useState(false)
  const [submissionError, setSubmissionError] = useState('')
  if (!content) return <Navigate to="/dashboard" replace />
  const question = session ? content.questions[session.currentIndex] : null
  useEffect(() => {
    if (!session || session.examId !== content.exam.id) {
      nav('/dashboard')
      return
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [session, content.exam.id, nav])
  const submit = async (type: 'manual' | 'timeout') => {
    if (!session || submitting) return
    setSubmitting(true)
    setSubmissionError('')
    const result = createDynamicResult(session, content, type)
    try {
      await storage.saveResult(result)
      nav(`/results/${result.id}`)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setSubmissionError(`提出を保存できませんでした: ${message}`)
      setSubmitting(false)
    }
  }
  useEffect(() => {
    if (session && now >= session.expiresAt && !submissionError) void submit('timeout')
  }, [now, submissionError])
  if (!session || !question) return null
  const remaining = session.expiresAt - now
  const answer = session.answers[session.currentIndex]
  const update = (patch: Partial<Answer>) => {
    const next = {
      ...session,
      answers: session.answers.map((item, index) => index === session.currentIndex
        ? { ...item, ...patch, answeredAt: patch.choiceId ? Date.now() : item.answeredAt }
        : item)
    }
    setSession(next)
    storage.saveSession(next)
  }
  const moveTo = (index: number) => {
    const next = { ...session, currentIndex: index }
    setSession(next)
    storage.saveSession(next)
  }
  return <Layout user={auth.current()!}><div className="exam-screen"><div className="exam-head"><div><p className="exam-product">設問：{session.currentIndex + 1}</p><h1>セクション：体験版</h1></div><div className={`timer ${remaining < 300000 ? 'warning' : ''}`}><span>◷ 残り時間：</span><strong>{fmt(remaining)}</strong></div></div><div className="exam-greenbar"><span>試験：{content.exam.name}（体験版）</span><b>受験者名：{auth.current()!.displayName}</b></div><div className="exam-layout"><aside className="question-nav"><h3>設問一覧</h3><div className="number-grid">{content.questions.map((item, index) => <button key={item.id} className={`${index === session.currentIndex ? 'current ' : ''}${session.answers[index].choiceId ? 'answered ' : ''}${session.answers[index].markedForReview ? 'review' : ''}`} onClick={() => moveTo(index)}>{index + 1}</button>)}</div><p className="legend"><span className="dot answered"></span>解答済み　<span className="dot review"></span>見直し</p><button className="secondary full" onClick={() => void submit('manual')} disabled={submitting}>試験を終了する</button></aside><section className="question"><div className="question-meta"><span>問題 {session.currentIndex + 1}</span></div><h2>{question.questionText}</h2><div className="choices">{question.choices.map(choice => <button key={choice.id} className={answer.choiceId === choice.id ? 'selected' : ''} onClick={() => update({ choiceId: choice.id })}><span>{choice.id}</span>{choice.text}</button>)}</div><label className="review-check"><input type="checkbox" checked={answer.markedForReview} onChange={event => update({ markedForReview: event.target.checked })}/> 後で見直す</label><div className="question-actions"><button className="secondary" disabled={session.currentIndex === 0} onClick={() => moveTo(session.currentIndex - 1)}>戻る</button>{session.currentIndex < content.questions.length - 1 ? <button className="primary" onClick={() => moveTo(session.currentIndex + 1)}>次へ</button> : <button className="primary" onClick={() => void submit('manual')} disabled={submitting}>終了</button>}</div>{submissionError && <p className="error">{submissionError}</p>}</section></div></div></Layout>
}
function Submit() {
  const nav = useNavigate()
  const { examId } = useParams()
  const content = getExamContent(examId)
  const session = storage.getSession()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  if (!content || !session) return <Navigate to="/dashboard" replace />
  const unanswered = session.answers.filter(answer => !answer.choiceId).length
  const confirm = async () => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const result = createDynamicResult(session, content, 'manual')
      await storage.saveResult(result)
      nav(`/results/${result.id}`)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(`提出を保存できませんでした: ${message}`)
      setSubmitting(false)
    }
  }
  return <Layout user={auth.current()!} title="提出確認"><div className="instruction"><h2>回答を提出しますか？</h2><p>提出後は回答を変更できません。内容を確認してから提出してください。</p><div className="summary-grid"><div><strong>{session.answers.length - unanswered}</strong><span>回答済み</span></div><div><strong>{unanswered}</strong><span>未回答</span></div><div><strong>{session.answers.filter(answer => answer.markedForReview).length}</strong><span>見直し</span></div></div>{error && <p className="error">{error}</p>}<div className="actions"><button className="secondary" onClick={() => nav(`/exam/${content.exam.id}/take`)}>試験に戻る</button><button className="primary" onClick={() => void confirm()} disabled={submitting}>{submitting ? '提出中…' : '回答を提出する'}</button></div></div></Layout>
}
function Results() { const user=auth.current()!; const result=storage.result(useParams().resultId!,user.id); if(!result)return <Navigate to="/dashboard" replace/>; const content=getExamContent(result.examId,true); return <div className="completion-terminal"><section className="completion-window"><header><span>CBT体験版</span><span>{content?.exam.name||result.examId}</span><span>受験者：{user.id}</span></header><div className="completion-title">試験終了</div><div className="completion-body"><div className="completion-icon">✓</div><h1>お疲れ様でした。</h1><p className="completion-copy">試験は終了しました。<br/>採点結果は運営側で確認後、必要に応じてご案内します。</p><div className="completion-divider"></div><p className="completion-note">この画面を閉じても問題ありません。</p><Link className="completion-exit" to="/dashboard">終了</Link></div><footer>試験システム　|　{result.examPeriod}</footer></section></div> }
function AdminHeader(){const nav=useNavigate();const unread=adminNotifications.unreadResultIds().length;return <header><strong>AVIATION CBT / ADMIN</strong><nav><Link to="/admin">新着結果{unread>0&&<b className="admin-unread-count">{unread}</b>}</Link><Link to="/admin/exams">模試作成</Link><Link to="/admin/students">生徒一覧</Link><Link to="/admin/candidates">受験者管理</Link><Link to="/admin/settings">アカウント設定</Link><span>管理者</span><button className="link-button" onClick={()=>{void adminAuth.logout();nav('/admin/login')}}>ログアウト</button></nav></header>}
function AdminInbox() {
  const [results, setResults] = useState(storage.allResults())
  const [syncError, setSyncError] = useState('')
  const unreadIds = new Set(adminNotifications.unreadResultIds())
  const { emails, error } = useAdminContactEmails()
  const nav = useNavigate()
  useEffect(() => {
    if (!supabase) return
    let active = true
    let pending = false
    const refresh = async () => {
      if (pending) return
      pending = true
      try {
        await storage.loadCloudResults()
        if (active) {
          setResults(storage.allResults())
          setSyncError('')
        }
      } catch (reason) {
        if (active) setSyncError(reason instanceof Error ? reason.message : String(reason))
      } finally {
        pending = false
      }
    }
    void refresh()
    const interval = window.setInterval(() => void refresh(), 30_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])
  return <div className="admin-page"><AdminHeader/><main>
    <p className="eyebrow">ADMIN CONSOLE</p>
    <h1>管理者トップ</h1>
    <p className="muted">提出された回答と受験者情報を確認できます。採点はこの画面では行いません。</p>
    <nav className="admin-dashboard-links" aria-label="管理者メニュー">
      <Link to="/admin"><strong>新着の回答</strong><span>{unreadIds.size}件の未確認回答</span></Link>
      <Link to="/admin/exams"><strong>模試作成・配信管理</strong><span>CSV取込と公開状態を管理</span></Link>
      <Link to="/admin/students"><strong>受験者別の回答</strong><span>受験者IDごとに回答を確認</span></Link>
    </nav>
    <section className="admin-inbox-section">
      <h2>提出一覧</h2>
      <p className="muted">回答を選ぶと、受験者別の回答一覧に移動します。</p>
      {syncError && <p className="error">回答を同期できませんでした: {syncError}</p>}
      {error && <p className="error">メールアドレスを取得できませんでした: {error}</p>}
      {results.length === 0 ? <div className="empty">まだ提出はありません。</div> : <div className="admin-inbox">
        {results.map(result => <button className={`admin-inbox-item ${unreadIds.has(result.id) ? 'unread' : ''}`} key={result.id} onClick={() => {
          adminNotifications.markResultAsRead(result.id)
          nav(`/admin/students?candidateId=${encodeURIComponent(result.userId)}`)
        }}>
          <span className="admin-inbox-status">{unreadIds.has(result.id) ? '未確認' : '確認済み'}</span>
          <strong>{result.userId}</strong>
          <span>{emails[result.userId] || 'メール未登録'}</span>
          <span>{result.examPeriod || exam.period}</span>
          <span>{new Date(result.submittedAt).toLocaleString('ja-JP')}</span>
        </button>)}
      </div>}
    </section>
  </main></div>
}
const parseExamCsv = (csv: string, managedExam: Exam): Question[] => {
  const source = csv.replace(/^\uFEFF/, '').trim()
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        field += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (character === ',' && !quoted) {
      row.push(field)
      field = ''
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && source[index + 1] === '\n') index += 1
      row.push(field)
      if (row.some(value => value.trim())) rows.push(row)
      row = []
      field = ''
    } else {
      field += character
    }
  }
  if (quoted) throw new Error('CSVの引用符が閉じられていません。')
  if (field || row.length) {
    row.push(field)
    if (row.some(value => value.trim())) rows.push(row)
  }
  if (rows.length < 2) throw new Error('CSVにヘッダーと1問以上のデータが必要です。')
  const headers = rows[0].map(value => value.trim())
  const required = ['id', 'subject', 'category', 'questionText', 'choiceA', 'choiceB', 'choiceC', 'choiceD', 'correctChoiceId', 'explanation']
  const missing = required.filter(header => !headers.includes(header))
  if (missing.length > 0) throw new Error(`CSVに必要な列がありません: ${missing.join(', ')}`)
  const value = (columns: string[], name: string) => columns[headers.indexOf(name)]?.trim() || ''
  const ids = new Set<string>()
  return rows.slice(1).map((columns, index) => {
    if (columns.length !== headers.length) throw new Error(`${index + 2}行目の列数がヘッダーと一致しません。`)
    const id = value(columns, 'id')
    const choices = ['choiceA', 'choiceB', 'choiceC', 'choiceD'].map(name => value(columns, name))
    const correctChoiceId = value(columns, 'correctChoiceId').toUpperCase()
    if (!id || ids.has(id)) throw new Error(`${index + 2}行目の問題IDが空、または重複しています。`)
    if (choices.some(choice => !choice) || !correctChoiceId || !['A', 'B', 'C', 'D'].includes(correctChoiceId)) throw new Error(`${index + 2}行目の選択肢または正解が不正です。`)
    if (!value(columns, 'subject') || !value(columns, 'category') || !value(columns, 'questionText')) throw new Error(`${index + 2}行目の問題文情報が不足しています。`)
    ids.add(id)
    return { id: `Q-${managedExam.period}-${id}`, examId: managedExam.id, subject: value(columns, 'subject'), category: value(columns, 'category'), questionText: value(columns, 'questionText'), choices: choices.map((text, choiceIndex) => ({ id: String.fromCharCode(65 + choiceIndex), text })), correctChoiceId, explanation: value(columns, 'explanation'), difficulty: 2, points: managedExam.pointsPerQuestion, createdYearMonth: managedExam.period, version: 1, sourceType: 'original', isAiGenerated: false, reviewStatus: 'draft', status: 'unpublished' }
  })
}
function LegacyAdminExams(){const [managedExams,setManagedExams]=useState(storage.exams());const [name,setName]=useState('');const [period,setPeriod]=useState('2026-11');const [subject,setSubject]=useState('総合基礎テスト');const [duration,setDuration]=useState('15');const [points,setPoints]=useState('10');const [csv,setCsv]=useState('');const [message,setMessage]=useState('');const nav=useNavigate();const importCsv=()=>{try{const draftExam={id:`EXAM-${period}`,name:name||`航空大学校 CBTテスト模試 ${period.replace('-', '年')}月号`,period,subject,questionCount:csv.trim().split(/\r?\n/).filter(Boolean).length-1,durationMinutes:Number(duration),pointsPerQuestion:Number(points),passingScore:0};const questions=parseExamCsv(csv,draftExam);const managedExam:ManagedExam={exam:{...draftExam,questionCount:questions.length},questions,status:'draft',updatedAt:Date.now()};void storage.saveExam(managedExam);setManagedExams(storage.exams());setMessage(`${questions.length}問を「公開待ち」で作成しました。`)}catch(error){setMessage(error instanceof Error?error.message:'CSVの読み込みに失敗しました。')}};return <div className="admin-page"><AdminHeader/><main><Link className="admin-back-link" to="/admin">← トップに戻る</Link><p className="eyebrow">ADMIN CONSOLE / EXAMS</p><h1>模試作成・配信管理</h1><p className="muted">CSVから次月の模試を作成し、公開待ち・確認中・公開・非公開を切り替えます。</p><section className="exam-import-panel"><h2>CSVから新しい模試を作成</h2><div className="exam-form-grid"><label>模試名<input value={name} onChange={event=>setName(event.target.value)}/></label><label>対象月<input type="month" value={period} onChange={event=>setPeriod(event.target.value)}/></label><label>科目<input value={subject} onChange={event=>setSubject(event.target.value)}/></label><label>制限時間（分）<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)}/></label><label>1問の点数<input type="number" min="1" value={points} onChange={event=>setPoints(event.target.value)}/></label></div><p className="csv-help">CSV列: id,subject,category,questionText,choiceA,choiceB,choiceC,choiceD,correctChoiceId,explanation</p><textarea value={csv} onChange={event=>setCsv(event.target.value)} placeholder="id,subject,category,questionText,choiceA,choiceB,choiceC,choiceD,correctChoiceId,explanation&#10;001,数学基礎,割合,問題文,10,20,30,40,C,解説"/><div className="actions"><label className="csv-file">CSVファイルを選択<input type="file" accept=".csv,text/csv" onChange={event=>{const file=event.target.files?.[0];if(file){const reader=new FileReader();reader.onload=()=>setCsv(String(reader.result||''));reader.readAsText(file,'UTF-8')}}}/></label><button className="primary" onClick={importCsv} disabled={!csv.trim()}>模試を作成</button></div>{message&&<p className="admin-feedback">{message}</p>}</section><section className="managed-exams"><h2>模試の配信状態</h2>{managedExams.length===0?<div className="empty">まだ作成された模試はありません。</div>:managedExams.map(item=><article className={`managed-exam ${item.status==='published'?'is-published':''}`} key={item.exam.id}><div><strong>{item.exam.name}</strong><span>{item.exam.period} / {item.questions.length}問 / 更新 {new Date(item.updatedAt).toLocaleString('ja-JP')}</span></div><b className={`status-${item.status}`}>{item.status==='draft'?'公開待ち':item.status==='review'?'確認中':item.status==='published'?'配信中':'非公開'}</b><div className="managed-exam-actions"><button onClick={()=>{void storage.updateExamStatus(item.exam.id,item.status==='published'?'unpublished':'published');setManagedExams(storage.exams())}}>{item.status==='published'?'公開をやめる':'公開する'}</button><button onClick={()=>{void storage.updateExamStatus(item.exam.id,'review');setManagedExams(storage.exams())}}>確認中にする</button></div></article>)}</section></main></div>}
const escapeCsvField = (value: string) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
const managedExamToCsv = (item: ManagedExam) => {
  const headers = ['id','subject','category','questionText','choiceA','choiceB','choiceC','choiceD','correctChoiceId','explanation']
  const rows = item.questions.map(question => [
    question.id.replace(`Q-${item.exam.period}-`, ''),
    question.subject,
    question.category,
    question.questionText,
    question.choices[0]?.text || '',
    question.choices[1]?.text || '',
    question.choices[2]?.text || '',
    question.choices[3]?.text || '',
    question.correctChoiceId,
    question.explanation
  ])
  return [headers, ...rows].map(row => row.map(value => escapeCsvField(value)).join(',')).join('\r\n')
}
function AdminExams() {
  const [managedExams,setManagedExams] = useState(storage.exams())
  const [name,setName] = useState('')
  const [period,setPeriod] = useState('2026-11')
  const [subject,setSubject] = useState('総合基礎テスト')
  const [duration,setDuration] = useState('15')
  const [points,setPoints] = useState('10')
  const [csv,setCsv] = useState('')
  const [message,setMessage] = useState('')
  const [editingId,setEditingId] = useState('')
  const [saving,setSaving] = useState(false)
  const resetForm = () => {
    setEditingId('')
    setName('')
    setPeriod('2026-11')
    setSubject('総合基礎テスト')
    setDuration('15')
    setPoints('10')
    setCsv('')
  }
  const beginReplacement = (item: ManagedExam) => {
    setEditingId(item.exam.id)
    setName(item.exam.name)
    setPeriod(item.exam.period)
    setSubject(item.exam.subject)
    setDuration(String(item.exam.durationMinutes))
    setPoints(String(item.exam.pointsPerQuestion))
    setCsv(managedExamToCsv(item))
    setMessage('')
  }
  const importCsv = async () => {
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const existing = managedExams.find(item => item.exam.id === editingId)
      const draftExam = {
        id: existing?.exam.id || `EXAM-${period}`,
        name: name || `航空大学校 CBTテスト模試 ${period.replace('-', '年')}月号`,
        period,
        subject,
        questionCount: 0,
        durationMinutes: Number(duration),
        pointsPerQuestion: Number(points),
        passingScore: 0
      }
      const questions = parseExamCsv(csv, draftExam)
      const managedExam: ManagedExam = {
        exam: { ...draftExam, questionCount: questions.length },
        questions,
        status: existing?.status || 'draft',
        updatedAt: Date.now()
      }
      await storage.saveExam(managedExam)
      setManagedExams(storage.exams())
      setMessage(existing ? `${questions.length}問に差し替えました。配信状態を維持しています。` : `${questions.length}問を「公開待ち」で作成しました。`)
      resetForm()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '模試の保存に失敗しました。')
    } finally {
      setSaving(false)
    }
  }
  const setExamStatus = async (id: string, status: ManagedExam['status']) => {
    setSaving(true)
    setMessage('')
    try {
      await storage.updateExamStatus(id, status)
      setManagedExams(storage.exams())
      setMessage(status === 'published' ? '模試を配信開始しました。' : status === 'unpublished' ? '模試の配信を停止しました。' : '模試の状態を更新しました。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '配信状態の保存に失敗しました。')
    } finally {
      setSaving(false)
    }
  }
  return <div className="admin-page"><AdminHeader/><main>
    <Link className="admin-back-link" to="/admin">← トップに戻る</Link>
    <p className="eyebrow">ADMIN CONSOLE / EXAMS</p>
    <h1>模試作成・配信管理</h1>
    <p className="muted">CSVから新しい模試を配信するか、既存の模試を差し替えます。</p>
    <section className="exam-import-panel">
      <h2>{editingId ? '既存の模試を差し替え' : 'CSVから新しい模試を作成'}</h2>
      {editingId && <p className="replacement-notice">差し替え先：{managedExams.find(item=>item.exam.id===editingId)?.exam.name}</p>}
      <div className="exam-form-grid">
        <label>模試名<input value={name} onChange={event=>setName(event.target.value)}/></label>
        <label>対象月<input type="month" value={period} onChange={event=>setPeriod(event.target.value)}/></label>
        <label>科目<input value={subject} onChange={event=>setSubject(event.target.value)}/></label>
        <label>制限時間（分）<input type="number" min="1" value={duration} onChange={event=>setDuration(event.target.value)}/></label>
        <label>1問の点数<input type="number" min="1" value={points} onChange={event=>setPoints(event.target.value)}/></label>
      </div>
      <p className="csv-help">CSV列: id,subject,category,questionText,choiceA,choiceB,choiceC,choiceD,correctChoiceId,explanation</p>
      <textarea value={csv} onChange={event=>setCsv(event.target.value)} placeholder="id,subject,category,questionText,choiceA,choiceB,choiceC,choiceD,correctChoiceId,explanation&#10;001,数学基礎,割合,問題文,10,20,30,40,C,解説"/>
      <div className="actions">
        <label className="csv-file">CSVファイルを選択<input type="file" accept=".csv,text/csv" onChange={event=>{const file=event.target.files?.[0];if(file){const reader=new FileReader();reader.onload=()=>setCsv(String(reader.result||''));reader.readAsText(file,'UTF-8')}}}/></label>
        <button className="primary" onClick={()=>void importCsv()} disabled={!csv.trim() || saving}>{saving?'保存中…':editingId?'模試を差し替え':'模試を作成'}</button>
        {editingId && <button className="secondary" onClick={resetForm} disabled={saving}>キャンセル</button>}
      </div>
      {message&&<p className="admin-feedback">{message}</p>}
    </section>
    <section className="managed-exams">
      <h2>模試の配信状態</h2>
      {managedExams.length===0?<div className="empty">まだ作成された模試はありません。</div>:managedExams.map(item=><article className={`managed-exam ${item.status==='published'?'is-published':''}`} key={item.exam.id}>
        <div><strong>{item.exam.name}</strong><span>{item.exam.period} / {item.questions.length}問 / 更新 {new Date(item.updatedAt).toLocaleString('ja-JP')}</span></div>
        <b className={`status-${item.status}`}>{item.status==='draft'?'公開待ち':item.status==='review'?'確認中':item.status==='published'?'配信中':'非公開'}</b>
        <div className="managed-exam-actions">
          <button onClick={()=>void setExamStatus(item.exam.id,item.status==='published'?'unpublished':'published')} disabled={saving}>{item.status==='published'?'公開をやめる':'公開する'}</button>
          <button onClick={()=>void setExamStatus(item.exam.id,'review')} disabled={saving}>確認中にする</button>
          <button onClick={()=>beginReplacement(item)} disabled={saving}>CSVで差し替え</button>
        </div>
      </article>)}
    </section>
  </main></div>
}
function Admin() {
  const results = storage.allResults()
  const students = [...new Set(results.map(result => result.userId))]
  const [searchParams] = useSearchParams()
  const requestedUser = searchParams.get('candidateId') || ''
  const [selectedUser, setSelectedUser] = useState(students.includes(requestedUser) ? requestedUser : students[0] || '')
  const { emails, error } = useAdminContactEmails()
  const studentResults = results.filter(result => result.userId === selectedUser)
  return <div className="admin-page"><AdminHeader/><main>
    <Link className="admin-back-link" to="/admin">← トップに戻る</Link>
    <p className="eyebrow">ADMIN CONSOLE / ANSWERS</p>
    <h1>受験者別の回答</h1>
    <p className="muted">回答内容を確認して手動で採点してください。この画面では採点・変更はできません。</p>
    {error && <p className="error">メールアドレスを取得できませんでした: {error}</p>}
    {students.length === 0 ? <div className="empty">まだ回答はありません。</div> : <div className="admin-layout">
      <aside className="student-folders">
        <h2>受験者ID</h2>
        {students.map(student => <button className={student === selectedUser ? 'selected' : ''} key={student} onClick={() => setSelectedUser(student)}>
          <strong>{student}</strong>
          <span>{emails[student] || 'メール未登録'}</span>
          <span>{results.filter(result => result.userId === student).length}件</span>
        </button>)}
      </aside>
      <section>
        <div className="admin-section-title">
          <div><h2>{selectedUser}</h2><span>{emails[selectedUser] || 'メール未登録'}</span></div>
          <span>{studentResults.length}件</span>
        </div>
        <div className="admin-months">
          {studentResults.map(result => {
            const content = getExamContent(result.examId, true)
            const questionsById = new Map((result.questionSnapshot || content?.questions || []).map(question => [question.id, question]))
            return <article className="admin-result" key={result.id}>
              <div className="admin-result-head">
                <div><strong>{result.examPeriod || exam.period}</strong><span>{new Date(result.submittedAt).toLocaleString('ja-JP')}</span></div>
                <span>{result.submissionType === 'timeout' ? '時間切れ提出' : '手動提出'}</span>
              </div>
              <details className="admin-answer-details">
                <summary>回答を表示（{result.answers.length}問）</summary>
                <ol className="admin-answer-list">
                  {result.answers.map((answer, index) => {
                    const question = questionsById.get(answer.questionId)
                    const choice = question?.choices.find(item => item.id === answer.choiceId)
                    return <li key={answer.questionId}>
                      <strong>問題 {index + 1}</strong>
                      <p>{question?.questionText || `問題ID: ${answer.questionId}`}</p>
                      <p className="admin-answer-choice">{answer.choiceId
                        ? `選択: ${choice ? `${choice.id}. ${choice.text}` : answer.choiceId}`
                        : '未回答'}</p>
                    </li>
                  })}
                </ol>
              </details>
            </article>
          })}
        </div>
      </section>
    </div>}
  </main></div>
}
function App() {
  const hashHasRecoveryType = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
  const queryHasRecoveryType = new URLSearchParams(window.location.search).get('type') === 'recovery'
  const isRecoveryLink = sessionStorage.getItem(adminRecoveryFlag) === 'true' || hashHasRecoveryType || queryHasRecoveryType
  const fallback = isRecoveryLink ? '/admin/reset-password' : auth.current() ? '/dashboard' : '/login'
  return <>
    <AdminRecoveryRedirect/>
    <Routes>
      <Route path="/login" element={auth.current() ? <Navigate to="/dashboard"/> : <Login/>}/>
      <Route path="/admin/login" element={adminAuth.isAuthenticated() ? <Navigate to="/admin"/> : <AdminLogin/>}/>
      <Route path="/admin/reset-password" element={<AdminPasswordReset/>}/>
      <Route path="/admin" element={<AdminGuard><AdminInbox/></AdminGuard>}/>
      <Route path="/admin/exams" element={<AdminGuard><AdminExams/></AdminGuard>}/>
      <Route path="/admin/students" element={<AdminGuard><Admin/></AdminGuard>}/>
      <Route path="/admin/candidates" element={<AdminGuard><AdminCandidates/></AdminGuard>}/>
      <Route path="/admin/settings" element={<AdminGuard><AdminAccountSettings/></AdminGuard>}/>
      <Route path="/dashboard" element={<Guard><Dashboard/></Guard>}/>
      <Route path="/exam/:examId/instructions" element={<Guard><Instructions/></Guard>}/>
      <Route path="/exam/:examId/confirm" element={<Guard><StartConfirmation/></Guard>}/>
      <Route path="/exam/:examId/take" element={<Guard><Take/></Guard>}/>
      <Route path="/exam/:examId/submit" element={<Guard><Submit/></Guard>}/>
      <Route path="/results/:resultId" element={<Guard><Results/></Guard>}/>
      <Route path="/history" element={<Guard><History/></Guard>}/>
      <Route path="*" element={<Navigate to={fallback} replace/>}/>
    </Routes>
  </>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><App/></BrowserRouter></React.StrictMode>)
