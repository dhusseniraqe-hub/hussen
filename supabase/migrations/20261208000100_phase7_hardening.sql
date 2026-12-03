-- =============================================================================
-- Phase 7 — hardening found by the full-stack E2E suite.
--
-- 1. Chat-with-PDF lexical retrieval: `websearch_to_tsquery` ANDs every word, so a
--    natural question ("How many farmers were surveyed in Basra?") matched no chunk
--    and retrieval fell back to the first pages. Questions are now turned into an
--    OR of their meaningful words (prefix match, common question words dropped),
--    ranked by ts_rank_cd — chunks matching more of the question come first.
-- =============================================================================

create or replace function private.question_tsquery(p_text text)
returns tsquery
language sql
immutable
set search_path = ''
as $$
  select case when count(*) = 0 then null
              else to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' | '))
         end
    from (
      select distinct t.lexeme as w
        from unnest(to_tsvector('simple', coalesce(p_text, ''))) t
       where char_length(t.lexeme) >= 3
         and t.lexeme <> all (array[
           -- English question / function words
           'how', 'many', 'much', 'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why',
           'was', 'were', 'are', 'the', 'and', 'for', 'from', 'with', 'this', 'that', 'these', 'those',
           'does', 'did', 'has', 'have', 'had', 'there', 'their', 'into', 'about', 'can', 'could', 'should',
           -- Arabic question / function words
           'ماذا', 'كيف', 'التي', 'الذي', 'الذين', 'هذه', 'هذا', 'ذلك', 'تلك', 'على', 'إلى', 'الى', 'عن',
           'كان', 'كانت', 'هناك', 'لماذا', 'متى', 'أين', 'اين', 'وما', 'وهل'
         ])
       limit 32
    ) words;
$$;

create or replace function public.match_document_chunks(
  p_document_id uuid,
  p_query text,
  p_query_embedding extensions.vector default null,
  p_limit int default 8
)
returns table (id bigint, chunk_index int, page_number int, content text, score real)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_version uuid;
  v_limit int := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_q tsquery := private.question_tsquery(p_query);
begin
  select v.id into v_version
    from public.documents d
    join public.document_versions v on v.document_id = d.id and v.version = d.current_version
   where d.id = p_document_id and d.ai_processing_consent and d.ai_status = 'ready';
  if v_version is null then
    return;
  end if;

  if p_query_embedding is not null then
    return query
      select c.id, c.chunk_index, c.page_number, c.content,
             (1 - (c.embedding operator(extensions.<=>) p_query_embedding))::real
        from public.document_chunks c
       where c.document_version_id = v_version and c.embedding is not null
       order by c.embedding operator(extensions.<=>) p_query_embedding
       limit v_limit;
    if found then return; end if;
  end if;

  if v_q is not null then
    return query
      select c.id, c.chunk_index, c.page_number, c.content, ts_rank_cd(c.content_tsv, v_q)::real
        from public.document_chunks c
       where c.document_version_id = v_version and c.content_tsv @@ v_q
       order by 5 desc, c.chunk_index
       limit v_limit;
    if found then return; end if;
  end if;

  return query
    select c.id, c.chunk_index, c.page_number, c.content, 0::real
      from public.document_chunks c
     where c.document_version_id = v_version
     order by c.chunk_index
     limit v_limit;
end;
$$;
grant execute on function public.match_document_chunks(uuid, text, extensions.vector, int) to authenticated;
