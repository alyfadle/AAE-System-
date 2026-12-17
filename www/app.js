'use strict';

const DB_NAME='brand_store_erp', DB_STORE='state', DB_KEY='main';
const money=n=>`${Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} ج.م`;
const uid=p=>`${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,7)}`;
const now=()=>new Date().toISOString();

const defaults=()=>({
 version:1,
 settings:{storeName:'BRAND STORE',themeMode:'dark',themeStyle:'midnight'},
 cashDrawer:0,totalProfit:0,
 products:[],invoices:[],
 parties:[{id:'cash-customer',name:'عميل نقدي',phone:'-',kind:'customer',balance:0}],
 channels:[],channelLogs:[],onlineCatalog:[],onlineLogs:[],
 repairs:[],expenses:[],employees:[],commissions:[],
 cashLedger:[],partyTransactions:[],shifts:[],audit:[],
 stockMovements:[],reconciliations:[],
 purchases:[],users:[]
});

let db=defaults(),cart=[],dbConn=null,toastTimer;

function openDB(){
 return new Promise((resolve,reject)=>{
  if(!('indexedDB'in window)){resolve(null);return}
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(DB_STORE);
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}

async function load(){
 try{
  dbConn=await openDB();
  if(dbConn){
   const val=await new Promise((resolve,reject)=>{
    const r=dbConn.transaction(DB_STORE,'readonly').objectStore(DB_STORE).get(DB_KEY);
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
   });
   if(val)db=normalize(val);
  }else{
   const raw=localStorage.getItem(DB_KEY);
   if(raw)db=normalize(JSON.parse(raw));
  }
 }catch(e){
  console.error(e);
  notify('تعذر قراءة البيانات المحفوظة؛ تحقق من مساحة الجهاز.');
 }
}

function normalize(input){
 const base=defaults(),old=input||{};
 const out={
  ...base,...old,
  settings:{
   ...base.settings,...(old.settings||{}),
   storeName:old.settings?.storeName||old.ui?.storeTitle||base.settings.storeName,
   themeMode:old.settings?.themeMode||old.settings?.theme||old.ui?.theme||base.settings.themeMode,
   themeStyle:old.settings?.themeStyle||'midnight'
  }
 };

 for(const k of [
  'products','invoices','parties','channels','channelLogs',
  'onlineCatalog','onlineLogs','repairs','expenses','employees',
  'commissions','cashLedger','partyTransactions','shifts','audit',
  'stockMovements','reconciliations','purchases','users'
 ]){
  out[k]=Array.isArray(old[k])?old[k]:base[k];
 }

 out.employees=out.employees.map(e=>({
  ...e,
  due:Number(e.due??e.earnedComm??0),
  phone:e.phone||'',
  name:e.name||'موظف'
 }));

 out.products=out.products.map(p=>({
  ...p,
  qty:Number(p.qty||0),
  cost:Number(p.cost||0),
  price:Number(p.price||0)
 }));

 out.channels=out.channels.map(c=>({
  ...c,
  balance:Number(c.balance||0)
 }));

 out.cashDrawer=Number(old.cashDrawer||0);
 out.totalProfit=Number(old.totalProfit||0);

 if(!Number.isFinite(Number(old.cashOpeningBalance))){
  const net=out.cashLedger.reduce(
   (s,x)=>s+(x.type==='in'?1:-1)*Number(x.amount||0),0
  );
  out.cashOpeningBalance=out.cashDrawer-net;
  out.cashBaselineMigrated=true;
 }

 out.products=out.products.map(p=>{
  if(!Number.isFinite(Number(p.openingQty))){
   const sold=out.invoices.reduce(
    (s,i)=>s+(i.items||[])
     .filter(x=>x.id===p.id)
     .reduce((a,x)=>a+Number(x.qty||0),0),0
   );
   p.openingQty=Number(p.qty||0)+sold;
   p.openingBaselineMigrated=true;
  }
  return p;
 });

 out.channels=out.channels.map(c=>{
  if(!Number.isFinite(Number(c.openingBalance))){
   const net=out.channelLogs
    .filter(x=>x.channel===c.name)
    .reduce(
     (s,x)=>s+(x.type==='deposit'?1:-1)*Number(x.amount||0),0
    );
   c.openingBalance=Number(c.balance||0)-net;
   c.openingBaselineMigrated=true;
  }
  return c;
 });

 out.parties=out.parties.map(p=>{
  if(!Number.isFinite(Number(p.openingBalance))){
   const net=out.partyTransactions
    .filter(x=>x.partyId===p.id)
    .reduce(
     (s,x)=>p.kind==='customer'
      ?s+(x.type==='sale_credit'?1:-1)*Number(x.amount||0)
      :s+(x.type==='supplier_payment'?1:-1)*Number(x.amount||0),
     0
    );
   p.openingBalance=Number(p.balance||0)-net;
   p.openingBaselineMigrated=true;
  }
  return p;
 });

 return out;
}

async function persist(){
 if(dbConn){
  await new Promise((resolve,reject)=>{
   const tx=dbConn.transaction(DB_STORE,'readwrite');
   tx.objectStore(DB_STORE).put(db,DB_KEY);
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error);
  });
 }else{
  localStorage.setItem(DB_KEY,JSON.stringify(db));
 }
}

function notify(msg){
 const el=document.getElementById('toast');
 el.textContent=msg;
 el.classList.add('show');
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>el.classList.remove('show'),2600);
}

function audit(msg,meta={}){
 db.audit.unshift({
  id:uid('aud'),
  time:now(),
  actor:db.settings.currentUser||'مدير النظام',
  msg,
  entity:meta.entity||'system',
  source:meta.source||'app',
  previousId:db.audit[0]?.id||null
 });
}

function el(id){return document.getElementById(id)}

function safe(v){
 return String(v??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
 }[c]));
}

function go(page){
 document.querySelectorAll('.page').forEach(x=>
  x.classList.toggle('active',x.id===`page-${page}`)
 );

 document.querySelectorAll('.nav-btn').forEach(x=>
  x.classList.toggle('active',x.dataset.page===page)
 );

 const mainPages=['dashboard','pos','inventory','services'];

 el('moreBtn')?.classList.toggle('active',!mainPages.includes(page));
 el('moreMenu').hidden=true;
 el('moreBtn').setAttribute('aria-expanded','false');

 if(page==='pos')renderPos();
 if(page==='inventory')renderStock();
 if(page==='accounts')renderParties();
 if(page==='services')renderChannels();
 if(page==='repairs')renderRepairs();
 if(page==='finance')renderFinance();

 if(page==='reports'){
  renderReports();
  renderReconciliation();
 }

 if(page==='purchases')window.renderPurchases?.();
}

function applyAppearance(){
 document.documentElement.dataset.theme=db.settings.themeMode||'dark';
 document.documentElement.dataset.style=db.settings.themeStyle||'midnight';

 document.querySelectorAll('[data-style]').forEach(b=>
  b.classList.toggle(
   'selected',
   b.dataset.style===(db.settings.themeStyle||'midnight')
  )
 );
}

async function chooseStyle(style){
 const allowed=['midnight','pearl','royal','emerald','glass','sunset'];
 if(!allowed.includes(style))return;

 db.settings.themeStyle=style;
 applyAppearance();
 await persist();
 notify('تم تغيير الثيم وحفظ اختيارك');
}

function bindNav(){
 document.querySelectorAll('[data-page]').forEach(b=>
  b.addEventListener('click',()=>go(b.dataset.page))
 );

 document.querySelectorAll('[data-go]').forEach(b=>
  b.addEventListener('click',()=>go(b.dataset.go))
 );

 el('moreBtn').addEventListener('click',()=>{
  const menu=el('moreMenu');
  menu.hidden=!menu.hidden;
  el('moreBtn').setAttribute('aria-expanded',String(!menu.hidden));
 });

 document.addEventListener('click',e=>{
  if(!e.target.closest('#moreMenu')&&!e.target.closest('#moreBtn')){
   el('moreMenu').hidden=true;
   el('moreBtn').setAttribute('aria-expanded','false');
  }
 });

 document.querySelectorAll('.theme-option').forEach(b=>
  b.addEventListener('click',()=>chooseStyle(b.dataset.style))
 );
}

function renderDashboard(){
 const invToday=db.invoices.filter(
  i=>new Date(i.date).toDateString()===new Date().toDateString()
 );

 const sales=invToday.reduce((a,i)=>a+i.total,0);
 const profits=invToday.reduce((a,i)=>a+i.profit,0);
 const wallets=db.channels.reduce((a,c)=>a+Number(c.balance||0),0);
 const stock=db.products.reduce((a,p)=>a+Number(p.qty||0),0);

 const expensesToday=db.expenses
  .filter(x=>new Date(x.date).toDateString()===new Date().toDateString())
  .reduce((a,x)=>a+x.amount,0);

 el('statsGrid').innerHTML=[
  ['مبيعات اليوم',money(sales),'▣'],
  ['نقدية الدرج',money(db.cashDrawer),'▤'],
  ['أرصدة المحافظ والماكينات',money(wallets),'⇄'],
  ['أصناف المخزن',stock.toLocaleString('en-US'),'▦'],
  ['مصروفات اليوم',money(expensesToday),'−']
 ].map(([t,v,i])=>`
  <div class="stat-card">
   <div class="stat-top"><span>${t}</span><span class="stat-icon">${i}</span></div>
   <strong class="stat-value">${v}</strong>
   <small class="stat-note">
    ${t==='مبيعات اليوم'?`ربح اليوم ${money(profits)}`:'بيانات محفوظة على الجهاز'}
   </small>
  </div>
 `).join('');

 el('todayLabel').textContent=new Date().toLocaleDateString(
  'ar-EG',{weekday:'long',day:'numeric',month:'long'}
 );

 el('recentInvoices').innerHTML=db.invoices.slice(0,5).map(i=>`
  <div class="list-row">
   <div>
    <b>${safe(i.id)}</b>
    <small>${safe(i.partyName)} • ${new Date(i.date).toLocaleString('ar-EG')}</small>
   </div>
   <span class="amount">${money(i.total)}</span>
  </div>
 `).join('')||'<div class="empty-state">لا توجد فواتير مسجلة حتى الآن.</div>';
}

function renderPos(){
 const q=(el('posSearch').value||'').trim().toLowerCase();
 const list=db.products.filter(p=>p.name.toLowerCase().includes(q));

 el('posProducts').innerHTML=list.map(p=>`
  <button class="product-card" data-add="${safe(p.id)}" ${p.qty<=0?'disabled':''}>
   <b>${safe(p.name)}</b>
   <small>متاح: ${p.qty}</small>
   <strong>${money(p.price)}</strong>
   <small>اضغط للإضافة</small>
  </button>
 `).join('')||'<div class="empty-state">لا توجد أصناف مطابقة.</div>';

 document.querySelectorAll('[data-add]').forEach(b=>
  b.addEventListener('click',()=>addCart(b.dataset.add))
 );

 const customers=db.parties.filter(p=>p.kind==='customer');

 el('posCustomer').innerHTML=customers.map(p=>
  `<option value="${safe(p.id)}">${safe(p.name)}</option>`
 ).join('');

 renderCart();

 el('invoiceList').innerHTML=table(
  ['الفاتورة','العميل','الإجمالي','نقدي','آجل','التاريخ'],
  db.invoices.map(i=>[
   safe(i.id),safe(i.partyName),money(i.total),money(i.cash),
   money(i.credit),new Date(i.date).toLocaleDateString('ar-EG')
  ])
 );
}

function addCart(id){
 const p=db.products.find(x=>x.id===id);
 if(!p)return;

 const line=cart.find(x=>x.id===id);

 if(line){
  if(line.qty>=p.qty)return notify('الكمية المتاحة لا تكفي');
  line.qty++;
 }else{
  cart.push({
   id:p.id,name:p.name,price:Number(p.price),
   cost:Number(p.cost),qty:1
  });
 }

 renderCart();
}

function renderCart(){
 const total=cart.reduce((a,x)=>a+x.price*x.qty,0);
 const cash=Math.max(0,Number(el('cashPaid').value||0));

 el('cartCount').textContent=`${cart.reduce((a,x)=>a+x.qty,0)} وحدات`;
 el('cartTotal').textContent=money(total);
 el('cartCredit').textContent=money(Math.max(0,total-cash));

 el('cartItems').classList.toggle('empty-state',!cart.length);

 el('cartItems').innerHTML=cart.map(x=>`
  <div class="list-row">
   <div><b>${safe(x.name)}</b><small>${money(x.price)} × ${x.qty}</small></div>
   <div>
    <span class="amount">${money(x.price*x.qty)}</span>
    <button class="text-btn" data-remove="${safe(x.id)}">حذف</button>
   </div>
  </div>
 `).join('')||'السلة فارغة، أضف صنفًا للبدء.';

 document.querySelectorAll('[data-remove]').forEach(b=>
  b.addEventListener('click',()=>{
   cart=cart.filter(x=>x.id!==b.dataset.remove);
   renderCart();
  })
 );
}

async function checkout(){
 if(!cart.length)return notify('السلة فارغة');

 const total=cart.reduce((a,x)=>a+x.price*x.qty,0);
 const cost=cart.reduce((a,x)=>a+x.cost*x.qty,0);
 const cash=Number(el('cashPaid').value||0);

 if(cash<0||cash>total)
  return notify('راجع قيمة النقدي؛ لا يمكن أن تتجاوز إجمالي الفاتورة');

 const credit=total-cash;
 const party=db.parties.find(p=>p.id===el('posCustomer').value);

 if(credit>0&&(!party||party.id==='cash-customer'))
  return notify('اختر عميلًا مسجلًا للبيع الآجل');

 for(const x of cart){
  const p=db.products.find(z=>z.id===x.id);
  if(!p||p.qty<x.qty)
   return notify(`الكمية غير كافية للصنف ${x.name}`);
 }

 cart.forEach(x=>{
  const p=db.products.find(p=>p.id===x.id);
  p.qty-=x.qty;

  db.stockMovements.unshift({
   id:uid('stk'),productId:p.id,productName:p.name,
   type:'sale',qty:-x.qty,date:now(),note:'صرف بفاتورة بيع'
  });
 });

 if(credit>0){
  party.balance=Number(party.balance||0)+credit;

  db.partyTransactions.unshift({
   id:uid('ptx'),partyId:party.id,partyName:party.name,
   kind:'customer',type:'sale_credit',amount:credit,
   date:now(),note:'مبيعات آجلة'
  });
 }

 db.cashDrawer+=cash;

 if(cash>0){
  db.cashLedger.unshift({
   id:uid('cash'),date:now(),type:'in',amount:cash,
   note:'تحصيل نقدي من فاتورة بيع',source:'sale'
  });
 }

 const profit=total-cost;
 db.totalProfit+=profit;

 const id=`INV-${String(db.invoices.length+1).padStart(5,'0')}`;

 db.invoices.unshift({
  id,date:now(),partyName:party?.name||'عميل نقدي',
  total,cash,credit,profit,items:cart.map(x=>({...x}))
 });

 audit(`حفظ فاتورة ${id} بقيمة ${money(total)}`);

 cart=[];
 el('cashPaid').value='0';

 await persist();
 renderAll();
 notify(`تم حفظ الفاتورة ${id}`);
}

function table(headers,rows){
 if(!rows.length)return '<div class="empty-state">لا توجد بيانات لعرضها.</div>';

 return `
  <table>
   <thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
   <tbody>
    ${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}
   </tbody>
  </table>
 `;
}

function renderStock(){
 const q=(el('stockSearch').value||'').toLowerCase();
 const list=db.products.filter(p=>p.name.toLowerCase().includes(q));

 el('stockSummary').textContent=
  `${db.products.length} صنف • ${db.products.reduce((a,p)=>a+Number(p.qty||0),0)} وحدة`;

 el('stockList').innerHTML=table(
  ['الصنف','الكمية','التكلفة','سعر البيع','قيمة المخزون','إجراء'],
  list.map(p=>[
   safe(p.name),p.qty,money(p.cost),money(p.price),money(p.cost*p.qty),
   `<button class="text-btn" data-stock="${safe(p.id)}">تعديل كمية</button>`
  ])
 );

 document.querySelectorAll('[data-stock]').forEach(b=>
  b.addEventListener('click',async()=>{
   const p=db.products.find(x=>x.id===b.dataset.stock);
   const value=prompt(`الكمية الجديدة للصنف ${p.name}`,p.qty);
   if(value===null)return;

   const qty=Number(value);
   if(!Number.isInteger(qty)||qty<0)return notify('أدخل كمية صحيحة');

   const delta=qty-Number(p.qty||0);
   p.qty=qty;

   db.stockMovements.unshift({
    id:uid('stk'),productId:p.id,productName:p.name,
    type:'count_adjustment',qty:delta,date:now(),
    note:'تعديل جرد يدوي مسجل'
   });

   audit(`تعديل كمية ${p.name} إلى ${qty}`,{entity:'inventory'});
   await persist();
   renderAll();
  })
 );
}

function renderParties(){
 const options=db.parties.map(p=>
  `<option value="${safe(p.id)}">${safe(p.name)} (${p.kind==='customer'?'عميل':'مورد'})</option>`
 ).join('');

 el('paymentParty').innerHTML=options;

 el('partyList').innerHTML=table(
  ['الاسم','النوع','الهاتف','الرصيد'],
  db.parties.map(p=>[
   safe(p.name),p.kind==='customer'?'عميل':'مورد',
   safe(p.phone||'-'),
   `<b class="amount ${p.balance>0?'negative':'positive'}">${money(p.balance)}</b>`
  ])
 );
}

function renderChannels(){
 el('txChannel').innerHTML=db.channels.map(c=>
  `<option value="${safe(c.id)}">${safe(c.name)}</option>`
 ).join('');

 el('channelList').innerHTML=db.channels.map(c=>`
  <div class="channel-card">
   <b>${safe(c.name)} <span class="badge">${c.kind==='wallet'?'محفظة':'ماكينة'}</span></b>
   <strong>${money(c.balance)}</strong>
   <small>الرصيد الحالي</small>
  </div>
 `).join('')||'<div class="panel">لم تتم إضافة محافظ أو ماكينات بعد.</div>';

 el('channelLog').innerHTML=table(
  ['القناة','النوع','المبلغ','العمولة','التاريخ'],
  db.channelLogs.slice(0,60).map(l=>[
   safe(l.channel),safe(l.typeLabel),money(l.amount),
   money(l.profit),new Date(l.date).toLocaleString('ar-EG')
  ])
 );
}

function renderRepairs(){
 el('repairList').innerHTML=table(
  ['رقم','العميل','الجهاز','العطل','المصنعية','الحالة','تغيير الحالة'],
  db.repairs.map(r=>[
   safe(r.id),safe(r.customer),safe(r.device),safe(r.issue),money(r.fee),
   `<span class="badge ${r.status==='تم التسليم'?'ok':'warn'}">${safe(r.status)}</span>`,
   `<select class="control" data-repair="${safe(r.id)}">
    <option ${r.status==='قيد الفحص'?'selected':''}>قيد الفحص</option>
    <option ${r.status==='جاري الإصلاح'?'selected':''}>جاري الإصلاح</option>
    <option ${r.status==='جاهز للتسليم'?'selected':''}>جاهز للتسليم</option>
    <option ${r.status==='تم التسليم'?'selected':''}>تم التسليم</option>
   </select>`
  ])
 );

 document.querySelectorAll('[data-repair]').forEach(s=>
  s.addEventListener('change',async()=>{
   const r=db.repairs.find(x=>x.id===s.dataset.repair);
   r.status=s.value;
   audit(`تغيير حالة تذكرة ${r.id} إلى ${r.status}`);
   await persist();
   renderRepairs();
  })
 );
}

function renderFinance(){
 const today=new Date().toDateString();

 const todayExpenses=db.expenses
  .filter(x=>new Date(x.date).toDateString()===today)
  .reduce((a,x)=>a+Number(x.amount||0),0);

 const due=db.employees.reduce((a,x)=>a+Number(x.due||0),0);

 const commToday=db.commissions
  .filter(x=>new Date(x.date).toDateString()===today)
  .reduce((a,x)=>a+Number(x.amount||0),0);

 el('financeStats').innerHTML=[
  ['رصيد الخزينة',money(db.cashDrawer)],
  ['مصروفات اليوم',money(todayExpenses)],
  ['مستحقات الموظفين',money(due)],
  ['عمولات اليوم',money(commToday)]
 ].map(([t,v])=>`
  <div class="stat-card">
   <div class="stat-top"><span>${t}</span></div>
   <strong class="stat-value">${v}</strong>
  </div>
 `).join('');

 el('commissionEmployee').innerHTML=db.employees.map(x=>
  `<option value="${safe(x.id)}">${safe(x.name)}</option>`
 ).join('');

 el('employeeList').innerHTML=table(
  ['الموظف','الهاتف','المستحق','إجراء'],
  db.employees.map(x=>[
   safe(x.name),safe(x.phone||'-'),money(x.due),
   `<button class="text-btn" data-pay-employee="${safe(x.id)}">صرف مستحق</button>`
  ])
 );

 el('expenseList').innerHTML=table(
  ['البند','التصنيف','المبلغ','التاريخ','ملاحظات'],
  db.expenses.slice(0,80).map(x=>[
   safe(x.title),safe(x.category),money(x.amount),
   new Date(x.date).toLocaleString('ar-EG'),safe(x.note||'-')
  ])
 );

 el('cashLedgerList').innerHTML=table(
  ['النوع','البيان','المبلغ','التاريخ'],
  db.cashLedger.slice(0,100).map(x=>[
   x.type==='in'?'<span class="positive">إيداع</span>':'<span class="negative">سحب</span>',
   safe(x.note),money(x.amount),new Date(x.date).toLocaleString('ar-EG')
  ])
 );

 document.querySelectorAll('[data-pay-employee]').forEach(b=>
  b.addEventListener('click',async()=>{
   const emp=db.employees.find(x=>x.id===b.dataset.payEmployee);
   if(!emp||emp.due<=0)return notify('لا توجد مستحقات للصرف');

   const raw=prompt(
    `المستحق للموظف ${emp.name}: ${money(emp.due)}\nأدخل مبلغ الصرف`,
    emp.due
   );

   if(raw===null)return;

   const amt=Number(raw);
   if(!Number.isFinite(amt)||amt<=0||amt>emp.due)
    return notify('مبلغ الصرف غير صحيح');

   if(amt>db.cashDrawer)return notify('نقدية الدرج لا تكفي');

   emp.due-=amt;
   db.cashDrawer-=amt;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'out',amount:amt,
    note:`صرف مستحقات الموظف ${emp.name}`,source:'payroll'
   });

   audit(`صرف ${money(amt)} للموظف ${emp.name}`);
   await persist();
   renderAll();
   notify('تم صرف المستحقات');
  })
 );
}

function inPeriod(x,from,to){
 const t=new Date(x.date||x.time||0);
 if(Number.isNaN(t.getTime()))return false;

 const d=[
  t.getFullYear(),
  String(t.getMonth()+1).padStart(2,'0'),
  String(t.getDate()).padStart(2,'0')
 ].join('-');

 return(!from||d>=from)&&(!to||d<=to);
}

function renderReports(){
 if(!el('reportStats'))return;

 const from=el('reportFrom').value,to=el('reportTo').value;

 const inv=db.invoices.filter(x=>inPeriod(x,from,to));
 const ex=db.expenses.filter(x=>inPeriod(x,from,to));
 const logs=db.channelLogs.filter(x=>x.type==='sale'&&inPeriod(x,from,to));
 const com=db.commissions.filter(x=>inPeriod(x,from,to));

 const sales=inv.reduce((s,x)=>s+Number(x.total||0),0);
 const cash=inv.reduce((s,x)=>s+Number(x.cash||0),0);
 const credit=inv.reduce((s,x)=>s+Number(x.credit||0),0);
 const gross=inv.reduce((s,x)=>s+Number(x.profit||0),0);
 const service=logs.reduce((s,x)=>s+Number(x.profit||0),0);
 const expenses=ex.reduce((s,x)=>s+Number(x.amount||0),0);
 const comm=com.reduce((s,x)=>s+Number(x.amount||0),0);
 const net=gross+service-expenses-comm;

 el('reportStats').innerHTML=[
  ['إجمالي المبيعات',money(sales)],
  ['التحصيل النقدي بالفواتير',money(cash)],
  ['مبيعات آجلة',money(credit)],
  ['صافي الربح التشغيلي التقديري',money(net)]
 ].map(([t,v])=>`
  <div class="stat-card">
   <div class="stat-top"><span>${t}</span></div>
   <strong class="stat-value">${v}</strong>
  </div>
 `).join('');

 el('profitLossReport').innerHTML=table(
  ['البند','القيمة'],
  [
   ['مبيعات البضاعة',money(sales)],
   ['تكلفة البضاعة المباعة',money(sales-gross)],
   ['مجمل ربح الفواتير',money(gross)],
   ['عمولات الخدمات',money(service)],
   ['المصروفات',money(expenses)],
   ['عمولات الموظفين المثبتة',money(comm)],
   ['صافي الربح التشغيلي التقديري',
    `<b class="${net>=0?'report-positive':'report-negative'}">${money(net)}</b>`]
  ]
 );

 el('periodDetails').innerHTML=table(
  ['المؤشر','القيمة'],
  [
   ['عدد الفواتير',inv.length],
   ['التحصيل النقدي',money(cash)],
   ['الآجل الجديد',money(credit)],
   ['عدد المصروفات',ex.length],
   ['عدد حركات الخدمات',logs.length]
  ]
 );

 const sel=el('statementParty'),old=sel.value;

 sel.innerHTML=db.parties.map(p=>
  `<option value="${safe(p.id)}">${safe(p.name)} — ${p.kind==='customer'?'عميل':'مورد'}</option>`
 ).join('');

 if(db.parties.some(p=>p.id===old))sel.value=old;

 renderShift();
}

function renderPartyStatement(){
 const p=db.parties.find(x=>x.id===el('statementParty').value);
 if(!p)return;

 const rows=db.partyTransactions
  .filter(x=>x.partyId===p.id)
  .sort((x,y)=>new Date(x.date)-new Date(y.date));

 let bal=0;

 const data=rows.map(x=>{
  bal+=p.kind==='customer'
   ?(x.type==='sale_credit'?Number(x.amount):-Number(x.amount))
   :(x.type==='supplier_payment'?Number(x.amount):-Number(x.amount));

  return[
   new Date(x.date).toLocaleString('ar-EG'),
   safe(x.note),
   x.type==='sale_credit'?'آجل':x.type==='collection'?'تحصيل':'سداد',
   money(x.amount),money(bal)
  ];
 });

 el('statementResult').innerHTML=`
  <p class="report-note">
   الرصيد الحالي في بطاقة الطرف: <b>${money(p.balance)}</b>.
   الرصيد المتحرك يبدأ من أول حركة تفصيلية مسجلة بهذا الإصدار.
  </p>
 `+table(['التاريخ','البيان','النوع','المبلغ','الرصيد المتحرك'],data);
}

function activeShift(){
 return [...db.shifts].reverse().find(x=>x.status==='open');
}

function renderShift(){
 const s=activeShift();
 if(!el('shiftSummary'))return;

 if(!s){
  el('shiftSummary').innerHTML='<div class="shift-banner">لا توجد وردية مفتوحة.</div>';
  el('shiftCloseForm').hidden=true;
 }else{
  el('shiftSummary').innerHTML=`
   <div class="shift-banner">
    <b>وردية مفتوحة</b><br>
    بدأت: ${new Date(s.startedAt).toLocaleString('ar-EG')}<br>
    رصيد البداية: <b>${money(s.openingCash)}</b><br>
    الرصيد الدفتري المتوقع: <b>${money(db.cashDrawer)}</b>
   </div>
  `;
  el('shiftCloseForm').hidden=false;
 }

 el('shiftHistory').innerHTML=table(
  ['بداية الوردية','النهاية','المتوقع','الفعلي','الفرق','الحالة'],
  db.shifts.slice().reverse().map(x=>[
   new Date(x.startedAt).toLocaleString('ar-EG'),
   x.closedAt?new Date(x.closedAt).toLocaleString('ar-EG'):'—',
   x.expectedCash==null?'—':money(x.expectedCash),
   x.countedCash==null?'—':money(x.countedCash),
   x.difference==null?'—':
    `<b class="${x.difference===0?'report-positive':'report-negative'}">${money(x.difference)}</b>`,
   x.status==='open'?'مفتوحة':'مقفولة'
  ])
 );
}

async function closeShift(){
 const s=activeShift();
 if(!s)return notify('لا توجد وردية مفتوحة');

 const counted=Number(el('shiftCloseForm').elements.counted.value);
 const note=el('shiftCloseForm').elements.note.value.trim();

 if(!Number.isFinite(counted)||counted<0)
  return notify('أدخل قيمة نقدية صحيحة');

 const expected=Number(db.cashDrawer||0);
 const diff=counted-expected;

 s.closedAt=now();
 s.expectedCash=expected;
 s.countedCash=counted;
 s.difference=diff;
 s.status='closed';
 s.note=note;

 db.reconciliations.unshift({
  id:uid('rec'),scope:'الخزينة',
  targetId:'cash-drawer',
  targetName:'الخزينة عند إغلاق الوردية',
  expected,actual:counted,difference:diff,
  note,date:now(),source:'shift'
 });

 audit(
  `تقفيل وردية: المتوقع ${money(expected)}، الفعلي ${money(counted)}، الفرق ${money(diff)}`,
  {entity:'cash'}
 );

 db.shifts.push({
  id:uid('shift'),startedAt:now(),
  openingCash:expected,status:'open',
  closedAt:null,countedCash:null,
  expectedCash:null,difference:null
 });

 await persist();
 el('shiftCloseForm').reset();
 renderAll();
 notify(`تم تقفيل الوردية. الفرق ${money(diff)}`);
}

function expectedCash(){
 return Number(db.cashOpeningBalance||0)+db.cashLedger.reduce(
  (s,x)=>s+(x.type==='in'?1:-1)*Number(x.amount||0),0
 );
}

function expectedChannel(c){
 return Number(c.openingBalance||0)+db.channelLogs
  .filter(x=>x.channel===c.name)
  .reduce((s,x)=>s+(x.type==='deposit'?1:-1)*Number(x.amount||0),0);
}

function expectedStock(p){
 return Number(p.openingQty||0)+db.stockMovements
  .filter(x=>x.productId===p.id)
  .reduce((s,x)=>s+Number(x.qty||0),0);
}

function expectedParty(p){
 return Number(p.openingBalance||0)+db.partyTransactions
  .filter(x=>x.partyId===p.id)
  .reduce(
   (s,x)=>p.kind==='customer'
    ?s+(x.type==='sale_credit'?1:-1)*Number(x.amount||0)
    :s+(x.type==='supplier_payment'?1:-1)*Number(x.amount||0),
   0
  );
}

function reconcileTargets(){
 const t=el('reconcileType')?.value||'cash';

 if(t==='cash')return [{id:'cash-drawer',name:'الخزينة',expected:expectedCash()}];
 if(t==='wallet')return db.channels.map(c=>({id:c.id,name:c.name,expected:expectedChannel(c)}));
 if(t==='stock')return db.products.map(p=>({id:p.id,name:p.name,expected:expectedStock(p)}));

 return db.parties.map(p=>({id:p.id,name:p.name,expected:expectedParty(p)}));
}

function refreshReconcileTargets(){
 const s=el('reconcileTarget');
 if(s)s.innerHTML=reconcileTargets().map(x=>
  `<option value="${safe(x.id)}">${safe(x.name)}</option>`
 ).join('');
}

function renderReconciliation(){
 if(!el('reconcileSummary'))return;

 const rows=[
  {name:'الخزينة',book:expectedCash(),stored:Number(db.cashDrawer||0),unit:'ج.م'},
  ...db.channels.map(c=>({
   name:c.name+' (محفظة/ماكينة)',
   book:expectedChannel(c),stored:Number(c.balance||0),unit:'ج.م'
  })),
  ...db.products.map(p=>({
   name:p.name+' (مخزون)',
   book:expectedStock(p),stored:Number(p.qty||0),unit:'وحدة'
  })),
  ...db.parties.map(p=>({
   name:p.name+' ('+(p.kind==='customer'?'عميل':'مورد')+')',
   book:expectedParty(p),stored:Number(p.balance||0),unit:'ج.م'
  }))
 ];

 const diffs=rows.filter(x=>Math.abs(x.book-x.stored)>0.0001);

 el('reconcileSummary').innerHTML=[
  ['عناصر تمت مراجعتها',rows.length],
  ['فروق داخلية مكتشفة',diffs.length],
  ['مطابق',rows.length-diffs.length]
 ].map(([a,b])=>`
  <div class="stat-card">
   <div class="stat-top"><span>${a}</span></div>
   <strong class="stat-value">${b}</strong>
  </div>
 `).join('');

 el('reconcileResults').innerHTML=table(
  ['الحساب / الصنف','الرصيد المحسوب','الرصيد المسجل','الفرق','الحالة'],
  rows.map(x=>[
   safe(x.name),
   x.unit==='وحدة'?x.book.toLocaleString('en-US'):money(x.book),
   x.unit==='وحدة'?x.stored.toLocaleString('en-US'):money(x.stored),
   x.unit==='وحدة'?(x.stored-x.book).toLocaleString('en-US'):money(x.stored-x.book),
   Math.abs(x.book-x.stored)<=0.0001
    ?'<span class="positive">مطابق</span>'
    :'<span class="negative">يحتاج مراجعة</span>'
  ])
 );

 el('reconcileHistory').innerHTML=table(
  ['التاريخ','النطاق','الحساب','الدفتري','الفعلي','الفرق','ملاحظات'],
  db.reconciliations.slice(0,100).map(x=>[
   new Date(x.date).toLocaleString('ar-EG'),
   safe(x.scope),safe(x.targetName),
   money(x.expected),money(x.actual),
   money(x.difference),safe(x.note||'-')
  ])
 );

 el('auditHistory').innerHTML=table(
  ['التاريخ','المستخدم','العملية','القسم'],
  db.audit.slice(0,200).map(x=>[
   new Date(x.time).toLocaleString('ar-EG'),
   safe(x.actor||'مدير النظام'),
   safe(x.msg),safe(x.entity||'system')
  ])
 );

 refreshReconcileTargets();
}

async function saveReconciliation(e){
 e.preventDefault();

 const type=el('reconcileType').value;
 const id=el('reconcileTarget').value;
 const actual=Number(el('reconcileActual').value);
 const note=el('reconcileNote').value.trim();

 if(!Number.isFinite(actual)||actual<0)
  return notify('أدخل قيمة فعلية صحيحة');

 const target=reconcileTargets().find(x=>x.id===id);
 if(!target)return notify('لا يوجد حساب أو صنف للمطابقة');

 const names={
  cash:'الخزينة',wallet:'محفظة / ماكينة',
  stock:'المخزون',party:'عميل / مورد'
 };

 db.reconciliations.unshift({
  id:uid('rec'),scope:names[type],
  targetId:id,targetName:target.name,
  expected:target.expected,actual,
  difference:actual-target.expected,
  note,date:now(),source:'manual-count'
 });

 audit(
  `مطابقة ${target.name}: الدفتري ${target.expected}، الفعلي ${actual}، الفرق ${actual-target.expected}`,
  {entity:'reconciliation'}
 );

 await persist();
 el('reconcileForm').reset();
 renderReconciliation();
 notify('تم حفظ المطابقة دون تعديل أي رصيد');
}

function renderAll(){
 el('storeName').textContent=db.settings.storeName||'BRAND STORE';

 applyAppearance();
 renderDashboard();
 renderPos();
 renderStock();
 renderParties();
 renderChannels();
 renderRepairs();
 renderFinance();
 renderReports();
 renderReconciliation();

 window.renderPurchases?.();

 el('settingsForm').elements.storeName.value=
  db.settings.storeName||'BRAND STORE';
}

function formData(form){
 return Object.fromEntries(new FormData(form).entries());
}

function bindForms(){

 el('productForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const name=d.name.trim();
  const qty=Number(d.qty);
  const cost=Number(d.cost);
  const price=Number(d.price);

  if(!name||qty<1||cost<0||price<0)
   return notify('راجع بيانات الصنف');

  let p=db.products.find(x=>x.name.toLowerCase()===name.toLowerCase());

  if(p){
   const old=p.qty;
   p.cost=((p.cost*old)+(cost*qty))/(old+qty||1);
   p.qty+=qty;
   p.price=price;
  }else{
   p={id:uid('prd'),name,cost,price,qty,openingQty:0};
   db.products.push(p);
  }

  db.stockMovements.unshift({
   id:uid('stk'),productId:p.id,productName:name,
   type:'receipt',qty,date:now(),note:'توريد مخزون'
  });

  audit(`إضافة/توريد صنف ${name} بكمية ${qty}`,{entity:'inventory'});

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم تحديث المخزون');
 });

 el('partyForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);

  if(db.parties.some(p=>
   p.name.trim().toLowerCase()===d.name.trim().toLowerCase()
  ))return notify('هذا الاسم مسجل بالفعل');

  db.parties.push({
   id:uid('pty'),name:d.name.trim(),
   phone:d.phone.trim(),kind:d.kind,
   balance:0,openingBalance:0
  });

  audit(`إضافة ${d.kind==='customer'?'عميل':'مورد'} ${d.name}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تمت إضافة الطرف');
 });

 el('paymentForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const p=db.parties.find(x=>x.id===d.party);
  const amt=Number(d.amount);

  if(!p||!Number.isFinite(amt)||amt<=0)
   return notify('راجع بيانات الدفعة');

  if(p.kind==='customer'){
   if(amt>Number(p.balance||0))
    return notify('مبلغ التحصيل أكبر من مديونية العميل');

   p.balance=Number(p.balance||0)-amt;
   db.cashDrawer+=amt;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'in',
    amount:amt,note:`تحصيل من العميل ${p.name}`,source:'party'
   });
  }else{
   const payable=Math.abs(Math.min(0,Number(p.balance||0)));

   if(amt>payable)return notify('مبلغ السداد أكبر من رصيد المورد المستحق');
   if(amt>db.cashDrawer)return notify('نقدية الدرج لا تكفي للسداد');

   p.balance=Number(p.balance||0)+amt;
   db.cashDrawer-=amt;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'out',
    amount:amt,note:`سداد للمورد ${p.name}`,source:'party'
   });
  }

  db.partyTransactions.unshift({
   id:uid('ptx'),partyId:p.id,partyName:p.name,
   kind:p.kind,
   type:p.kind==='customer'?'collection':'supplier_payment',
   amount:amt,date:now(),
   note:p.kind==='customer'?'تحصيل نقدي':'سداد للمورد'
  });

  audit(`${p.kind==='customer'?'تحصيل من':'سداد إلى'} ${p.name}: ${money(amt)}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم تسجيل الدفعة');
 });

 el('channelForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);

  db.channels.push({
   id:uid('chn'),name:d.name.trim(),kind:d.kind,
   balance:Number(d.balance||0),
   openingBalance:Number(d.balance||0)
  });

  audit(`إضافة قناة ${d.name}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تمت إضافة القناة');
 });

 el('channelTxForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const c=db.channels.find(x=>x.id===d.channel);
  const amt=Number(d.amount);
  const profit=Number(d.profit||0);

  if(!c||amt<=0||profit<0)return notify('راجع بيانات الحركة');
  if(d.type==='withdraw'&&amt>c.balance)return notify('الرصيد غير كافٍ');

  if(d.type==='deposit'){
   if(amt>db.cashDrawer)return notify('نقدية الدرج لا تكفي لتغذية القناة');

   c.balance+=amt;
   db.cashDrawer-=amt;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'out',amount:amt,
    note:`تغذية ${c.name}`,source:'channel'
   });
  }else if(d.type==='withdraw'){
   c.balance-=amt;
   db.cashDrawer+=amt;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'in',amount:amt,
    note:`سحب من ${c.name}`,source:'channel'
   });
  }else{
   if(amt>c.balance)return notify('رصيد القناة غير كافٍ');

   c.balance-=amt;
   db.cashDrawer+=amt+profit;
   db.totalProfit+=profit;

   db.cashLedger.unshift({
    id:uid('cash'),date:now(),type:'in',
    amount:amt+profit,
    note:`تحصيل عملية خدمة ${c.name}`,source:'service'
   });
  }

  const labels={deposit:'إيداع',withdraw:'سحب',sale:'بيع خدمة'};

  db.channelLogs.unshift({
   id:uid('tx'),channel:c.name,type:d.type,
   typeLabel:labels[d.type],amount:amt,profit,date:now()
  });

  audit(`حركة ${labels[d.type]} على ${c.name} بقيمة ${money(amt)}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم تسجيل الحركة');
 });

 el('repairForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);

  db.repairs.unshift({
   id:`REP-${String(db.repairs.length+1).padStart(4,'0')}`,
   date:now(),...d,fee:Number(d.fee||0),status:'قيد الفحص'
  });

  audit(`فتح تذكرة صيانة للجهاز ${d.device}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم فتح تذكرة الصيانة');
 });

 el('expenseForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const amount=Number(d.amount);

  if(!d.title.trim()||!Number.isFinite(amount)||amount<=0)
   return notify('راجع بيانات المصروف');

  if(amount>db.cashDrawer)
   return notify('نقدية الدرج لا تكفي لتسجيل المصروف');

  db.expenses.unshift({
   id:uid('exp'),date:now(),
   title:d.title.trim(),category:d.category,
   amount,note:d.note.trim()
  });

  db.cashDrawer-=amount;

  db.cashLedger.unshift({
   id:uid('cash'),date:now(),type:'out',
   amount,note:`مصروف: ${d.title.trim()}`,source:'expense'
  });

  audit(`تسجيل مصروف ${d.title}: ${money(amount)}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم تسجيل المصروف');
 });

 el('cashMoveForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const amount=Number(d.amount);

  if(!Number.isFinite(amount)||amount<=0||!d.note.trim())
   return notify('راجع بيانات الحركة');

  if(d.type==='out'&&amount>db.cashDrawer)
   return notify('نقدية الدرج لا تكفي للسحب');

  db.cashDrawer+=d.type==='in'?amount:-amount;

  db.cashLedger.unshift({
   id:uid('cash'),date:now(),type:d.type,
   amount,note:d.note.trim(),source:'manual'
  });

  audit(`${d.type==='in'?'إيداع':'سحب'} خزينة ${money(amount)}: ${d.note}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم تسجيل حركة الخزينة');
 });

 el('employeeForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const name=d.name.trim();

  if(!name)return notify('أدخل اسم الموظف');

  if(db.employees.some(x=>x.name.toLowerCase()===name.toLowerCase()))
   return notify('الموظف مسجل بالفعل');

  db.employees.push({
   id:uid('emp'),name,phone:d.phone.trim(),due:0
  });

  audit(`إضافة موظف ${name}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تمت إضافة الموظف');
 });

 el('commissionForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  const emp=db.employees.find(x=>x.id===d.employee);
  const amount=Number(d.amount);

  if(!emp||!Number.isFinite(amount)||amount<=0)
   return notify('راجع بيانات العمولة');

  emp.due=Number(emp.due||0)+amount;

  db.commissions.unshift({
   id:uid('com'),employeeId:emp.id,
   employeeName:emp.name,note:d.note.trim(),
   amount,date:now()
  });

  audit(`إثبات عمولة ${money(amount)} للموظف ${emp.name}`);

  e.currentTarget.reset();
  await persist();
  renderAll();
  notify('تم إثبات العمولة كمستحق');
 });

 el('settingsForm').addEventListener('submit',async e=>{
  e.preventDefault();

  const d=formData(e.currentTarget);
  db.settings={...db.settings,...d};

  audit('تعديل إعدادات المتجر');

  await persist();
  renderAll();
  notify('تم حفظ الإعدادات');
 });
}

function exportData(){
 const blob=new Blob(
  [JSON.stringify({...db,exportedAt:now(),app:'Brand Store ERP'},null,2)],
  {type:'application/json'}
 );

 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');

 a.href=url;
 a.download=`brand-store-backup-${new Date().toISOString().slice(0,10)}.json`;
 a.click();

 setTimeout(()=>URL.revokeObjectURL(url),1000);
 notify('تم تجهيز النسخة الاحتياطية');
}

async function importData(file){
 if(!file)return;

 try{
  const raw=JSON.parse(await file.text());

  if(!raw||typeof raw!=='object'||Array.isArray(raw))
   throw new Error('bad');

  const imported=normalize(raw);

  if(!confirm(
   `سيتم استبدال بيانات التطبيق الحالية بالنسخة المستوردة. المنتجات: ${imported.products.length}، الفواتير: ${imported.invoices.length}، الأطراف: ${imported.parties.length}. هل تريد المتابعة؟`
  ))return;

  db=imported;
  audit('استيراد نسخة احتياطية JSON');

  await persist();
  renderAll();
  notify('تم استيراد البيانات بنجاح');
 }catch(e){
  console.error(e);
  notify('ملف النسخة غير صالح أو غير مكتمل');
 }
}

function bindActions(){
 el('reportFilter')?.addEventListener('submit',e=>{
  e.preventDefault();
  renderReports();
 });

 el('statementForm')?.addEventListener('submit',e=>{
  e.preventDefault();
  renderPartyStatement();
 });

 el('shiftCloseForm')?.addEventListener('submit',e=>{
  e.preventDefault();
  closeShift();
 });

 el('reconcileType')?.addEventListener('change',refreshReconcileTargets);
 el('reconcileForm')?.addEventListener('submit',saveReconciliation);

 el('themeBtn').addEventListener('click',async()=>{
  db.settings.themeMode=(db.settings.themeMode||'dark')==='dark'?'light':'dark';
  applyAppearance();
  await persist();

  notify(
   db.settings.themeMode==='light'
    ?'تم تفعيل المظهر الفاتح'
    :'تم تفعيل المظهر الداكن'
  );
 });

 el('posSearch').addEventListener('input',renderPos);
 el('stockSearch').addEventListener('input',renderStock);
 el('cashPaid').addEventListener('input',renderCart);
 el('checkoutBtn').addEventListener('click',checkout);

 el('clearCart').addEventListener('click',()=>{
  cart=[];
  renderCart();
 });

 el('exportBtn').addEventListener('click',exportData);

 el('importFile').addEventListener('change',e=>{
  importData(e.target.files?.[0]);
  e.target.value='';
 });
}

async function init(){
 await load();

 if(!db.shifts.length){
  db.shifts.push({
   id:uid('shift'),startedAt:now(),
   openingCash:Number(db.cashDrawer||0),
   status:'open',closedAt:null,
   countedCash:null,expectedCash:null,difference:null
  });
  await persist();
 }

 bindNav();
 bindForms();
 bindActions();
 renderAll();

 // تشغيل طبقة الدخول والمستخدمين والمشتريات بعد تحميل قاعدة البيانات
 if(typeof window.initBrandEnhancements==='function'){
  window.initBrandEnhancements();
 }

 if(!dbConn){
  notify('تنبيه: التخزين البديل مفعل على هذا المتصفح');
 }
}

init();
