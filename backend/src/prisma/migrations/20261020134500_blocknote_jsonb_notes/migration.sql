-- This migration is intentionally atomic. Never truncate an incompatible legacy note.
BEGIN;
LOCK TABLE "notes" IN ACCESS EXCLUSIVE MODE;

-- Versioned, bounded and immutable: PostgreSQL does not revalidate CHECK constraints
-- when a function is replaced. Change this function only through a new migration
-- which installs a new function and validates a replacement constraint.
CREATE FUNCTION public.note_document_word_count_v1(document JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $function$
DECLARE
  blocks JSONB[] := ARRAY[]::JSONB[];
  depths INTEGER[] := ARRAY[]::INTEGER[];
  seen_ids TEXT[] := ARRAY[]::TEXT[];
  cursor_index INTEGER := 1;
  block JSONB;
  child JSONB;
  props JSONB;
  inline_node JSONB;
  text_nodes JSONB;
  text_node JSONB;
  style RECORD;
  block_type TEXT;
  block_id TEXT;
  visible_text TEXT;
  node_text TEXT;
  href TEXT;
  required_props TEXT[];
  inline_count INTEGER := 0;
  text_codepoints INTEGER := 0;
  word_count INTEGER := 0;
  block_word_count INTEGER;
  utf16_length INTEGER;
  is_link BOOLEAN;
  -- ECMAScript WhiteSpace + LineTerminator, explicitly enumerated (not locale \s).
  non_whitespace_pattern CONSTANT TEXT := U&'[^\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF]+';
BEGIN
  -- Return -1, never NULL, for invalid input. Guard types before type-specific APIs.
  IF document IS NULL THEN RETURN -1; END IF;
  IF octet_length(document::TEXT) > 204800 THEN RETURN -1; END IF;
  IF jsonb_typeof(document) IS DISTINCT FROM 'array' THEN RETURN -1; END IF;
  IF jsonb_array_length(document) > 500 THEN RETURN -1; END IF;
  FOR block IN SELECT value FROM jsonb_array_elements(document) LOOP
    blocks := array_append(blocks, block);
    depths := array_append(depths, 1);
  END LOOP;

  WHILE cursor_index <= cardinality(blocks) LOOP
    block := blocks[cursor_index];
    IF depths[cursor_index] > 6 THEN RETURN -1; END IF;
    IF jsonb_typeof(block) IS DISTINCT FROM 'object' THEN RETURN -1; END IF;
    IF NOT (block ?& ARRAY['id','type','props','content','children'])
       OR block - ARRAY['id','type','props','content','children'] <> '{}'::JSONB
       THEN RETURN -1; END IF;
    IF jsonb_typeof(block->'id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(block->'type') IS DISTINCT FROM 'string'
       THEN RETURN -1; END IF;
    block_id := block->>'id';
    IF char_length(block_id) NOT BETWEEN 1 AND 128
       OR array_position(seen_ids, block_id) IS NOT NULL THEN RETURN -1; END IF;
    -- Zod/JavaScript string lengths use UTF-16 units; PostgreSQL uses codepoints.
    SELECT char_length(block_id) + count(*)::INTEGER INTO utf16_length
      FROM regexp_matches(block_id COLLATE "C", U&'[\+010000-\+10FFFF]', 'g');
    IF utf16_length > 128 THEN RETURN -1; END IF;
    seen_ids := array_append(seen_ids, block_id);
    block_type := block->>'type';
    IF block_type NOT IN ('paragraph','heading','bulletListItem','numberedListItem',
                          'checkListItem','quote','codeBlock') THEN RETURN -1; END IF;
    props := block->'props';
    IF jsonb_typeof(props) IS DISTINCT FROM 'object' THEN RETURN -1; END IF;

    IF block_type = 'codeBlock' THEN
      IF NOT (props ? 'language') OR props - ARRAY['language'] <> '{}'::JSONB
         OR jsonb_typeof(props->'language') IS DISTINCT FROM 'string' THEN RETURN -1; END IF;
      IF (props->>'language') !~ '^[A-Za-z0-9_+.-]{1,64}$' THEN RETURN -1; END IF;
    ELSE
      required_props := ARRAY['backgroundColor','textColor'];
      IF block_type <> 'quote' THEN
        required_props := required_props || ARRAY['textAlignment'];
      END IF;
      IF block_type = 'heading' THEN required_props := required_props || ARRAY['level']; END IF;
      IF block_type = 'checkListItem' THEN required_props := required_props || ARRAY['checked']; END IF;
      IF NOT (props ?& required_props) THEN RETURN -1; END IF;
      IF block_type = 'numberedListItem' THEN
        IF props - (required_props || ARRAY['start']) <> '{}'::JSONB THEN RETURN -1; END IF;
        IF props ? 'start' THEN
          IF jsonb_typeof(props->'start') IS DISTINCT FROM 'number' THEN RETURN -1; END IF;
          IF (props->>'start') !~ '^[0-9]{1,7}$' THEN RETURN -1; END IF;
          IF (props->>'start')::INTEGER NOT BETWEEN 1 AND 1000000 THEN RETURN -1; END IF;
        END IF;
      ELSIF props - required_props <> '{}'::JSONB THEN RETURN -1;
      END IF;
      IF props->'backgroundColor' IS DISTINCT FROM '"default"'::JSONB
         OR props->'textColor' IS DISTINCT FROM '"default"'::JSONB THEN RETURN -1; END IF;
      IF block_type <> 'quote' AND props->'textAlignment' NOT IN
         ('"left"'::JSONB,'"center"'::JSONB,'"right"'::JSONB,'"justify"'::JSONB)
         THEN RETURN -1; END IF;
      IF block_type = 'heading' AND props->'level' NOT IN ('1'::JSONB,'2'::JSONB,'3'::JSONB)
         THEN RETURN -1; END IF;
      IF block_type = 'checkListItem' AND jsonb_typeof(props->'checked') IS DISTINCT FROM 'boolean'
         THEN RETURN -1; END IF;
    END IF;

    IF jsonb_typeof(block->'content') IS DISTINCT FROM 'array'
       OR jsonb_typeof(block->'children') IS DISTINCT FROM 'array' THEN RETURN -1; END IF;
    IF jsonb_array_length(block->'content') > 5000 - inline_count THEN RETURN -1; END IF;
    IF jsonb_array_length(block->'children') > 500 - cardinality(blocks) THEN RETURN -1; END IF;
    FOR child IN SELECT value FROM jsonb_array_elements(block->'children') LOOP
      blocks := array_append(blocks, child);
      depths := array_append(depths, depths[cursor_index] + 1);
    END LOOP;

    visible_text := '';
    FOR inline_node IN SELECT value FROM jsonb_array_elements(block->'content') LOOP
      inline_count := inline_count + 1;
      IF inline_count > 5000 THEN RETURN -1; END IF;
      IF jsonb_typeof(inline_node) IS DISTINCT FROM 'object' THEN RETURN -1; END IF;
      is_link := inline_node->'type' = '"link"'::JSONB;
      IF is_link IS TRUE THEN
        IF block_type = 'codeBlock' THEN RETURN -1; END IF;
        IF NOT (inline_node ?& ARRAY['type','href','content'])
           OR inline_node - ARRAY['type','href','content'] <> '{}'::JSONB THEN RETURN -1; END IF;
        IF jsonb_typeof(inline_node->'href') IS DISTINCT FROM 'string'
           OR jsonb_typeof(inline_node->'content') IS DISTINCT FROM 'array' THEN RETURN -1; END IF;
        href := inline_node->>'href';
        IF char_length(href) NOT BETWEEN 1 AND 2048
           OR href !~* '^https?://[^/?#]+' OR position(chr(92) IN href) > 0
           OR href ~ U&'[\0001-\0020\007F]'
           THEN RETURN -1; END IF;
        SELECT char_length(href) + count(*)::INTEGER INTO utf16_length
          FROM regexp_matches(href COLLATE "C", U&'[\+010000-\+10FFFF]', 'g');
        IF utf16_length > 2048 THEN RETURN -1; END IF;
        text_nodes := inline_node->'content';
        IF jsonb_array_length(text_nodes) > 5000 - inline_count THEN RETURN -1; END IF;
      ELSE
        text_nodes := jsonb_build_array(inline_node);
      END IF;
      FOR text_node IN SELECT value FROM jsonb_array_elements(text_nodes) LOOP
        IF is_link IS TRUE THEN inline_count := inline_count + 1; END IF;
        IF inline_count > 5000 THEN RETURN -1; END IF;
        IF jsonb_typeof(text_node) IS DISTINCT FROM 'object' THEN RETURN -1; END IF;
        IF NOT (text_node ?& ARRAY['type','text','styles'])
           OR text_node - ARRAY['type','text','styles'] <> '{}'::JSONB
           OR text_node->'type' IS DISTINCT FROM '"text"'::JSONB
           OR jsonb_typeof(text_node->'text') IS DISTINCT FROM 'string'
           OR jsonb_typeof(text_node->'styles') IS DISTINCT FROM 'object' THEN RETURN -1; END IF;
        IF block_type = 'codeBlock' AND text_node->'styles' <> '{}'::JSONB THEN RETURN -1; END IF;
        FOR style IN SELECT key, value FROM jsonb_each(text_node->'styles') LOOP
          IF style.key NOT IN ('bold','italic','underline','strike','code')
             OR jsonb_typeof(style.value) IS DISTINCT FROM 'boolean' THEN RETURN -1; END IF;
        END LOOP;
        node_text := text_node->>'text';
        text_codepoints := text_codepoints + char_length(node_text);
        IF text_codepoints > 50000 THEN RETURN -1; END IF;
        -- Marks and links must not split a visible word: "he" + bold("llo") = 1.
        visible_text := visible_text || node_text;
      END LOOP;
    END LOOP;
    -- Counting each block independently inserts boundaries around children too.
    SELECT count(*)::INTEGER INTO block_word_count
      FROM regexp_matches(visible_text, non_whitespace_pattern, 'g');
    word_count := word_count + block_word_count;
    IF word_count > 5000 THEN RETURN -1; END IF;
    cursor_index := cursor_index + 1;
  END LOOP;
  RETURN word_count;
END;
$function$;

-- Temporary conversion helper. JSON constructors quote text; legacy strings are
-- never treated as pre-existing JSON. A single paragraph preserves every newline.
CREATE FUNCTION public.note_legacy_document_v1(note_id TEXT, legacy_text TEXT)
RETURNS JSONB LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $function$
  SELECT CASE WHEN legacy_text = '' THEN '[]'::JSONB ELSE
    jsonb_build_array(jsonb_build_object(
      'id', 'legacy-' || md5(note_id), 'type', 'paragraph',
      'props', jsonb_build_object('backgroundColor','default','textColor','default','textAlignment','left'),
      'content', jsonb_build_array(jsonb_build_object('type','text','text',legacy_text,'styles','{}'::JSONB)),
      'children', '[]'::JSONB
    )) END;
$function$;

DO $preflight$
DECLARE
  existing RECORD;
  candidate JSONB;
  compact_bytes INTEGER;
BEGIN
  FOR existing IN SELECT "id", "content" FROM "notes" LOOP
    candidate := public.note_legacy_document_v1(existing."id", existing."content");
    -- This fixed-shape paragraph has exactly 19 JSONB presentation spaces.
    -- They are outside strings, so subtracting them preserves literal spaces.
    compact_bytes := octet_length(candidate::TEXT) - CASE WHEN existing."content" = '' THEN 0 ELSE 19 END;
    IF compact_bytes > 163840 OR public.note_document_word_count_v1(candidate) < 0 THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        MESSAGE = format('BlockNote migration stopped: legacy note %s exceeds the version 1 limits.', existing."id"),
        DETAIL = 'No notes were changed. Limits: 5000 words, 50000 visible codepoints, 160 KiB compact document, 200 KiB JSONB text.',
        HINT = 'Run the read-only preflight in NOTES_JSONB_MIGRATION.md. Preserve/export flagged notes and obtain an explicit remediation decision; do not truncate them.';
    END IF;
  END LOOP;
END;
$preflight$;

ALTER TABLE "notes"
  ALTER COLUMN "content" TYPE JSONB USING public.note_legacy_document_v1("id", "content"),
  ADD COLUMN "formatVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

-- Old counts may be stale or use different whitespace semantics; derive them.
UPDATE "notes" SET "wordCount" = public.note_document_word_count_v1("content");

ALTER TABLE "notes" ADD CONSTRAINT "notes_document_v1_check" CHECK (
  COALESCE(
    "formatVersion" = 1 AND "revision" >= 1
    AND "wordCount" BETWEEN 0 AND 5000
    AND "wordCount" = public.note_document_word_count_v1("content"),
    FALSE
  )
);

DROP FUNCTION public.note_legacy_document_v1(TEXT, TEXT);
COMMIT;
