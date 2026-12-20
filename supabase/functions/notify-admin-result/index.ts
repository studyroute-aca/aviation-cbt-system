import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? ''
const corsHeaders = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'POST is required.' }, 405)

  const origin = request.headers.get('Origin')
  if (origin && origin !== allowedOrigin) return json({ error: 'Origin is not allowed.' }, 403)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const resendApiKey = Deno.env.get('RESEND_API_KEY')
  const resendFromEmail = Deno.env.get('RESEND_FROM_EMAIL')
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !resendFromEmail || !allowedOrigin) {
    return json({ error: 'Email notification is not configured.' }, 503)
  }

  const authHeader = request.headers.get('Authorization')
  const token = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return json({ error: 'Authentication is required.' }, 401)

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })
  const { data: { user }, error: userError } = await adminClient.auth.getUser(token)
  if (userError || user?.app_metadata?.role !== 'candidate') {
    return json({ error: 'Candidate authentication is required.' }, 403)
  }

  let body: { resultId?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'A valid JSON request body is required.' }, 400)
  }
  if (typeof body.resultId !== 'string' || body.resultId.length < 1 || body.resultId.length > 200) {
    return json({ error: 'A valid result ID is required.' }, 400)
  }

  const { data: result, error: resultError } = await adminClient
    .from('exam_results')
    .select('id')
    .eq('id', body.resultId)
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (resultError) return json({ error: 'The submitted result could not be verified.' }, 500)
  if (!result) return json({ error: 'The submitted result was not found.' }, 404)

  const { data: usersData, error: usersError } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (usersError) return json({ error: 'Administrator email addresses could not be loaded.' }, 500)
  const recipients = usersData.users
    .filter(admin => admin.app_metadata?.role === 'admin' && admin.email)
    .map(admin => admin.email!)
  if (recipients.length === 0) return json({ error: 'No administrator email address is configured.' }, 503)

  const { error: claimError } = await adminClient.from('exam_result_notification_attempts')
    .insert({ result_id: result.id, status: 'sending' })
  if (claimError?.code === '23505') {
    const { data: existing, error: existingError } = await adminClient
      .from('exam_result_notification_attempts')
      .select('status')
      .eq('result_id', result.id)
      .maybeSingle()
    if (existingError) return json({ error: 'Notification status could not be checked.' }, 500)
    if (existing?.status !== 'failed') return json({ ok: true, duplicate: true })
    const { data: retry, error: retryError } = await adminClient
      .from('exam_result_notification_attempts')
      .update({ status: 'sending', updated_at: new Date().toISOString() })
      .eq('result_id', result.id)
      .eq('status', 'failed')
      .select('result_id')
      .maybeSingle()
    if (retryError) return json({ error: 'Notification retry could not be started.' }, 500)
    if (!retry) return json({ ok: true, duplicate: true })
  } else if (claimError) {
    return json({ error: 'Notification could not be queued.' }, 500)
  }

  const markFailed = async () => {
    const { error } = await adminClient.from('exam_result_notification_attempts')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('result_id', result.id)
    if (error) console.error('Could not mark the notification as failed:', error)
  }

  const emailResponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: resendFromEmail,
      to: recipients,
      subject: '新しい模試の回答が提出されました',
      text: '新しい模試の回答が提出されました。管理者画面にログインして回答一覧を確認してください。',
      html: `<p>新しい模試の回答が提出されました。</p><p><a href="${allowedOrigin.replace(/\/$/, '')}/admin/login">管理者画面にログインして回答一覧を確認してください。</a></p>`
    })
  }).catch(async error => {
    await markFailed()
    console.error('Resend request failed:', error)
    return null
  })

  if (!emailResponse) return json({ error: 'The email provider could not be reached.' }, 502)
  if (!emailResponse.ok) {
    const details = await emailResponse.text()
    await markFailed()
    console.error('Resend rejected the notification:', details)
    return json({ error: 'The email provider rejected the notification.' }, 502)
  }

  const { error: sentError } = await adminClient.from('exam_result_notification_attempts')
    .update({ status: 'sent', updated_at: new Date().toISOString() })
    .eq('result_id', result.id)
  if (sentError) console.error('Notification sent but status update failed:', sentError)
  return json({ ok: true })
})
