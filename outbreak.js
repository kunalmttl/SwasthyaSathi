import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { getSupabaseClient } from './db.js';
import { sendOutbreakList } from './onboarding.js';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Fetches all users who have a state defined and groups them by that state.
 * @returns {Promise<Map<string, object[]>>}
 */
export async function getUsersGroupedByState() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    console.error('Supabase client not configured.');
    return new Map();
  }

  const { data, error } = await supabase
    .from('users')
    .select('phone_number, state')
    .not('state', 'is', null);

  if (error) {
    console.error('Error fetching user data:', error.message);
    return new Map();
  }

  const usersByState = new Map();
  for (const user of data) {
    if (!usersByState.has(user.state)) {
      usersByState.set(user.state, []);
    }
    usersByState.get(user.state).push(user);
  }
  return usersByState;
}

/**
 * Fetches all active outbreak records for a specific state.
 * @param {string} state
 * @returns {Promise<object[]|null>}
 */
export async function fetchActiveOutbreaksByState(state) {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('public_outbreaks')
    .select('*')
    .eq('state', state)
    .neq('status', 'Ended');

  if (error) {
    console.error(`Error fetching outbreaks for ${state}:`, error.message);
    return null;
  }
  return data;
}

/**
 * Main function to run the entire outbreak alert process.
 * @returns {Promise<{ok: boolean, statesChecked: number, notificationsSent: number}>}
 */
export async function sendOutbreakAlerts() {
  console.log('Starting outbreak alert process...');
  let notificationsSent = 0;

  const usersByState = await getUsersGroupedByState();
  if (usersByState.size === 0) {
    console.log('No users with state information found. Exiting.');
    return { ok: true, statesChecked: 0, notificationsSent: 0 };
  }

  console.log(`Found users in ${usersByState.size} unique state(s).`);

  for (const [state, users] of usersByState.entries()) {
    console.log(`\n--- Checking state: ${state} (for ${users.length} user(s))`);
    const outbreaks = await fetchActiveOutbreaksByState(state);

    if (outbreaks && outbreaks.length > 0) {
      console.log(`  Found ${outbreaks.length} active outbreak(s). Preparing to notify users.`);
      const outbreakData = { state, outbreaks };

      for (const user of users) {
        const res = await sendOutbreakList(user.phone_number, outbreakData);
        if (res) notificationsSent += 1;
        await delay(1000);
      }
    } else {
      console.log(`  No active outbreaks found for ${state}.`);
    }
  }

  console.log('\nOutbreak alert process finished.');
  return { ok: true, statesChecked: usersByState.size, notificationsSent };
}

// Execute only when run directly from CLI
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  sendOutbreakAlerts();
}
