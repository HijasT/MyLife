-- Apply existing borrower overpayment credits to future loans for the same person and currency.
-- Credits are consumed FIFO and represented as non-cash settlements against the new loan.
begin;

create or replace function public.create_receivable_loan_with_credit(
 p_person uuid,
 p_currency text,
 p_amount numeric,
 p_lent_on date,
 p_due_on date default null,
 p_method text default null,
 p_note text default null
) returns table(loan_id uuid, credit_applied numeric, outstanding numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
 uid uuid := auth.uid();
 new_loan uuid;
 remaining_credit numeric;
 credit_row record;
 portion numeric;
 applied numeric := 0;
begin
 if uid is null
    or p_amount is null or p_amount <= 0 or p_amount > 999999999999.99
    or p_amount <> round(p_amount,2)
    or p_lent_on is null or p_lent_on > (now() at time zone 'Asia/Dubai')::date
    or p_due_on is not null and p_due_on < p_lent_on
    or p_method is null or trim(p_method) = ''
    or p_currency not in ('AED','INR','USD') then
   raise exception 'Invalid loan details';
 end if;

 perform 1
 from public.receivable_people
 where id=p_person and user_id=uid
 for update;
 if not found then raise exception 'Borrower not found'; end if;

 insert into public.receivable_loans(user_id,person_id,currency,amount,lent_on,due_on,method,note)
 values(uid,p_person,p_currency,p_amount,p_lent_on,p_due_on,p_method,p_note)
 returning id into new_loan;

 remaining_credit := p_amount;
 for credit_row in
   select id,amount,received_on,method,note
   from public.receivable_overpayments
   where user_id=uid and person_id=p_person and currency=p_currency and received_on<=p_lent_on
   order by received_on,created_at,id
   for update
 loop
   exit when remaining_credit <= 0;
   portion := least(remaining_credit,credit_row.amount);
   if portion <= 0 then continue; end if;

   insert into public.receivable_payments(user_id,loan_id,amount,paid_on,method,note)
   values(
     uid,new_loan,portion,p_lent_on,'Credit applied',
     concat('Applied prior overpayment credit',case when credit_row.note is not null and trim(credit_row.note)<>'' then ': '||credit_row.note else '' end)
   );

   if portion = credit_row.amount then
     delete from public.receivable_overpayments where id=credit_row.id and user_id=uid;
   else
     update public.receivable_overpayments
       set amount=amount-portion
       where id=credit_row.id and user_id=uid;
   end if;

   remaining_credit := remaining_credit-portion;
   applied := applied+portion;
 end loop;

 return query select new_loan,applied,p_amount-applied;
end;
$$;

revoke all on function public.create_receivable_loan_with_credit(uuid,text,numeric,date,date,text,text) from public,anon;
grant execute on function public.create_receivable_loan_with_credit(uuid,text,numeric,date,date,text,text) to authenticated;

commit;
