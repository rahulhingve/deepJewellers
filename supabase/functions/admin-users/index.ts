// Optional Supabase Edge Function: `admin-users`
// Deploy in 30 seconds directly inside Supabase Dashboard -> Edge Functions -> New Function -> Paste & Deploy!
// Allows Super Admin to create new shop users and reset passwords via official Supabase Admin API
// without EVER exposing service_role keys in the desktop/mobile app.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization') || '';
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: profile } = await adminClient
      .from('dj_user_profiles')
      .select('role, email, is_active')
      .eq('user_id', userData.user.id)
      .single();

    if (!profile || profile.role !== 'super_admin' || !profile.is_active) {
      return new Response(JSON.stringify({ error: 'Forbidden: Super Admin required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create_user') {
      const username = String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const email = String(body.email || `${username}@deepjewellers.app`).trim().toLowerCase();
      const password = String(body.password || '');
      const displayName = String(body.displayName || 'M/s. Deep Jewellers').trim();
      const role = body.role === 'super_admin' ? 'super_admin' : 'shop_owner';

      if (!username || password.length < 6) {
        return new Response(JSON.stringify({ error: 'Valid username and 6+ char password required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { username, displayName, role },
      });
      if (createErr || !created.user) {
        return new Response(JSON.stringify({ error: createErr?.message || 'Create failed' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.from('dj_user_profiles').upsert({
        user_id: created.user.id,
        username,
        email,
        display_name: displayName,
        role,
        shop_id: 'deep-jewellers',
        is_active: true,
      });

      await adminClient.from('dj_admin_logs').insert({
        shop_id: 'deep-jewellers',
        admin_user_id: userData.user.id,
        admin_email: profile.email,
        action: 'USER_CREATE',
        target_id: created.user.id,
        target_label: `${username} (${email})`,
        reason: String(body.reason || 'Created shop account'),
      });

      return new Response(JSON.stringify({ ok: true, userId: created.user.id, username, email }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reset_password') {
      const targetUserId = String(body.targetUserId || '');
      const newPassword = String(body.newPassword || '');
      if (!targetUserId || newPassword.length < 6) {
        return new Response(JSON.stringify({ error: 'Target user and 6+ char password required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: updErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
        password: newPassword,
        email_confirm: true,
      });
      if (updErr) {
        return new Response(JSON.stringify({ error: updErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.from('dj_admin_logs').insert({
        shop_id: 'deep-jewellers',
        admin_user_id: userData.user.id,
        admin_email: profile.email,
        action: 'PASSWORD_RESET',
        target_id: targetUserId,
        target_label: String(body.targetLabel || targetUserId),
        reason: String(body.reason || 'Password reset by Super Admin'),
      });

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
