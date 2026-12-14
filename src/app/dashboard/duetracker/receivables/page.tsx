"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient, getClientUser } from "@/lib/supabase/client";

type Person={id:string;name:string};
type Loan={id:string;person_id:string;currency:string;amount:number;lent_on:string;due_on:string|null;method:string;note:string|null};
type Payment={id:string;loan_id:string;amount:number;paid_on:string;method:string;note:string|null};
type Overpayment={id:string;person_id:string;currency:string;amount:number;received_on:string;method:string;note:string|null};
const currencies=["AED","INR","USD"];
const methods=["Bank transfer","Cash","UPI","Cheque","Other"];
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Dubai"});
const cents=(n:number)=>Math.round(Number(n)*100);
const money=(n:number,c:string)=>c+" "+(n/100).toLocaleString("en-AE",{minimumFractionDigits:2,maximumFractionDigits:2});
const card="rounded-xl border p-4 space-y-3";
const surface={background:"var(--card-bg)",borderColor:"var(--card-border)"};
const field="w-full rounded-lg border px-3 py-2 text-sm";
const button="rounded-lg bg-teal-700 px-4 py-2 text-white font-semibold disabled:opacity-50";
export default function ReceivablesPage(){
 const [db]=useState(createClient);
 const [uid,setUid]=useState("");
 const [people,setPeople]=useState<Person[]>([]);
 const [loans,setLoans]=useState<Loan[]>([]);
 const [payments,setPayments]=useState<Payment[]>([]);
 const [overpayments,setOverpayments]=useState<Overpayment[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [selected,setSelected]=useState("");
 const [search,setSearch]=useState("");
 const [currency,setCurrency]=useState("AED");
 const [mode,setMode]=useState<"loan"|"payment">("loan");
 const [name,setName]=useState("");
 const [amount,setAmount]=useState("");
 const [date,setDate]=useState(today);
 const [due,setDue]=useState("");
 const [method,setMethod]=useState(methods[0]);
 const [note,setNote]=useState("");
 const [allocation,setAllocation]=useState("");
 async function load(id:string){
  const fetchAll=async(table:string)=>{
   const rows=[]; for(let offset=0;;offset+=500){
    const result=await db.from(table).select("*").eq("user_id",id).order("id").range(offset,offset+499);
    if(result.error)throw result.error;
    rows.push(...(result.data??[])); if((result.data??[]).length<500)return rows;
   }
  };
  const [p,l,r,o]=await Promise.all([fetchAll("receivable_people"),fetchAll("receivable_loans"),fetchAll("receivable_payments"),fetchAll("receivable_overpayments")]);
  setPeople(p as Person[]);setLoans(l as Loan[]);setPayments(r as Payment[]);setOverpayments(o as Overpayment[]);
 }
 useEffect(()=>{void(async()=>{try{const user=await getClientUser(db);if(!user)throw new Error("Please sign in.");setUid(user.id);await load(user.id);}catch(e){setError(message(e));}finally{setLoading(false);}})();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[db]);
 function message(e:unknown){return typeof e==="object"&&e!==null&&"message" in e?String(e.message):"Something went wrong";}
 function paid(id:string){return payments.filter(p=>p.loan_id===id).reduce((s,p)=>s+cents(p.amount),0);}
 function stats(list:Loan[]){return list.reduce((s,l)=>{const a=cents(l.amount),p=paid(l.id),b=a-p;return {lent:s.lent+a,paid:s.paid+p,balance:s.balance+b,overdue:s.overdue+(l.due_on&&l.due_on<today()?b:0)};},{lent:0,paid:0,balance:0,overdue:0});}
 const personLoans=loans.filter(l=>l.person_id===selected);
 const personOverpayments=overpayments.filter(o=>o.person_id===selected);
 const overpaid=(c:string)=>overpayments.filter(o=>o.currency===c).reduce((s,o)=>s+cents(o.amount),0);
 const personCredit=(c:string)=>personOverpayments.filter(o=>o.currency===c&&o.received_on<=date).reduce((s,o)=>s+cents(o.amount),0);
 const requestedLoanCents=Number.isFinite(Number(amount))?cents(Number(amount)):0;
 const creditToApply=mode==="loan"&&selected?Math.min(Math.max(0,requestedLoanCents),personCredit(currency)):0;
 const eligible=personLoans.filter(l=>l.currency===currency&&l.lent_on<=date&&cents(l.amount)>paid(l.id));
 const max=eligible.filter(l=>!allocation||l.id===allocation).reduce((s,l)=>s+cents(l.amount)-paid(l.id),0);
 async function save(e:FormEvent){
  e.preventDefault();if(busy||!uid)return;setError("");
  const n=Number(amount);
  if(!Number.isFinite(n)||n<=0||n>999999999999.99||!/^\d+(\.\d{1,2})?$/.test(amount)||!date||date>today()){setError("Enter a positive amount with up to two decimals and a valid transaction date.");return;}
  if(mode==="loan"&&due&&due<date){setError("Due date cannot precede the loan date.");return;}
  if(mode==="payment"&&!selected){setError("Select a borrower before recording a repayment.");return;}
  setBusy(true);
  try{
   if(mode==="loan"){
    let person=selected;
    if(!person){
     if(!name.trim())throw new Error("Enter the borrower name.");
     const existing=people.find(p=>p.name.trim().toLowerCase()===name.trim().toLowerCase());
     if(existing)person=existing.id;
     else{const result=await db.from("receivable_people").insert({user_id:uid,name:name.trim()}).select("id").single();if(result.error)throw result.error;person=result.data.id;}
    }
    const result=await db.rpc("create_receivable_loan_with_credit",{p_person:person,p_currency:currency,p_amount:n,p_lent_on:date,p_due_on:due||null,p_method:method,p_note:note.trim()||null});
    if(result.error)throw result.error;setSelected(person);
   }else{
    const result=await db.rpc("record_receivable_payment",{p_person:selected,p_currency:currency,p_amount:n,p_date:date,p_method:method,p_note:note.trim()||null,p_loan:allocation||null});if(result.error)throw result.error;
   }
   setAmount("");setNote("");setName("");setDue("");setAllocation("");await load(uid);
  }catch(e){setError(message(e));}finally{setBusy(false);}
 }
 const active=people.find(p=>p.id===selected);
 return <div className="mx-auto max-w-6xl p-4 md:p-6 space-y-5" style={{color:"var(--text-primary)"}}>
  <h1 className="text-2xl font-bold">Due Tracker</h1>
  <nav className="flex gap-2" aria-label="Due Tracker sections"><Link className="rounded-lg border px-4 py-2" href="/dashboard/duetracker">Payables</Link><span aria-current="page" className={button}>Receivables</span></nav>
  <p style={{color:"var(--text-muted)"}}>Money lent, repayments and outstanding balances across all months.</p>
  {error&&<div role="alert" className="rounded-lg border border-red-500 p-3 text-red-500">{error}<p className="text-xs">If the receivables tables are missing, apply supabase-receivables.sql in Supabase.</p></div>}
  {loading?<p>Loading…</p>:<>
  <div className="grid gap-3 md:grid-cols-3">{currencies.filter(c=>c==="AED"||loans.some(l=>l.currency===c)||overpayments.some(o=>o.currency===c)).map(c=>{const s=stats(loans.filter(l=>l.currency===c));return <section key={c} className={card} style={surface}><h2 className="font-bold">{c}</h2>{[["Total lent",s.lent],["Recovered",s.paid],["Outstanding",s.balance],["Overdue",s.overdue],["Owed back to borrower",overpaid(c)]].map(([label,value])=><div key={label} className="flex justify-between text-sm"><span>{label}</span><strong>{money(Number(value),c)}</strong></div>)}</section>;})}</div>
  <div className="grid gap-4 lg:grid-cols-2">
   <section className={card} style={surface}><h2 className="font-bold">People</h2><input className={field} style={surface} aria-label="Search people" placeholder="Search people" value={search} onChange={e=>setSearch(e.target.value)}/>
   <button className={button} onClick={()=>{setSelected("");setMode("loan");setAllocation("");}}>+ New borrower</button>
   {people.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name)).map(p=><button key={p.id} className="block w-full text-left rounded-lg border p-3" style={{...surface,borderColor:selected===p.id?"#0d9488":"var(--card-border)"}} onClick={()=>{setSelected(p.id);setAllocation("");}}><strong>{p.name}</strong>{currencies.filter(c=>loans.some(l=>l.person_id===p.id&&l.currency===c)||overpayments.some(o=>o.person_id===p.id&&o.currency===c)).map(c=>{const s=stats(loans.filter(l=>l.person_id===p.id&&l.currency===c));const credit=overpayments.filter(o=>o.person_id===p.id&&o.currency===c).reduce((sum,o)=>sum+cents(o.amount),0);return <div key={c} className="text-sm mt-1">{money(s.balance,c)} pending · {money(s.paid,c)} recovered{credit>0?" · "+money(credit,c)+" owed back":s.balance===0?" · Settled":s.overdue>0?" · Overdue":s.paid>0?" · Partial":" · Unpaid"}</div>;})}</button>)}
   {!people.length&&<p>No borrowers yet. Add your first loan.</p>}</section>
   <form className={card} style={surface} onSubmit={save}>
   <h2 className="font-bold">{mode==="loan"?"Add loan":"Record repayment"}</h2>
   <div className="flex gap-2"><button type="button" className={mode==="loan"?button:"border rounded-lg px-3"} onClick={()=>{setMode("loan");setAllocation("");}}>Loan</button><button type="button" className={mode==="payment"?button:"border rounded-lg px-3"} disabled={!selected} onClick={()=>setMode("payment")}>Repayment</button></div>
   <label className="block text-sm">Borrower<select className={field} style={surface} value={selected} onChange={e=>{setSelected(e.target.value);setAllocation("");if(!e.target.value)setMode("loan");}}><option value="">New person</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {!selected&&<label className="block text-sm">Name<input className={field} style={surface} required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>}
   <label className="block text-sm">Currency<select className={field} style={surface} value={currency} onChange={e=>{setCurrency(e.target.value);setAllocation("");}}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
   <label className="block text-sm">Amount<input className={field} style={surface} required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
   <label className="block text-sm">Transaction date<input className={field} style={surface} required type="date" max={today()} value={date} onChange={e=>{setDate(e.target.value);setAllocation("");}}/></label>
   {mode==="loan"?<><label className="block text-sm">Expected repayment date (optional)<input className={field} style={surface} type="date" min={date} value={due} onChange={e=>setDue(e.target.value)}/></label>{selected&&personCredit(currency)>0&&<div className="rounded-lg border border-teal-600/40 p-3 text-sm space-y-1"><strong>Existing overpayment credit will be applied automatically</strong><div>Available credit: {money(personCredit(currency),currency)}</div><div>Credit applied to this loan: {money(creditToApply,currency)}</div><div>Net amount they will owe you: <strong>{money(Math.max(0,requestedLoanCents-creditToApply),currency)}</strong></div><p className="text-xs" style={{color:"var(--text-muted)"}}>The full loan amount remains recorded as disbursed. Applied credit is recorded as a non-cash settlement, and the borrower credit is reduced.</p></div>}</>:<><label className="block text-sm">Allocate repayment<select className={field} style={surface} value={allocation} onChange={e=>setAllocation(e.target.value)}><option value="">Oldest loan first (FIFO)</option>{eligible.map(l=><option key={l.id} value={l.id}>{l.lent_on} · {money(cents(l.amount)-paid(l.id),currency)} pending</option>)}</select></label><p className="text-sm">Outstanding available for allocation: {money(max,currency)}</p><p className="text-xs" style={{color:"var(--text-muted)"}}>Any amount above this balance will be recorded separately as money you owe back to the borrower.</p><button type="button" className="underline text-sm" disabled={max<=0} onClick={()=>setAmount((max/100).toFixed(2))}>Fill outstanding balance</button></>}
   <label className="block text-sm">Payment method<select className={field} style={surface} value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(m=><option key={m}>{m}</option>)}</select></label>
   <label className="block text-sm">Notes / reference<textarea className={field} style={surface} value={note} onChange={e=>setNote(e.target.value)}/></label>
   <button className={button} disabled={busy||!uid||(mode==="payment"&&!selected)}>{busy?"Saving…":mode==="loan"?"Save loan":"Save repayment"}</button>
   </form>
  </div>
  {active&&<section className={card} style={surface}><h2 className="font-bold">{active.name} — loan and repayment history</h2>{personOverpayments.length>0&&<div className="rounded-lg border border-amber-500/40 p-3 space-y-2"><strong className="text-amber-600">Overpayments — owed back to {active.name}</strong>{personOverpayments.sort((a,b)=>b.received_on.localeCompare(a.received_on)).map(o=><div key={o.id} className="text-sm"><strong>{money(cents(o.amount),o.currency)}</strong> · {o.received_on} · {o.method}{o.note&&<p>{o.note}</p>}</div>)}</div>}{[...personLoans].sort((a,b)=>b.lent_on.localeCompare(a.lent_on)).map(l=>{const balance=cents(l.amount)-paid(l.id);return <article key={l.id} className="border-t pt-3 space-y-2" style={{borderColor:"var(--card-border)"}}><div className="flex flex-wrap justify-between gap-2"><strong>{money(cents(l.amount),l.currency)} lent</strong><strong>{money(balance,l.currency)} pending</strong></div><p className="text-sm">{l.lent_on} · {l.method} · {l.due_on?"Due "+l.due_on:"No fixed due date"} · {balance===0?"Settled":l.due_on&&l.due_on<today()?"Overdue":paid(l.id)>0?"Partial":"Unpaid"}</p>{l.note&&<p className="text-sm">{l.note}</p>}{payments.filter(p=>p.loan_id===l.id).sort((a,b)=>b.paid_on.localeCompare(a.paid_on)).map(p=><div key={p.id} className="ml-3 border-l-2 border-teal-600 pl-3 text-sm"><strong>{p.method==="Credit applied"?"Credit applied · "+money(cents(p.amount),l.currency):money(cents(p.amount),l.currency)+" repaid"}</strong> · {p.paid_on} · {p.method==="Credit applied"?"Prior borrower credit":p.method}{p.note&&<p>{p.note}</p>}</div>)}</article>;})}</section>}
  </>}
 </div>;
}
