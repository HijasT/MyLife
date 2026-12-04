-- Apply in Supabase SQL Editor before using Receivables. Existing dues are untouched.
begin;
create table if not exists public.receivable_people (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (length(trim(name)) between 1 and 160),
 created_at timestamptz not null default now(),
 unique(user_id,id)
);
create unique index if not exists receivable_people_name_idx on public.receivable_people(user_id,lower(trim(name)));
create table if not exists public.receivable_loans (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 person_id uuid not null,
 currency text not null check(currency in ('AED','INR','USD')),
 amount numeric(14,2) not null check(amount > 0),
 lent_on date not null,
 due_on date check(due_on >= lent_on),
 method text not null,
 note text,
 created_at timestamptz not null default now(),
 foreign key(user_id,person_id) references public.receivable_people(user_id,id),
 unique(user_id,id)
);
create index if not exists receivable_loans_person_idx on public.receivable_loans(user_id,person_id,currency,lent_on);
create table if not exists public.receivable_payments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 loan_id uuid not null,
 amount numeric(14,2) not null check(amount > 0),
 paid_on date not null,
 method text not null,
 note text,
 created_at timestamptz not null default now(),
 foreign key(user_id,loan_id) references public.receivable_loans(user_id,id)
);
create index if not exists receivable_payments_loan_idx on public.receivable_payments(user_id,loan_id);
alter table public.receivable_people enable row level security;
alter table public.receivable_loans enable row level security;
alter table public.receivable_payments enable row level security;
drop policy if exists receivable_people_own on public.receivable_people;
create policy receivable_people_own on public.receivable_people for select to authenticated using(auth.uid()=user_id);
drop policy if exists receivable_people_insert on public.receivable_people;
create policy receivable_people_insert on public.receivable_people for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists receivable_loans_own on public.receivable_loans;
create policy receivable_loans_own on public.receivable_loans for select to authenticated using(auth.uid()=user_id);
drop policy if exists receivable_loans_insert on public.receivable_loans;
create policy receivable_loans_insert on public.receivable_loans for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists receivable_payments_own on public.receivable_payments;
create policy receivable_payments_own on public.receivable_payments for select to authenticated using(auth.uid()=user_id);
-- Atomic FIFO/manual allocation. Lock the borrower to serialize repayments.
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
 if uid is null or p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) or p_date is null or p_method is null or trim(p_method) = '' then
   raise exception 'Invalid repayment';
 end if;
 perform 1 from public.receivable_people where id=p_person and user_id=uid for update;
 if not found then raise exception 'Borrower not found'; end if;
 for l in select id,amount from public.receivable_loans
   where user_id=uid and person_id=p_person and currency=p_currency and lent_on<=p_date
   and (p_loan is null or id=p_loan) order by lent_on,created_at,id
 loop
   select l.amount-coalesce(sum(amount),0) into available from public.receivable_payments where user_id=uid and loan_id=l.id;
   portion := least(remaining,available);
   if portion > 0 then
     insert into public.receivable_payments(user_id,loan_id,amount,paid_on,method,note)
       values(uid,l.id,portion,p_date,p_method,p_note);
     remaining := remaining-portion;
   end if;
   exit when remaining=0;
 end loop;
 if remaining<>0 then raise exception 'Repayment exceeds eligible outstanding balance'; end if;
end;
$$;
revoke all on function public.record_receivable_payment(uuid,text,numeric,date,text,text,uuid) from public,anon;
grant execute on function public.record_receivable_payment(uuid,text,numeric,date,text,text,uuid) to authenticated;
commit;
