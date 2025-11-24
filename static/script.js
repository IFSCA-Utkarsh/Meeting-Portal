// === DURATION SELECT: 30 min steps ===
document.addEventListener("DOMContentLoaded", () => {
    const durationSelect = document.getElementById("duration");
    if (durationSelect) {
        durationSelect.innerHTML = `
            <option value="0.5">30 min</option>
            <option value="1">1 hour</option>
            <option value="1.5">1 hour 30 min</option>
            <option value="2">2 hours</option>
            <option value="2.5">2 hours 30 min</option>
            <option value="3">3 hours</option>
        `;
    }
});

// === END TIME CALCULATOR ===
function calcEndTime(startHHMM, durationHours) {
    const [h, m] = startHHMM.split(":").map(Number);
    const totalMin = h * 60 + m + Math.round(durationHours * 60);
    const endH = String(Math.floor(totalMin / 60) % 24).padStart(2, "0");
    const endM = String(totalMin % 60).padStart(2, "0");
    return `${endH}:${endM}`;
}

// === LOAD BOOKINGS WITH STATUS & RIGHT-CLICK DELETE ===
async function loadBookings() {
    try {
        const res = await fetch("/api/meetings");
        let meetings = await res.json();
        meetings.sort((a, b) => new Date(b.date + "T" + b.startTime.slice(11,19)) - new Date(a.date + "T" + a.startTime.slice(11,19)));

        const tbody = document.querySelector("#bookingsTable tbody");
        tbody.innerHTML = "";
        const rooms = {1:"Meeting Room 1",2:"Meeting Room 2 (CEO Room)",3:"Meeting Room 3",4:"Board Room"};
        const today = new Date().toISOString().split("T")[0];
        const now = new Date();

        meetings.forEach(m => {
            const startStr = m.startTime.slice(11, 16);
            const endStr = calcEndTime(startStr, m.duration);

            // Status Logic
            const meetingDate = new Date(m.date);
            const startDT = new Date(`${m.date}T${m.startTime.slice(11,19)}`);
            const endDT = new Date(startDT.getTime() + m.duration * 3600000);

            let status = "Scheduled", style = "color:#ffa726;";
            if (m.date === today) {
                if (now >= startDT && now < endDT) {
                    status = "On-going"; style = "color:#51cf66;font-weight:bold;";
                } else if (now >= endDT) {
                    status = "Finished"; style = "color:#95a5a6;";
                }
            } else if (meetingDate < new Date(today)) {
                status = "Finished"; style = "color:#95a5a6;";
            }

            const row = document.createElement("tr");
            row.innerHTML = `
                <td ${m.date===today?'style="color:#51cf66;font-weight:bold"':''}>${m.date} ${m.date===today?'<small>(Today)</small>':''}</td>
                <td>${rooms[m.roomId]}</td>
                <td>${startStr}</td>
                <td style="color:#a8e6cf;">${endStr}</td>
                <td><strong>${m.title}</strong></td>
                <td><span style="background:#667eea;padding:4px 10px;border-radius:8px;font-size:0.8rem;">${m.type||"In-Person"}</span></td>
                <td>${m.link?`<a href="${m.link}" target="_blank" style="color:#51cf66;">Join</a>`:"-"}</td>
                <td>${m.createdBy}</td>
                <td>${m.createdAt}</td>
                <td style="${style}">${status}</td>
            `;
            row.oncontextmenu = e => {
                e.preventDefault();
                if (confirm("Delete this meeting permanently?")) deleteMeeting(m.id);
            };
            tbody.appendChild(row);
        });
    } catch (e) { console.error(e); }
}

// === EXPORT CSV WITH END TIME ===
async function exportToCSV() {
    const res = await fetch("/api/meetings");
    const meetings = await res.json();
    if (!meetings.length) return alert("No meetings!");

    const headers = ["Date","Room","Start","End","Title","Type","Link","Created By","Booked On"];
    const roomNames = {1:"Meeting Room 1",2:"Meeting Room 2 (CEO Room)",3:"Meeting Room 3",4:"Board Room"};

    const rows = meetings.map(m => {
        const s = m.startTime.slice(11,16);
        const e = calcEndTime(s, m.duration);
        return [m.date, roomNames[m.roomId], s, e, m.title, m.type||"In-Person", m.link||"", m.createdBy, m.createdAt];
    });

    const csv = headers.join(",") + "\n" + rows.map(r => r.map(c => `"${c}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
    a.download = `meetings-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
}

// === OTHER FUNCTIONS ===
function showTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(tabName).style.display = 'block';
    event.target.classList.add('active');
    if (tabName === 'meetings') loadBookings();
    if (tabName === 'equipment') { loadEquipment(); loadAvailableLaptops(); }
}

function toggleLinkField() {
    document.getElementById("linkContainer").style.display =
        document.getElementById("meetingType").value === "Online" ? "block" : "none";
}

async function loadAvailableLaptops() {
    const res = await fetch("/api/equipment");
    const eqs = await res.json();
    const select = document.getElementById("laptopId");
    select.innerHTML = '<option value="">Select Available Laptop</option>';
    const available = eqs.filter(eq => eq.status === "available");
    if (!available.length) {
        select.innerHTML += '<option disabled>No laptops available</option>';
    } else {
        available.forEach(eq => {
            const opt = document.createElement("option");
            opt.value = eq.id;
            opt.textContent = `${eq.name} (${eq.serial})`;
            select.appendChild(opt);
        });
    }
}

async function loadEquipment() {
    const res = await fetch("/api/equipment");
    const eqs = await res.json();
    const tbody = document.querySelector("#equipmentTable tbody"); tbody.innerHTML = "";
    eqs.forEach(eq => {
        const row = document.createElement("tr");
        row.innerHTML = `
            <td><strong>${eq.name}</strong></td><td>${eq.serial}</td>
            <td>${eq.status==="available"?`<span style="color:#51cf66;font-weight:bold">Available</span>`:`<span style="color:#ff6b6b;font-weight:bold">Assigned</span>`}</td>
            <td>${eq.assignedTo||"-"}</td><td>${eq.department||"-"}</td><td>${eq.purpose||"-"}</td>
            <td>${eq.returnDate?eq.returnDate+" "+(eq.returnTime||""):"-"}</td><td>${eq.assignedBy||"-"}</td>
            <td>${eq.status==="assigned"?`<button onclick="returnLaptop(${eq.id})" class="return-btn">Return</button>`:`<span style="color:#51cf66">Available</span>`}</td>`;
        tbody.appendChild(row);
    });
}

async function deleteMeeting(id) {
    await fetch(`/api/delete-meeting/${id}`, {method:"POST"});
    loadBookings();
}

async function returnLaptop(id) {
    if (confirm("Mark as returned?")) {
        await fetch(`/api/return-laptop/${id}`, {method:"POST"});
        loadEquipment(); loadAvailableLaptops();
    }
}

function toggleITPanel() { document.getElementById("itPanel").classList.toggle("show"); }

function emailIT() {
    const user = document.querySelector(".user-info strong")?.innerText || "User";
    const body = encodeURIComponent(`Hi IT Team,\n\nI need help with:\n\n[Describe issue]\n\nThank you,\n${user}`);
    location.href = `mailto:it@company.com?subject=IT Support Request&body=${body}`;
}

// === FORM SUBMISSIONS ===
document.getElementById("bookingForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const data = {
        roomId: parseInt(document.getElementById("room").value),
        date: document.getElementById("date").value,
        startTime: `${document.getElementById("date").value}T${document.getElementById("time").value}:00`,
        duration: parseFloat(document.getElementById("duration").value),
        title: document.getElementById("title").value.trim(),
        type: document.getElementById("meetingType").value,
        link: document.getElementById("meetingType").value === "Online" ? document.getElementById("meetingLink").value.trim() : ""
    };
    const res = await fetch("/api/book", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
    const result = await res.json();
    alert(result.success ? "Booked!" : result.message || "Failed");
    if (result.success) { e.target.reset(); toggleLinkField(); loadBookings(); }
});

document.getElementById("assignForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const data = {
        laptopId: parseInt(document.getElementById("laptopId").value),
        person: document.getElementById("person").value.trim(),
        department: document.getElementById("department").value.trim(),
        purpose: document.getElementById("purpose").value.trim(),
        returnDate: document.getElementById("returnDate").value,
        returnTime: document.getElementById("returnTime").value
    };
    const res = await fetch("/api/assign-laptop", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
    const result = await res.json();
    alert(result.success ? "Assigned!" : result.message || "Failed");
    if (result.success) { e.target.reset(); loadEquipment(); loadAvailableLaptops(); }
});

// === AUTO LOAD & REFRESH ===
document.addEventListener("DOMContentLoaded", () => {
    loadBookings(); loadEquipment(); loadAvailableLaptops();

    const today = new Date().toISOString().split("T")[0];
    document.getElementById("date")?.setAttribute("min", today);
    document.getElementById("returnDate")?.setAttribute("min", today);

    setInterval(() => {
        if (document.getElementById("meetings")?.style.display !== "none") loadBookings();
        if (document.getElementById("equipment")?.style.display !== "none") { loadEquipment(); loadAvailableLaptops(); }
    }, 10000);
});