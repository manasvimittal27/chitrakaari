-- Kamalini templates draw the hair themselves (persona.json "hair": "template"): the person's
-- hair is never traced. Allow that mode on public.personas (kit content only, no new data).
alter table public.personas drop constraint personas_hair_check;
alter table public.personas
  add constraint personas_hair_check check (hair in ('full', 'under-headwear', 'none', 'template'));
