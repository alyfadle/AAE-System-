
/* Brand Store v1.5 feature layer — backward compatible with v1.4 data. */
(function(){
const PERMS=['pos','inventory','accounts','repairs','services','finance','reports','purchases'];
const hashPin=async(pin,salt)=>{const raw=`${salt}:${pin}`;if(globalThis.crypto?.subtle){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')}return btoa(unescape(encodeURIComponent(raw)))};
const salt=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const fmtDate=d=>new Date(d).toLocaleString('ar-EG');
let currentUser={username:'admin',name:'مدير النظام',role:'admin',permissions:PERMS};

function setText(id,v){const n=el(id);if(n)n.textContent=v||''}

function initBrandEnhancements(){
 db.purchases=Array.isArray(db.purchases)?db.purchases:[];
 db.users=Array.isArray(db.users)?db.users:[];
 db.settings={...db.settings,storeSubtitle:db.settings.storeSubtitle||'نظام الإدارة والمبيعات',logoText:db.settings.logoText||'BS',welcomeText:db.settings.welcomeText||'أهلاً بك في Brand Store'};

 const overlay=el('loginOverlay'),loginForm=el('loginForm');

 const showLogin=(setup=false)=>{
  overlay.hidden=false;
  el('loginTitle').textContent=setup?'إعداد التطبيق لأول مرة':'مرحبًا بعودتك';
  el('loginMessage').textContent=setup?'أنشئ رمز مدير لا يقل عن 4 أرقام':'سجّل الدخول للمتابعة';
  el('loginSubmit').textContent=setup?'إنشاء رمز المدير':'دخول آمن';
  el('loginUserWrap').hidden=setup||!db.users.length;
  el('loginPin').value='';
  el('loginPin').focus();
 };

 const hideLogin=()=>{
  overlay.hidden=true;
  document.querySelector('.app-shell').classList.remove('locked');
 };

 const applyBrand=()=>{
  setText('storeName',db.settings.storeName||'BRAND STORE');
  document.querySelector('.brand-mark').textContent=db.settings.logoText||'BS';
  const sub=document.querySelector('.brand small');
  if(sub)sub.textContent=db.settings.storeSubtitle||'نظام الإدارة والمبيعات';
  const h=document.querySelector('#page-dashboard .welcome h1');
  if(h)h.textContent=db.settings.welcomeText||'أهلاً بك في Brand Store';
  setText('loginLogo',db.settings.logoText||'BS');
 };

 const applyAccess=()=>{
  const allowed=currentUser.role==='admin'?PERMS:currentUser.permissions||[];
  document.querySelectorAll('[data-page]').forEach(b=>{
   const p=b.dataset.page;
   if(p&&p!=='dashboard'&&p!=='admin'&&!allowed.includes(p))b.hidden=true;
  });
  document.querySelectorAll('[data-go]').forEach(b=>{
   const p=b.dataset.go;
   if(p&&!allowed.includes(p))b.hidden=true;
  });
  if(currentUser.role!=='admin'&&!allowed.includes('admin')){
   const admin=el('moreMenu').querySelector('[data-page="admin"]');
   if(admin)admin.hidden=true;
  }
 };

 const isSetup=!db.settings.adminPinHash;
 if(isSetup)showLogin(true);else showLogin(false);

 loginForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const pin=el('loginPin').value.trim();
  if(pin.length<4)return notify('رمز الدخول يجب ألا يقل عن 4 أرقام');

  if(!db.settings.adminPinHash){
   const s=salt();
   db.settings.pinSalt=s;
   db.settings.adminPinHash=await hashPin(pin,s);
   audit('إنشاء رمز مدير التطبيق');
   await persist();
   currentUser={username:'admin',name:'مدير النظام',role:'admin',permissions:PERMS};
   hideLogin();
   applyBrand();
   applyAccess();
   notify('تم إعداد التطبيق بنجاح');
   return;
  }

  const username=el('loginUsername').value.trim();
  const digest=await hashPin(pin,db.settings.pinSalt||'legacy');

  if(digest===db.settings.adminPinHash){
   currentUser={username:'admin',name:'مدير النظام',role:'admin',permissions:PERMS};
  }else{
   const u=db.users.find(x=>x.username.toLowerCase()===username.toLowerCase());
   if(!u||!u.active||await hashPin(pin,u.salt)!==u.pinHash)
    return notify('اسم المستخدم أو رمز الدخول غير صحيح أو الحساب موقوف');
   currentUser={username:u.username,name:u.name,role:u.role,permissions:u.permissions||[]};
  }

  db.settings.currentUser=currentUser.name;
  hideLogin();
  applyAccess();
  audit(`تسجيل دخول ${currentUser.name}`);
  await persist();
  notify(`مرحبًا ${currentUser.name}`);
 });

 // Store customization
 const sf=el('settingsForm');
 if(sf){
  for(const k of ['storeSubtitle','logoText','welcomeText'])
   if(sf.elements[k])sf.elements[k].value=db.settings[k]||'';

  sf.addEventListener('submit',async e=>{
   const d=Object.fromEntries(new FormData(sf).entries());
   db.settings={...db.settings,...d};
   await persist();
   applyBrand();
   notify('تم حفظ تخصيصات المتجر');
  });
 }

 // Admin PIN
 const adminPin=el('adminPinForm');
 adminPin?.addEventListener('submit',async e=>{
  e.preventDefault();
  const pin=new FormData(adminPin).get('pin');
  if(!/^\d{4,12}$/.test(pin))return notify('استخدم من 4 إلى 12 رقمًا');
  const s=salt();
  db.settings.pinSalt=s;
  db.settings.adminPinHash=await hashPin(pin,s);
  audit('تغيير رمز المدير');
  await persist();
  adminPin.reset();
  notify('تم تحديث رمز المدير');
 });

 // Staff users and permissions
 const uf=el('userForm');
 uf?.addEventListener('submit',async e=>{
  e.preventDefault();
  const d=new FormData(uf);
  const username=String(d.get('username')).trim();

  if(db.users.some(x=>x.username.toLowerCase()===username.toLowerCase()))
   return notify('اسم المستخدم مستخدم بالفعل');

  const pin=String(d.get('pin'));
  if(!/^\d{4,12}$/.test(pin))return notify('رمز الدخول من 4 إلى 12 رقمًا');

  const s=salt(),permissions=d.getAll('perm');
  if(!permissions.length)return notify('حدد صلاحية واحدة على الأقل');

  db.users.push({
   id:uid('usr'),
   name:String(d.get('name')).trim(),
   username,
   role:d.get('role'),
   salt:s,
   pinHash:await hashPin(pin,s),
   permissions,
   createdAt:now(),
   active:true
  });

  audit(`إنشاء مستخدم موظف ${username}`);
  await persist();
  uf.reset();
  renderUsers();
  notify('تم إنشاء حساب الموظف');
 });

 function renderUsers(){
  const box=el('userList');
  if(!box)return;

  box.innerHTML=db.users.length?`
   <table>
    <thead><tr><th>الموظف</th><th>اسم المستخدم</th><th>الدور</th><th>الصلاحيات</th><th>الحالة</th><th>إجراء</th></tr></thead>
    <tbody>${db.users.map(u=>`
     <tr>
      <td>${safe(u.name)}</td>
      <td>${safe(u.username)}</td>
      <td>${u.role==='manager'?'مدير فرع':'كاشير'}</td>
      <td>${(u.permissions||[]).map(x=>({
       pos:'الكاشير',inventory:'المخزون',accounts:'الحسابات',
       repairs:'الصيانة',services:'الخدمات',finance:'الخزينة',
       reports:'التقارير',purchases:'المشتريات'
      }[x]||x)).join('، ')}</td>
      <td>${u.active?'نشط':'موقوف'}</td>
      <td><button class="text-btn" data-user-toggle="${safe(u.id)}">${u.active?'إيقاف':'تفعيل'}</button></td>
     </tr>`).join('')}
    </tbody>
   </table>`:'<div class="empty-state">لم تتم إضافة مستخدمين بعد.</div>';

  box.querySelectorAll('[data-user-toggle]').forEach(b=>
   b.addEventListener('click',async()=>{
    const u=db.users.find(x=>x.id===b.dataset.userToggle);
    if(!u)return;
    u.active=!u.active;
    audit(`${u.active?'تفعيل':'إيقاف'} المستخدم ${u.username}`);
    await persist();
    renderUsers();
   })
  );
 }
 renderUsers();

 // Purchase workflow
 const ps=el('purchaseSupplier'),pp=el('purchaseProduct');

 function renderPurchases(){
  if(!ps||!pp)return;

  ps.innerHTML=db.parties.filter(x=>x.kind==='supplier')
   .map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('');

  pp.innerHTML=db.products
   .map(x=>`<option value="${safe(x.id)}">${safe(x.name)} — متاح ${x.qty}</option>`).join('');

  const total=db.purchases.reduce((a,x)=>a+x.total,0);
  const due=db.purchases.reduce((a,x)=>a+x.due,0);

  el('purchaseStats').innerHTML=[
   ['إجمالي المشتريات',money(total)],
   ['المتبقي للموردين',money(due)],
   ['عدد الفواتير',db.purchases.length]
  ].map(x=>`<div class="stat-card"><div class="stat-top">${x[0]}</div><strong class="stat-value">${x[1]}</strong></div>`).join('');

  el('purchaseList').innerHTML=db.purchases.length?`
   <table>
    <thead><tr><th>الفاتورة</th><th>المورد</th><th>الصنف</th><th>الكمية</th><th>الإجمالي</th><th>مدفوع</th><th>متبقي</th><th>التاريخ</th></tr></thead>
    <tbody>${db.purchases.map(x=>`
     <tr>
      <td>${safe(x.id)}</td><td>${safe(x.supplierName)}</td>
      <td>${safe(x.productName)}</td><td>${x.qty}</td>
      <td>${money(x.total)}</td><td>${money(x.paid)}</td>
      <td>${money(x.due)}</td><td>${fmtDate(x.date)}</td>
     </tr>`).join('')}
    </tbody>
   </table>`:'<div class="empty-state">لا توجد فواتير مشتريات.</div>';
 }

 el('purchaseForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const d=Object.fromEntries(new FormData(e.currentTarget).entries());
  const supplier=db.parties.find(x=>x.id===d.supplier);
  const p=db.products.find(x=>x.id===d.product);
  const qty=Number(d.qty),cost=Number(d.cost),paid=Number(d.paid),total=qty*cost;

  if(!supplier||supplier.kind!=='supplier'||!p||qty<=0||cost<0||paid<0||paid>total)
   return notify('راجع بيانات فاتورة المشتريات');

  if(paid>db.cashDrawer)return notify('نقدية الدرج لا تكفي للمبلغ المدفوع');

  const oldQty=Number(p.qty||0);
  p.cost=((Number(p.cost||0)*oldQty)+(cost*qty))/(oldQty+qty||1);
  p.qty=oldQty+qty;

  const due=total-paid;
  supplier.balance=Number(supplier.balance||0)-due;
  db.cashDrawer-=paid;

  if(paid)db.cashLedger.unshift({
   id:uid('cash'),date:now(),type:'out',amount:paid,
   note:`مدفوع مشتريات للمورد ${supplier.name}`,source:'purchase'
  });

  const rec={
   id:`PUR-${String(db.purchases.length+1).padStart(5,'0')}`,
   date:now(),supplierId:supplier.id,supplierName:supplier.name,
   productId:p.id,productName:p.name,qty,cost,total,paid,due,
   supplierInvoice:d.supplierInvoice||''
  };

  db.purchases.unshift(rec);
  db.stockMovements.unshift({
   id:uid('stk'),productId:p.id,productName:p.name,
   type:'purchase',qty,date:now(),note:`فاتورة مشتريات ${rec.id}`
  });

  if(due)db.partyTransactions.unshift({
   id:uid('ptx'),partyId:supplier.id,partyName:supplier.name,
   kind:'supplier',type:'purchase_due',amount:due,date:now(),
   note:`فاتورة مشتريات ${rec.id}`
  });

  audit(`تسجيل فاتورة مشتريات ${rec.id} بقيمة ${money(total)}`,{entity:'purchase'});
  e.currentTarget.reset();
  await persist();
  renderAll();
  renderPurchases();
  notify('تم حفظ فاتورة المشتريات وتحديث المخزون والمورد');
 });

 // Invoice A5 printing
 const inv=el('invoiceList');

 const addPrintButtons=()=>{
  const table=inv?.querySelector('table');
  if(!table)return;

  const head=table.querySelector('thead tr');
  if(head&&!head.querySelector('[data-print-head]'))
   head.insertAdjacentHTML('beforeend','<th data-print-head>طباعة</th>');

  table.querySelectorAll('tbody tr').forEach((tr,i)=>{
   if(tr.querySelector('[data-print-invoice]'))return;
   const invoice=db.invoices[i];
   if(invoice)tr.insertAdjacentHTML('beforeend',
    `<td><button class="text-btn" data-print-invoice="${safe(invoice.id)}">طباعة A5</button></td>`);
  });
 };

 if(inv){
  new MutationObserver(addPrintButtons).observe(inv,{childList:true,subtree:true});
  addPrintButtons();
  inv.addEventListener('click',e=>{
   const b=e.target.closest('[data-print-invoice]');
   if(b)printInvoice(b.dataset.printInvoice);
  });
 }

 function printInvoice(id){
  const i=db.invoices.find(x=>x.id===id);
  if(!i)return;

  const w=window.open('','_blank','width=760,height=900');
  if(!w)return notify('اسمح بفتح نافذة الطباعة');

  const rows=(i.items||[]).map(x=>`
   <tr><td>${safe(x.name)}</td><td>${x.qty}</td>
   <td>${money(x.price)}</td><td>${money(x.price*x.qty)}</td></tr>
  `).join('');

  w.document.write(`<!doctype html>
  <html lang="ar" dir="rtl">
  <head>
   <meta charset="utf-8">
   <title>${safe(i.id)}</title>
   <style>
    @page{size:A5 portrait;margin:10mm}
    body{font:13px Tahoma,Arial;color:#111}
    .head{text-align:center;border-bottom:2px solid #222;padding-bottom:12px;margin-bottom:14px}
    .meta{display:flex;justify-content:space-between;margin:12px 0}
    table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #aaa;padding:8px;text-align:right}
    .sum{margin-top:15px;width:55%;margin-right:auto}
    .sum div{display:flex;justify-content:space-between;padding:5px;border-bottom:1px solid #ddd}
    .foot{text-align:center;margin-top:30px}
   </style>
  </head>
  <body>
   <div class="head">
    <h2>${safe(db.settings.storeName||'BRAND STORE')}</h2>
    <div>${safe(db.settings.storeSubtitle||'')}</div>
   </div>
   <div class="meta">
    <span>رقم الفاتورة: ${safe(i.id)}</span>
    <span>التاريخ: ${fmtDate(i.date)}</span>
   </div>
   <p>العميل: ${safe(i.partyName)}</p>
   <table>
    <thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
    <tbody>${rows}</tbody>
   </table>
   <div class="sum">
    <div><b>الإجمالي</b><b>${money(i.total)}</b></div>
    <div><span>المدفوع</span><b>${money(i.cash)}</b></div>
    <div><span>المتبقي</span><b>${money(i.credit)}</b></div>
   </div>
   <div class="foot">${safe(db.settings.welcomeText||'شكرًا لتعاملكم معنا')}</div>
  </body>
  </html>`);

  w.document.close();
  w.focus();
  w.print();
 }

 // Logout
 el('logoutBtn')?.addEventListener('click',()=>{
  if(confirm('هل تريد تسجيل الخروج؟'))window.brandStoreLogout();
 });

 applyBrand();
 applyAccess();
 renderPurchases();

 document.querySelectorAll('#moreMenu [data-page]').forEach(b=>{
  const p=b.dataset.page;
  if(currentUser.role!=='admin'&&!currentUser.permissions.includes(p))b.hidden=true;
 });

 window.addEventListener('brandstore:logout',()=>showLogin(false));
}

window.initBrandEnhancements=initBrandEnhancements;

window.brandStoreLogout=()=>{
 currentUser={username:'',name:'',role:'cashier',permissions:[]};
 document.querySelector('.app-shell').classList.add('locked');
 el('loginOverlay').hidden=false;
 el('loginPin').value='';
 el('loginPin').focus();
};

window.renderPurchases=()=>{
 if(typeof db!=='undefined'&&el('purchaseStats')){
  const ps=el('purchaseSupplier'),pp=el('purchaseProduct');
  if(ps)ps.innerHTML=db.parties.filter(x=>x.kind==='supplier')
   .map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('');
  if(pp)pp.innerHTML=db.products
   .map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('');

  const total=(db.purchases||[]).reduce((a,x)=>a+x.total,0);
  const due=(db.purchases||[]).reduce((a,x)=>a+x.due,0);

  el('purchaseStats').innerHTML=[
   ['إجمالي المشتريات',money(total)],
   ['المتبقي للموردين',money(due)],
   ['عدد الفواتير',(db.purchases||[]).length]
  ].map(x=>`<div class="stat-card"><div class="stat-top">${x[0]}</div><strong class="stat-value">${x[1]}</strong></div>`).join('');

  el('purchaseList').innerHTML=(db.purchases||[]).map(x=>
   `<div class="list-row"><b>${safe(x.id)} — ${safe(x.supplierName)}</b><span>${money(x.total)}</span></div>`
  ).join('')||'<div class="empty-state">لا توجد فواتير مشتريات.</div>';
 }
};
})();
