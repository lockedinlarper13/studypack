-- The waiting room for packs that students send, and reports about packs in the library.
-- Only the upload program and our review script can reach any of this, with the secret key.
-- Every limit is here and not in the program, because the program can run many times at once.

create table public.uploads (
  fingerprint text primary key,
  pack bytea check (octet_length(pack) between 1 and 51200),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'refused')),
  received timestamptz not null default now(),
  check ((state = 'waiting') = (pack is not null)) -- once decided, only the fingerprint stays
);

create table public.reports (
  pack_id text not null check (pack_id ~ '^[a-z0-9-]{1,64}$'),
  reason text not null check (reason in ('wrong', 'copied', 'name', 'harmful')),
  times integer not null default 1,
  first timestamptz not null default now(),
  latest timestamptz not null default now(),
  primary key (pack_id, reason)
);

-- Row Level Security with no rules lets nobody in. Taking the rights away as well means one mistake is not enough.
alter table public.uploads enable row level security;
alter table public.reports enable row level security;
revoke all on public.uploads, public.reports from public, anon, authenticated;
grant select, insert, update, delete on public.uploads, public.reports to service_role;

-- Takes one pack. Says 'saved', 'known', 'full' or 'busy'.
create function public.receive_upload(pack_base64 text) returns text
language plpgsql set search_path = '' as $$
declare
  sent bytea := decode(pack_base64, 'base64');
  print text := encode(sha256(sent), 'hex');
begin
  lock table public.uploads in share row exclusive mode; -- one at a time, so two together cannot pass a limit
  delete from public.uploads where state = 'waiting' and received < now() - interval '30 days';
  if exists (select 1 from public.uploads where fingerprint = print) then return 'known'; end if;
  if (select count(*) from public.uploads where state = 'waiting') >= 200 then return 'full'; end if;
  if (select count(*) from public.uploads where received > now() - interval '1 hour') >= 30 then return 'busy'; end if;
  insert into public.uploads (fingerprint, pack) values (print, sent);
  return 'saved';
end $$;

-- What is waiting, oldest first. Without the packs, because 200 of them would be 14 MB.
create function public.waiting_uploads() returns table (fingerprint text, received timestamptz)
language plpgsql set search_path = '' as $$
begin
  delete from public.uploads u where u.state = 'waiting' and u.received < now() - interval '30 days';
  return query select u.fingerprint, u.received from public.uploads u where u.state = 'waiting' order by u.received, u.fingerprint;
end $$;

-- One waiting pack. Nothing if it is not waiting any more, because its pack is gone by then.
create function public.open_upload(print text) returns text
language sql stable set search_path = '' as $$
  select encode(u.pack, 'base64') from public.uploads u where u.fingerprint = print;
$$;

-- 'waiting', 'approved', 'refused', or 'gone' if we do not have it.
create function public.upload_state(print text) returns text
language sql stable set search_path = '' as $$
  select coalesce((select u.state from public.uploads u where u.fingerprint = print), 'gone');
$$;

-- Records a decision, forgets the pack, and says how it now stands. The first decision counts. Asking twice gives the
-- same answer, so the review can ask again when a reply is lost on the way.
create function public.decide_upload(print text, decision text) returns text
language plpgsql set search_path = '' as $$
begin
  if decision is null or decision not in ('approved', 'refused') then raise exception 'unknown decision'; end if;
  update public.uploads set state = decision, pack = null where fingerprint = print and state = 'waiting';
  return public.upload_state(print);
end $$;

-- Counts reports. Says 'saved', or 'busy' if it was not kept. Made-up ones cannot fill the database, or stay for good.
-- The limit for an hour is high, because one that is easy to reach would let false reports keep out a real one.
create function public.receive_report(about text, why text) returns text
language plpgsql set search_path = '' as $$
begin
  lock table public.reports in share row exclusive mode;
  delete from public.reports where latest < now() - interval '30 days';
  update public.reports set times = least(times + 1, 1000000), latest = now() where pack_id = about and reason = why;
  if found then return 'saved'; end if;
  if (select count(*) from public.reports where first > now() - interval '1 hour') >= 1000 then return 'busy'; end if;
  if (select count(*) from public.reports) >= 1000 then
    delete from public.reports r where (r.pack_id, r.reason) = (select o.pack_id, o.reason from public.reports o order by o.times, o.latest limit 1);
  end if;
  insert into public.reports (pack_id, reason) values (about, why);
  return 'saved';
end $$;

-- The most reported first.
create function public.waiting_reports() returns table (pack_id text, reason text, times integer)
language sql stable set search_path = '' as $$
  select r.pack_id, r.reason, r.times from public.reports r where r.latest >= now() - interval '30 days' order by r.times desc, r.pack_id, r.reason;
$$;

-- Takes away only the reports the reviewer saw, so newer ones stay. Someone who keeps sending the same report cannot stop
-- this. The order matters: after the second line, as many may be left as were seen.
create function public.clear_reports(about text, why text, seen integer) returns void
language sql set search_path = '' as $$
  delete from public.reports where pack_id = about and reason = why and times = seen;
  update public.reports set times = times - seen where pack_id = about and reason = why and times > seen;
$$;

-- New functions can be used by everyone unless we say otherwise. These are all the functions there are.
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
-- The same for any function added later. The first line is for Postgres, the second for what Supabase adds.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
