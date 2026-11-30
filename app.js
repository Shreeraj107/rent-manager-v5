// Replace with your Google Apps Script Web App URL from Step 1
const APPS_SCRIPT_URL = "YOUR_WEB_APP_URL_HERE";

// Core State
let shops = JSON.parse(localStorage.getItem('RentManager_v5')) || [
    { id: 1, name: "Cafe 1", side: "left", baseRent: 5000, years: [{ year: 2026, months: Array(12).fill(false) }] },
    { id: 2, name: "Store 2", side: "right", baseRent: 8000, years: [{ year: 2026, months: Array(12).fill(false) }] }
];
let activeTab = 'home';

// UI Navigation
function switchTab(tabId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.getElementById(`view-${tabId}`).classList.add('active');
    event.currentTarget.classList.add('active');
    
    if(tabId === 'home') renderDashboard();
    if(tabId === 'rent') render3DStreet();
}

// 3D Isometric Map Renderer
function render3DStreet() {
    const container = document.getElementById('shop3DContainer');
    container.innerHTML = '';
    
    let leftY = 50, rightY = 100; // Staggered placement

    shops.forEach(shop => {
        const el = document.createElement('div');
        let statusClass = 'iso-red'; // Default to unpaid logic for demo
        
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

// Partial Payment Logic
let isPartial = false;
let currentDue = 5000;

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

// Sync to Google Sheets
async function forceSync() {
    // Example payload push
    const payload = {
        action: 'log_payment',
        shopId: 1, shopName: "Cafe 1", year: 2026, month: 10,
        status: "PARTIAL", totalDue: 5000, amountPaid: 3000, balance: 2000,
        date: new Date().toISOString().split('T')[0], mode: "Cash"
    };

    try {
        await fetch(APPS_SCRIPT_URL, {
            method: 'POST', mode: 'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        alert("Synced securely in background!");
    } catch(e) { console.error("Sync deferred (offline)"); }
}

// Initialization
switchTab('home');