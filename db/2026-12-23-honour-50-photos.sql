-- Dec 23 2026: Honour Pages hold up to 50 photos (was 6). Same function as before with only the photo limit changed.
-- Run BEFORE the website change goes live, or photos after the sixth would be dropped when the form is sent.
create or replace function public.submit_honour(p_memorial_id text, p_story text, p_photos jsonb, p_placed_by text, p_purchaser_name text, p_purchaser_email text, p_relationship text)
returns json language plpgsql security definer set search_path to 'public' as $function$
declare
  v_town text;
  v_id text;
  v_photos jsonb := '[]';
  p jsonb;
begin
  select town into v_town from memorials where id = p_memorial_id and status in ('pending','published');
  if v_town is null then
    return json_build_object('ok', false, 'error', 'We couldn''t find that person. Please go back and try again.');
  end if;
  if exists (select 1 from honour_pages where memorial_id = p_memorial_id and status = 'published') then
    return json_build_object('ok', false, 'error', 'This person already has an Honour Page.');
  end if;
  if coalesce(trim(p_purchaser_name),'') = ''
     or coalesce(trim(p_purchaser_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'Please enter your name and a working email address.');
  end if;
  if coalesce(trim(p_story),'') = '' and coalesce(jsonb_array_length(case when jsonb_typeof(p_photos) = 'array' then p_photos end), 0) = 0 then
    return json_build_object('ok', false, 'error', 'Please add their story or at least one photo.');
  end if;
  if jsonb_typeof(p_photos) = 'array' then
    for p in select value from jsonb_array_elements(p_photos) limit 50 loop
      if coalesce(p->>'url','') ~ '^https://zpqwrzsgpwwjrlbnfynn\.supabase\.co/storage/v1/object/public/honour/' then
        v_photos := v_photos || jsonb_build_array(jsonb_build_object(
          'url', left(p->>'url', 500), 'caption', nullif(left(trim(coalesce(p->>'caption','')), 200), '')));
      end if;
    end loop;
  end if;

  v_id := 'hp_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
  insert into honour_pages (id, memorial_id, town, story, photos, placed_by)
  values (v_id, p_memorial_id, v_town, nullif(left(trim(p_story), 6000), ''), v_photos,
          nullif(left(trim(p_placed_by), 200), ''));
  insert into honour_orders (honour_id, purchaser_name, purchaser_email, relationship)
  values (v_id, left(trim(p_purchaser_name), 120), lower(left(trim(p_purchaser_email), 200)),
          nullif(left(trim(p_relationship), 80), ''));
  return json_build_object('ok', true, 'id', v_id);
end $function$;
