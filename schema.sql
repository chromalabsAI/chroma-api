-- ── CHROMA · per-IP daily quota ───────────────────────────────
create table if not exists chroma_usage (
  ip   text not null,
  day  date not null default (now() at time zone 'utc')::date,
  hits int  not null default 0,
  primary key (ip, day)
);

-- returns remaining analyses for today; -1 if over limit
create or replace function chroma_quota(p_ip text, p_limit int)
returns int
language plpgsql
as $$
declare
  v_hits int;
begin
  insert into chroma_usage (ip, day, hits)
  values (p_ip, (now() at time zone 'utc')::date, 1)
  on conflict (ip, day)
  do update set hits = chroma_usage.hits + 1
  returning hits into v_hits;

  if v_hits > p_limit then
    return -1;
  end if;
  return p_limit - v_hits;
end;
$$;
