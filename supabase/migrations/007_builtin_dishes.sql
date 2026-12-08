-- Built-in Indian dishes from the Indian Nutrient Databank (INDB): ready-made dish items, and
-- a source, serving label and note on recipes. Apply before deploying the app version that
-- seeds them, so their rows can be pushed.
alter table food_item drop constraint food_item_kind_check;
alter table food_item
  add constraint food_item_kind_check check (kind in ('ingredient', 'packaged', 'dish')),
  add column note text;

alter table recipe
  add column source text,
  add column serving_label text,
  add column note text;
