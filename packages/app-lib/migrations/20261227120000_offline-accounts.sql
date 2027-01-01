ALTER TABLE minecraft_users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'microsoft';
ALTER TABLE minecraft_users ADD COLUMN offline_skin_key TEXT;
ALTER TABLE minecraft_users ADD COLUMN offline_skin_variant TEXT;