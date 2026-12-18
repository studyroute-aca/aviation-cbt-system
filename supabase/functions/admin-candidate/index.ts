import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Server is not configured.' }, 500)

  const adminClient = createClient(supabaseUrl, serviceRoleKey)
  const authHeader = request.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Authentication is required.' }, 401)

  const token = authHeader.replace('Bearer ', '')
  const { data: { user }, error: userError } = await adminClient.auth.getUser(token)
  if (userError || user?.app_metadata?.role !== 'admin') return json({ error: 'Administrator access is required.' }, 403)

  try {
    const body = await request.json() as {
      action: 'create' | 'update'
      id?: string
      candidateId: string
      displayName: string
      contactEmail?: string | null
      password?: string
      isActive: boolean
    }
    const candidateId = body.candidateId.trim()
    const displayName = body.displayName.trim()
    const contactEmail = body.contactEmail?.trim() || null
    if (!/^[A-Za-z0-9_-]{4,40}$/.test(candidateId)) return json({ error: '受験者IDは4〜40文字の英数字、ハイフン、アンダースコアで入力してください。' }, 400)
    if (!displayName) return json({ error: '表示名を入力してください。' }, 400)
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: 'メールアドレスの形式が正しくありません。' }, 400)
    if (body.action === 'create' && (!body.password || body.password.length < 8)) return json({ error: 'パスワードは8文字以上で入力してください。' }, 400)

    const syntheticEmail = `${candidateId.toLowerCase()}@candidate.aviation-cbt.invalid`
    let userId = body.id
    if (body.action === 'create') {
      const { data, error } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        password: body.password,
        email_confirm: true,
        app_metadata: { role: 'candidate' },
        user_metadata: { candidate_id: candidateId, display_name: displayName }
      })
      if (error) return json({ error: error.message }, 400)
      userId = data.user.id
    } else if (!userId) {
      return json({ error: '更新対象が指定されていません。' }, 400)
    } else if (body.password) {
      const { error } = await adminClient.auth.admin.updateUserById(userId, { password: body.password })
      if (error) return json({ error: error.message }, 400)
    }

    const profile = {
      id: userId,
      candidate_id: candidateId,
      display_name: displayName,
      is_active: body.isActive
    }
    const profileData = body.contactEmail === undefined
      ? profile
      : { ...profile, contact_email: contactEmail }
    const { error: profileError } = await adminClient.from('candidate_profiles').upsert(profileData)
    if (profileError) return json({ error: profileError.message }, 400)
    if (body.action === 'update' && !body.isActive) {
      await adminClient.auth.admin.updateUserById(userId, { ban_duration: '876000h' })
    } else if (body.action === 'update' && body.isActive) {
      await adminClient.auth.admin.updateUserById(userId, { ban_duration: 'none' })
    }
    return json({ ok: true })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'リクエストを処理できませんでした。' }, 400)
  }
})
