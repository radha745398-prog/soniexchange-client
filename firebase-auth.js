import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyC_qTjOTUx0BdW5qMajZauMvquItJXchVA",
    authDomain: "soniexchange-eedf6.firebaseapp.com",
    projectId: "soniexchange-eedf6",
    storageBucket: "soniexchange-eedf6.firebasestorage.app",
    messagingSenderId: "885491339460",
    appId: "1:885491339460:web:611843ab509f023a397991"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

function extractUserBalance(userData) {
    const raw =
        userData?.balance ??
        userData?.points ??
        userData?.userPoints ??
        userData?.walletBalance ??
        0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Number(num.toFixed(2)) : 0;
}

function extractUserExposure(userData) {
    const raw = userData?.exposure ?? 0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Number(num.toFixed(2)) : 0;
}

window.handleLogin = async function () {
    const usernameInput = document.getElementById('username').value.trim();
    const passwordInput = document.getElementById('password').value.trim();
    const loginBtn = document.getElementById('loginBtn');

    if (!usernameInput || !passwordInput) {
        alert("Kripya Username aur Password bharein!");
        return;
    }

    try {
        loginBtn.innerText = "Verifying...";
        loginBtn.disabled = true;

        const userRef = doc(db, "users", usernameInput);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
            alert("User ID nahi mili! Kripya sahi Username darj karein.");
            resetBtn();
            return;
        }

        const userData = userSnap.data();

        if (userData.password !== passwordInput) {
            alert("Galat Password!");
            resetBtn();
            return;
        }

        if (userData.userActive === false) {
            alert("Aapka account suspended ya inactive hai. Support se contact karein!");
            resetBtn();
            return;
        }

        if (['ADMIN', 'SUPER', 'MASTER'].includes(String(userData.role || '').toUpperCase())) {
            alert("Yeh Client Portal hai. Admin panel access karne ke liye apne dedicated Admin Domain ka upayog karein!");
            resetBtn();
            return;
        }

        const balance = extractUserBalance(userData);
        const exposure = extractUserExposure(userData);
        const cleanUser = String(userData.username || usernameInput).trim();

        localStorage.setItem('soni_active_user', cleanUser);
        localStorage.setItem('soniexchange_bal_' + cleanUser.toLowerCase(), balance.toFixed(2));
        localStorage.setItem('userPoints', balance.toFixed(2));
        localStorage.setItem('points', balance.toFixed(2));

        if (window.SoniWallet && typeof window.SoniWallet.setUserAndBalance === 'function') {
            await window.SoniWallet.setUserAndBalance(cleanUser, balance, exposure);
        } else {
            try {
                await fetch('/api/wallet/sync', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: cleanUser, balance, exposure })
                });
            } catch (_) {}
        }

        window.location.href = `/dashboard?user=${encodeURIComponent(cleanUser)}&points=${encodeURIComponent(balance.toFixed(2))}`;
    } catch (error) {
        console.error("Login Error:", error);
        alert("Login Error: Server se connect karne me problem aayi.");
        resetBtn();
    }
};

function resetBtn() {
    const loginBtn = document.getElementById('loginBtn');
    if (loginBtn) {
        loginBtn.innerHTML = 'Login <i class="fa-solid fa-right-to-bracket"></i>';
        loginBtn.disabled = false;
    }
}

window.demoLogin = function () {
    document.getElementById('username').value = "demo_client";
    document.getElementById('password').value = "demo123";
    window.handleLogin();
};
