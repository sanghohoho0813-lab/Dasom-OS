-- DASOM OS 인덱스 (재실행 안전)
create index if not exists businesses_owner_idx on public.businesses (owner_id, sort_order);
create index if not exists milestones_business_idx on public.milestones (business_id, sort_order);
create index if not exists contacts_business_idx on public.contacts (business_id);
create index if not exists links_business_idx on public.links (business_id, sort_order);
create index if not exists tasks_owner_status_idx on public.tasks (owner_id, status, due_on);
create index if not exists tasks_business_idx on public.tasks (business_id);
create index if not exists events_owner_date_idx on public.events (owner_id, date);
create index if not exists events_business_idx on public.events (business_id);
create index if not exists notes_owner_updated_idx on public.notes (owner_id, updated_at desc);
create index if not exists notes_business_idx on public.notes (business_id);
