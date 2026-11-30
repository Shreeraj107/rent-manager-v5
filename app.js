const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwaIsH9qATxiNtaKnFi2ox0zo2wbU5G_ZTfe5hOsRmq35Kju8N0b_vPdDhwH62OkB-R/exec";
const DB_KEY = 'RentManager_v5';

let shops = JSON.parse(localStorage.getItem(DB_KEY)) || [
    { id: 1, name: "Cafe 1", side: "left", baseRent: 5000, occupancy: "Active", years: [{ year: 2026, months: Array(12).fill(false) }] },
    { id: 2, name: "Store 2", side: "right", baseRent: 8000, occupancy: "Active", years: [{ year: 2026, months: Array(12).fill(false) }] }
];
let paymentModes = JSON.parse(localStorage.getItem('RentModes_v5')) || ["Sushila", "Shree - PhonePe", "Shree - IDFC", "Cash", "Navnath HDFC", "Navnath Indus"];
let activeShopId = null, tempYear = null, tempMonthIdx = null;
let isPartial = false, currentDue = 0, selectedMode = paymentModes[0];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function saveData() {
    localStorage.setItem(DB_KEY, JSON.stringify(shops));
    localStorage.setItem('RentModes_v5', JSON.stringify(paymentModes));
}

// ----------------------------------------------------
// UI NAVIGATION (FIXED BLEED-OVER)
// ----------------------------------------------------
document.getElementById('themeToggle').onclick = () => {
    const root = document.documentElement;
    root.setAttribute('data-theme', root.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
};

function switchTab(tabId) {
    document.querySelectorAll('.view').forEach(v => {
        v.classList.remove('active');
        v.style.display = 'none'; // Absolutely force hide
    });
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    
    const target = document.getElementById(`view-${tabId}`);
    if(target) {
        target.style.display = 'block'; // Force show
        setTimeout(() => target.classList.add('active'), 10); // CSS fade animation
    }
    
    if(event && event.currentTarget) event.currentTarget.classList.add('active');
    
    if(tabId === 'home') renderDashboard();
    if(tabId === 'rent') render3DStreet();
    if(tabId === 'settings') renderSettings();
}

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// ----------------------------------------------------
// FINANCIAL & DASHBOARD ENGINE
// ----------------------------------------------------
function getDuesForMonth(shop, year, monthIdx) {
    return { rent: shop.baseRent || 0, gst: shop.gst || 0, total: (shop.baseRent || 0) + (shop.gst || 0) };
}

function calculateShopArrears(shop) {
    let totalPending = 0, missedCount = 0;
    const today = new Date();
    
    shop.years.forEach(y => {
        y.months.forEach((status, i) => {
            if (y.year > today.getFullYear() || (y.year === today.getFullYear() && i > today.getMonth()) || shop.occupancy !== 'Active') return;
            const dues = getDuesForMonth(shop, y.year, i);
            if (!status) { totalPending += dues.total; missedCount++; }
            else if (status.status === 'PARTIAL') { totalPending += status.balance; missedCount++; }
        });
    });
    return { totalPending, missedCount };
}

function renderDashboard() {
    const activeYear = new Date().getFullYear();
    let collectedYear = 0, expectedYear = 0, topPendingShop = null, maxPending = -1;

    shops.forEach(shop => {
        const arrears = calculateShopArrears(shop);
        if (arrears.totalPending > maxPending) {
            maxPending = arrears.totalPending;
            topPendingShop = { ...shop, ...arrears };
        }
        if (shop.occupancy === 'Active') {
            const yData = shop.years.find(y => y.year === activeYear);
            if (yData) {
                yData.months.forEach((m, idx) => {
                    if (idx > new Date().getMonth()) return;
                    const dues = getDuesForMonth(shop, activeYear, idx);
                    expectedYear += dues.total;
                    if (m && m.status === 'PAID') collectedYear += dues.total;
                    if (m && m.status === 'PARTIAL') collectedYear += m.amountPaid;
                });
            }
        }
    });

    document.getElementById('collectedRent').innerText = `₹${collectedYear.toLocaleString()}`;
    document.getElementById('progressFill').style.width = expectedYear === 0 ? '0%' : `${Math.min(100, Math.round((collectedYear / expectedYear) * 100))}%`;

    const topCard = document.getElementById('topPendingShop');
    if (topPendingShop && topPendingShop.totalPending > 0) {
        topCard.style.display = 'block';
        topCard.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <h3 style="margin-bottom:4px; font-size:1.1rem;">${topPendingShop.name}</h3>
                    <p style="font-size:0.8rem; color:var(--text-sub); font-weight:600;">${topPendingShop.missedCount} Months Overdue</p>
                </div>
                <div style="text-align:right;">
                    <div style="color:var(--danger); font-weight:900; font-size:1.3rem;">₹${topPendingShop.totalPending.toLocaleString()}</div>
                    <button class="btn btn-outline" style="padding:8px 16px; margin-top:10px; font-size:0.75rem;" onclick="openDetail(${topPendingShop.id})">Fix Ledger</button>
                </div>
            </div>`;
    } else {
        topCard.style.display = 'none';
    }
    switchAnalytics('rank');
}

function switchAnalytics(type) {
    document.querySelectorAll('.analytics-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    if(event && event.currentTarget && event.currentTarget.classList) event.currentTarget.classList.add('active');
    
    const content = document.getElementById('analyticsContent');
    if (type === 'rank') {
        const sorted = shops.map(s => ({ ...s, pending: calculateShopArrears(s).totalPending })).filter(s => s.pending > 0).sort((a,b) => b.pending - a.pending);
        let html = '<div style="margin-top:10px; display:flex; flex-direction:column; gap:12px;">';
        sorted.forEach(s => html += `<div class="card" style="display:flex; justify-content:space-between; padding:16px 20px; margin:0;"><span style="font-weight:700;">${s.name}</span><span style="color:var(--danger); font-weight:800;">₹${s.pending.toLocaleString()}</span></div>`);
        content.innerHTML = sorted.length === 0 ? '<p style="color:var(--success); text-align:center; font-weight:700;">All clear!</p>' : html + '</div>';
    }
}

// ----------------------------------------------------
// 3D ISOMETRIC STREET
// ----------------------------------------------------
function render3DStreet() {
    const container = document.getElementById('shop3DContainer');
    container.innerHTML = '';
    let leftY = 80, rightY = 160;

    shops.forEach(shop => {
        const arrears = calculateShopArrears(shop);
        let statusClass = 'iso-green';
        if (shop.occupancy !== 'Active') statusClass = 'iso-grey';
        else if (arrears.totalPending > 0) {
            const yData = shop.years.find(y => y.year === new Date().getFullYear());
            const curMonth = yData ? yData.months[new Date().getMonth()] : null;
            statusClass = (curMonth && curMonth.status === 'PARTIAL') ? 'iso-partial' : 'iso-red';
        }

        const el = document.createElement('div');
        el.className = `iso-shop ${statusClass}`;
        el.style.left = shop.side === 'left' ? 'calc(50% - 170px)' : 'calc(50% + 60px)';
        el.style.top = shop.side === 'left' ? `${leftY += 220}px` : `${rightY += 220}px`;
        el.innerHTML = `<div class="iso-roof">${shop.name}</div>`;
        el.onclick = () => openDetail(shop.id);
        container.appendChild(el);
    });
}

// ----------------------------------------------------
// PAYMENT MODAL & SLIDER
// ----------------------------------------------------
function openDetail(id) {
    activeShopId = id;
    document.getElementById('view-detail').style.display = 'block';
    setTimeout(() => document.getElementById('view-detail').classList.add('active'), 10);
    
    const shop = shops.find(s => s.id === id);
    document.getElementById('detailShopName').innerText = shop.name;
    document.getElementById('detailTotalPending').innerText = `₹${calculateShopArrears(shop).totalPending.toLocaleString()}`;

    const container = document.getElementById('yearsContainer');
    container.innerHTML = '';
    [...shop.years].sort((a,b) => b.year - a.year).forEach(y => {
        let rows = '';
        y.months.forEach((status, i) => {
            const isFuture = (y.year > new Date().getFullYear()) || (y.year === new Date().getFullYear() && i > new Date().getMonth());
            let bClass = isFuture ? 'pill-pending' : 'pill-pending', bText = isFuture ? '-' : 'PENDING', dHtml = `₹${getDuesForMonth(shop, y.year, i).total} Due`;
            
            if (status) {
                bClass = status.status === 'PARTIAL' ? 'pill-partial' : 'pill-paid';
                bText = status.status;
                dHtml = `${status.date} • ₹${status.amountPaid} Paid`;
            }
            rows += `<div style="display:flex; justify-content:space-between; align-items:center; padding:18px 24px; border-bottom:1px solid var(--border); cursor:${isFuture?'default':'pointer'}" ${isFuture ? '' : `onclick="openPaymentModal(${y.year}, ${i})"`}>
                <span style="font-weight:700;">${months[i]}</span>
                <div style="text-align:right;"><div class="${bClass}" style="margin-bottom:6px;">${bText}</div><br><span style="font-size:0.75rem; color:var(--text-sub); font-weight:600;">${dHtml}</span></div></div>`;
        });
        container.innerHTML += `<div class="card" style="padding:0; overflow:hidden;"><div style="background:var(--bg-color); padding:12px 24px; font-weight:900; border-bottom:1px solid var(--border);">${y.year}</div>${rows}</div>`;
    });
}
function closeDetail() {
    document.getElementById('view-detail').classList.remove('active');
    setTimeout(() => document.getElementById('view-detail').style.display = 'none', 300);
    if(document.getElementById('view-home').classList.contains('active')) renderDashboard();
    if(document.getElementById('view-rent').classList.contains('active')) render3DStreet();
}

function openPaymentModal(year, monthIdx) {
    tempYear = year; tempMonthIdx = monthIdx;
    const shop = shops.find(s => s.id === activeShopId);
    const status = shop.years.find(y => y.year === year).months[monthIdx];
    currentDue = getDuesForMonth(shop, year, monthIdx).total;

    document.getElementById('paymentGridModes').innerHTML = paymentModes.map((m, i) => 
        `<div class="mode-btn ${i===0?'active-mode':''}" onclick="selectMode(this, '${m}')">${m}</div>`).join('');
    
    document.getElementById('inpPayDate').value = status ? status.date : new Date().toISOString().split('T')[0];
    document.getElementById('sliderPartial').max = currentDue;
    
    if (status && status.status === 'PARTIAL') {
        setPaymentType('partial');
        document.getElementById('sliderPartial').value = status.amountPaid;
        document.getElementById('inpPartialAmount').value = status.amountPaid;
        document.getElementById('lblRemaining').innerText = currentDue - status.amountPaid;
    } else {
        setPaymentType('full');
        document.getElementById('sliderPartial').value = currentDue;
        document.getElementById('inpPartialAmount').value = currentDue;
        document.getElementById('lblRemaining').innerText = 0;
    }
    openModal('modalPayment');
}

function selectMode(el, mode) {
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active-mode'));
    el.classList.add('active-mode'); selectedMode = mode;
}

function setPaymentType(type) {
    isPartial = (type === 'partial');
    document.getElementById('btnToggleFull').classList.toggle('active', !isPartial);
    document.getElementById('btnTogglePartial').classList.toggle('active', isPartial);
    document.getElementById('partialControls').style.display = isPartial ? 'block' : 'none';
}

document.getElementById('sliderPartial').addEventListener('input', (e) => {
    document.getElementById('inpPartialAmount').value = e.target.value;
    document.getElementById('lblRemaining').innerText = currentDue - parseInt(e.target.value);
});

function savePayment() {
    const shop = shops.find(s => s.id === activeShopId);
    const amountPaid = isPartial ? parseInt(document.getElementById('inpPartialAmount').value) : currentDue;
    const balance = currentDue - amountPaid;
    const statusType = balance > 0 ? "PARTIAL" : "PAID";
    const dateValue = document.getElementById('inpPayDate').value;

    shop.years.find(y => y.year === tempYear).months[tempMonthIdx] = { status: statusType, totalDue: currentDue, amountPaid, balance, date: dateValue, mode: selectedMode };
    saveData(); closeModal('modalPayment'); openDetail(shop.id);
    
    fetch(APPS_SCRIPT_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert_payment', shopId: shop.id, shopName: shop.name, year: tempYear, month: tempMonthIdx, status: statusType, totalDue: currentDue, amountPaid, balance, date: dateValue, mode: selectedMode })
    }).catch(()=>{});
}

function renderSettings() { document.getElementById('paymentModesList').innerHTML = paymentModes.map(m => `<div class="card" style="padding:15px; margin-bottom:8px;">${m}</div>`).join(''); }
switchTab('home');
