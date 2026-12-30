-- Checks db/2026-12-30-family-matches.sql on a scratch database (never the live one). Every failed check stops the run.
insert into towns values('w','Wapella','SK'),('m','Midale','SK');
insert into cemeteries values('hill','w','Hill Cemetery');
insert into family_trees(id,slug,title,status,owner) values('aaaaaaaa-0000-0000-0000-000000000001','smith','The Smiths','published','11111111-1111-1111-1111-111111111111');
insert into family_tree_towns values('aaaaaaaa-0000-0000-0000-000000000001','w');
insert into family_people(id,tree,given,surname,maiden,born_label,died_label,living) values
 ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','John','Smith','','1880','',false),
 ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','Bill','Smith','','1890','',true),
 ('bbbbbbbb-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','Mary Ann','Reid','O''Brien','','May 1970',false),
 ('bbbbbbbb-0000-0000-0000-000000000004','aaaaaaaa-0000-0000-0000-000000000001','Eve','100%','','','',false);
insert into memorials(id,town,cemetery_id,name,maiden_name,birth_date_label,death_date_label,status) values
 ('yes','w','hill','Smith, John','','Mar 3, 1880','1950','published'),('near-year','m',null,'John Smith','','1881','1951','published'),
 ('wrong-year','w','hill','John Smith','','1840','1900','published'),('other-town-no-years','m',null,'John Smith','','','','published'),
 ('town-no-years','w','hill','John Smith','','','','published'),('smithson','w','hill','John Smithson','','1880','','published'),('jane','w','hill','Jane Smith','','1880','','published'),
 ('living','w','hill','Bill Smith','','1890','1960','published'),('hidden','w','hill','John Smith','','1880','','pending'),
 ('mary','m',null,'Mary O''Brien','','','1970','published'),('initial','m',null,'M. Reid','','','1970','published');
do $$
declare t uuid:='aaaaaaaa-0000-0000-0000-000000000001'; j uuid:='bbbbbbbb-0000-0000-0000-000000000001'; ma uuid:='bbbbbbbb-0000-0000-0000-000000000003'; r jsonb; ids text;
begin
  assert family_matches(t)='[]','signed out'; perform set_config('t.uid','22222222-2222-2222-2222-222222222222',true); assert family_matches(t)='[]','other person';
  r:=family_match_decide(j,'yes',true); assert not (r->>'ok')::bool,'other person decides';
  perform set_config('t.uid','11111111-1111-1111-1111-111111111111',true); r:=family_matches(t);
  select string_agg(y->>'id',',' order by o) into ids from jsonb_array_elements(r) x, jsonb_array_elements(x->'records') with ordinality q(y,o) where x->>'person'=j::text; assert ids='yes,town-no-years,near-year','john: '||coalesce(ids,'none');
  select string_agg(y->>'id',',' order by o) into ids from jsonb_array_elements(r) x, jsonb_array_elements(x->'records') with ordinality q(y,o) where x->>'person'=ma::text; assert ids='mary,initial','mary: '||coalesce(ids,'none');
  assert jsonb_array_length(r)=2,'nobody living, no wildcard names: '||r::text; assert r::text like '%Hill Cemetery%' and r::text like '%Wapella, SK%','place names';
  perform family_match_decide(j,'near-year',false); assert family_matches(t)::text not like '%near-year%','no is remembered';
  r:=family_match_decide(j,'hidden',true); assert not (r->>'ok')::bool,'hidden record'; r:=family_match_decide('bbbbbbbb-0000-0000-0000-000000000002','living',true); assert not (r->>'ok')::bool,'living';
  r:=family_match_decide(j,'yes',true); assert (r->>'ok')::bool,r::text;
  assert (select memorial_id='yes' and born_label='1880' and died_label='1950' and born_year=1880 and died_year=1950 and town='w' from family_people where id=j),'links, keeps what was typed, fills the blanks';
  assert family_matches(t)::text not like '%'||j||'%','done with john'; r:=family_match_decide(j,'mary',true); assert not (r->>'ok')::bool,'already connected';
  assert (select count(*)=1 and max(slug)='smith' from memorial_trees() where memorial_id='yes'),'on the page'; update family_trees set status='draft'; assert (select count(*) from memorial_trees())=0,'private tree stays private'; update family_trees set status='published';
  update family_people set living=true where id=j; assert (select count(*) from memorial_trees())=0,'living never shows';
end $$;
set role anon;
do $$ begin perform family_matches('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'anon can call'; exception when insufficient_privilege then null; end $$;
select count(*) as open_ok from memorial_trees(); reset role; select 'all database checks passed' as result;
