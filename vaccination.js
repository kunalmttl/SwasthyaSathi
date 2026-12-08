import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import fetch from 'node-fetch';
import { getSupabaseClient } from './db.js';
import { sendVaccinationList } from './onboarding.js';

const VACCINATION_API_TEMPLATE =
  'https://cdn-api.co-vin.in/api/v5/appointment/sessions/public/calendarByPin?pincode={pincode}&date={date}';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Fetches all users who have a pincode and groups them by that pincode.
 * @returns {Promise<Map<string, object[]>>}
 */
export async function getUsersGroupedByPincode() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    console.error('Supabase client not configured.');
    return new Map();
  }

  const { data, error } = await supabase
    .from('users')
    .select('phone_number, pincode')
    .not('pincode', 'is', null);

  if (error) {
    console.error('Error fetching user data:', error.message);
    return new Map();
  }

  const usersByPincode = new Map();
  for (const user of data) {
    if (!usersByPincode.has(user.pincode)) {
      usersByPincode.set(user.pincode, []);
    }
    usersByPincode.get(user.pincode).push(user);
  }
  return usersByPincode;
}

/**
 * Fetches vaccination session data for a given pincode and date from CoWIN v5 API.
 * @param {string} pincode - The 6-digit pincode.
 * @param {string} date - The date in DD-MM-YYYY format.
 * @returns {Promise<object|null>}
 */
export async function fetchVaccinationSessions(pincode, date) {
  const apiUrl = VACCINATION_API_TEMPLATE.replace('{pincode}', encodeURIComponent(pincode)).replace(
    '{date}',
    encodeURIComponent(date)
  );
  try {
    const response = await fetch(apiUrl, { headers: { 'User-Agent': 'SwasthyaSathiApp/1.0' } });
    if (!response.ok) throw new Error(`API responded with status ${response.status}`);
    const data = await response.json();
    if (!data.centers || data.centers.length === 0) return null;

    const firstCenter = data.centers[0];
    return {
      pincode: firstCenter.pincode,
      state: firstCenter.state_name,
      district: firstCenter.district_name,
      centers: data.centers.map(center => ({
        name: center.name,
        address: center.address,
        timing: `${center.from} - ${center.to}`,
        purpose: center.sessions?.[0]?.uip_session_category || 'General Vaccination'
      }))
    };
  } catch (err) {
    console.error(`Request failed for pincode ${pincode}:`, err.message);
    return null;
  }
}

/**
 * Main function to run the entire vaccination alert process.
 * @returns {Promise<{ok: boolean, date: string, pincodesChecked: number, notificationsSent: number}>}
 */
export async function sendVaccinationAlerts() {
  console.log('Starting vaccination alert process...');
  let notificationsSent = 0;

  const date = new Date()
    .toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    .replace(/\//g, '-');
  console.log(`Checking for drives on date: ${date}`);

  const usersByPincode = await getUsersGroupedByPincode();
  if (usersByPincode.size === 0) {
    console.log('No users with pincodes found. Exiting.');
    return { ok: true, date, pincodesChecked: 0, notificationsSent: 0 };
  }

  console.log(`Found users in ${usersByPincode.size} unique pincode(s).`);

  for (const [pincode, users] of usersByPincode.entries()) {
    console.log(`\n--- Checking pincode: ${pincode} (for ${users.length} user(s))`);
    const sessionData = await fetchVaccinationSessions(pincode, date);

    if (sessionData) {
      console.log(`  Found ${sessionData.centers.length} centers. Preparing to notify users.`);
      for (const user of users) {
        const res = await sendVaccinationList(user.phone_number, sessionData);
        if (res) notificationsSent += 1;
        await delay(1000);
      }
    } else {
      console.log(`  No vaccination data found for Pincode: ${pincode}`);
    }
  }

  console.log('\nVaccination alert process finished.');
  return { ok: true, date, pincodesChecked: usersByPincode.size, notificationsSent };
}

// Execute only when run directly from CLI
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  sendVaccinationAlerts();
}
