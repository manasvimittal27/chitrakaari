-- Seed data for local development and `supabase db reset`.
-- Art styles only. Personas are intentionally left empty until their templates exist.

insert into public.art_styles (slug, name, region, description, palette, tools, is_active, sort_order)
values
  (
    'madhubani',
    'Madhubani',
    'Mithila, Bihar',
    'Bold double-line outlines filled with bright natural colours, borders of fish, peacocks, lotuses and fine hatching. Traditionally painted by women on walls and floors for weddings and festivals.',
    '[
      {"name": "Kumkum Red", "hex": "#C1272D"},
      {"name": "Haldi Yellow", "hex": "#E3A21A"},
      {"name": "Neel Indigo", "hex": "#1F3A93"},
      {"name": "Leaf Green", "hex": "#3E7B3A"},
      {"name": "Kesar Orange", "hex": "#E8731C"},
      {"name": "Gulabi Pink", "hex": "#D94F7B"},
      {"name": "Kajal Black", "hex": "#1B1B1B"},
      {"name": "Rice Paper", "hex": "#F6EEDC"}
    ]'::jsonb,
    '["fine-liner", "double-line-pen", "round-brush", "flat-fill", "hatching-brush", "dot-pen", "border-stamp", "eraser"]'::jsonb,
    true,
    10
  ),
  (
    'warli',
    'Warli',
    'Sahyadri, Maharashtra',
    'White figures built from circles, triangles and lines on an earthy red-brown ground. Scenes of dance, harvest and village life, painted by the Warli community with rice paste.',
    '[
      {"name": "Geru Red", "hex": "#8B3A2B"},
      {"name": "Mud Brown", "hex": "#6B4226"},
      {"name": "Rice Paste White", "hex": "#F4EFE6"},
      {"name": "Cow Dung Ochre", "hex": "#A0784A"},
      {"name": "Charcoal", "hex": "#2B2B2B"}
    ]'::jsonb,
    '["bamboo-stick-pen", "round-brush", "dot-pen", "triangle-stamp", "flat-fill", "eraser"]'::jsonb,
    true,
    20
  ),
  (
    'pattachitra',
    'Pattachitra',
    'Puri, Odisha',
    'Cloth-scroll painting with crisp black outlines, ornate floral borders and jewel-like natural pigments. Tells stories from mythology in a richly decorated, flat style.',
    '[
      {"name": "Hingula Red", "hex": "#C0392B"},
      {"name": "Harital Yellow", "hex": "#F1C40F"},
      {"name": "Shankha White", "hex": "#FAF7F0"},
      {"name": "Lamp Black", "hex": "#111111"},
      {"name": "Neela Blue", "hex": "#2C4F8C"},
      {"name": "Sabuja Green", "hex": "#2E7D4F"},
      {"name": "Khadi Ochre", "hex": "#C68B3E"}
    ]'::jsonb,
    '["fine-liner", "squirrel-hair-brush", "flat-fill", "border-brush", "ornament-stamp", "dot-pen", "eraser"]'::jsonb,
    true,
    30
  )
on conflict (slug) do update set
  name = excluded.name,
  region = excluded.region,
  description = excluded.description,
  palette = excluded.palette,
  tools = excluded.tools,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;
