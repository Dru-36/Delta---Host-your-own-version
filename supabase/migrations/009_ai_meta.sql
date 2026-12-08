-- AI meal logging: what the AI suggested for an entry and whether it was changed before saving,
-- so its accuracy can be measured. Apply before deploying the app version that writes it.
alter table diary_entry add column ai_meta jsonb;
