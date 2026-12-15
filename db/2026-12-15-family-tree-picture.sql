-- Family tree picture (Dec 14 2026): a bottom box for each tree, and links from a person to a town,
-- a remembrance page and a family history, and where each box was dragged. Adds columns only; safe to run twice.
alter table public.family_trees add column if not exists root uuid references public.family_people(id) on delete set null;
alter table public.family_people add column if not exists town text;
alter table public.family_people add column if not exists pos_x real;
alter table public.family_people add column if not exists pos_y real;
alter table public.family_people add column if not exists memorial_id text references public.memorials(id) on delete set null;
alter table public.family_people add column if not exists history_town text;
alter table public.family_people add column if not exists history_family text;

-- Add the new fields to family_get by editing the live definition. Visitors still get a first name only
-- for living people: the new links are added to the full branch only.
do $do$
declare d text := pg_get_functiondef('public.family_get(text)'::regprocedure); n text;
begin
  if position('memorial_id' in d) > 0 then return; end if;
  n := replace(d, $a$'mine', mine, 'updated_at', t.updated_at,$a$, $b$'mine', mine, 'updated_at', t.updated_at, 'root', t.root,
    'pos', coalesce((select jsonb_object_agg(q.id, jsonb_build_array(q.pos_x, q.pos_y)) from family_people q where q.tree = t.id and q.pos_x is not null and q.pos_y is not null), '{}'::jsonb),$b$);
  if n = d then raise exception 'family_get changed: root line not found'; end if;
  d := n;
  n := replace(d, $a$'bio', p.bio, 'photo_url', p.photo_url, 'parent1', p.parent1, 'parent2', p.parent2)$a$,
    $b$'bio', p.bio, 'photo_url', p.photo_url, 'parent1', p.parent1, 'parent2', p.parent2,
          'town', p.town, 'town_name', (select w.name from towns w where w.slug = p.town),
          'memorial', (select jsonb_build_object('id', m.id, 'town', m.town, 'name', m.name) from memorials m where m.id = p.memorial_id and m.status = 'published'),
          'history_town', p.history_town, 'history_family', p.history_family)$b$);
  if n = d then raise exception 'family_get changed: person line not found'; end if;
  execute n;
end $do$;
