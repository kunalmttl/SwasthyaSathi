# Local public-health pilot

1. On a fresh database apply `schema.sql`; then apply `migrations/001_public_health.sql` on fresh or existing databases.
2. Set `HEALTH_WORKER_KEY`, `WHATSAPP_APP_SECRET`, and `CRON_SECRET` in the deployment. Share the worker key with the authorized pilot publisher. This is a single trusted operator credential.
3. Open `/health-worker` and enter a confirmed session's pincode, district, state, date, and venue. Keep the returned notice ID. Enter that same ID and location to reschedule it. For an outbreak, enter the district, state, report date, authority's action, and official source link.
4. Send a WhatsApp voice note asking for a vaccination session and saying the pincode. The response uses the earliest confirmed session in that pincode. General schedule replies refer to the official national schedule. Audio asks for a pincode if one is missing. Supported pilot reply languages are Odia, Hindi, and English.
5. Send `alerts 751001` (replace with the intended pincode) for session alerts. For district alerts share location through the existing WhatsApp flow and send `alerts on`. Send `alerts off` to stop both. Changing the pincode by command clears the saved district and state so an old district cannot receive alerts.
6. Run `npm test`. Use an existing Meta test sender and a Gemini project with billing disabled for a handset rehearsal. Avoid real patient data in the free-tier demo.

## Outbound rollout

Leave both template variables blank to use free service replies. The jobs send a plain-text notice only while the recipient's WhatsApp service window is active. An alert command or voice message starts or refreshes the pilot's tracking for that window. The job uses a one-hour margin before the 24-hour window expires. Messages outside the window need approved templates and may be billed by Meta, so use that mode only with explicit cost approval. Session template parameters are date, venue, pincode, and source link. Outbreak parameters are district, date, recommended action, and source link.

The existing Vercel jobs dispatch daily. A session reminder is eligible within three calendar days. A rescheduled future session can update previous recipients on the next run while eligible to receive messages. Outbreak notices are eligible for seven days after the report date. A delivery with uncertain network status remains pending for operator reconciliation to avoid automatic duplicate sends.

- [Gemini pricing and free tiers](https://ai.google.dev/gemini-api/docs/pricing)
- [WhatsApp Business Platform pricing](https://business.whatsapp.com/products/platform-pricing)
- [Government outbreak reports](https://www.idsp.mohfw.gov.in/index4.php?lang=1&level=0&lid=3689&linkid=406)
