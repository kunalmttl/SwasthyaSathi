// db.js
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

let cachedClient = null;
let cachedSignature = null;

/**
 * Returns a configured Supabase client or null if environment variables are missing.
 */
export function getSupabaseClient() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY)?.trim();

  if (!url || !key) {
    return null;
  }

  const signature = `${url}|${key}`;
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = createClient(url, key);
    cachedSignature = signature;
  }
  return cachedClient;
}

export const supabase = getSupabaseClient();

/**
 * Checks whether Supabase is configured and reachable.
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
export async function checkDatabaseHealth() {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_KEY' };
  }
  try {
    const { error } = await client.from('users').select('id').limit(1);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Get user by phone (returns null if not found)
export async function getUserByPhone(phone) {
  const client = getSupabaseClient();
  if (!client) {
    console.error('getUserByPhone error: Supabase client not configured');
    return null;
  }
  const { data, error } = await client
    .from('users')
    .select('*')
    .eq('phone_number', phone)
    .maybeSingle();
  if (error) {
    console.error('getUserByPhone error', error);
    return null;
  }
  return data;
}

// Create a minimal user row for onboarding
export async function createUserForOnboarding(phone) {
  const client = getSupabaseClient();
  if (!client) {
    console.error('createUserForOnboarding error: Supabase client not configured');
    return null;
  }
  const now = new Date().toISOString();
  const payload = {
    phone_number: phone,
    onboarding_step: 'start',
    preferred_channel: 'whatsapp',
    created_at: now,
    last_active: now
  };
  const { data, error } = await client
    .from('users')
    .insert([payload])
    .select();
  if (error) {
    console.error('createUserForOnboarding error', error);
    return null;
  }
  return data?.[0] ?? null;
}

// Update user by phone
export async function updateUserByPhone(phone, updates) {
  const client = getSupabaseClient();
  if (!client) {
    console.error('updateUserByPhone error: Supabase client not configured');
    return null;
  }
  const payload = {
    ...updates,
    last_active: new Date().toISOString()
  };
  const { data, error } = await client
    .from('users')
    .update(payload)
    .eq('phone_number', phone)
    .select();
  if (error) {
    console.error('updateUserByPhone error', error);
    return null;
  }
  return data?.[0] ?? null;
}

// Save chat log (useful)
export async function saveChatLog(user_id, message_in, message_out) {
  const client = getSupabaseClient();
  if (!client) {
    console.error('saveChatLog error: Supabase client not configured');
    return null;
  }
  const { data, error } = await client
    .from('chat_history')
    .insert([{ user_id, message_in, message_out }]);
  if (error) console.error('saveChatLog error', error);
  return data;
}

/**
 * Deletes a user from the 'users' table.
 * @param {string} phone The user's phone number.
 * @returns {Promise<boolean>} True if deletion was successful, false otherwise.
 */
export async function deleteUserByPhone(phone) {
  const client = getSupabaseClient();
  if (!client) {
    console.error('deleteUserByPhone error: Supabase client not configured');
    return false;
  }
  const { error } = await client
    .from('users')
    .delete()
    .eq('phone_number', phone);

  if (error) {
    console.error('deleteUserByPhone error', error);
    return false;
  }

  console.log(`Successfully deleted user with phone number: ${phone}`);
  return true;
}
