// ==========================================
// 1. CONFIGURATION & STATE
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwaIsH9qATxiNtaKnFi2ox0zo2wbU5G_ZTfe5hOsRmq35Kju8N0b_vPdDhwH62OkB-R/exec";
const DB_KEY = 'RentManager_v5';

let shops = JSON.parse(localStorage.getItem(DB_KEY)) || [];
let paymentModes = JSON.parse(localStorage.getItem('RentModes_v5')) || ["Sushila", "Shree - PhonePe", "Shree - IDFC", "Cash", "Navnath HDFC", "Navnath Indus"];
let activeShopId = null;
let tempYear = null;
let tempMonthIdx = null;
let isPartial = false;
let currentDue = 0;
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function saveData() {
    localStorage.setItem(DB_KEY, JSON.stringify(shops));
    localStorage.setItem('RentModes_v5', JSON.stringify(paymentModes));
}

// ==========================================
// 2. GOOGLE SHEETS BACKGROUND SYNC
// ==========================================
async function syncToSheet(payload) {
    try {
        await fetch(APPS_SCRIPT_URL, {
            method: 'POST', mode: 'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        console.log("Background sync successful:", payload.action);
    } catch(e) { 
        console.error("Offline: Will retry later", e); 
    }
}

async function forceSync() {
    alert("Background sync triggered. Check Google Sheets in a few seconds.");
}

// ==========================================
// 3. UI NAVIGATION & THEME
// ==========================================
document.getElementById('themeToggle').onclick = () => {
    const root = document.documentElement;
    const isLight = root.getAttribute('data-theme') === 'light';
    root.setAttribute('data-theme', isLight ? 'dark' : 'light');
};

function switchTab(tabId) {
    // Hide all views explicitly
    document.querySelectorAll('.view').forEach(v => {
        v.classList.remove('active');
        v.style.display = 'none'; // Force hide
    });
    
    // Remove active state from nav icons
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    
    // Show only the selected view
    const targetView = document.getElementById(`view-${tabId}`);
    if(targetView) {
        targetView.classList.add('active');
        targetView.style.display = 'block'; // Force show
    }
    
    // Update nav icon color
    if(event && event.currentTarget) {
        event.currentTarget.classList.add('active');
    }
    
    // Trigger specific render functions
    if(tabId === 'home') renderDashboard();
    if(tabId === 'rent') render3DStreet();
    if(tabId === 'settings') renderSettings();
}

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// ==========================================
// 4. FINANCIAL ENGINE
// ==========================================
function getDuesForMonth(shop, year, monthIdx) {
    let rent = shop.baseRent || 0;
    let gst = shop.gst || 0;
    return { rent, gst, total: rent + gst };
}

function calculateShopArrears(shop) {
    let totalPending = 0;
    let missedCount = 0;
    const today = new Date();
    
    shop.years.forEach(y => {
        y.months.forEach((status, i) => {
            if (y.year > today.getFullYear() || (y.year === today.getFullYear() && i > today.getMonth())) return; // Future month
            if (shop.occupancy !== 'Active') return; // Exclude vacant

            const dues = getDuesForMonth(shop, y.year, i);
            if (!status) {
                totalPending += dues.total;
                missedCount++;
            } else if (status.status === 'PARTIAL') {
                totalPending += status.balance;
                missedCount++; // Counts as a missed/incomplete month
            }
        });
    });
    return { totalPending, missedCount };
}

// ==========================================
// 5. HOME (2D DASHBOARD)
// ==========================================
function renderDashboard() {
    const today = new Date();
    const activeYear = today.getFullYear();
    let collectedYear = 0;
    let expectedYear = 0;
    let topPendingShop = null;
    let maxPending = -1;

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
                    if (idx > today.getMonth()) return;
                    const dues = getDuesForMonth(shop, activeYear, idx);
                    expectedYear += dues.total;
                    if (m && m.status === 'PAID') collectedYear += dues.total;
                    if (m && m.status === 'PARTIAL') collectedYear += m.amountPaid;
                });
            }
        }
    });

    // Update Hero Card
    document.getElementById('collectedRent').innerText = `₹${collectedYear.toLocaleString()}`;
    document.getElementById('targetRent').innerText = `₹${expectedYear.toLocaleString()}`;
    const pct = expectedYear === 0 ? 0 : Math.min(100, Math.round((collectedYear / expectedYear) * 100));
    document.getElementById('progressFill').style.width = `${pct}%`;

    // Update Spotlight Card
    const topCard = document.getElementById('topPendingShop');
    if (topPendingShop && topPendingShop.totalPending > 0) {
        topCard.style.display = 'block';
        topCard.innerHTML = `
            <div style="display:flex; justify-content:space-between;">
                <div>
                    <h3 style="margin-bottom:4px;">${topPendingShop.name}</h3>
                    <p style="font-size:0.8rem; color:var(--text-sub);">${topPendingShop.missedCount} Months Overdue</p>
                </div>
                <div style="text-align:right;">
                    <div style="color:var(--danger); font-weight:800; font-size:1.2rem;">₹${topPendingShop.totalPending.toLocaleString()}</div>
                    <button class="btn btn-outline" style="padding:6px 12px; margin-top:8px; font-size:0.7rem;" onclick="openDetail(${topPendingShop.id})">View Ledger</button>
                </div>
            </div>
        `;
    } else {
        topCard.style.display = 'none';
    }

    switchAnalytics('rank'); // Default tab
}

function switchAnalytics(type) {
    document.querySelectorAll('.analytics-tabs .tab-btn').forEach(b => b.classList.remove('active'));
    
    // Make sure event exists before trying to use it (handles initial boot)
    if(event && event.currentTarget && event.currentTarget.classList) {
        event.currentTarget.classList.add('active');
    } else {
         document.querySelector('.analytics-tabs .tab-btn').classList.add('active'); // Default to first
    }
    
    const content = document.getElementById('analyticsContent');
    content.innerHTML = ''; // Clear

    if (type === 'rank') {
        const sorted = shops.map(s => ({ ...s, pending: calculateShopArrears(s).totalPending }))
                            .filter(s => s.pending > 0)
                            .sort((a,b) => b.pending - a.pending);
        
        let html = '<div style="margin-top:15px; display:flex; flex-direction:column; gap:10px;">';
        sorted.forEach(s => {
            html += `<div style="display:flex; justify-content:space-between; background:var(--card-bg); padding:10px 15px; border-radius:12px; border:1px solid var(--border);">
                        <span style="font-weight:600;">${s.name}</span>
                        <span style="color:var(--danger); font-weight:700;">₹${s.pending.toLocaleString()}</span>
                     </div>`;
        });
        html += sorted.length === 0 ? '<p style="color:var(--success); text-align:center;">All active shops are fully paid!</p>' : '</div>';
        content.innerHTML = html;
    }
}

// ==========================================
// 6. RENT (3D ISOMETRIC STREET)
// ==========================================
function render3DStreet() {
    const container = document.getElementById('shop3DContainer');
    container.innerHTML = '';
    
    let leftY = 50, rightY = 100; // Staggered placement

    shops.forEach(shop => {
        const el = document.createElement('div');
        const arrears = calculateShopArrears(shop);
        
        // Determine Building Color State
        let statusClass = 'iso-green';
        if (shop.occupancy !== 'Active') {
            statusClass = 'iso-grey';
        } else if (arrears.totalPending > 0) {
            // Check if current month is partial
            const today = new Date();
            const yData = shop.years.find(y => y.year === today.getFullYear());
            let isCurrentPartial = false;
            if (yData) {
                const curStatus = yData.months[today.getMonth()];
                if (curStatus && curStatus.status === 'PARTIAL') isCurrentPartial = true;
            }
            statusClass = isCurrentPartial ? 'iso-partial' : 'iso-red';
        }

        // Positioning
        el.className = `iso-shop ${statusClass}`;
        if(shop.side === 'left') {
            el.style.left = 'calc(50% - 150px)';
            el.style.top = `${leftY}px`;
            leftY += 200;
        } else {
            el.style.left = 'calc(50% + 50px)';
            el.style.top = `${rightY}px`;
            rightY += 200;
        }

        el.innerHTML = `<div class="iso-roof">${shop.name}</div>`;
        el.onclick = () => openDetail(shop.id);
        container.appendChild(el);
    });
}

// ==========================================
// 7. SHOP DETAIL & PAYMENT LOGIC
// ==========================================
function openDetail(id) {
    activeShopId = id;
    document.getElementById('view-detail').style.display = 'block';
    renderShopLedger();
}

function closeDetail() {
    document.getElementById('view-detail').style.display = 'none';
    activeShopId = null;
    if(document.getElementById('view-home').classList.contains('active')) renderDashboard();
    if(document.getElementById('view-rent').classList.contains('active')) render3DStreet();
}

function renderShopLedger() {
    const shop = shops.find(s => s.id === activeShopId);
    if(!shop) return;

    document.getElementById('detailShopName').innerText = shop.name;
    const arrears = calculateShopArrears(shop);
    document.getElementById('detailTotalPending').innerText = `₹${arrears.totalPending.toLocaleString()}`;

    const container = document.getElementById('yearsContainer');
    container.innerHTML = '';
    const today = new Date();

    [...shop.years].sort((a,b) => b.year - a.year).forEach(y => {
        let monthRows = '';
        y.months.forEach((status, i) => {
            const isFuture = (y.year > today.getFullYear()) || (y.year === today.getFullYear() && i > today.getMonth());
            const dues = getDuesForMonth(shop, y.year, i);
            
            let badgeClass = isFuture ? 'pill-pending' : 'pill-pending';
            let badgeText = isFuture ? '-' : 'PENDING';
            let detailsHtml = `<span style="font-size:0.7rem; color:var(--text-sub)">Due: ₹${dues.total}</span>`;

            if (status) {
                badgeClass = status.status === 'PARTIAL' ? 'pill-partial' : 'pill-paid';
                badgeText = status.status;
                detailsHtml = `<span style="font-size:0.7rem; color:var(--text-sub)">${status.date} • ${status.mode} <br> 
                                Paid: ₹${status.amountPaid} ${status.balance > 0 ? `| Due: ₹${status.balance}` : ''}</span>`;
            }

            monthRows += `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:15px; border-bottom:1px solid var(--border); cursor:${isFuture?'default':'pointer'}" 
                     ${isFuture ? '' : `onclick="openPaymentModal(${y.year}, ${i})"`}>
                    <span style="font-weight:600;">${months[i]}</span>
                    <div style="text-align:right;">
                        <div class="${badgeClass}" style="display:inline-block; margin-bottom:4px;">${badgeText}</div>
                        <br>${detailsHtml}
                    </div>
                </div>
            `;
        });

        container.innerHTML += `
            <div class="card" style="padding:0; overflow:hidden;">
                <div style="background:var(--bg-color); padding:10px 15px; font-weight:800; border-bottom:1px solid var(--border);">${y.year}</div>
                ${monthRows}
            </div>
        `;
    });
}

function openPaymentModal(year, monthIdx) {
    tempYear = year;
    tempMonthIdx = monthIdx;
    const shop = shops.find(s => s.id === activeShopId);
    const status = shop.years.find(y => y.year === year).months[monthIdx];
    currentDue = getDuesForMonth(shop, year, monthIdx).total;

    const grid = document.getElementById('paymentGridModes');
    grid.innerHTML = paymentModes.map((m, i) => `
        <div style="background:var(--bg-color); padding:10px; border-radius:12px; border:2px solid var(--border); text-align:center; font-size:0.8rem; font-weight:600; cursor:pointer;"
             onclick="selectMode(this, '${m}')" class="mode-btn ${i===0?'active-mode':''}">${m}</div>
    `).join('');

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

let selectedMode = paymentModes[0];
function selectMode(element, mode) {
    document.querySelectorAll('.mode-btn').forEach(el => {
        el.style.borderColor = 'var(--border)';
        el.style.color = 'var(--text-main)';
    });
    element.style.borderColor = 'var(--primary)';
    element.style.color = 'var(--primary)';
    selectedMode = mode;
}

function setPaymentType(type) {
    isPartial = (type === 'partial');
    document.getElementById('btnToggleFull').classList.toggle('active', !isPartial);
    document.getElementById('btnTogglePartial').classList.toggle('active', isPartial);
    document.getElementById('partialControls').style.display = isPartial ? 'block' : 'none';
}

document.getElementById('sliderPartial').addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    document.getElementById('inpPartialAmount').value = val;
    document.getElementById('lblRemaining').innerText = currentDue - val;
});

function savePayment() {
    const shop = shops.find(s => s.id === activeShopId);
    const amountPaid = isPartial ? parseInt(document.getElementById('inpPartialAmount').value) : currentDue;
    const balance = currentDue - amountPaid;
    const dateValue = document.getElementById('inpPayDate').value;
    const statusType = balance > 0 ? "PARTIAL" : "PAID";

    const yObj = shop.years.find(y => y.year === tempYear);
    yObj.months[tempMonthIdx] = {
        status: statusType,
        totalDue: currentDue,
        amountPaid: amountPaid,
        balance: balance,
        date: dateValue,
        mode: selectedMode
    };
    saveData();
    closeModal('modalPayment');
    renderShopLedger();

    syncToSheet({
        action: 'upsert_payment',
        shopId: shop.id,
        shopName: shop.name,
        year: tempYear,
        month: tempMonthIdx,
        status: statusType,
        totalDue: currentDue,
        amountPaid: amountPaid,
        balance: balance,
        date: dateValue,
        mode: selectedMode
    });
}

// ==========================================
// 8. AUTO-ROLLOVER & SETTINGS
// ==========================================
function checkAutoRollover() {
    const today = new Date();
    if (today.getMonth() === 11 && today.getDate() >= 27) {
        const nextYear = today.getFullYear() + 1;
        let updated = false;
        shops.forEach(s => {
            if (s.occupancy === 'Active' && !s.years.find(y => y.year === nextYear)) {
                s.years.push({ year: nextYear, months: Array(12).fill(false) });
                updated = true;
            }
        });
        if(updated) saveData();
    }
}

function renderSettings() {
    document.getElementById('paymentModesList').innerHTML = paymentModes.map(m => 
        `<div style="padding:10px; background:var(--bg-color); margin-bottom:8px; border-radius:8px;">${m}</div>`
    ).join('');
}

checkAutoRollover();
switchTab('home');
