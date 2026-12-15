-- A helper can stop helping with a tree. Only their own helper row goes; the tree is untouched.
create or replace function family_helper_leave(p_slug text) returns jsonb language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false); end if;
  select tr.id into t from family_trees tr join family_helpers h on h.tree = tr.id where tr.slug = p_slug and h.user_id = auth.uid();
  if t is null then return jsonb_build_object('ok', false); end if;
  delete from family_suggestions where tree = t and by_user = auth.uid() and sent_at is null;
  delete from family_helpers where tree = t and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function family_helper_leave(text) to authenticated;
