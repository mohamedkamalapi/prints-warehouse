-- إضافة خانة الباركود للأصناف (لو القاعدة اتعملت قبل كده)
alter table public.items add column if not exists barcode text;
create index if not exists items_barcode_idx on public.items (barcode);
