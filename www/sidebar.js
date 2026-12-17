
(function () {
  'use strict';

  const nav = document.getElementById('bottomNav');
  const moreMenu = document.getElementById('moreMenu');

  if (!nav || nav.dataset.sidebarReady === '1') return;

  nav.dataset.sidebarReady = '1';
  nav.classList.add('side-nav');
  nav.setAttribute('aria-label', 'القائمة الرئيسية');

  // رأس القائمة الجانبية
  const brand = document.createElement('div');
  brand.className = 'nav-brand';

  const originalLogo = document.querySelector('.topbar .brand-mark');
  const logo = originalLogo
    ? originalLogo.cloneNode(true)
    : document.createElement('div');

  logo.classList.add('brand-mark');

  const brandText = document.createElement('div');
  brandText.className = 'nav-brand-copy';

  const brandName = document.createElement('b');
  brandName.textContent =
    document.getElementById('storeName')?.textContent?.trim() ||
    'BRAND STORE';

  const brandSubtitle = document.createElement('small');
  brandSubtitle.textContent = 'نظام الإدارة والمبيعات';

  brandText.append(brandName, brandSubtitle);
  brand.append(logo, brandText);
  nav.prepend(brand);

  // إزالة زر المزيد من الشريط الأصلي
  const moreButton = document.getElementById('moreBtn');
  if (moreButton) moreButton.remove();

  // نقل أزرار المزيد الأصلية للقائمة الجانبية
  // نقل العناصر الأصلية يحافظ على مستمعات الأحداث.
  if (moreMenu) {
    const section = document.createElement('div');
    section.className = 'nav-section-label';
    section.textContent = 'إدارة النظام';

    nav.append(section);

    const menuButtons = [
      ...moreMenu.querySelectorAll('[data-page]')
    ];

    menuButtons.forEach(button => {
      button.classList.add('nav-btn');

      const iconText =
        button.querySelector('span')?.textContent?.trim() || '•';

      const labelText = button.textContent.trim();

      const icon = document.createElement('span');
      icon.className = 'nav-icon';
      icon.textContent = iconText;

      const label = document.createElement('span');
      label.className = 'nav-label';
      label.textContent = labelText;

      button.replaceChildren(icon, label);
      nav.append(button);
    });

    moreMenu.hidden = true;
    moreMenu.classList.add('sidebar-source');
  }

  // مساحة مرنة أسفل عناصر القائمة
  const spacer = document.createElement('div');
  spacer.className = 'sidebar-spacer';
  nav.append(spacer);

  // تذييل القائمة
  const footer = document.createElement('div');
  footer.className = 'sidebar-footer';
  footer.textContent = 'Brand Store ERP';
  nav.append(footer);

  // تحديث اسم المتجر عند تغيير الإعدادات
  const nameElement = document.getElementById('storeName');

  if (nameElement && window.MutationObserver) {
    new MutationObserver(() => {
      brandName.textContent =
        nameElement.textContent.trim() || 'BRAND STORE';
    }).observe(nameElement, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }
})();
