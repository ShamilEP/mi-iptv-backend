-- BE-054: Home and Search stay index-backed for playlists of tens of thousands
-- of entries. Partial indexes include only available rows. Ingest must flip
-- catalog_items.available / catalog_streams.available (never DELETE — FR-034)
-- and should upsert one source in batches (see docs/backend/054-large-playlists.md).

CREATE INDEX IF NOT EXISTS ix_items_home_account_title
  ON app.catalog_items (account_id, type, title_norm, id)
  WHERE account_id IS NOT NULL AND available = true;

CREATE INDEX IF NOT EXISTS ix_items_home_provider_title
  ON app.catalog_items (provider_id, type, title_norm, id)
  WHERE provider_id IS NOT NULL AND available = true;

CREATE INDEX IF NOT EXISTS ix_items_search_account_title
  ON app.catalog_items (account_id, title_norm text_pattern_ops, type, id)
  WHERE account_id IS NOT NULL AND available = true;

CREATE INDEX IF NOT EXISTS ix_items_channel_group
  ON app.catalog_items (account_id, group_title, title_norm, id)
  WHERE account_id IS NOT NULL AND type = 'channel' AND available = true;

CREATE INDEX IF NOT EXISTS ix_streams_source_item
  ON app.catalog_streams (source_id, item_id)
  WHERE source_id IS NOT NULL AND available = true;

COMMENT ON INDEX app.ix_items_home_account_title IS
  'BE-054 Home channel/VOD pages: account + type + title order, available rows only.';
COMMENT ON INDEX app.ix_items_search_account_title IS
  'BE-054 Search exact/prefix: account-scoped title_norm range, then type.';
