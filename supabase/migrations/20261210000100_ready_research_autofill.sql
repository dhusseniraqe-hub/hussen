-- =============================================================================
-- BAHITH | Ready-made research: import from Word files (auto-fill)
--   Catalogue staff upload one or many .docx files; each becomes a DRAFT whose
--   details are read from the file itself (title, headings → contents, abstract,
--   pages, language) and, optionally, suggested by the AI provider (field, level,
--   summary when the file has no abstract). Drafts are reviewed before publishing.
--
--   * summary and price may be empty on a draft; publishing still requires the
--     file, a summary (10–4000 chars) and a price > 0.
--   * autofill records where each value came from ("document" | "ai") so the
--     review screen can flag AI suggestions.
--   * ready_research_ai_begin(): staff usage reservation in the same ai_usage
--     ledger (completed by ai_finish via the service role), capped per office/month.
-- =============================================================================

alter table public.ready_research
  alter column summary drop not null,
  alter column price drop not null,
  drop constraint ready_research_summary_check,
  drop constraint ready_research_price_check,
  drop constraint ready_research_check,
  add constraint ready_research_summary_check
    check (summary is null or char_length(btrim(summary)) between 10 and 4000),
  add constraint ready_research_price_check check (price is null or price > 0),
  add constraint ready_research_publishable_check
    check (not is_published or (document_id is not null and summary is not null and price is not null)),
  add column autofill jsonb check (autofill is null or jsonb_typeof(autofill) = 'object');

comment on column public.ready_research.autofill is
  'Where auto-filled values came from: {"sources": {"title": "document"|"ai", ...}, "ai": {"model", "test_mode"}}';

-- Monthly cap on AI auto-fill calls per office (cost guard; staff have no student plan).
create or replace function public.ready_research_ai_begin(p_provider text, p_model text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_office uuid := private.current_office_id();
  v_used int;
  v_id bigint;
begin
  if v_uid is null or not private.has_permission('services.manage') then
    raise exception 'catalogue access required' using errcode = '42501';
  end if;
  if p_provider !~ '^[a-z0-9_-]{2,40}$' or char_length(p_model) not between 1 and 100 then
    raise exception 'invalid usage descriptor' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rr_autofill:' || v_office::text, 0));
  select count(*) into v_used from public.ai_usage
   where office_id = v_office and tool = 'ready_research_autofill'
     and status in ('ok', 'pending') and created_at >= private.month_start_baghdad();
  if v_used >= 500 then
    insert into public.ai_usage (office_id, profile_id, tool, provider, model, status, error_code, finished_at)
    values (v_office, v_uid, 'ready_research_autofill', p_provider, p_model, 'blocked', 'quota_exceeded', now());
    return null;
  end if;
  insert into public.ai_usage (office_id, profile_id, tool, provider, model, status)
  values (v_office, v_uid, 'ready_research_autofill', p_provider, p_model, 'pending')
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.ready_research_ai_begin(text, text) from public, anon;
grant execute on function public.ready_research_ai_begin(text, text) to authenticated;
