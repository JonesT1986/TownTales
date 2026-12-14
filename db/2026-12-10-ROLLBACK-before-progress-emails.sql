-- Put back the Dec 10 live versions (before progress emails / waitlist extras), if ever needed.
CREATE OR REPLACE FUNCTION public.book_unsubscribe(tok uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare n integer;
begin
  update public.book_interest set updates_ok = false where unsub_token = tok;
  get diagnostics n = row_count;
  return n > 0;
end $function$;

CREATE OR REPLACE FUNCTION public.follow_check_book_stages()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare t record; s jsonb; e jsonb; n int := 0; got int;
begin
  for t in select distinct ref from follows where kind = 'town' loop
    begin
      s := book_progress(t.ref);
      for e in select * from jsonb_array_elements(coalesce(s->'levels', '[]'::jsonb)) loop
        if (e->>'met')::boolean then
          insert into book_stage_events(town, stage) values (t.ref, e->>'key') on conflict (town, stage) do nothing;
          get diagnostics got = row_count; n := n + got;
        end if;
      end loop;
      if exists (select 1 from town_books where slug = t.ref) then
        insert into book_stage_events(town, stage) values (t.ref, 'ready') on conflict (town, stage) do nothing;
        get diagnostics got = row_count; n := n + got;
      end if;
    exception when others then null;
    end;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.follow_tick()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'vault'
AS $function$
declare v_url text; v_key text;
begin
  perform follow_check_book_stages();
  delete from page_changes where created_at < now() - interval '120 days';
  if exists (select 1 from follow_stage_pending(1)) then
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'follow_notify_url';
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'follow_notify_key';
    if v_url is not null and v_key is not null then
      perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-key', v_key), body := '{"action":"send"}'::jsonb);
    end if;
  end if;
exception when others then null;
end $function$;
