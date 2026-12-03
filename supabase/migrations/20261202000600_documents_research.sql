-- =============================================================================
-- BAHITH | 0600 — Documents (versioned), RAG chunks, research library & workspace
-- =============================================================================

create table public.documents (
  id                uuid primary key default gen_random_uuid(),
  office_id         uuid not null default private.current_office_id() references public.offices (id),
  title             text not null check (char_length(title) between 1 and 300),
  description       text,
  category          public.document_category not null default 'other',
  tags              text[] not null default '{}',
  visibility        public.document_visibility not null default 'internal', -- 'customer' = visible to linked student
  owner_profile_id  uuid references public.profiles (id) on delete set null,  -- uploader / portal owner
  customer_id       uuid references public.customers (id) on delete set null,
  order_id          uuid references public.orders (id) on delete set null,
  current_version   int not null default 0,
  ai_processing_consent boolean not null default false,  -- explicit consent before any external AI processing
  archived_at       timestamptz,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index documents_office_idx on public.documents (office_id, created_at desc) where archived_at is null;
create index documents_order_idx on public.documents (order_id);
create index documents_customer_idx on public.documents (customer_id);
create index documents_owner_idx on public.documents (owner_profile_id);
create index documents_tags_idx on public.documents using gin (tags);
create index documents_title_trgm_idx on public.documents using gin (title extensions.gin_trgm_ops);

create trigger documents_set_updated_at before update on public.documents
for each row execute function private.set_updated_at();

create table public.document_versions (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null references public.documents (id) on delete cascade,
  version          int not null check (version > 0),
  storage_bucket   text not null default 'documents',
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) between 1 and 255),
  mime_type        text not null check (mime_type in (
                     'application/pdf',
                     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                     'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                     'text/csv', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes       bigint not null check (size_bytes > 0 and size_bytes <= 52428800), -- 50 MB
  checksum_sha256  text check (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  scan_status      public.scan_status not null default 'pending',
  scanned_at       timestamptz,
  page_count       int,
  uploaded_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  unique (document_id, version)
);
create index document_versions_doc_idx on public.document_versions (document_id, version desc);

create or replace function private.document_versions_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documents
     set current_version = greatest(current_version, new.version)
   where id = new.document_id;
  return null;
end;
$$;

create trigger document_versions_after_insert after insert on public.document_versions
for each row execute function private.document_versions_after_insert();

alter table public.payments
  add constraint payments_receipt_document_fk
  foreign key (receipt_document_id) references public.documents (id) on delete set null;
alter table public.expenses
  add constraint expenses_receipt_document_fk
  foreign key (receipt_document_id) references public.documents (id) on delete set null;

-- Text chunks for Retrieval-Augmented Generation (Phase 6).
-- 1024 dims matches Voyage AI voyage-3 family; change together with the embedding adapter.
create table public.document_chunks (
  id                   bigint generated always as identity primary key,
  office_id            uuid not null references public.offices (id) on delete cascade,
  document_version_id  uuid not null references public.document_versions (id) on delete cascade,
  chunk_index          int not null,
  page_number          int,
  content              text not null,
  token_count          int,
  embedding            extensions.vector(1024),
  created_at           timestamptz not null default now(),
  unique (document_version_id, chunk_index)
);
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Research library. visibility 'internal' = office-only library, 'public' = available to portal users.
-- ---------------------------------------------------------------------------
create table public.research_sources (
  id               uuid primary key default gen_random_uuid(),
  office_id        uuid not null default private.current_office_id() references public.offices (id),
  visibility       public.source_visibility not null default 'internal',
  source_type      public.source_type not null default 'article',
  title            text not null check (char_length(title) between 2 and 1000),
  authors          jsonb not null default '[]' check (jsonb_typeof(authors) = 'array'), -- [{given, family}]
  year             smallint check (year between 1500 and 2100),
  journal          text,
  publisher        text,
  volume           text,
  issue            text,
  pages            text,
  doi              extensions.citext check (doi is null or doi ~* '^10\.\d{4,9}/\S+$'),
  isbn             text,
  url              text check (url is null or url ~* '^https?://'),
  open_access_url  text check (open_access_url is null or open_access_url ~* '^https?://'),
  abstract         text,
  language         text,
  specialization   text,
  keywords         text[] not null default '{}',
  tags             text[] not null default '{}',
  license          text,
  document_id      uuid references public.documents (id) on delete set null,
  external_ids     jsonb not null default '{}',  -- {openalex, s2, pmid, ...}
  embedding        extensions.vector(1024),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index research_sources_doi_uniq on public.research_sources (office_id, doi) where doi is not null;
create index research_sources_visibility_idx on public.research_sources (office_id, visibility);
create index research_sources_title_trgm_idx on public.research_sources using gin (title extensions.gin_trgm_ops);
create index research_sources_tags_idx on public.research_sources using gin (tags);

create trigger research_sources_set_updated_at before update on public.research_sources
for each row execute function private.set_updated_at();

create table public.research_projects (
  id           uuid primary key default gen_random_uuid(),
  office_id    uuid not null default private.current_office_id() references public.offices (id),
  owner_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title        text not null check (char_length(title) between 2 and 300),
  description  text,
  field        text,
  status       text not null default 'active' check (status in ('active', 'archived')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index research_projects_owner_idx on public.research_projects (owner_id);

create trigger research_projects_set_updated_at before update on public.research_projects
for each row execute function private.set_updated_at();

create table public.saved_references (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id          uuid references public.research_projects (id) on delete set null,
  research_source_id  uuid references public.research_sources (id) on delete set null,
  csl_json            jsonb not null check (jsonb_typeof(csl_json) = 'object'), -- CSL-JSON item (verified metadata only)
  doi                 extensions.citext,
  title               text not null,
  notes               text,
  tags                text[] not null default '{}',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index saved_references_owner_doi_uniq on public.saved_references (owner_id, doi) where doi is not null;
create index saved_references_project_idx on public.saved_references (project_id);

create trigger saved_references_set_updated_at before update on public.saved_references
for each row execute function private.set_updated_at();
