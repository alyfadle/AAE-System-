
/* Brand Store ERP — Enhancements
   Login, staff permissions, purchases, A5 invoices, branding.
*/
(function () {
  'use strict';

  const PERMS = [
    'pos', 'inventory', 'accounts', 'repairs',
    'services', 'finance', 'reports', 'purchases', 'admin'
  ];

  let currentUser = {
    username: 'admin',
    name: 'مدير النظام',
    role: 'admin',
    permissions: PERMS
  };

  let initialized = false;

  const el = id => document.getElementById(id);
  const moneySafe = n => money(Number(n || 0));
  const salt = () =>
    Math.random().toString(36).slice(2) + Date.now().toString(36);

  const fmtDate = value => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('ar-EG');
  };

  async function hashPin(pin, secret) {
    const raw = `${secret}:${pin}`;

    if (globalThis.crypto?.subtle) {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(raw)
      );

      return [...new Uint8Array(digest)]
        .map(x => x.toString(16).padStart(2, '0'))
        .join('');
    }

    return btoa(unescape(encodeURIComponent(raw)));
  }

  function setText(id, value) {
    const node = el(id);
    if (node) node.textContent = value ?? '';
  }

  function applyBrand() {
    const settings = db.settings || {};

    setText('storeName', settings.storeName || 'BRAND STORE');
    setText('loginLogo', settings.logoText || 'BS');

    const mark = document.querySelector('.brand-mark:not(.login-mark)');
    if (mark) mark.textContent = settings.logoText || 'BS';

    const subtitle = document.querySelector('.brand small');
    if (subtitle) {
      subtitle.textContent =
        settings.storeSubtitle || 'نظام الإدارة والمبيعات';
    }

    const welcome = document.querySelector('#page-dashboard .welcome h1');
    if (welcome) {
      welcome.textContent =
        settings.welcomeText || 'أهلاً بك في Brand Store';
    }

    const form = el('settingsForm');
    if (form) {
      ['storeName', 'storeSubtitle', 'logoText', 'welcomeText'].forEach(key => {
        if (form.elements[key]) {
          form.elements[key].value = settings[key] || '';
        }
      });
    }
  }

  // إصلاح شاشة الدخول والإعداد الأول
  function showLogin(firstSetup = false) {
    const overlay = el('loginOverlay');
    if (!overlay) return;

    overlay.hidden = false;

    setText(
      'loginTitle',
      firstSetup ? 'إعداد التطبيق لأول مرة' : 'مرحبًا بعودتك'
    );

    setText(
      'loginMessage',
      firstSetup
        ? 'أنشئ رمز مدير من 4 إلى 12 رقمًا'
        : 'سجّل الدخول للمتابعة'
    );

    setText(
      'loginSubmit',
      firstSetup ? 'إنشاء رمز المدير' : 'دخول آمن'
    );

    const userWrap = el('loginUserWrap');
    const usernameInput = el('loginUsername');

    if (userWrap) {
      userWrap.hidden = firstSetup;
    }

    // منع المتصفح من تعطيل إرسال نموذج الإعداد الأول
    if (usernameInput) {
      usernameInput.required = !firstSetup;
      usernameInput.disabled = firstSetup;

      if (firstSetup) {
        usernameInput.value = '';
      }
    }

    const pin = el('loginPin');

    if (pin) {
      pin.value = '';
      pin.required = true;
      pin.disabled = false;
      setTimeout(() => pin.focus(), 100);
    }

    const shell = document.querySelector('.app-shell');
    if (shell) shell.classList.add('locked');
  }

  function hideLogin() {
    const overlay = el('loginOverlay');
    if (overlay) overlay.hidden = true;

    const shell = document.querySelector('.app-shell');
    if (shell) shell.classList.remove('locked');
  }

  function applyAccess() {
    const isAdmin = currentUser.role === 'admin';
    const allowed = isAdmin
      ? PERMS
      : (currentUser.permissions || []);

    document.querySelectorAll('[data-page]').forEach(button => {
      const page = button.dataset.page;

      if (!page) return;

      button.hidden =
        page !== 'dashboard' &&
        !allowed.includes(page);
    });

    document.querySelectorAll('[data-go]').forEach(button => {
      const page = button.dataset.go;
      if (page) button.hidden = !allowed.includes(page);
    });

    const adminPage = document.querySelector(
      '#moreMenu [data-page="admin"]'
    );

    if (adminPage) {
      adminPage.hidden = !isAdmin && !allowed.includes('admin');
    }

    const logout = el('logoutBtn');
    if (logout) logout.hidden = false;
  }

  function bindLogin() {
    const form = el('loginForm');
    if (!form || form.dataset.bound) return;

    form.dataset.bound = '1';

    form.addEventListener('submit', async event => {
      event.preventDefault();

      const pin = String(el('loginPin')?.value || '').trim();

      if (!/^\d{4,12}$/.test(pin)) {
        return notify('رمز الدخول يجب أن يكون من 4 إلى 12 رقمًا');
      }

      // إنشاء رمز المدير لأول مرة
      if (!db.settings.adminPinHash) {
        const secret = salt();

        db.settings.pinSalt = secret;
        db.settings.adminPinHash = await hashPin(pin, secret);

        audit('إنشاء رمز مدير التطبيق');

        await persist();

        currentUser = {
          username: 'admin',
          name: 'مدير النظام',
          role: 'admin',
          permissions: PERMS
        };

        db.settings.currentUser = currentUser.name;

        hideLogin();
        applyBrand();
        applyAccess();

        notify('تم إعداد التطبيق بنجاح');
        return;
      }

      const username = String(
        el('loginUsername')?.value || 'admin'
      ).trim();

      const adminHash = await hashPin(
        pin,
        db.settings.pinSalt || 'legacy'
      );

      if (adminHash === db.settings.adminPinHash) {
        currentUser = {
          username: 'admin',
          name: 'مدير النظام',
          role: 'admin',
          permissions: PERMS
        };
      } else {
        const user = (db.users || []).find(item =>
          String(item.username).toLowerCase() === username.toLowerCase()
        );

        if (
          !user ||
          !user.active ||
          await hashPin(pin, user.salt) !== user.pinHash
        ) {
          return notify('اسم المستخدم أو رمز الدخول غير صحيح أو الحساب موقوف');
        }

        currentUser = {
          username: user.username,
          name: user.name,
          role: user.role,
          permissions: user.permissions || []
        };
      }

      db.settings.currentUser = currentUser.name;

      audit(`تسجيل دخول ${currentUser.name}`);

      await persist();

      hideLogin();
      applyAccess();

      notify(`مرحبًا ${currentUser.name}`);
    });
  }

  function bindLogout() {
    const button = el('logoutBtn');
    if (!button || button.dataset.bound) return;

    button.dataset.bound = '1';

    button.addEventListener('click', () => {
      if (!confirm('هل تريد تسجيل الخروج؟')) return;

      audit(`تسجيل خروج ${currentUser.name}`);
      persist();

      currentUser = {
        username: '',
        name: '',
        role: 'cashier',
        permissions: []
      };

      showLogin(false);
    });
  }

  function bindAdminPin() {
    const form = el('adminPinForm');
    if (!form || form.dataset.bound) return;

    form.dataset.bound = '1';

    form.addEventListener('submit', async event => {
      event.preventDefault();

      const data = new FormData(form);
      const currentPin = String(data.get('currentPin') || '');
      const newPin = String(data.get('newPin') || '');

      if (!/^\d{4,12}$/.test(newPin)) {
        return notify('الرمز الجديد يجب أن يكون من 4 إلى 12 رقمًا');
      }

      const currentHash = await hashPin(
        currentPin,
        db.settings.pinSalt || 'legacy'
      );

      if (currentHash !== db.settings.adminPinHash) {
        return notify('رمز المدير الحالي غير صحيح');
      }

      const secret = salt();

      db.settings.pinSalt = secret;
      db.settings.adminPinHash = await hashPin(newPin, secret);

      audit('تغيير رمز دخول مدير النظام');

      await persist();

      form.reset();
      notify('تم تحديث رمز المدير بنجاح');
    });
  }

  function renderUsers() {
    const box = el('userList');
    if (!box) return;

    const labels = {
      pos: 'المبيعات والكاشير',
      inventory: 'المخزون',
      accounts: 'العملاء والآجل',
      repairs: 'الصيانة',
      services: 'الخدمات والمحافظ',
      finance: 'الخزينة والمالية',
      reports: 'التقارير',
      purchases: 'المشتريات',
      admin: 'الإعدادات والإدارة'
    };

    if (!(db.users || []).length) {
      box.innerHTML =
        '<div class="empty-state">لم تتم إضافة مستخدمين بعد.</div>';
      return;
    }

    box.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>الموظف</th>
            <th>اسم المستخدم</th>
            <th>الدور</th>
            <th>الصلاحيات</th>
            <th>الحالة</th>
            <th>الإجراء</th>
          </tr>
        </thead>
        <tbody>
          ${db.users.map(user => `
            <tr>
              <td>${safe(user.name)}</td>
              <td>${safe(user.username)}</td>
              <td>${safe(user.role)}</td>
              <td>
                ${(user.permissions || [])
                  .map(permission => labels[permission] || permission)
                  .map(safe)
                  .join('، ')}
              </td>
              <td>${user.active ? 'نشط' : 'موقوف'}</td>
              <td>
                ${
                  user.username === currentUser.username
                    ? '—'
                    : `<button type="button" class="text-btn"
                         data-user-toggle="${safe(user.id)}">
                         ${user.active ? 'إيقاف' : 'تفعيل'}
                       </button>`
                }
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    box.querySelectorAll('[data-user-toggle]').forEach(button => {
      button.addEventListener('click', async () => {
        if (currentUser.role !== 'admin') {
          return notify('هذه العملية متاحة لمدير النظام فقط');
        }

        const user = db.users.find(
          item => item.id === button.dataset.userToggle
        );

        if (!user) return;

        user.active = !user.active;

        audit(
          `${user.active ? 'تفعيل' : 'إيقاف'} حساب الموظف ${user.username}`
        );

        await persist();
        renderUsers();

        notify('تم تحديث حالة حساب الموظف');
      });
    });
  }

  function bindUsers() {
    const form = el('userForm');
    if (!form || form.dataset.bound) return;

    form.dataset.bound = '1';

    form.addEventListener('submit', async event => {
      event.preventDefault();

      if (currentUser.role !== 'admin') {
        return notify('إدارة المستخدمين متاحة لمدير النظام فقط');
      }

      const data = new FormData(form);

      const name = String(data.get('name') || '').trim();
      const username = String(data.get('username') || '').trim();
      const pin = String(data.get('pin') || '');
      const role = String(data.get('role') || 'cashier');

      const permissions = data.getAll('permissions');

      if (!name || !username) {
        return notify('أدخل اسم الموظف واسم المستخدم');
      }

      if (!/^\d{4,12}$/.test(pin)) {
        return notify('رمز الموظف يجب أن يكون من 4 إلى 12 رقمًا');
      }

      if ((db.users || []).some(user =>
        user.username.toLowerCase() === username.toLowerCase()
      )) {
        return notify('اسم المستخدم مستخدم بالفعل');
      }

      if (!permissions.length) {
        return notify('حدد صلاحية واحدة على الأقل');
      }

      if (role === 'admin') {
        return notify('لا يمكن إنشاء مدير نظام من شاشة الموظفين');
      }

      const secret = salt();

      db.users.push({
        id: uid('usr'),
        name,
        username,
        role,
        salt: secret,
        pinHash: await hashPin(pin, secret),
        permissions: [...new Set(permissions)],
        createdAt: now(),
        active: true
      });

      audit(`إنشاء حساب موظف ${username}`);

      await persist();

      form.reset();
      renderUsers();

      notify('تم إنشاء حساب الموظف بنجاح');
    });

    renderUsers();
  }

  function renderPurchases() {
    const supplierSelect = el('purchaseSupplier');
    const productSelect = el('purchaseProduct');
    const stats = el('purchaseStats');
    const list = el('purchaseList');

    if (!stats || !list) return;

    db.purchases = Array.isArray(db.purchases) ? db.purchases : [];

    if (supplierSelect) {
      supplierSelect.innerHTML = (db.parties || [])
        .filter(item => item.kind === 'supplier')
        .map(item => `
          <option value="${safe(item.id)}">${safe(item.name)}</option>
        `).join('');
    }

    if (productSelect) {
      productSelect.innerHTML = (db.products || [])
        .map(item => `
          <option value="${safe(item.id)}">
            ${safe(item.name)} — المتاح ${Number(item.qty || 0)}
          </option>
        `).join('');
    }

    const total = db.purchases.reduce(
      (sum, item) => sum + Number(item.total || 0), 0
    );

    const due = db.purchases.reduce(
      (sum, item) => sum + Number(item.due || 0), 0
    );

    stats.innerHTML = [
      ['إجمالي المشتريات', moneySafe(total)],
      ['المتبقي للموردين', moneySafe(due)],
      ['عدد الفواتير', db.purchases.length]
    ].map(item => `
      <div class="stat-card">
        <div class="stat-top">${item[0]}</div>
        <strong class="stat-value">${item[1]}</strong>
      </div>
    `).join('');

    if (!db.purchases.length) {
      list.innerHTML =
        '<div class="empty-state">لا توجد فواتير مشتريات حتى الآن.</div>';
      return;
    }

    list.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>رقم الفاتورة</th>
            <th>المورد</th>
            <th>الصنف</th>
            <th>الكمية</th>
            <th>الإجمالي</th>
            <th>المدفوع</th>
            <th>المتبقي</th>
            <th>التاريخ</th>
          </tr>
        </thead>
        <tbody>
          ${db.purchases.map(item => `
            <tr>
              <td>${safe(item.id)}</td>
              <td>${safe(item.supplierName)}</td>
              <td>${safe(item.productName)}</td>
              <td>${Number(item.qty || 0)}</td>
              <td>${moneySafe(item.total)}</td>
              <td>${moneySafe(item.paid)}</td>
              <td>${moneySafe(item.due)}</td>
              <td>${fmtDate(item.date)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function bindPurchases() {
    const form = el('purchaseForm');
    if (!form || form.dataset.bound) return;

    form.dataset.bound = '1';

    form.addEventListener('submit', async event => {
      event.preventDefault();

      if (
        currentUser.role !== 'admin' &&
        !(currentUser.permissions || []).includes('purchases')
      ) {
        return notify('ليس لديك صلاحية تسجيل المشتريات');
      }

      const data = new FormData(form);

      const supplier = db.parties.find(
        item => item.id === data.get('supplier')
      );

      const product = db.products.find(
        item => item.id === data.get('product')
      );

      const qty = Number(data.get('qty'));
      const cost = Number(data.get('cost'));

      const paid = Number(data.get('paid') || 0);
      const total = qty * cost;

      if (
        !supplier ||
        supplier.kind !== 'supplier' ||
        !product ||
        !Number.isFinite(qty) ||
        !Number.isFinite(cost) ||
        !Number.isFinite(paid) ||
        qty <= 0 ||
        cost < 0 ||
        paid < 0 ||
        paid > total
      ) {
        return notify('راجع بيانات فاتورة المشتريات');
      }

      if (paid > Number(db.cashDrawer || 0)) {
        return notify('نقدية الدرج لا تكفي للمبلغ المدفوع');
      }

      const oldQty = Number(product.qty || 0);
      const oldCost = Number(product.cost || 0);
      const newQty = oldQty + qty;

      product.cost = newQty
        ? ((oldCost * oldQty) + (cost * qty)) / newQty
        : cost;

      product.qty = newQty;

      const due = total - paid;
      const invoiceId = `PUR-${Date.now().toString().slice(-8)}`;
      const date = now();

      supplier.balance = Number(supplier.balance || 0) - due;

      db.cashDrawer = Number(db.cashDrawer || 0) - paid;

      if (paid > 0) {
        db.cashLedger.unshift({
          id: uid('cash'),
          date,
          type: 'out',
          amount: paid,
          note: `مدفوع مشتريات للمورد ${supplier.name}`,
          source: 'purchase'
        });
      }

      const record = {
        id: invoiceId,
        date,
        supplierId: supplier.id,
        supplierName: supplier.name,
        productId: product.id,
        productName: product.name,
        qty,
        cost,
        total,
        paid,
        due,
        supplierInvoice: String(data.get('invoiceNo') || ''),
        note: String(data.get('note') || '')
      };

      db.purchases.unshift(record);

      db.stockMovements.unshift({
        id: uid('stk'),
        productId: product.id,
        productName: product.name,
        type: 'purchase',
        qty,
        date,
        note: `فاتورة مشتريات ${invoiceId}`
      });

      if (due > 0) {
        db.partyTransactions.unshift({
          id: uid('ptx'),
          partyId: supplier.id,
          partyName: supplier.name,
          kind: 'supplier',
          type: 'purchase_due',
          amount: due,
          date,
          note: `فاتورة مشتريات ${invoiceId}`
        });
      }

      audit(
        `تسجيل فاتورة مشتريات ${invoiceId} بقيمة ${moneySafe(total)}`,
        { entity: 'purchase', invoiceId }
      );

      await persist();

      form.reset();
      renderAll();
      renderPurchases();

      notify('تم تسجيل المشتريات وتحديث المخزون');
    });
  }

  function printInvoice(invoiceId) {
    const invoice = db.invoices.find(item => item.id === invoiceId);
    if (!invoice) return notify('الفاتورة غير موجودة');

    const win = window.open('', '_blank', 'width=760,height=900');

    if (!win) {
      return notify('اسمح بفتح نافذة الطباعة من إعدادات المتصفح');
    }

    const rows = (invoice.items || []).map(item => `
      <tr>
        <td>${safe(item.name)}</td>
        <td>${Number(item.qty || 0)}</td>
        <td>${moneySafe(item.price)}</td>
        <td>${moneySafe(Number(item.price || 0) * Number(item.qty || 0))}</td>
      </tr>
    `).join('');

    win.document.write(`
      <!doctype html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8">
        <title>${safe(invoice.id)}</title>
        <style>
          @page { size: A5 portrait; margin: 10mm; }
          * { box-sizing: border-box; }
          body { font: 13px Tahoma, Arial; color: #111; }
          .head {
            text-align: center;
            border-bottom: 2px solid #222;
            padding-bottom: 12px;
            margin-bottom: 14px;
          }
          .meta {
            display: flex;
            justify-content: space-between;
            gap: 10px;
            margin: 12px 0;
          }
          table { width: 100%; border-collapse: collapse; }
          th, td {
            border: 1px solid #aaa;
            padding: 8px 5px;
            text-align: right;
          }
          .sum { margin-top: 15px; width: 60%; margin-right: auto; }
          .sum div {
            display: flex;
            justify-content: space-between;
            padding: 6px;
            border-bottom: 1px solid #ddd;
          }
          .foot { text-align: center; margin-top: 30px; }
        </style>
      </head>
      <body>
        <div class="head">
          <h2>${safe(db.settings.storeName || 'BRAND STORE')}</h2>
          <div>${safe(db.settings.storeSubtitle || '')}</div>
        </div>

        <div class="meta">
          <span>رقم الفاتورة: ${safe(invoice.id)}</span>
          <span>التاريخ: ${fmtDate(invoice.date)}</span>
        </div>

        <p>العميل: ${safe(invoice.partyName || 'عميل نقدي')}</p>

        <table>
          <thead>
            <tr>
              <th>الصنف</th>
              <th>الكمية</th>
              <th>السعر</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>

        <div class="sum">
          <div><b>الإجمالي</b><b>${moneySafe(invoice.total)}</b></div>
          <div><span>المدفوع</span><b>${moneySafe(invoice.cash)}</b></div>
          <div><span>المتبقي</span><b>${moneySafe(invoice.credit)}</b></div>
        </div>

        <div class="foot">
          ${safe(db.settings.welcomeText || 'شكرًا لتعاملكم معنا')}
        </div>

        <script>
          window.onload = () => {
            window.print();
          };
        <\/script>
      </body>
      </html>
    `);

    win.document.close();
  }

  function bindInvoicePrinting() {
    const container = el('invoiceList');
    if (!container || container.dataset.printBound) return;

    container.dataset.printBound = '1';

    const addButtons = () => {
      const table = container.querySelector('table');
      if (!table) return;

      const head = table.querySelector('thead tr');

      if (head && !head.querySelector('[data-print-head]')) {
        head.insertAdjacentHTML(
          'beforeend',
          '<th data-print-head>طباعة</th>'
        );
      }

      table.querySelectorAll('tbody tr').forEach((row, index) => {
        if (row.querySelector('[data-print-invoice]')) return;

        const invoice = db.invoices[index];
        if (!invoice) return;

        row.insertAdjacentHTML(
          'beforeend',
          `<td><button type="button" class="text-btn"
             data-print-invoice="${safe(invoice.id)}">طباعة A5</button></td>`
        );
      });
    };

    container.addEventListener('click', event => {
      const button = event.target.closest('[data-print-invoice]');
      if (button) printInvoice(button.dataset.printInvoice);
    });

    new MutationObserver(addButtons).observe(container, {
      childList: true,
      subtree: true
    });

    addButtons();
  }

  function initBrandEnhancements() {
    if (initialized) return;
    initialized = true;

    db.purchases = Array.isArray(db.purchases) ? db.purchases : [];
    db.users = Array.isArray(db.users) ? db.users : [];

    db.settings = {
      ...db.settings,
      storeSubtitle:
        db.settings.storeSubtitle || 'نظام الإدارة والمبيعات',
      logoText: db.settings.logoText || 'BS',
      welcomeText:
        db.settings.welcomeText || 'أهلاً بك في Brand Store'
    };

    bindLogin();
    bindLogout();
    bindAdminPin();
    bindUsers();
    bindPurchases();
    bindInvoicePrinting();

    applyBrand();

    const isFirstSetup = !db.settings.adminPinHash;
    showLogin(isFirstSetup);

    renderPurchases();
  }

  window.initBrandEnhancements = initBrandEnhancements;
  window.renderPurchases = renderPurchases;

  window.brandStoreLogout = function () {
    currentUser = {
      username: '',
      name: '',
      role: 'cashier',
      permissions: []
    };

    showLogin(false);
  };

  window.getBrandStoreCurrentUser = function () {
    return { ...currentUser };
  };

})();
