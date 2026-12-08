# ASHA worker portal

Apply the migrations in order, including `002_asha_portal.sql`. Create a Supabase Auth email/password account for each authorized worker and provision the corresponding record as a database administrator.

```sql
INSERT INTO public.asha_workers (id, display_name, pincodes)
VALUES ('<auth user UUID>', 'Demo Worker', ARRAY['751001']);
```

Set `ASHA_PORTAL_ENABLED=true`, `ASHA_SUPABASE_PUBLIC_KEY` to the Supabase publishable (`sb_publishable_...`) or legacy anon key, and `WHATSAPP_APP_SECRET` to the Meta application secret. The server also uses `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Open `/asha` and sign in with the worker account.

1. Use a WhatsApp test account with a saved pincode assigned to the worker (or share location / reply with a 6-digit pincode when prompted). Send `ASHA`, then `ASHA YES` to consent. Odia equivalents are `ଆଶା` and `ଆଶା ହଁ`.
2. Send a follow-up text, location pin, photo, document, or voice note while waiting. Claim the case from the portal and open the message or attachment.
3. Send a text reply, then choose a referral or other outcome and resolve the case. The resident can also send `BOT` (`ବଟ୍`) to leave. Sending `RESET PROFILE` (or selecting Reset Profile in settings) deletes the profile along with associated cases and messages.
4. Verify that a worker outside the pincode cannot see or claim the case and that a second worker in the same area cannot take an already claimed case.

The inbox refreshes every five seconds while visible (and immediately on tab focus), renews Supabase Auth sessions automatically, and preserves playing voice notes when new messages arrive. Media is fetched from Meta on demand behind the assigned-worker check. The portal keeps incoming media IDs instead of permanent copies; old attachments may become unavailable after Meta retention expires. Replies use the free service window with a five-minute margin. The inbox reports Meta acceptance separately from unconfirmed sends and uses no paid templates.

Run `npm test` for HTTP, LangGraph, and embedded PostgreSQL checks, and `npm run verify` for live configuration checks. Test real WhatsApp delivery on a Meta test handset before enabling production use.
