-- Dec 29 2026: the upload receipt asks who owns the photo when the visitor picked "I'm not sure" (items.owner_rights = 'unsure').
-- Normal receipts stay at one per address per hour. A receipt that asks may go out even if a plain one just did, also max one an hour.
alter table public.upload_receipts add column if not exists ask boolean not null default false;

create or replace function public.upload_receipt_trg() returns trigger
language plpgsql security definer set search_path to 'public' as $f$
declare v_ask boolean := coalesce(new.owner_rights = 'unsure', false);
begin
  if new.contact_email is not null and new.contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     and not exists (select 1 from upload_receipts r
                     where lower(r.email)=lower(trim(new.contact_email)) and r.created_at > now() - interval '1 hour'
                       and (r.ask or not v_ask)) then
    insert into upload_receipts(key,email,town,name,ask)
    values (coalesce(new.batch_code,new.id::text), lower(trim(new.contact_email)), new.town, left(coalesce(new.contributor,''),80), v_ask)
    on conflict (key) do update set ask = true where excluded.ask and upload_receipts.sent_at is null;
  end if;
  return new;
exception when others then return new;
end $f$;

drop function public.upload_receipt_pending(integer);
create function public.upload_receipt_pending(p_limit integer default 20)
returns table(key text, email text, town_slug text, town_name text, name text, code text, n bigint, asks text[])
language sql security definer set search_path to 'public' as $f$
  select r.key, r.email, r.town, coalesce(t.name, r.town), r.name,
         (select i.batch_code from items i where coalesce(i.batch_code,i.id::text)=r.key limit 1),
         (select count(*) from items i where coalesce(i.batch_code,i.id::text)=r.key),
         case when r.ask then (select array_agg(distinct regexp_replace(i.title, ' \(\d+ of \d+\)$', ''))
            from items i where coalesce(i.batch_code,i.id::text)=r.key and i.owner_rights='unsure') end
  from upload_receipts r left join towns t on t.slug=r.town
  where r.sent_at is null and r.created_at < now() - interval '2 minutes'
  order by r.created_at limit p_limit;
$f$;
revoke all on function public.upload_receipt_pending(integer) from public, anon, authenticated;
grant execute on function public.upload_receipt_pending(integer) to service_role;
notify pgrst, 'reload schema';
