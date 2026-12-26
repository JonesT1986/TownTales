-- Checks db/2026-12-25-remembrance-links.sql on a scratch database (never the live one). Every failed check stops the run.
insert into auth.users values('11111111-1111-1111-1111-111111111111','Ann@b.ca'),('22222222-2222-2222-2222-222222222222','x@b.ca');
insert into towns values('w','Wapella','SK'),('m','Midale','SK');
insert into family_trees(id,title,owner,owner_name) values('aaaaaaaa-0000-0000-0000-000000000001','The Smith family','11111111-1111-1111-1111-111111111111','Ann Smith');
insert into family_people(id,tree,given,surname,born_label,died_label,living) values
 ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','John','Smith','1880','1950',false),
 ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','Bill','Smith','','',true),
 ('bbbbbbbb-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','Mary','McKay','1901','1970',false);
do $$
declare r json; mid text; m memorials; n int; g jsonb; p1 uuid:='bbbbbbbb-0000-0000-0000-000000000001'; p2 uuid:='bbbbbbbb-0000-0000-0000-000000000002'; p3 uuid:='bbbbbbbb-0000-0000-0000-000000000003';
begin
  -- who may send
  r:=family_add_memorial(p1,'w','me'); assert not (r->>'ok')::bool,'signed out';
  perform set_config('t.uid','22222222-2222-2222-2222-222222222222',true); r:=family_add_memorial(p1,'w','me'); assert not (r->>'ok')::bool,'not the owner';
  perform set_config('t.uid','11111111-1111-1111-1111-111111111111',true);
  r:=family_add_memorial(p2,'w','me'); assert not (r->>'ok')::bool and r->>'error' like '%died%','living';
  r:=family_add_memorial(p1,'w',' '); assert not (r->>'ok')::bool,'no source';
  r:=family_add_memorial(p1,'w','My grandfather',null,'Hill Cemetery'); assert (r->>'ok')::bool, r::text; mid:=r->>'id';
  select * into m from memorials where id=mid; assert m.status='pending' and m.name='John Smith' and m.cemetery_id is null and m.cemetery_name='Hill Cemetery' and m.source like '%Ann Smith%My grandfather','row '||m::text;
  assert (select memorial_id from family_people where id=p1)=mid,'linked';
  r:=family_add_memorial(p1,'w','again'); assert not (r->>'ok')::bool,'twice';
  update family_trees set slug='s' where true; g:=family_get('s');
  assert (select (x->>'memorial_waiting')::bool and x->'memorial'='null' from jsonb_array_elements(g->'people') x where x->>'id'=p1::text),'waiting shown to owner';
  -- marked living again: withdrawn
  r:=family_add_memorial(p3,'w','aunt'); update family_people set living=true where id=p3; assert (select status from memorials where id=r->>'id')='declined','withdrawn';
  update family_people set living=false where id=p3; r:=family_add_memorial(p3,'w','aunt'); assert (r->>'ok')::bool,'can send again'; update memorials set status='published' where id=r->>'id';
  update family_people set living=true where id=p3; assert (select status from memorials where id=r->>'id')='published','published is left alone'; update family_people set living=false where id=p3;
  -- the old 13-argument call still works; a typed name that is loaded is used
  insert into cemeteries values('hill','w','Hill Cemetery');
  r:=submit_memorial(p_town=>'w',p_cemetery_id=>'',p_name=>'Zed Quill',p_maiden_name=>'',p_birth_date_label=>'',p_birth_place=>'',p_death_date_label=>'1960',p_death_place=>'',p_note=>'',p_submitter_name=>'A',p_submitter_email=>'a@b.ca',p_relationship=>'',p_attestation=>'x'); assert (r->>'ok')::bool,'old call';
  r:=submit_memorial('w','','Yan Quill','','','','1961','','','A','a@b.ca','','x','  hill  cemetery '); assert (select cemetery_id from memorials where id=r->>'id')='hill','typed = loaded';
  -- a cemetery is loaded
  insert into memorials(id,town,cemetery_id,cemetery_name,name,maiden_name,birth_date_label,death_date_label,source) values
   ('c1','w','hill','Hill Cemetery','Smith, John Jr.',null,'1880','Feb 20, 1950','GenWeb'),('c2','w','hill','Hill Cemetery','John Smith',null,'1920','1990','GenWeb'),
   ('c3','w','hill','Hill Cemetery','J. H. Smith',null,'','1950','GenWeb'),('c4','m',null,null,'John Smith',null,'1880','1950','GenWeb'),
   ('c5','w','hill','Hill Cemetery','Mary MacKay',null,'1901','1970','GenWeb'),('c6','w','hill','Hill Cemetery','Robert Smith',null,'1880','1950','GenWeb'),('c7','w','hill','Hill Cemetery','Smith',null,'','1950','GenWeb');
  assert (select array_agg(record_id order by record_id) from memorial_matches where family_id=mid)=array['c1','c3'],'matches '||(select array_agg(record_id)::text from memorial_matches where family_id=mid);
  assert (select strong from memorial_matches where record_id='c1') and not (select strong from memorial_matches where record_id='c3'),'strong';
  assert exists(select 1 from memorial_matches where record_id='c5'),'McKay / MacKay';
  insert into memorial_not_same values(mid,'c3'); assert not exists(select 1 from memorial_matches where record_id='c3'),'dismissed';
  -- merge
  insert into memorial_photos(memorial_id,status,url) values(mid,'published','fam'),('c1','published','rec'),('c1','pending','rec2');
  insert into memorial_contributions(memorial_id,kind,status,body) values('c1','bio','published','b');
  insert into follows(user_id,kind,ref) values('22222222-2222-2222-2222-222222222222','memorial','c1');
  insert into family_people(tree,given,living,memorial_id) values('aaaaaaaa-0000-0000-0000-000000000001','Copy',false,'c1');
  r:=memorial_merge('c2','c1'); assert not (r->>'ok')::bool,'two records'; r:=memorial_merge(mid,'c4'); assert not (r->>'ok')::bool,'other town';
  r:=memorial_merge(mid,'c1'); assert (r->>'ok')::bool and (r->>'left_over')::int=1,r::text;
  select * into m from memorials where id=mid; assert m.status='published' and m.cemetery_id='hill' and m.death_date_label='Feb 20, 1950' and m.birth_date_label='1880' and m.source like '%My grandfather. Cemetery record: GenWeb','merged '||m::text;
  assert (select url from memorial_photos where memorial_id=mid and status='published')='fam' and (select count(*) from memorial_photos where memorial_id=mid)=2 and (select count(*) from memorial_contributions where memorial_id=mid)=1,'children';
  assert (select count(*) from family_people where memorial_id=mid)=2 and (select ref from follows)=mid,'links';
  update memorials set status='published' where id='c1'; assert (select status from memorials where id='c1')='declined','reload does not bring it back';
  assert (select memorial_merged_to('c1'))=mid,'old link'; assert not exists(select 1 from memorial_matches where record_id='c1'),'gone from the list';
  r:=memorial_merge(mid,'c1'); assert not (r->>'ok')::bool,'merge twice'; assert (select count(*) from memorial_merges)=1,'log';
end $$;
-- the public can't see or do any of the admin parts
do $$ declare q text; begin
  foreach q in array array['select * from memorial_matches','select * from memorial_merges','select * from memorial_not_same','select memorial_merge(''a'',''b'')'] loop
    set local role anon; begin execute q; raise exception 'anon could: %',q; exception when insufficient_privilege then null; end;
    set local role authenticated; begin execute q; raise exception 'user could: %',q; exception when insufficient_privilege then null; end;
  end loop; reset role; end $$;
set role service_role; select count(*) from memorial_matches; reset role;
select 'ALL PASSED';
