-- Fixes receipt edits being silently discarded.
-- guard_filed_receipts() is a BEFORE trigger, so the row it returns is the row that gets saved.
-- It returned the old row on UPDATE, which undid every edit while still reporting success.
-- Safe to run twice.
create or replace function public.guard_filed_receipts() returns trigger
language plpgsql security invoker as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.clients where id = old.client_id) then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and (new.client_id, new.name, new.total, new.vat, new.vat_rate, new.date, new.image_path)
         is not distinct from (old.client_id, old.name, old.total, old.vat, old.vat_rate, old.date, old.image_path) then
    return new;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and exists (
       select 1 from public.filed_quarters f
       where f.client_id = old.client_id and old.date between f.period_start and f.period_end) then
    raise exception 'This receipt is in a filed VAT quarter. Unfile the quarter to change it.'
      using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and exists (
       select 1 from public.filed_quarters f
       where f.client_id = new.client_id and new.date between f.period_start and f.period_end) then
    raise exception 'That date is in a filed VAT quarter. Unfile the quarter to add receipts to it.'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
