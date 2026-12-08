-- Milestone 3: food library, recipes and diary. Same conventions as 001.

create table food_item (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  name text not null,
  kind text not null default 'ingredient' check (kind in ('ingredient', 'packaged')),
  basis text not null default '100g' check (basis in ('100g', '100ml')),
  kcal numeric not null,
  protein_g numeric not null,
  carb_g numeric not null,
  fat_g numeric not null,
  barcode text,
  source text not null,
  archived boolean not null default false
);
create index food_item_barcode_idx on food_item (barcode);

create table food_unit (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  food_item_id uuid not null,
  label text not null,
  grams numeric not null
);
create index food_unit_item_idx on food_unit (food_item_id);

create table recipe (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  name text not null,
  servings_made numeric not null default 1 check (servings_made > 0),
  cooked_weight_g numeric,
  archived boolean not null default false
);

create table recipe_ingredient (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  recipe_id uuid not null,
  food_item_id uuid not null,
  quantity numeric not null,
  food_unit_id uuid,
  grams numeric not null
);
create index recipe_ingredient_recipe_idx on recipe_ingredient (recipe_id);

create table diary_entry (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  date text not null,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snacks')),
  food_item_id uuid,
  recipe_id uuid,
  log_method text not null check (log_method in ('grams', 'unit', 'servings', 'cooked_weight')),
  quantity numeric not null,
  food_unit_id uuid,
  grams numeric,
  kcal numeric not null,
  protein_g numeric not null,
  carb_g numeric not null,
  fat_g numeric not null,
  batch_snapshot jsonb,
  check ((food_item_id is null) <> (recipe_id is null))
);
create index diary_entry_date_idx on diary_entry (user_id, date);

create table day_log (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  synced_at timestamptz,
  date text not null,
  weight_kg numeric,
  food_complete boolean not null default false,
  unique (user_id, date)
);

-- RLS, synced_at trigger and sync index, as in 001.
do $$
declare t text;
begin
  foreach t in array array['food_item', 'food_unit', 'recipe', 'recipe_ingredient', 'diary_entry', 'day_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy owner_all on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format(
      'create trigger %I before insert or update on %I for each row execute function set_synced_at()',
      t || '_synced_at', t);
    execute format('create index %I on %I (user_id, synced_at)', t || '_synced_idx', t);
    insert into purge_tables values (t) on conflict do nothing;
  end loop;
end $$;
