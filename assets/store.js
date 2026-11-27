(() => {
  'use strict';

  const catalog = window.STYLEMAST_CATALOG;
  const products = new Map(catalog.map(product => [product.id, product]));
  const base = document.body.dataset.base || '';
  const page = document.body.dataset.page;
  const query = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const money = cents => (cents / 100).toLocaleString('en-US', {style:'currency', currency:'USD'});
  const categoryId = value => value.toLowerCase().replace(/ & /g,'-').replace(/ /g,'-');
  const productURL = product => base + 'products/' + product.id + '.html';
  const smallPhoto = product => base + 'assets/images/' + product.img + '-sm.webp';
  const bagKey = 'stylemast.bag.v1';
  const receiptKey = 'stylemast.receipt.v1';
  const live = query('#global-status');

  function el(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined && content !== null) node.textContent = content;
    if (className) node.className = className;
    return node;
  }
  function store(name) {
    try {
      const value = window[name];
      value.setItem('stylemast.storage-check', '1');
      value.removeItem('stylemast.storage-check');
      return value;
    } catch { return null; }
  }
  const session = store('sessionStorage');
  const bagStore = store('localStorage') || session;
  function read(storage, key) {
    try { return JSON.parse(storage?.getItem(key) || 'null'); }
    catch { return null; }
  }
  function write(storage, key, value) {
    if (!storage) return false;
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(value));
      return true;
    } catch { return false; }
  }
  function normalize(lines) {
    const clean = [];
    if (!Array.isArray(lines)) return clean;
    for (const row of lines) {
      if (!row || !products.get(row.id)?.sizes.includes(row.size) ||
          !Number.isInteger(row.qty) || row.qty < 1) continue;
      const previous = clean.find(line => line.id === row.id && line.size === row.size);
      if (previous) previous.qty = Math.min(99, previous.qty + row.qty);
      else clean.push({id:row.id, size:row.size, qty:Math.min(99,row.qty)});
    }
    return clean;
  }
  const bag = () => normalize(read(bagStore, bagKey));
  const units = lines => lines.reduce((sum, row) => sum + row.qty, 0);
  const merchandise = lines => lines.reduce((sum, row) => sum + products.get(row.id).cents * row.qty, 0);
  function shipping(subtotal, service) {
    if (!subtotal) return 0;
    if (service === 'priority') return 1400;
    return subtotal >= 10000 ? 0 : 600;
  }
  function showCounts(lines = bag()) {
    all('[data-bag-count]').forEach(node => {
      node.textContent = units(lines);
      node.closest('a').setAttribute('aria-label', 'Shopping bag, ' + units(lines) + (units(lines) === 1 ? ' item' : ' items'));
    });
  }
  function saveBag(lines) {
    const ok = write(bagStore, bagKey, lines.length ? lines : null);
    if (ok) showCounts(lines);
    return ok;
  }
  function focusOn(node) {
    if (node) node.focus({preventScroll:true});
  }
  function openDialog(dialog) {
    if (!dialog || dialog.open) return;
    dialog.showModal();
    if (dialog.id === 'search-dialog') {
      const field = query('#site-search');
      field.value = '';
      fillSuggestions('');
      focusOn(field);
    }
  }
  all('[data-open]').forEach(button => button.addEventListener('click', () => openDialog(document.getElementById(button.dataset.open))));
  all('[data-search-open]').forEach(link => link.addEventListener('click', event => {
    if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); openDialog(query('#search-dialog'));
  }));
  all('dialog').forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target.closest('[data-close]')) dialog.close();
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
      }
    });
  });

  function matches(product, text) {
    const haystack = [product.name, product.color, product.category, product.description].join(' ').toLowerCase();
    return text.toLowerCase().trim().split(/\s+/).every(term => haystack.includes(term));
  }
  function fillSuggestions(value) {
    const list = query('#search-suggestions');
    const filtered = catalog.filter(p => matches(p, value)).slice(0, 4);
    list.replaceChildren(el('p', value.trim() ? (filtered.length ? 'Matching pieces' : 'No matching pieces. Try a color or category.') : 'Explore the edit'));
    filtered.forEach(product => {
      const link = el('a', null, 'search-suggestion');
      link.href = productURL(product);
      const picture = el('img'); picture.src = smallPhoto(product); picture.alt = '';
      link.append(picture, el('span',product.name), el('small',money(product.cents)));
      list.append(link);
    });
  }
  query('#site-search')?.addEventListener('input', event => fillSuggestions(event.target.value));

  function setupCollection() {
    const grid = query('#catalog-grid');
    const cards = new Map(all('[data-product-card]',grid).map(card => [card.dataset.productCard,card]));
    const sort = query('#catalog-sort');
    const filters = all('[data-filter]');
    function render() {
      const url = new URL(location.href);
      const category = url.searchParams.get('category') || 'all';
      const selected = filters.some(f => f.dataset.filter === category) ? category : 'all';
      const text = (url.searchParams.get('q') || '').trim().slice(0,80);
      const sortValue = url.searchParams.get('sort') || 'featured';
      sort.value = Array.from(sort.options).some(option => option.value === sortValue) ? sortValue : 'featured';
      const ordered = catalog.filter(p => (selected === 'all' || categoryId(p.category) === selected) && matches(p,text));
      if (sort.value === 'price-low') ordered.sort((a,b) => a.cents - b.cents);
      if (sort.value === 'price-high') ordered.sort((a,b) => b.cents - a.cents);
      if (sort.value === 'name') ordered.sort((a,b) => a.name.localeCompare(b.name,'en-US'));
      grid.replaceChildren(...ordered.map(p => cards.get(p.id)));
      filters.forEach(link => {
        const current = link.dataset.filter === selected;
        link.classList.toggle('active', current);
        if (current) link.setAttribute('aria-current','true'); else link.removeAttribute('aria-current');
        const next = new URL(url);
        if (link.dataset.filter === 'all') next.searchParams.delete('category');
        else next.searchParams.set('category',link.dataset.filter);
        next.hash = ''; link.href = next.href;
      });
      const status = query('[data-results]');
      const categoryName = selected === 'all' ? '' : filters.find(f => f.dataset.filter === selected).textContent;
      status.replaceChildren(document.createTextNode(ordered.length + (ordered.length === 1 ? ' piece' : ' pieces') + (categoryName ? ' in ' + categoryName : '') + (text ? ' matching “' + text + '” ' : '')));
      if (text) {
        const reset = el('a','Clear search');
        const next = new URL(url); next.searchParams.delete('q'); reset.href = next.href; status.append(' · ',reset);
      }
      query('#catalog-empty').hidden = ordered.length > 0;
    }
    filters.forEach(link => link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || location.protocol === 'file:') return;
      event.preventDefault(); if (location.href !== link.href) history.pushState(null,'',link.href); render();
    }));
    sort.addEventListener('change', () => {
      const url = new URL(location.href);
      if (sort.value === 'featured') url.searchParams.delete('sort'); else url.searchParams.set('sort',sort.value);
      if (location.protocol === 'file:') { location.href = url.href; return; }
      history.pushState(null,'',url); render();
    });
    window.addEventListener('popstate',render); render();
  }

  function setupProduct() {
    const form = query('#add-form');
    const product = products.get(form.dataset.id);
    const error = query('#add-error');
    form.addEventListener('submit', event => {
      event.preventDefault();
      const size = new FormData(form).get('size');
      if (!product.sizes.includes(size)) { form.reportValidity(); return; }
      const lines = bag();
      const line = lines.find(row => row.id === product.id && row.size === size);
      if (line && line.qty >= 99) {
        error.textContent = 'Your bag already contains 99 of this piece in this size.'; error.hidden = false; return;
      }
      if (line) line.qty += 1; else lines.push({id:product.id, size, qty:1});
      if (!saveBag(lines)) {
        error.textContent = 'Your browser could not save the bag. Allow site storage and try again.'; error.hidden = false; return;
      }
      error.hidden = true;
      query('#added-size').textContent = 'Size ' + size;
      openDialog(query('#added-dialog'));
    });
    const guide = query('#fit-guide');
    query('[data-fit-link]').addEventListener('click',event => {
      event.preventDefault(); guide.open = true; const label=query('summary',guide); label.focus(); label.scrollIntoView({block:'nearest'});
    });
    const main = query('.product-image>img');
    const large = query('#zoom-dialog>img');
    const gallery = all('[data-gallery-src]');
    gallery.forEach(button => button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      main.removeAttribute('srcset'); main.src = button.dataset.gallerySrc; main.alt = button.dataset.galleryAlt;
      large.src = main.src; large.alt = main.alt;
      gallery.forEach(item => item.setAttribute('aria-pressed',String(item === button)));
      live.textContent = main.alt;
    }));
  }

  function displayTotals(root, lines, service) {
    const subtotal = merchandise(lines); const rate = shipping(subtotal,service);
    query('[data-merch]',root).textContent = money(subtotal);
    query('[data-ship]',root).textContent = rate ? money(rate) : 'Free';
    query('[data-total]',root).textContent = money(subtotal + rate);
  }
  function makeProductPic(product) {
    const img = el('img'); img.src = smallPhoto(product); img.alt = ''; img.loading = 'lazy'; return img;
  }
  function changeButton(action, caption, description) {
    const button = el('button',caption); button.type = 'button';
    button.dataset.action = action; button.setAttribute('aria-label',description); return button;
  }
  function bagRow(row) {
    const product = products.get(row.id);
    const block = el('article',null,'bag-line');
    block.dataset.id = row.id; block.dataset.size = row.size;
    const imageLink = el('a'); imageLink.href = productURL(product);
    imageLink.setAttribute('aria-label',product.name); imageLink.append(makeProductPic(product));
    const info = el('div'); const name = el('a',product.name); name.href=productURL(product);
    const title = el('h3'); title.append(name);
    const controls = el('div',null,'bag-controls'); const stepper = el('div',null,'stepper');
    const idText = product.name + ', size ' + row.size;
    const less=changeButton('less','−','Decrease quantity of ' + idText); less.disabled = row.qty === 1;
    const more=changeButton('more','+','Increase quantity of ' + idText); more.disabled = row.qty === 99;
    const output=el('output',row.qty); output.setAttribute('aria-label','Quantity');
    stepper.append(less,output,more);
    const remove=changeButton('remove','Remove','Remove ' + idText); remove.className='remove-item';
    controls.append(stepper,remove);
    info.append(title,el('p',product.color+' / Size '+row.size+' · '+money(product.cents)+' each','item-meta'),controls);
    block.append(imageLink,info,el('strong',money(product.cents*row.qty))); return block;
  }
  function renderBag() {
    const lines=bag(); const layout=query('#bag-layout');
    layout.hidden=!lines.length; query('#empty-bag').hidden=!!lines.length;
    query('#bag-items').replaceChildren(...lines.map(bagRow));
    if (lines.length) {
      query('[data-unit-count]').textContent=units(lines)+(units(lines) === 1 ? ' item' : ' items');
      displayTotals(layout,lines,'standard');
    }
  }
  function setupBag() {
    const list=query('#bag-items');
    list.addEventListener('click',event => {
      const button=event.target.closest('button[data-action]'); if (!button) return;
      const row=button.closest('[data-id]'); const lines=bag();
      const index=lines.findIndex(item => item.id===row.dataset.id && item.size===row.dataset.size);
      if (index<0) { renderBag(); return; }
      const item=lines[index]; const action=button.dataset.action;
      if (action==='remove') lines.splice(index,1);
      else item.qty=Math.max(1,Math.min(99,item.qty+(action==='more' ? 1 : -1)));
      if (!saveBag(lines)) { live.textContent='Your browser could not update the bag.'; return; }
      renderBag();
      if (action==='remove') {
        live.textContent=products.get(item.id).name+' removed from bag.';
        focusOn(list.children[Math.min(index,list.children.length-1)]?.querySelector('.remove-item') || query('#empty-bag a'));
      } else {
        live.textContent='Quantity updated to '+item.qty+'.';
        const newRow=list.children[index]; focusOn(query('[data-action="'+action+'"]:enabled',newRow) || query('button:enabled',newRow));
      }
    });
    renderBag();
  }

  function summaryRow(row) {
    const product=products.get(row.id);
    const item=el('div',null,'summary-item'); const info=el('div');
    info.append(el('p',product.name),el('small','Size '+row.size+' · Qty '+row.qty));
    item.append(makeProductPic(product),info,el('b',money(product.cents*row.qty))); return item;
  }
  function amountLine(label,value,final=false) {
    const wrapper=el('div'); if(final) wrapper.className='total-final';
    wrapper.append(el('dt',label),el('dd',value)); return wrapper;
  }
  let unsavedReceipt=null;
  function validReceipt(value) {
    if (!value || !/^SM-[A-F0-9]{10}$/.test(value.ref) || !['standard','priority'].includes(value.delivery) ||
        value.instrument!=='4242' || !Number.isFinite(Date.parse(value.date))) return null;
    const lines=normalize(value.lines);
    return lines.length ? {...value,lines} : null;
  }
  function renderReceipt(record) {
    query('#checkout-form').hidden=true; query('#empty-bag').hidden=true; query('#checkout-title').hidden=true;
    query('#receipt').hidden=false;
    const content=query('#receipt-content');
    const items=el('div',null,'summary-items');
    items.append(...record.lines.map(summaryRow));
    const letter=el('p','Reference '+record.ref+' · '+new Date(record.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}),'receipt-ref');
    const subtotal=merchandise(record.lines); const rate=shipping(subtotal,record.delivery);
    const totals=el('dl',null,'receipt-totals');
    totals.append(amountLine('Merchandise',money(subtotal)),amountLine(record.delivery==='priority' ? 'Priority shipping estimate' : 'Standard shipping estimate',rate ? money(rate) : 'Free'),
      amountLine('Estimated total',money(subtotal+rate)),amountLine('Card','Visa •••• '+record.instrument),amountLine('Amount charged',money(0),true));
    content.replaceChildren(letter,items,totals);
  }
  function renderCheckout() {
    const form=query('#checkout-form'); const lines=bag();
    if (location.hash==='#complete') {
      const receipt=validReceipt(unsavedReceipt || read(session,receiptKey));
      if (receipt) { renderReceipt(receipt); return; }
    }
    query('#receipt').hidden=true; query('#checkout-title').hidden=false;
    form.hidden=!lines.length; query('#empty-bag').hidden=!!lines.length;
    query('#confirm-order').disabled=false;
    if(!lines.length) return;
    const service=new FormData(form).get('delivery');
    query('#checkout-items').replaceChildren(...lines.map(summaryRow));
    displayTotals(form,lines,service);
    const standard=shipping(merchandise(lines),'standard');
    query('[data-standard-cost]').textContent=standard ? money(standard) : 'Free';
  }
  function setupCheckout() {
    const form=query('#checkout-form'); const error=query('#payment-error'); const submit=query('#confirm-order');
    let reviewed='';
    const refresh=() => { renderCheckout(); reviewed=JSON.stringify(bag()); };
    form.addEventListener('change',() => { error.hidden=true; refresh(); });
    form.addEventListener('submit',event => {
      event.preventDefault();
      if(submit.disabled) return;
      const lines=bag();
      if(!lines.length) { refresh(); return; }
      if(JSON.stringify(lines)!==reviewed) {
        refresh(); error.textContent='Your bag changed in another tab. Review the new total and confirm again.'; error.hidden=false; focusOn(error); return;
      }
      const fields=new FormData(form); const instrument=fields.get('instrument');
      if(instrument!=='4242') {
        error.textContent='This provided card was declined. Choose the Visa ending in 4242 and try again.'; error.hidden=false; focusOn(error); return;
      }
      const delivery=fields.get('delivery');
      if(!['priority','standard'].includes(delivery)) return;
      submit.disabled=true;
      const random=Array.from(crypto.getRandomValues(new Uint8Array(5)),value=>value.toString(16).padStart(2,'0')).join('').toUpperCase();
      const record={ref:'SM-'+random,date:new Date().toISOString(),lines,delivery,instrument};
      if(!saveBag([])) {
        submit.disabled=false; error.textContent='Your browser could not update the bag. Allow site storage and try again.'; error.hidden=false; focusOn(error); return;
      }
      unsavedReceipt=write(session,receiptKey,record) ? null : record;
      location.replace('#complete'); renderReceipt(record); query('#receipt').scrollIntoView({block:'start'}); focusOn(query('#receipt-title'));
    });
    query('#print-summary').addEventListener('click',()=>window.print());
    window.addEventListener('hashchange',refresh); refresh();
  }

  query('#clear-site-data')?.addEventListener('click',() => {
    const done=saveBag([]); write(session,receiptKey,null);
    query('#clear-status').textContent=done ? 'Your shopping bag and this tab’s checkout summary have been cleared.' : 'Your browser is restricting storage. You can clear site data in its settings.';
  });
  if (page==='shop') setupCollection();
  if (page==='product') setupProduct();
  if (page==='bag') setupBag();
  if (page==='checkout') setupCheckout();
  function syncBag() {
    showCounts();
    if (page==='bag') renderBag();
    if (page==='checkout') renderCheckout();
  }
  window.addEventListener('storage',event => { if (!event.key || event.key===bagKey) syncBag(); });
  window.addEventListener('pageshow',syncBag);
  showCounts();
})();
