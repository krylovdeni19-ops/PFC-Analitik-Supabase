begin;
create or replace function public.pfc_analitik_history() returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare report jsonb;
begin
  if not exists (select 1 from pfc.site_access where user_id=auth.uid()) then
    raise insufficient_privilege using message='PFC access denied';
  end if;
  with scope as (
    select '01.01.' || case when x < 10 then '0' else '' end || x::text as mx
    from generate_series(1,350) x
    union all
    select lpad(r::text,2,'0') || '.0' || s::text || '.0' || c::text
    from generate_series(2,40) r cross join generate_series(1,5) s cross join generate_series(1,3) c
  ), candidates as (
    select id,started,ended from pfc.runs
    where warehouse='399276' and status='complete' and planned=935
    order by started desc,id desc limit 60
  ), full_runs as (
    select r.* from candidates r
    where (select count(*) from pfc.cells c where c.run=r.id)=935
      and not exists (
        select 1 from scope s left join pfc.cells c on c.run=r.id and c.mx=s.mx
        where c.items is null or c.error is not null or jsonb_typeof(c.items)<>'array'
      )
  ), pair as (
    select *,row_number() over(order by started desc,id desc) as rank
    from (select * from full_runs order by started desc,id desc limit 2) q
  ), goods as (
    select p.rank,c.mx,item->>'barcode' as barcode,max(item->>'name') as name,
      sum((item->>'quantity')::bigint) as qty
    from pair p join pfc.cells c on c.run=p.id
    cross join lateral jsonb_array_elements(c.items) as g(item)
    group by p.rank,c.mx,item->>'barcode'
  ), changes as (
    select coalesce(n.mx,o.mx) as mx,coalesce(n.barcode,o.barcode) as barcode,
      coalesce(n.name,o.name) as name,coalesce(o.qty,0) as before,coalesce(n.qty,0) as after
    from (select * from goods where rank=1) n
    full join (select * from goods where rank=2) o using(mx,barcode)
    where (select count(*) from pair)=2 and coalesce(n.qty,0)<>coalesce(o.qty,0)
  ), daily as (
    select distinct on (day) id, day from (
      select id,(coalesce(ended,started) at time zone 'Europe/Moscow')::date as day,started
      from full_runs
    ) d
    order by day desc,started desc,id desc limit 7
  ), trend as (
    select d.day,count(*) filter (where c.items <> '[]'::jsonb) as occupied
    from daily d join pfc.cells c on c.run=d.id group by d.day
  ), recent as (
    select * from pfc.runs where warehouse='399276' order by started desc,id desc limit 30
  ), journal as (
    select r.id,r.started,r.ended,r.status,r.planned,count(c.mx) as recorded,count(c.error) as errors,
       exists (select 1 from pfc.manual_scan j where j.id=r.id) as manual
    from recent r left join pfc.cells c on c.run=r.id
    group by r.id,r.started,r.ended,r.status,r.planned
  )
  select jsonb_build_object(
    'comparison',(select jsonb_agg(coalesce(ended,started) order by rank desc) from pair),
    'changes',(select coalesce(jsonb_agg(to_jsonb(ch) order by mx,barcode),'[]'::jsonb) from changes ch),
    'trend',(select coalesce(jsonb_agg(to_jsonb(t) order by day),'[]'::jsonb) from trend t),
    'runs',(select coalesce(jsonb_agg(to_jsonb(j) order by started desc,id desc),'[]'::jsonb) from journal j)
  ) into report;
  return report;
end;
$$;
revoke all on function public.pfc_analitik_history() from public, anon, authenticated;
grant execute on function public.pfc_analitik_history() to authenticated;
commit;
