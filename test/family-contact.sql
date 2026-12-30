-- Checks db/2026-12-30-family-contact.sql on a scratch database (never the live one). Every failed check stops the run.
insert into family_trees(id,slug,status,owner) values('aaaaaaaa-0000-0000-0000-000000000001','smith','published','11111111-1111-1111-1111-111111111111');
do $$
declare t uuid:='aaaaaaaa-0000-0000-0000-000000000001'; r jsonb; d timestamptz;
begin
  assert not family_contact_open('smith'),'off until asked'; assert not family_contact_open('nope'),'no tree';
  assert family_contact_mine(t) is null,'signed out'; r:=family_contact_save(t,true,null); assert not (r->>'ok')::bool,'signed out save';
  perform set_config('t.uid','22222222-2222-2222-2222-222222222222',true); assert family_contact_mine(t) is null,'other person'; r:=family_contact_save(t,true,null); assert not (r->>'ok')::bool,'other person save';
  perform set_config('t.uid','11111111-1111-1111-1111-111111111111',true); assert not (family_contact_mine(t)->>'asked')::bool,'not asked';
  foreach r in array array['"hello"','"12345"','"<b>3065550123"','"1234567890123456"']::jsonb[] loop assert not (family_contact_save(t,true,r#>>'{}')->>'ok')::bool,'bad phone '||r::text; end loop;
  assert not family_contact_open('smith'),'bad phone saved nothing';
  r:=family_contact_save(t,true,' (306) 555-0123 '); assert (r->>'ok')::bool,r::text; assert family_contact_open('smith'),'open'; assert family_contact_mine(t)->>'phone'='(306) 555-0123','phone'; assert (select agreed_at from family_contact) is not null,'agreed';
  update family_trees set status='draft'; assert not family_contact_open('smith'),'draft'; update family_trees set status='published';
  r:=family_contact_save(t,true,''); assert family_contact_mine(t)->>'phone' is null and family_contact_open('smith'),'number removed, still open';
  perform family_contact_save(t,true,'3065550123'); perform family_contact_save(t,false,'3065550123'); assert not family_contact_open('smith') and (select phone is null and agreed_at is null from family_contact),'no clears number'; assert (family_contact_mine(t)->>'asked')::bool,'remembered';
  insert into family_contact_log(tree,from_name,from_email) values(t,'a','b'); delete from family_trees; assert (select count(*) from family_contact)+(select count(*) from family_contact_log)=0,'gone with the tree';
end $$;
set role anon;
do $$ begin perform 1 from family_contact; raise exception 'anon can read'; exception when insufficient_privilege then null; end $$;
do $$ begin perform family_contact_mine('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'anon can call mine'; exception when insufficient_privilege then null; end $$;
select family_contact_open('smith') as open_ok;
reset role; select 'all database checks passed' as result;
