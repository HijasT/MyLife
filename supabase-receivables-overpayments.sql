-- Add explicit borrower credits for repayments above the outstanding balance.
-- Apply via Supabase migration tooling; existing loans and payments remain unchanged.
begin;
create table if not exists public.receivable_overpayments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 person_id uuid not null,
 currency text not null check(currency in ('AED','INR','USD')),
 amount numeric(14,2) not null check(amount > 0),
 received_on date not null,
 method text not null,
 note text,
 created_at timestamptz not null default now(),
 foreign key(user_id,person_id) references public.receivable_people(user_id,id)
);
create index if not exists receivable_overpayments_person_idx
 on public.receivable_overpayments(user_id,person_id,currency,received_on);
alter table public.receivable_overpayments enable row level security;
drop policy if exists receivable_overpayments_own on public.receivable_overpayments;
create policy receivable_overpayments_own on public.receivable_overpayments
 for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.receivable_overpayments from anon, authenticated;
grant select on public.receivable_overpayments to authenticated;

create or replace function public.record_receivable_payment(
 p_person uuid,p_currency text,p_amount numeric,p_date date,p_method text,p_note text default null,p_loan uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid();
 remaining numeric := p_amount;
 available numeric;
 portion numeric;
 l record;
begin
 if uid is null or p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2)
    or p_date is null or p_method is null or trim(p_method) = ''
    or p_currency not in ('AED','INR','USD') then
   raise exception 'Invalid repayment';
 end if;
 perform 1 from public.receivable_people where id=p_person and user_id=uid for update;
 if not found then raise exception 'Borrower not found'; end if;
 if p_loan is not null and not exists (
   select 1 from public.receivable_loans
   where id=p_loan and user_id=uid and person_id=p_person and currency=p_currency and lent_on<=p_date
 ) then raise exception 'Selected loan not found or not eligible'; end if;
 for l in select id,amount from public.receivable_loans
   where user_id=uid and person_id=p_person and currency=p_currency and lent_on<=p_date
   and (p_loan is null or id=p_loan) order by lent_on,created_at,id
 loop
   select l.amount-coalesce(sum(amount),0) into available
   from public.receivable_payments where user_id=uid and loan_id=l.id;
   portion := least(remaining,available);
   if portion > 0 then
     insert into public.receivable_payments(user_id,loan_id,amount,paid_on,method,note)
       values(uid,l.id,portion,p_date,p_method,p_note);
     remaining := remaining-portion;
   end if;
   exit when remaining=0;
 end loop;
 if remaining > 0 then
   insert into public.receivable_overpayments(user_id,person_id,currency,amount,received_on,method,note)
   values(uid,p_person,p_currency,remaining,p_date,p_method,p_note);
 end if;
end;
$$;
revoke all on function public.record_receivable_payment(uuid,text,numeric,date,text,text,uuid) from public,anon;
grant execute on function public.record_receivable_payment(uuid,text,numeric,date,text,text,uuid) to authenticated;
commit;