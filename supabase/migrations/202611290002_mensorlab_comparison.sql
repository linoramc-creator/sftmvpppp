begin;

-- Store comparison definitions alongside saved projects. Each has its own
-- revision and an empty legacy study list; licensed results are fetched anew.
create function public.beta_lab_comparison_store(op text, uid uuid, payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare project public.beta_lab_projects; requested uuid; doc jsonb; new_definition jsonb; display_name text;
begin
 if uid is null or not public.beta_active_user(uid) then raise exception 'LAB_COMPARE_FORBIDDEN';end if;
 if op not in ('list','save','delete') or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>12000 then raise exception 'LAB_COMPARE_INVALID';end if;
 if op='list' then
  return (select coalesce(jsonb_agg(to_jsonb(row) order by row.updated_at desc,row.id),'[]'::jsonb)
   from (select id,name,definition->'comparison' as definition,revision,updated_at,created_at from public.beta_lab_projects
    where user_id=uid and definition->>'kind'='comparison' order by updated_at desc,id limit 20) row);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('mensorlab:'||uid::text,0));
 if op='save' then
  new_definition:=payload->'definition'; display_name:=btrim(payload->>'name');
  if jsonb_typeof(new_definition) is distinct from 'object' or new_definition->>'version' is distinct from '1'
    or coalesce(new_definition->>'range','') not in ('3m','6m','1y','2y')
    or coalesce(new_definition->>'reference','') not in ('SPY','QQQ','VT','^STOXX50E','XLK','XLI','XLF','XLE','XLV','XLY','XLP','XLC','XLB','XLU','XLRE')
    or jsonb_typeof(new_definition->'assets') is distinct from 'array'
    or jsonb_typeof(new_definition->'panels') is distinct from 'array'
    or display_name is null or length(display_name) not between 1 and 100 or display_name ~ '[[:cntrl:]<>]'
    then raise exception 'LAB_COMPARE_INVALID';end if;
  if jsonb_array_length(new_definition->'assets') not between 1 and 8 or jsonb_array_length(new_definition->'panels') not between 1 and 3
    or exists(select from jsonb_array_elements_text(new_definition->'assets') s where s is null or s !~ '^[A-Z0-9^][A-Z0-9.^=-]{0,24}$' or position('..' in s)>0)
    or exists(select from jsonb_array_elements_text(new_definition->'panels') p where p is null or p not in ('valuation','expectations','earnings','risk','history'))
    or (select count(distinct p) from jsonb_array_elements_text(new_definition->'panels') p)<>jsonb_array_length(new_definition->'panels')
    or (select count(distinct s) from jsonb_array_elements_text(new_definition->'assets') s)<>jsonb_array_length(new_definition->'assets')
    or exists(select from jsonb_object_keys(new_definition) k where k not in ('version','range','reference','assets','panels'))
    then raise exception 'LAB_COMPARE_INVALID';end if;
  doc:=jsonb_build_object('version',1,'kind','comparison','studies','[]'::jsonb,'comparison',new_definition);
 end if;
 if payload ? 'id' then
  select * into project from public.beta_lab_projects where id=(payload->>'id')::uuid and user_id=uid and definition->>'kind'='comparison' for update;
  if not found then raise exception 'LAB_COMPARE_NOT_FOUND';end if;
  if project.revision is distinct from (payload->>'revision')::integer then raise exception 'LAB_COMPARE_CONFLICT';end if;
  if op='delete' then delete from public.beta_lab_projects where id=project.id;return jsonb_build_object('ok',true);end if;
  update public.beta_lab_projects set name=display_name,definition=doc,revision=revision+1,updated_at=now() where id=project.id returning * into project;
 elsif op='save' then
  requested:=(payload->>'requestId')::uuid;
  if requested is null then raise exception 'LAB_COMPARE_INVALID';end if;
  select * into project from public.beta_lab_projects where id=requested and user_id=uid;
  if found then
   if project.definition is distinct from doc or project.name is distinct from display_name then raise exception 'LAB_COMPARE_CONFLICT';end if;
  else
   if (select count(*) from public.beta_lab_projects where user_id=uid)>=20 then raise exception 'LAB_COMPARE_LIMIT';end if;
   insert into public.beta_lab_projects(id,user_id,name,definition) values(requested,uid,display_name,doc) returning * into project;
  end if;
 else raise exception 'LAB_COMPARE_INVALID';
 end if;
 return jsonb_build_object('id',project.id,'name',project.name,'definition',project.definition->'comparison','revision',project.revision,'updated_at',project.updated_at,'created_at',project.created_at);
end $$;
revoke all on function public.beta_lab_comparison_store(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.beta_lab_comparison_store(text,uuid,jsonb) to service_role;

-- Existing saved analyses still use their existing validation and receipts.
-- Comparison definitions can only be reached through their own operations.
alter function public.beta_mensorlab_store(text,uuid,jsonb) rename to beta_mensorlab_project_store;
revoke all on function public.beta_mensorlab_project_store(text,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.beta_mensorlab_store(operation text,uid uuid,payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if uid is null or not public.beta_active_user(uid) then raise exception 'BETA_LAB_FORBIDDEN';end if;
 if operation in ('open','save','refresh','delete','receipt') and payload ? 'id' and exists(
  select 1 from public.beta_lab_projects where id::text=lower(payload->>'id') and user_id=uid and definition->>'kind'='comparison'
 ) then raise exception 'BETA_LAB_NOT_FOUND';end if;
 result:=public.beta_mensorlab_project_store(operation,uid,payload);
 if operation='list' then
  return (select coalesce(jsonb_agg(item order by ordinality),'[]'::jsonb)
   from jsonb_array_elements(result) with ordinality as rows(item,ordinality) where (item->>'study_count')::int>0);
 end if;
 return result;
end $$;
revoke all on function public.beta_mensorlab_store(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.beta_mensorlab_store(text,uuid,jsonb) to service_role;

create table public.beta_lab_consensus_points(
 provider text not null check(provider in ('factset','lseg','licensed')),
 symbol text not null check(symbol ~ '^[A-Z0-9^][A-Z0-9.^=-]{0,24}$' and position('..' in symbol)=0),
 session date not null, close_at timestamptz not null, available_at timestamptz not null,
 close numeric not null check(close>0 and close<1e10), eps numeric not null check(eps>-1e9 and eps<1e9),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 share_basis text not null check(share_basis ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 basis text not null check(basis in ('adjusted','reported')), export_allowed boolean not null default false,
 received_at timestamptz not null default now(),
 primary key(provider,symbol,session),
 check(available_at<=close_at and abs(extract(epoch from close_at-(session::timestamp at time zone 'UTC')))<86400)
);
create table public.beta_lab_consensus_imports(
 provider text primary key check(provider in ('factset','lseg','licensed')), imported_at timestamptz not null default now()
);
alter table public.beta_lab_consensus_points enable row level security;
alter table public.beta_lab_consensus_imports enable row level security;
revoke all on public.beta_lab_consensus_points, public.beta_lab_consensus_imports from public,anon,authenticated,service_role;

create function public.beta_lab_consensus_history(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare provider_id text:=payload->>'provider'; start_day date; end_day date; checked_at timestamptz; changed integer;
begin
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>2400000 or coalesce(provider_id,'') not in ('factset','lseg','licensed') then raise exception 'LAB_PIT_INVALID';end if;
 if op='read' then
  if jsonb_typeof(payload->'symbols') is distinct from 'array' or jsonb_array_length(payload->'symbols') not between 1 and 8 then raise exception 'LAB_PIT_INVALID';end if;
  start_day:=(payload->>'from')::date;end_day:=(payload->>'to')::date;
  if start_day is null or end_day is null or end_day<start_day or end_day-start_day>741 then raise exception 'LAB_PIT_INVALID';end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
   'provider',provider,'symbol',symbol,'session',session,'closeAt',close_at,'availableAt',available_at,'close',close,'eps',eps,
   'currency',currency,'shareBasis',share_basis,'basis',basis,'exportAllowed',export_allowed
  ) order by symbol,session),'[]'::jsonb) from public.beta_lab_consensus_points
   where provider=provider_id and symbol in (select jsonb_array_elements_text(payload->'symbols')) and session between start_day and end_day);
 end if;
 if op<>'ingest' or payload->>'horizon' is distinct from 'NTM' or jsonb_typeof(payload->'observations') is distinct from 'array' or jsonb_array_length(payload->'observations') not between 1 and 6000 then raise exception 'LAB_PIT_INVALID';end if;
 checked_at:=(payload->>'readStartedAt')::timestamptz;
 if checked_at is null or checked_at>now()+interval '1 minute' or checked_at<now()-interval '10 minutes' then raise exception 'LAB_PIT_INVALID';end if;
 perform pg_advisory_xact_lock(hashtextextended('lab-consensus:'||provider_id,0));
 if exists(select from jsonb_array_elements(payload->'observations') row where row->>'provider' is distinct from provider_id or (row->>'closeAt')::timestamptz>now()) then raise exception 'LAB_PIT_INVALID';end if;
 insert into public.beta_lab_consensus_points(provider,symbol,session,close_at,available_at,close,eps,currency,share_basis,basis,export_allowed)
 select provider_id,row->>'symbol',(row->>'session')::date,(row->>'closeAt')::timestamptz,(row->>'availableAt')::timestamptz,
  (row->>'close')::numeric,(row->>'eps')::numeric,row->>'currency',row->>'shareBasis',row->>'basis',coalesce((row->>'exportAllowed')::boolean,false)
 from jsonb_array_elements(payload->'observations') row
 on conflict(provider,symbol,session) do nothing;
 get diagnostics changed=row_count;
 insert into public.beta_lab_consensus_imports(provider,imported_at) values(provider_id,checked_at) on conflict(provider) do update set imported_at=greatest(beta_lab_consensus_imports.imported_at,excluded.imported_at);
 return jsonb_build_object('inserted',changed);
end $$;
revoke all on function public.beta_lab_consensus_history(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.beta_lab_consensus_history(text,jsonb) to service_role;

-- Private delivery for licensed, explicitly normalized files. The job skips
-- absent files and checks the archive entitlements inside the Edge worker.
do $$begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
   values('mensorlab-private','mensorlab-private',false,2400000,array['application/json'])
   on conflict(id) do nothing;
 end if;
end $$;
create function public.beta_run_lab_capture() returns void
language plpgsql security definer set search_path='' as $$
declare credential text;
begin
 if not exists(select from storage.objects o where o.bucket_id='mensorlab-private' and o.name='consensus-ntm.json'
   and o.updated_at>coalesce((select max(imported_at) from public.beta_lab_consensus_imports),'-infinity'::timestamptz)) then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='terminal_brief_cron' limit 1;
 if credential is null then return;end if;
 perform net.http_post(url:='https://zeimhqybhsrmfljrdkwk.supabase.co/functions/v1/monitoring-worker',headers:=jsonb_build_object('Content-Type','application/json','x-monitor-job',credential),body:='{"operation":"lab-capture"}'::jsonb,timeout_milliseconds:=5000);
end $$;
revoke all on function public.beta_run_lab_capture() from public,anon,authenticated,service_role;
do $$begin
 if exists(select from pg_namespace where nspname='cron') then
  perform cron.schedule('terminal-mensorlab-consensus','15 1,3 * * *','select public.beta_run_lab_capture();');
 end if;
end $$;

commit;
