-- Checks db/2026-12-30-family-links.sql on a scratch database (never the live one). Every failed check stops the run.
insert into towns values('w','Wapella','SK');
insert into family_trees(id,slug,title,status,owner,owner_name) values('a0000000-0000-0000-0000-000000000001','smith','The Smiths','published','11111111-1111-1111-1111-111111111111','Ann'),('a0000000-0000-0000-0000-000000000002','reid','The Reids','published','22222222-2222-2222-2222-222222222222','Sam'),('a0000000-0000-0000-0000-000000000003','ann2','Ann again','published','11111111-1111-1111-1111-111111111111','Ann'),('a0000000-0000-0000-0000-000000000004','draft','Draft','draft','33333333-3333-3333-3333-333333333333','X');
insert into family_people(id,tree,given,surname,maiden,born_label,died_label,living,memorial_id) values
 ('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','John','Smith','','1880','',false,null),
 ('b0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','Mary','Smith','Reid','1885','1960',false,null),
 ('b0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000001','Ann','Smith','','1960','',true,null),
 ('b0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000001','Bert','Fox','','','',false,'mem1'),
 ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','John William','Smith','','about 1881','1950',false,null),
 ('c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000002','Mary','Reid','','1885','',false,null),
 ('c0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000002','Ann','Smith','','1960','',true,null),
 ('c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000002','Albert','Fawkes','','','',false,'mem1'),
 ('c0000000-0000-0000-0000-000000000005','a0000000-0000-0000-0000-000000000002','John','Smith','','1840','',false,null),
 ('c0000000-0000-0000-0000-000000000006','a0000000-0000-0000-0000-000000000002','John','Smith','','','',false,null),
 ('d0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000003','John','Smith','','1880','',false,null),
 ('e0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000004','John','Smith','','1880','',false,null);
create function st(t uuid) returns text language sql as $$ select string_agg(left(x->>'person',1)||right(x->>'person',1)||'-'||left(x->'other'->>'id',1)||right(x->'other'->>'id',1)||':'||(x->>'state'),' ' order by x->>'person', x->'other'->>'id') from jsonb_array_elements(family_links_mine(t)) x $$;
do $$
declare s uuid:='a0000000-0000-0000-0000-000000000001'; r uuid:='a0000000-0000-0000-0000-000000000002'; j uuid:='b0000000-0000-0000-0000-000000000001'; k uuid:='c0000000-0000-0000-0000-000000000001'; m uuid:='b0000000-0000-0000-0000-000000000002'; n uuid:='c0000000-0000-0000-0000-000000000002'; x jsonb; a text:='11111111-1111-1111-1111-111111111111'; b text:='22222222-2222-2222-2222-222222222222';
begin
  assert family_links_mine(s)='[]','signed out'; perform set_config('t.uid',b,true); assert family_links_mine(s)='[]','not mine'; x:=family_link_say(j,k,true); assert not (x->>'ok')::bool,'not my person';
  perform set_config('t.uid',a,true); assert st(s)='b1-c1:maybe b2-c2:maybe b4-c4:maybe','matches: '||coalesce(st(s),'none');
  insert into family_tree_towns values(s,'w'),(r,'w'); assert st(s) like '%b1-c6:maybe%','same town is enough with no years'; delete from family_tree_towns;
  x:=family_link_say(j,'e0000000-0000-0000-0000-000000000001',true); assert not (x->>'ok')::bool,'draft tree'; x:=family_link_say(j,n,true); assert not (x->>'ok')::bool,'not alike'; x:=family_link_say('b0000000-0000-0000-0000-000000000003','c0000000-0000-0000-0000-000000000003',true); assert not (x->>'ok')::bool,'living';
  x:=family_link_say(j,k,true); assert x->>'state'='waiting',x::text; assert st(s) like '%b1-c1:waiting%' and family_links_get('smith')='[]','nothing public yet'; x:=family_link_say(j,k,true); assert x->>'state'='waiting' and (select count(*) from family_links)=1,'I cannot accept my own question';
  assert family_links_pending()='[]','five minutes to take it back'; update family_links set created_at=now()-interval '10 minutes'; assert family_links_pending()->0->>'slug'='reid' and family_links_pending()->0->>'who'='Ann' and family_links_pending()->0->>'name'='John William Smith','asks the other builder';
  perform family_links_mailed('asked',array(select id from family_links)); assert family_links_pending()='[]','once';
  x:=family_link_say(j,k,false); assert (select count(*) from family_links)=0,'took it back'; perform family_link_say(j,k,true);
  perform set_config('t.uid',b,true); assert st(r) like '%c1-b1:asked%','they see it'; x:=family_link_say(k,j,true); assert x->>'state'='linked',x::text; assert st(r) like '%c1-b1:linked%','linked';
  assert family_links_pending()->0->>'kind'='yes' and family_links_pending()->0->>'slug'='smith' and family_links_pending()->0->>'who'='Sam','tells the asker'; perform family_links_mailed('yes',array(select id from family_links)); assert family_links_pending()='[]','once';
  perform set_config('t.uid','',true); assert family_links_get('smith')->0->>'slug'='reid' and (family_links_get('smith')->0->>'person')::uuid=j and family_links_get('reid')->0->>'slug'='smith' and (family_links_get('reid')->0->>'person')::uuid=k,'public both ways';
  update family_people set living=true where id=k; assert family_links_get('smith')='[]','living hides it'; update family_people set living=false where id=k; update family_trees set status='draft' where id=r; assert family_links_get('smith')='[]','private hides it'; update family_trees set status='published' where id=r;
  perform set_config('t.uid',a,true); x:=family_link_say(m,n,false); assert x->>'state'='no' and st(s) not like '%b2%','no is remembered'; perform set_config('t.uid',b,true); assert st(r) not like '%c2%','for both'; x:=family_link_say(n,m,true); assert not (x->>'ok')::bool,'no stands';
  x:=family_link_say(k,j,false); assert x->>'state'='no' and family_links_get('smith')='[]','either side can unlink';
  delete from family_trees where id=r; assert (select count(*) from family_links)=0,'gone with the tree';
end $$;
set role anon;
do $$ begin perform family_links_mine('a0000000-0000-0000-0000-000000000001'); raise exception 'anon mine'; exception when insufficient_privilege then null; end $$;
do $$ begin perform family_link_person('b0000000-0000-0000-0000-000000000003'); raise exception 'anon person'; exception when insufficient_privilege then null; end $$;
do $$ begin perform family_links_pending(); raise exception 'anon pending'; exception when insufficient_privilege then null; end $$;
select family_links_get('smith'); reset role; select 'all database checks passed' as result;
