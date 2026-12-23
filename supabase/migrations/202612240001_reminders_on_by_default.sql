-- Reminders on by default, fifteen minutes ahead.
--
-- `user_preferences` rows are created by a trigger on `auth.users` with only
-- `user_id` supplied, so every account has always inherited the column
-- defaults below: reminders OFF and an offset of 60 minutes. Nothing in the
-- product asks the user to change that, and almost nobody opens Settings to
-- go looking, so the scheduled-reminder feature was effectively dormant for
-- every new account. Weekly summaries were dormant for the same reason.
--
-- `push_notifications_enabled` is deliberately NOT changed: it records that a
-- real browser push subscription exists, and asserting one that was never
-- created would simply be false.

alter table public.user_preferences
  alter column schedule_reminders_enabled set default true,
  alter column reminder_offset_minutes set default 15,
  alter column weekly_summary_enabled set default true;

-- Existing accounts are brought along, but only where all three columns still
-- hold the original defaults. That combination means "never configured"; it
-- cannot be told apart from a deliberate choice of exactly those three values,
-- which is the accepted trade here. Anyone who has touched any of the three is
-- left exactly as they are.
update public.user_preferences
set
  schedule_reminders_enabled = true,
  reminder_offset_minutes = 15,
  weekly_summary_enabled = true
where
  schedule_reminders_enabled = false
  and reminder_offset_minutes = 60
  and weekly_summary_enabled = false;
