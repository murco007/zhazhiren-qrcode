/* 炸職人大甲店餐車版：以桌號點餐，支援前台、廚房與營運管理。 */
(() => {
  table = 1; // 舊版購物車元件會檢查 table；畫面與 API 都不顯示／使用桌號。
  const style = document.createElement('style');
  style.textContent = `
    .cart-item .heat{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 6px}.cart-item .heat button{padding:10px 14px;border:1px solid #d5ae59;background:#fff7df;color:#603410;border-radius:9px}.cart-item .heat button[aria-pressed=true]{background:#8a3017;color:white;border-color:#8a3017;font-weight:700}
    .truck-orders{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
    .truck-order{min-width:0;background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden}
    .truck-order-head{padding:15px;background:#edf3eb;display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
    .truck-order-head strong{font-size:24px;line-height:1.25;color:var(--green)}
    .truck-order-body{padding:6px 16px}
    .truck-line{padding:12px 0;border-bottom:1px solid var(--line)}
    .truck-order-actions{padding:12px 16px;display:flex;gap:8px;justify-content:flex-end;border-top:1px solid var(--line)}
    .truck-slot{font-size:12px;color:var(--muted)}
    .truck-order .serve-line{padding:12px 0}
    .truck-empty{grid-column:1/-1}
    .truck-confirm{border:2px solid var(--green);border-radius:14px;padding:18px;background:#f4f8f3}
    .truck-confirm-number{font-size:34px;font-weight:800;color:var(--green)}
    @media(max-width:1000px){.truck-orders{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:700px){.truck-orders{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.truck-order-head{padding:12px}.truck-order-body{padding:4px 12px}.truck-order-head strong{font-size:20px}}
    @media(max-width:420px){.truck-orders{grid-template-columns:1fr}}
    .platform-credit{display:flex;justify-content:center;align-items:center;gap:8px;margin-top:12px;color:var(--green);font-size:14px;font-weight:700}
    .platform-credit img{width:30px;height:30px;object-fit:contain}
    .pickup-header-group{display:flex;flex-direction:column;align-items:flex-end;gap:3px;max-width:min(100%,420px)}
    .pickup-reminder{display:block;color:#b42318;font-size:12px;font-weight:700;line-height:1.35;text-align:right;white-space:normal}
  `;
  document.head.appendChild(style);

  const ticketBase = 'dajia-truck-ticket:' + rootUrl.pathname + ':';
  const ticketLegacy = 'dajia-truck-ticket-v1:' + rootUrl.pathname + ':';
  let latestDate = today();
  let latestTicket = 0;
  let latestRequestId = '';
  let readyForPickup = false;
  let paymentStatus = '';
  const alertedTickets = new Set();

  function clearOldTickets() {
    const date = today();
    const key = ticketBase + date;
    if (date !== latestDate) {
      latestDate = date;
      latestTicket = 0;
      latestRequestId = '';
      readyForPickup = false; paymentStatus = '';
    }
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const storedKey = localStorage.key(i);
        if (storedKey?.startsWith(ticketLegacy) || (storedKey?.startsWith(ticketBase) && storedKey !== key)) {
          localStorage.removeItem(storedKey);
        }
      }
    } catch {}
    return key;
  }

  function loadTicket() {
    try {
      const raw = localStorage.getItem(clearOldTickets());
      if (!raw) { latestTicket = 0; latestRequestId = ''; readyForPickup = false; paymentStatus = ''; return; }
      const value = JSON.parse(raw);
      if (value && typeof value === 'object') {
        latestTicket = Number(value.serial) || 0;
        latestRequestId = typeof value.requestId === 'string' ? value.requestId : '';
        readyForPickup = value.ready === true;
        paymentStatus = readyForPickup || value.paymentStatus === 'paid' ? 'paid' : value.paymentStatus === 'open' ? 'open' : '';
        if (latestRequestId && (value.notified === true || readyForPickup)) alertedTickets.add(latestRequestId);
      } else {
        latestTicket = Number(value) || 0;
        latestRequestId = '';
        readyForPickup = false; paymentStatus = '';
      }
    } catch { latestTicket = 0; latestRequestId = ''; readyForPickup = false; paymentStatus = ''; }
  }
  loadTicket();

  function rememberTicket(serial, requestId) {
    if (!Number.isSafeInteger(serial) || serial < 1) return;
    const key = clearOldTickets();
    latestTicket = serial;
    latestRequestId = requestId;
    readyForPickup = false;
    paymentStatus = 'open';
    try { localStorage.setItem(key, JSON.stringify({serial, requestId, ready:false, paymentStatus, day:latestDate})); } catch {}
  }

  function savedTicket() { loadTicket(); return latestTicket; }
  function pickupDisplayState() { return [latestTicket,paymentStatus,readyForPickup].join(':'); }
  function pickupMarkup() {
    const serial = savedTicket();
    const stateText = !serial ? '送單後顯示' : readyForPickup ? '可取餐' :
      paymentStatus === 'paid' ? '製作中' : paymentStatus === 'open' ? '待付款' : '查詢中';
    const payment = !serial ? '' : paymentStatus === 'paid' ? '已結帳' :
      paymentStatus === 'open' ? '未結帳・請先至櫃檯結帳' : '結帳狀態查詢中';
    return '<div class="pickup-display ' + (readyForPickup ? 'pickup-ready' : '') + '" data-ticket-state="' + pickupDisplayState() + '" aria-live="polite"><span>你的單號</span><strong>' + (serial ? String(serial).padStart(4, '0') : '—') + '</strong><small>' + stateText + '</small>' + (payment ? '<span class="pickup-payment'+(paymentStatus === 'paid' ? ' paid' : '')+'">'+payment+'</span>' : '') + '</div>';
  }
  function updatePickupMarkup() {
    const current = document.querySelector('.pickup-display');
    if (current) current.outerHTML = pickupMarkup();
  }
  function toneBuffer(ctx,notes){
    const rate=ctx.sampleRate,buf=ctx.createBuffer(1,Math.ceil(rate*(notes.length*.21+.2)),rate),out=buf.getChannelData(0);
    notes.forEach((hz,k)=>{for(let j=0;j<rate*.39;j++){const s=j/rate;out[Math.floor(k*.21*rate)+j]+=.43*Math.sin(2*Math.PI*hz*s)*Math.min(1,s*100)*Math.exp(-10*s)}});
    return buf;
  }
  let pickupAudio;
  let pickupSound;

  document.addEventListener('click', event => {
    if (!event.isTrusted || path !== '/') return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      pickupAudio ??= new Audio();
      if (pickupAudio.state !== 'running') pickupAudio.resume().catch(() => {});
    } catch {}
  }, true);

  async function alertPickupReady(requestId) {
    try { navigator.vibrate?.([180, 100, 180]); } catch {}
    if (pickupAudio?.state !== 'running') return;
    try {
      const buffer = pickupSound ??= toneBuffer(pickupAudio,[784,988,1175,988]);
      if (path !== '/' || latestRequestId !== requestId || !readyForPickup || pickupAudio.state !== 'running') return;
      const source = pickupAudio.createBufferSource();
      source.buffer = buffer;
      source.connect(pickupAudio.destination);
      source.start();
    } catch {}
  }

  async function refreshPickupStatus() {
    const serial = savedTicket(), requestId = latestRequestId;
    if (!serial || !/^[a-zA-Z0-9-]{16,64}$/.test(requestId)) return;
    try {
      const result = await api('/api/order/status?requestId=' + encodeURIComponent(requestId));
      savedTicket();
      if (path !== '/' || requestId !== latestRequestId) return;
      const nextSerial = Number(result.serial), nextReady = result.ready === true;
      if (!Number.isSafeInteger(nextSerial) || nextSerial < 1) return;
      const nextPayment = nextReady || result.status === 'paid' ? 'paid' : result.status === 'open' ? 'open' : paymentStatus;
      if (nextSerial === latestTicket && nextReady === readyForPickup && nextPayment === paymentStatus) {
        const current = document.querySelector('.pickup-display');
        if (current && current.dataset.ticketState !== pickupDisplayState()) updatePickupMarkup();
        return;
      }
      const notify = nextReady && !readyForPickup && !alertedTickets.has(requestId);
      if (nextReady) alertedTickets.add(requestId);
      latestTicket = nextSerial;
      readyForPickup = nextReady;
      paymentStatus = nextPayment;
      try {
        localStorage.setItem(clearOldTickets(), JSON.stringify({serial:nextSerial,requestId,ready:nextReady,paymentStatus:nextPayment,notified:alertedTickets.has(requestId),day:latestDate}));
      } catch {}
      updatePickupMarkup();
      if (notify) void alertPickupReady(requestId);
    } catch {}
  }

  function showSavedTickets() {
    const serial = savedTicket();
    modal('<h2>我的取餐號碼</h2><p>今日最新送單紀錄</p>' +
      (serial ? '<p><strong>' + String(serial).padStart(4, '0') + '</strong></p>' :
        '<p>今日尚無已儲存的取餐號碼。</p>') +
      '<div class="modal-actions"><button class="btn" data-action="close">關閉</button></div>');
  }

  header = function () {
    return '<header class="app-header"><a class="brand" href="./"><img class="brand-logo" src="./dajia-logo.png" alt="炸職人大甲店標誌"><div><strong>炸職人大甲店</strong><small>QR 點餐</small></div></a><div class="header-right">' +
      (path === '/' ? '<div class="pickup-header-group">' + pickupMarkup() + '<small class="pickup-reminder">隨時注意取餐狀況，關閉重掃 QR Code</small></div>' : '<span class="subtle">餐車營運管理</span>' + connection() + '<button class="link-button" data-action="logout">登出</button>') +
      '</div></header>';
  };

  billTitle = b => b.preorder_channel === 'phone' ? '電話預購' : b.preorder_channel === 'web' ? '網路預購' : '取餐號碼 ' + String(b.pickup_serial ?? b.serial ?? b.id ?? '').padStart(4, '0') + ' · ' + diningLabel(b);

  function diningReady(){return true}
  function diningControls(){return ''}
  function spiceRow(x,i){
    const current=String(x.note||'').match(/^(大辣|中辣|小辣|不辣)/)?.[1];
    return '<div class="heat" role="group" aria-label="'+esc(x.name)+'辣度">'+['大辣','中辣','小辣','不辣'].map(v=>'<button type="button" data-spice="'+v+'" data-idx="'+i+'" aria-pressed="'+(v===current)+'">'+v+'</button>').join('')+'</div>'
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-spice]');if(!b||busy)return;
    const x=state.cart[Number(b.dataset.idx)];if(!x)return;
    const rest=String(x.note||'').replace(/^(大辣|中辣|小辣|不辣)\s*/,'');
    const note=(b.dataset.spice+' '+rest).trim();if(note.length>200)return toast('請先縮短備註');
    x.note=note;persist();b.parentElement.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    b.parentElement.nextElementSibling.textContent='備註：'+note;
  });
  cartContent = function () {
    return '<div class="cart-head"><h2>我的點餐清單</h2>' +
      (state.drawer ? '<button class="link-button" data-action="drawer">關閉</button>' : '') +
      '</div>' +
      (state.cart.length ? state.cart.map((x, i) =>
        '<div class="cart-item"><strong>' + esc(x.name) + '</strong><div class="row"><div class="qty"><button aria-label="減少" data-qty="' + i + '" data-delta="-1">−</button><span>' + x.qty + '</span><button aria-label="增加" data-qty="' + i + '" data-delta="1">+</button></div><b>' + money(x.price * x.qty) + '</b></div>'+spiceRow(x,i)+'<button class="link-button" data-note="' + i + '">' + (x.note ? '備註：' + esc(x.note) : '新增餐點備註') + '</button></div>'
      ).join('') : '<div class="cart-empty"><span class="empty-icon">🍲</span><strong>還沒有選餐</strong>請從餐點清單加入餐點</div>') +
      diningControls() + '<div class="cart-total row"><span>合計</span><strong class="price">' + money(cartTotal()) + '</strong></div>' +
      '<button class="btn" data-action="submit" ' + (state.cloudReady === false || !diningReady() || !state.cart.length || busy || !state.online ? 'disabled' : '') + '>' + (busy ? '送單中…' : '送出訂單') + '</button>' +
      '<div class="cart-note">送單後請記下畫面上的取餐號碼，至櫃檯依號結帳。</div>' +
      (state.cart.length ? '' : '');
  };

  renderGuest = function () {
    document.body.classList.add('guest-ordering');
    const count = state.cart.reduce((sum, item) => sum + item.qty, 0);
    $('#app').innerHTML = header() +
      (state.cloudReady === false ? '<div role="status" style="padding:16px;text-align:center;background:#fff1d6;color:#704812;font-size:18px">系統準備中，暫時不能送出訂單。</div>' : '') +
      '<div class="guest-layout"><aside class="categories"><div class="eyebrow">MENU</div><h3>選擇餐點</h3><div class="category-picker"><label for="category-choice">餐點分類</label><select id="category-choice">' +
      categories.map(c => '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
      '</select></div><div class="category-foot">選好餐點後送出訂單，記下取餐號碼，再至櫃檯結帳。</div></aside><main>' +
      '<section class="hero"><div class="hero-copy"><div class="eyebrow">台中市大甲區復興路27號</div><h1>炸職人大甲店</h1><p>選餐後請至櫃檯結帳，依取餐號碼取餐。</p><a href="tel:0436099966">04-36099966</a></div></section>' +
      '<div class="section-heading"><h2 id="menu-heading">' + esc(state.category) + '</h2><input class="search" id="search" placeholder="搜尋餐點" aria-label="搜尋餐點" value="' + esc(state.query) + '"></div>' +
      '<div class="menu-grid" id="menu-grid">' + foodCards() + '</div><footer class="developer-credit">炸職人大甲店 · 碼上有單數位整合</footer></main>' +
      '<aside id="cart" class="cart ' + (state.drawer ? 'show' : '') + '">' + cartContent() + '</aside></div>' +
      '<button class="mobile-cart" data-action="drawer"><span>我的點餐清單・' + count + ' 項</span><strong>' + money(cartTotal()) + '</strong></button>';
  };

  submitOrder = async function () {
    if (busy || !state.cart.length || !diningReady()) return;
    const dining = {dining_mode:'takeaway',dining_table:null};
    busy = true; renderGuest();
    const orderItems = state.cart.map(x => ({ id:x.id, qty:x.qty, note:x.note || '', price:x.price }));
    try {
      const requestId = newId();
      const result = await api('/api/order', { requestId, items:orderItems, ...dining });
      rememberTicket(result.serial, requestId);
      state.cart = []; persist(); state.drawer = false;
      modal('<div class="truck-confirm"><h2>訂單已送出</h2><p>' + esc(diningLabel(dining)) + '</p><div>請記下您的取餐號碼</div><div class="truck-confirm-number">' + esc(String(result.serial).padStart(4,'0')) + '</div><hr>' +
        orderItems.map(x => { const p=state.menu.find(y=>y.id===x.id); return '<div class="row"><span>' + esc(p?.name || '') + ' × ' + x.qty + (x.note ? '<div class="note">' + esc(x.note) + '</div>' : '') + '</span><b>' + money((p?.price || x.price) * x.qty) + '</b></div>'; }).join('') +
        '<div class="row" style="margin-top:14px"><strong>合計</strong><strong>' + money(orderItems.reduce((sum,x)=>sum+x.price*x.qty,0)) + '</strong></div><p class="checkout-reminder">訂單待付款／待櫃檯確認；確認收款後廚房才會出單</p></div><div class="modal-actions"><button class="btn" data-action="close">完成</button></div>');
    } catch (error) {
      toast(error.message);
      if (error.status === 409) {
        const latest=await api('/api/menu'); state.menu=latest.menu;
        state.cart=state.cart.map(x=>({...x,price:latest.menu.find(p=>p.id===x.id)?.price ?? x.price})); persist();
      }
    } finally { busy=false; renderGuest(); }
  };

  function latestOrders(kitchenView) {
    return grouped().filter(order => !kitchenView || order.status === 'paid' || order.preorder_channel === 'phone').sort((a,b)=>Number(b.serial||0)-Number(a.serial||0)).slice(0,10);
  }

  function orderCard(order, kitchenView) {
    const allServed=order.lines.every(line=>Number(line.served)===1 || line.served===true);
    const paid=order.status==='paid';
    return '<article class="truck-order"><div class="truck-order-head"><div><strong>' + esc(billTitle(order)) + (order.preorder_channel ? ' · ' + esc(order.pickup_code || '') : '') + '</strong><div class="truck-slot">' + (order.preorder_channel === 'phone' ? '客人電話 · 電話預購' : order.preorder_channel === 'web' ? '網路預購取餐碼' : '') + (order.preorder_channel ? '<br>' : '') + time(order.opened_at) + '</div></div><div><span class="status ' + (paid?'done':'') + '">' + (paid?'已結帳':'待付款') + '</span><br><span class="status ' + (allServed?'done':'') + '">' + (allServed?'已出餐':'製作中') + '</span></div></div><div class="truck-order-body">' +
      order.lines.map(line => !kitchenView ?
        '<div class="serve-line"><input type="checkbox" id="serve-' + esc(line.line_id) + '" data-serve="' + esc(line.line_id) + '" ' + (line.served?'checked':'') + (paid?'':' disabled title="請先確認收款"') + '><label for="serve-' + esc(line.line_id) + '"><strong class="' + (line.served?'done-name':'') + '">' + esc(line.name) + ' × ' + line.qty + '</strong>' + (line.note?'<div class="note">' + esc(line.note) + '</div>':'') + '</label></div>' :
        '<div class="truck-line"><div class="row"><span>' + esc(line.name) + ' × ' + line.qty + '</span><b>' + money(line.price*line.qty) + '</b></div>' + (line.note?'<div class="note">' + esc(line.note) + '</div>':'') + '<div class="subtle">' + (line.served?'已出餐':'待出餐') + '</div></div>'
      ).join('') +
      '<div class="row" style="padding:12px 0"><strong>合計</strong><strong class="price">' + money(order.total) + '</strong></div></div><div class="truck-order-actions">' +
      (!order.preorder_channel && allServed ? '<button class="btn small" data-dj-call="'+Number(order.pickup_serial??order.serial)+'">取餐叫號</button>' : '') +
      (!kitchenView ? (paid ? '<span class="status done">結帳完成</span>' : '<button class="btn small" data-checkout="' + esc(order.id) + '">' + (order.preorder_channel === 'phone' ? '電話預購結帳' : '取餐號碼結帳') + '</button>') : '<span class="subtle">勾選餐點更新出餐狀態</span>') +
      '<button class="btn small danger" data-truck-delete="' + esc(order.id) + '">移除訂單</button></div></article>';
  }

  const orderAlerts = new Map();
  let orderAudio;

  function scanOrderAlerts(board, rows, silent = false) {
    const seen = orderAlerts.get(board) || new Set();
    const initialized = orderAlerts.has(board);
    let hasNew = false;
    for (const order of grouped(rows)) {
      if (board === '/kitchen' && order.status !== 'paid' && order.preorder_channel !== 'phone') continue;
      if (initialized && !seen.has(order.id) && order.lines.some(line => !Number(line.served))) hasNew = true;
      seen.add(order.id);
    }
    orderAlerts.set(board, seen);
    if (hasNew && !silent) playOrderDing();
  }
  window.seedOrderAlerts = (board, rows) => scanOrderAlerts(board, rows, true);

  const audioPreferenceKey = 'dajia-order-sound';
  let orderSoundEnabled = readOrderSoundPreference();
  let orderSoundBuffer;
  let playingOrderSound;

  function readOrderSoundPreference() {
    try { return localStorage.getItem(audioPreferenceKey) !== 'off'; }
    catch { return false; }
  }

  function orderSoundLabel() {
    return orderSoundEnabled ? '提示音：開' : '提示音：關';
  }

  function stopOrderSound() {
    if (!playingOrderSound) return;
    playingOrderSound.stop();
    playingOrderSound = null;
  }

  async function playOrderDing() {
    if (!orderSoundEnabled || orderAudio?.state !== 'running') return;
    try {
      const buffer = orderSoundBuffer ??= toneBuffer(orderAudio,[880,660,880]);
      if (!orderSoundEnabled || orderAudio.state !== 'running' || !['/cashier','/kitchen'].includes(path)) return;
      stopOrderSound();
      const source = orderAudio.createBufferSource();
      source.buffer = buffer;
      source.connect(orderAudio.destination);
      source.onended = () => { if (playingOrderSound === source) playingOrderSound = null; };
      playingOrderSound = source;
      source.start();
    } catch {
      if (orderSoundEnabled) toast('目前無法播放提示音。');
    }
  }

  document.addEventListener('click', async event => {
    if (!event.isTrusted || !['/cashier','/kitchen'].includes(path)) return;
    const toggle = event.target.closest('[data-order-audio]');
    if (toggle) {
      orderSoundEnabled = !orderSoundEnabled;
      try { localStorage.setItem(audioPreferenceKey, orderSoundEnabled ? 'on' : 'off'); } catch {}
      toggle.textContent = orderSoundLabel();
      toggle.setAttribute('aria-pressed', String(orderSoundEnabled));
    }
    if (!orderSoundEnabled) {
      stopOrderSound();
      return;
    }
    if (orderAudio?.state === 'running' && !toggle) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!orderAudio || orderAudio.state==="closed") orderAudio = new Audio();
      if (orderAudio.state !== 'running') await orderAudio.resume();
      if (toggle) await playOrderDing();
    } catch {
      if (toggle && orderSoundEnabled) toast('目前無法播放提示音。');
    }
  }, true);

  window.dajiaPaidSound=async()=>{
    if(!orderSoundEnabled||path!=='/cashier')return;
    try{if(!orderAudio||orderAudio.state==='closed')orderAudio=new (window.AudioContext||window.webkitAudioContext)();
      if(orderAudio.state!=='running')await orderAudio.resume();
      if(!orderSoundEnabled)return;
      const s=orderAudio.createBufferSource();s.buffer=toneBuffer(orderAudio,[659,988]);s.connect(orderAudio.destination);s.start()
    }catch{toast('請點選提示音重新啟用聲音')}
  };
  function orderBoard(kitchenView) {
    const orders=latestOrders(kitchenView);
    const title=kitchenView?'廚房出餐':'前台結帳';
    const emptyText=kitchenView?'付款確認後，廚房訂單會顯示在這裡。':'客人送出訂單後會顯示在這裡。';
    return pageTop(title,'最新訂單固定顯示在第一格，畫面保留最近 10 張。','<div class="actions"><button class="btn secondary small" type="button" data-order-audio aria-pressed="' + orderSoundEnabled + '">' + orderSoundLabel() + '</button> <span class="pill">目前 ' + orders.length + ' / 10 張</span></div>') +
      '<div class="truck-orders">' + (orders.length ? orders.map(o=>orderCard(o,kitchenView)).join('') : '<div class="panel empty truck-empty"><span class="empty-icon">🍲</span><h3>目前沒有訂單</h3>' + emptyText + '</div>') + '</div>';
  }
  cashier = () => orderBoard(false);
  kitchen = () => orderBoard(true);
  qrcodes = function () {
    const guest={key:'guest',title:'炸職人大甲店｜掃碼點餐',href:'/'};const cards=state.role==='cashier'?[guest]:[guest,{key:'cashier',title:'前台結帳',href:'/cashier'},{key:'kitchen',title:'廚房出餐',href:'/kitchen'}];
    return pageTop('桌牌 QR Code','顧客掃碼後即可外帶點餐，送單後至櫃檯結帳。','<button class="btn" data-action="print">列印 QR Code</button>') +
      '<div class="qr-grid'+(cards.length===1?' guest-sign':'')+'">' + cards.map(c=>{const href=siteHref(c.href),image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qrSvg(href));return '<article class="qr-card"><h2>'+c.title+'</h2><img class="qrcode" src="'+image+'" alt="'+c.title+' QR Code"><p>'+esc(href)+'</p><div class="actions"><a class="btn small secondary" href="'+image+'" download="'+c.key+'.svg">下載 SVG</a><a class="btn small ghost" href="'+href+'" target="_blank" rel="noopener">開啟</a></div></article>';}).join('') + '</div>';
  };

  const baseRefresh=refresh;
  refresh = async function () {
    // Do not poll protected endpoints or replace the login form before authentication.
    if (polling || (path !== '/' && !state.role)) return; polling=true;
    try {
      if (path==='/cashier' || path==='/kitchen') {
        const result=await api('/api/board');
        scanOrderAlerts(path,result.rows);
        if (JSON.stringify(result.rows)!==JSON.stringify(state.rows)) { state.rows=result.rows; if(!$('#modal').innerHTML) render(); }
      } else if (path==='/') {
        await refreshPickupStatus();
      } else { polling=false; return baseRefresh(); }
      if(!state.online){state.online=true;render();}
    } catch(error) {
      if(error.status===401&&path!=='/'){state.role=null;render();}
      else if(state.online){state.online=false;render();}
    } finally {polling=false;}
  };

  document.addEventListener('click', async event => {
    if (path === '/' && event.target.closest('[data-truck-tickets]')) {
      showSavedTickets();
      return;
    }
    const button=event.target.closest('[data-truck-delete]');
    if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();
    modal('<h2>移除訂單</h2><p>從前台與廚房隱藏這張訂單，訂單紀錄仍可查詢。</p><div class="modal-actions"><button class="btn secondary" data-action="close">取消</button><button class="btn danger" id="truck-remove-confirm">確認移除</button></div>');
    $('#truck-remove-confirm').onclick=async event=>{
    event.currentTarget.disabled=true;
    try { await api('/api/order/archive',{billId:button.dataset.truckDelete}); closeModal(); await refresh(); render(); }
    catch(error){closeModal();toast(error.message);}
    };
  }, true);

  const originalToast=toast;
  toast=function(message){return originalToast(message);};
})();

document.addEventListener('click',e=>{const b=e.target.closest('[data-heat]');if(!b)return;const t=document.getElementById('item-note');if(t)t.value=(b.dataset.heat+' '+t.value.replace(/^(不辣|小辣|中辣|大辣)\s*/,'')).trim().slice(0,200)});

document.addEventListener('click',e=>{const b=e.target.closest('[data-dj-call]');if(!b)return;const n=b.dataset.djCall;if(!/^\d+$/.test(n))return;const msg='請 '+n.split('').join(' ')+' 號，到櫃檯取餐';toast(msg);if(window.speechSynthesis){const u=new SpeechSynthesisUtterance(msg);u.lang='zh-TW';u.rate=.86;u.onerror=()=>toast('語音播放失敗，請人工叫號 '+n);speechSynthesis.speak(u)}});

