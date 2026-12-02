-- =============================================================================
-- BAHITH | 0900 — Grants & Row Level Security
-- Principle: deny by default. Every table has RLS enabled; access is granted
-- explicitly per permission (private.has_permission) or ownership.
-- Helpers are wrapped in (select ...) so Postgres evaluates them once per query.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Ownership helpers
-- ---------------------------------------------------------------------------
create or replace function private.my_customer_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.customers c where c.profile_id = auth.uid() and auth.uid() is not null
$$;

grant execute on function private.my_customer_ids() to authenticated, service_role;

-- anon evaluates public-catalog policies that reference these helpers (they return null/false for anon)
grant usage on schema private to anon;
grant execute on function private.has_permission(text), private.current_office_id(),
  private.default_office_id(), private.aal_ok(), private.my_customer_ids() to anon;

-- ---------------------------------------------------------------------------
-- Grants (explicit; no TRUNCATE/REFERENCES/TRIGGER for API roles)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- append-only / trigger-maintained tables: no direct writes from API roles
revoke insert, update, delete on public.audit_logs, public.order_status_history,
  public.document_counters, public.payment_webhook_events, public.ai_usage, public.document_chunks
  from authenticated;
revoke delete on public.payments from authenticated;

-- anon: only public catalog data
grant select on public.services, public.service_prices, public.subscription_plans,
  public.universities, public.departments, public.settings to anon;

-- Enable RLS on every table in public
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- offices
-- ---------------------------------------------------------------------------
create policy offices_select on public.offices for select to authenticated
  using (id = (select private.current_office_id()));
create policy offices_update on public.offices for update to authenticated
  using (id = (select private.current_office_id()) and (select private.has_permission('settings.manage')))
  with check (id = (select private.current_office_id()));

-- ---------------------------------------------------------------------------
-- reference data
-- ---------------------------------------------------------------------------
create policy universities_select on public.universities for select to anon, authenticated
  using (is_active or (select private.has_permission('settings.read')));
create policy universities_write on public.universities for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

create policy departments_select on public.departments for select to anon, authenticated
  using (is_active or (select private.has_permission('settings.read')));
create policy departments_write on public.departments for all to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

-- ---------------------------------------------------------------------------
-- identity & RBAC
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (office_id = (select private.current_office_id())
        and ((select private.has_permission('users.read')) or (select private.has_permission('dashboard.view'))))
  );
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = (select auth.uid())
    or (office_id = (select private.current_office_id()) and (select private.has_permission('users.manage')))
  )
  with check (
    id = (select auth.uid())
    or (office_id = (select private.current_office_id()) and (select private.has_permission('users.manage')))
  );

create policy roles_select on public.roles for select to authenticated using (true);
create policy permissions_select on public.permissions for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);
create policy role_permissions_write on public.role_permissions for all to authenticated
  using ((select private.has_permission('roles.manage')))
  with check ((select private.has_permission('roles.manage')));

create policy user_roles_select on public.user_roles for select to authenticated
  using (
    user_id = (select auth.uid())
    or (office_id = (select private.current_office_id()) and (select private.has_permission('users.read')))
  );
-- user_roles writes: only via public.assign_role / public.revoke_role (security definer)

create policy settings_select on public.settings for select to anon, authenticated
  using (is_public or (
    office_id = (select private.current_office_id()) and (select private.has_permission('settings.read'))));
create policy settings_write on public.settings for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('settings.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('settings.manage')));

-- ---------------------------------------------------------------------------
-- CRM & catalog (students never read customers; they use their profile)
-- ---------------------------------------------------------------------------
create policy customers_select on public.customers for select to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('customers.read')));
create policy customers_insert on public.customers for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('customers.write')));
create policy customers_update on public.customers for update to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('customers.write')))
  with check (office_id = (select private.current_office_id()));

create policy employees_select on public.employees for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (select private.has_permission('employees.read')))
    or profile_id = (select auth.uid())
  );
create policy employees_write on public.employees for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('employees.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('employees.manage')));

create policy services_select on public.services for select to anon, authenticated
  using ((is_public and is_active)
         or (office_id = (select private.current_office_id()) and (select private.has_permission('services.read'))));
create policy services_write on public.services for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('services.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('services.manage')));

create policy service_prices_select on public.service_prices for select to anon, authenticated
  using (exists (select 1 from public.services s where s.id = service_id)); -- inherits services RLS
create policy service_prices_write on public.service_prices for all to authenticated
  using ((select private.has_permission('services.manage')))
  with check ((select private.has_permission('services.manage')));

-- ---------------------------------------------------------------------------
-- Orders & workflow
-- ---------------------------------------------------------------------------
create policy orders_select on public.orders for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (
        (select private.has_permission('orders.read_all'))
        or (assigned_to = (select auth.uid()) and (select private.has_permission('orders.read_assigned')))))
    or customer_id in (select private.my_customer_ids())
  );
create policy orders_insert on public.orders for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('orders.write')));
create policy orders_update on public.orders for update to authenticated
  using (office_id = (select private.current_office_id()) and (
    (select private.has_permission('orders.write'))
    or (assigned_to = (select auth.uid()) and (select private.has_permission('orders.read_assigned')))))
  with check (office_id = (select private.current_office_id()));

create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy order_items_write on public.order_items for all to authenticated
  using ((select private.has_permission('orders.write')) and exists (select 1 from public.orders o where o.id = order_id))
  with check ((select private.has_permission('orders.write')) and exists (select 1 from public.orders o where o.id = order_id));

create policy order_status_history_select on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

create policy quotations_select on public.quotations for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (select private.has_permission('orders.read_all')))
    or (status <> 'draft' and exists (
          select 1 from public.orders o
          where o.id = order_id and o.customer_id in (select private.my_customer_ids())))
  );
create policy quotations_write on public.quotations for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('orders.write')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('orders.write')));

create policy tasks_select on public.tasks for select to authenticated
  using (office_id = (select private.current_office_id()) and (
    (select private.has_permission('tasks.read_all'))
    or (assigned_to = (select auth.uid()) and (select private.has_permission('dashboard.view')))));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('tasks.manage')));
create policy tasks_update on public.tasks for update to authenticated
  using (office_id = (select private.current_office_id()) and (
    (select private.has_permission('tasks.manage'))
    or (assigned_to = (select auth.uid()) and (select private.has_permission('dashboard.view')))))
  with check (office_id = (select private.current_office_id()));
create policy tasks_delete on public.tasks for delete to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('tasks.manage')));

create policy calendar_select on public.calendar_events for select to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('calendar.read')));
create policy calendar_write on public.calendar_events for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('calendar.write')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('calendar.write')));

-- ---------------------------------------------------------------------------
-- Finance
-- ---------------------------------------------------------------------------
create policy invoices_select on public.invoices for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (select private.has_permission('finance.read')))
    or (status <> 'draft' and (customer_id in (select private.my_customer_ids()) or profile_id = (select auth.uid())))
  );
create policy invoices_insert on public.invoices for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('finance.write')));
create policy invoices_update on public.invoices for update to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('finance.write')))
  with check (office_id = (select private.current_office_id()));

create policy payments_select on public.payments for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (select private.has_permission('finance.read')))
    or customer_id in (select private.my_customer_ids())
    or payer_profile_id = (select auth.uid())
  );
create policy payments_insert on public.payments for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('finance.write')));
create policy payments_update on public.payments for update to authenticated
  using (office_id = (select private.current_office_id())
         and ((select private.has_permission('finance.write')) or (select private.has_permission('payments.confirm'))))
  with check (office_id = (select private.current_office_id()));
-- payments: no delete policy (also blocked by trigger); webhook events: service role only

create policy expenses_select on public.expenses for select to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('expenses.read')));
create policy expenses_write on public.expenses for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('expenses.write')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('expenses.write')));

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------
create policy documents_select on public.documents for select to authenticated
  using (
    (office_id = (select private.current_office_id()) and (select private.has_permission('documents.read')))
    or owner_profile_id = (select auth.uid())
    or (visibility = 'customer' and archived_at is null and customer_id in (select private.my_customer_ids()))
  );
create policy documents_insert on public.documents for insert to authenticated
  with check (office_id = (select private.current_office_id()) and (
    (select private.has_permission('documents.write'))
    or (owner_profile_id = (select auth.uid()) and visibility = 'customer'
        and (select private.has_permission('portal.access'))
        and (customer_id is null or customer_id in (select private.my_customer_ids())))));
create policy documents_update on public.documents for update to authenticated
  using (office_id = (select private.current_office_id()) and (
    (select private.has_permission('documents.write')) or owner_profile_id = (select auth.uid())))
  with check (office_id = (select private.current_office_id()) and (
    (select private.has_permission('documents.write'))
    or (owner_profile_id = (select auth.uid()) and visibility = 'customer')));
create policy documents_delete on public.documents for delete to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('documents.delete')));

create policy document_versions_select on public.document_versions for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy document_versions_insert on public.document_versions for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and exists (select 1 from public.documents d where d.id = document_id and (
      (select private.has_permission('documents.write')) or d.owner_profile_id = (select auth.uid()))));
create policy document_versions_delete on public.document_versions for delete to authenticated
  using ((select private.has_permission('documents.delete')));

create policy document_chunks_select on public.document_chunks for select to authenticated
  using (exists (
    select 1 from public.document_versions v join public.documents d on d.id = v.document_id
    where v.id = document_version_id));

-- ---------------------------------------------------------------------------
-- Research
-- ---------------------------------------------------------------------------
create policy research_sources_select on public.research_sources for select to authenticated
  using (office_id = (select private.current_office_id()) and (
    (select private.has_permission('library.read'))
    or (visibility = 'public' and (select private.has_permission('research.use')))));
create policy research_sources_write on public.research_sources for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('library.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('library.manage')));

create policy research_projects_owner on public.research_projects for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and office_id = (select private.current_office_id()));

create policy saved_references_owner on public.saved_references for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
              and (project_id is null or exists (
                select 1 from public.research_projects p where p.id = project_id and p.owner_id = (select auth.uid()))));

-- ---------------------------------------------------------------------------
-- Messaging & notifications
-- ---------------------------------------------------------------------------
create policy messages_select on public.messages for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id)
    and (not is_internal
         or (select private.has_permission('orders.read_all'))
         or (select private.has_permission('orders.read_assigned')))
  );
create policy messages_insert on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and office_id = (select private.current_office_id())
    and exists (select 1 from public.orders o where o.id = order_id)
    and (not is_internal
         or (select private.has_permission('orders.read_all'))
         or (select private.has_permission('orders.read_assigned')))
  );

create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (recipient_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Subscriptions & AI usage
-- ---------------------------------------------------------------------------
create policy subscription_plans_select on public.subscription_plans for select to anon, authenticated
  using (is_active or (select private.has_permission('subscriptions.manage')));
create policy subscription_plans_write on public.subscription_plans for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('subscriptions.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('subscriptions.manage')));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (profile_id = (select auth.uid())
         or (office_id = (select private.current_office_id()) and (select private.has_permission('subscriptions.manage'))));
create policy subscriptions_write on public.subscriptions for all to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('subscriptions.manage')))
  with check (office_id = (select private.current_office_id()) and (select private.has_permission('subscriptions.manage')));

create policy ai_usage_select on public.ai_usage for select to authenticated
  using (profile_id = (select auth.uid())
         or (office_id = (select private.current_office_id()) and (select private.has_permission('reports.view'))));

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (office_id = (select private.current_office_id()) and (select private.has_permission('audit.read')));

-- Tables intentionally without API policies (service role / definer functions only):
--   document_counters, payment_webhook_events
