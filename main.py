# -*- coding: utf-8 -*-
"""
Meeting Portal - IFSCA DeskFlow
FastAPI + Jinja2 + JSON storage
"""

from fastapi import FastAPI, Request, Form, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import csv, json, os
from datetime import datetime

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="static")

USERS_CSV = "users.csv"
MEETINGS_FILE = "data/meetings.json"
EQUIPMENT_FILE = "data/equipment.json"
os.makedirs("data", exist_ok=True)

def load_users():
    users = {}
    if os.path.exists(USERS_CSV):
        with open(USERS_CSV, newline='', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                users[row['username']] = {"password": row['password'], "name": row['name'], "role": row['role']}
    return users

USERS = load_users()

# Initialize files
if not os.path.exists(MEETINGS_FILE):
    with open(MEETINGS_FILE, 'w') as f:
        json.dump([], f)

if not os.path.exists(EQUIPMENT_FILE):
    default = [
        {"id": 1, "name": "Dell XPS 15", "serial": "DXP001", "status": "available"},
        {"id": 2, "name": "HP EliteBook", "serial": "HP002", "status": "available"},
        {"id": 3, "name": "MacBook Pro", "serial": "MBP003", "status": "available"},
        {"id": 4, "name": "Lenovo ThinkPad", "serial": "LNV004", "status": "available"}
    ]
    with open(EQUIPMENT_FILE, 'w') as f:
        json.dump(default, f, indent=2)

# === Routes ===
@app.get("/", response_class=HTMLResponse)
async def login_page(request: Request):
    return templates.TemplateResponse("index.html", {"request": request, "error": None})

@app.post("/login")
async def login(request: Request, username: str = Form(...), password: str = Form(...)):
    user_data = USERS.get(username)
    if user_data and user_data["password"] == password:
        resp = RedirectResponse("/portal", status_code=302)
        resp.set_cookie("user", username)
        resp.set_cookie("name", user_data["name"])
        return resp
    return templates.TemplateResponse("index.html", {"request": request, "error": "Invalid username or password"}, status_code=401)

@app.get("/portal")
async def portal(request: Request):
    user = request.cookies.get("user")
    if not user or user not in USERS:
        return RedirectResponse("/")
    return templates.TemplateResponse("index.html", {
        "request": request, "user": user, "name": request.cookies.get("name"),
        "meetings": json.load(open(MEETINGS_FILE, encoding="utf-8")),
        "equipment": json.load(open(EQUIPMENT_FILE, encoding="utf-8"))
    })

# === APIs ===
@app.get("/api/meetings")
async def get_meetings(request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    return json.load(open(MEETINGS_FILE, encoding="utf-8"))

@app.post("/api/book")
async def book_meeting(request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    data = await request.json()

    # BACK-DATE PROTECTION
    try:
        meeting_dt = datetime.fromisoformat(data["startTime"])
        if meeting_dt < datetime.now():
            return JSONResponse(
                {"success": False, "message": "Cannot book a meeting in the past!"},
                status_code=400
            )
    except:
        return JSONResponse({"success": False, "message": "Invalid date/time"}, status_code=400)

    meetings = json.load(open(MEETINGS_FILE, encoding="utf-8"))
    for m in meetings:
        if m["roomId"] == data["roomId"] and m["date"] == data["date"]:
            # Conflict check: overlapping hours
            start1 = int(data["startTime"][11:13]) + data["duration"]
            start2 = int(m["startTime"][11:13]) + m["duration"]
            if abs(int(m["startTime"][11:13]) - int(data["startTime"][11:13])) < max(m["duration"], data["duration"]):
                return JSONResponse({"success": False, "message": f"CONFLICT! Already booked by {m['createdBy']}"}, status_code=409)

    new_meeting = {
        "id": int(datetime.now().timestamp() * 1000),
        "roomId": data["roomId"],
        "date": data["date"],
        "startTime": data["startTime"],
        "duration": data["duration"],
        "title": data["title"],
        "type": data.get("type", "In-Person"),
        "link": data.get("link", ""),
        "createdBy": request.cookies.get("name"),
        "createdAt": datetime.now().strftime("%d %b %Y, %I:%M %p")
    }
    meetings.append(new_meeting)
    with open(MEETINGS_FILE, 'w', encoding="utf-8") as f:
        json.dump(meetings, f, indent=2)
    return {"success": True}

@app.post("/api/delete-meeting/{meeting_id}")
async def delete_meeting(meeting_id: int, request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    meetings = [m for m in json.load(open(MEETINGS_FILE, encoding="utf-8")) if m["id"] != meeting_id]
    with open(MEETINGS_FILE, 'w', encoding="utf-8") as f:
        json.dump(meetings, f, indent=2)
    return {"success": True}

@app.get("/api/equipment")
async def get_equipment(request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    return json.load(open(EQUIPMENT_FILE, encoding="utf-8"))

@app.post("/api/assign-laptop")
async def assign_laptop(request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    data = await request.json()

    try:
        return_dt = datetime.strptime(data["returnDate"], "%Y-%m-%d")
        if return_dt.date() < datetime.now().date():
            return JSONResponse(
                {"success": False, "message": "Return date cannot be in the past!"},
                status_code=400
            )
    except:
        return JSONResponse({"success": False, "message": "Invalid return date"}, status_code=400)

    eqs = json.load(open(EQUIPMENT_FILE, encoding="utf-8"))
    for eq in eqs:
        if eq["id"] == data["laptopId"] and eq["status"] == "available":
            eq.update({
                "status": "assigned",
                "assignedTo": data["person"],
                "department": data["department"],
                "purpose": data["purpose"],
                "returnDate": data["returnDate"],
                "returnTime": data["returnTime"],
                "assignedBy": request.cookies.get("name"),
                "assignedAt": datetime.now().strftime("%d %b %Y, %I:%M %p")
            })
            with open(EQUIPMENT_FILE, 'w', encoding="utf-8") as f:
                json.dump(eqs, f, indent=2)
            return {"success": True}
    return {"success": False, "message": "Laptop not available"}

@app.post("/api/return-laptop/{laptop_id}")
async def return_laptop(laptop_id: int, request: Request):
    if not request.cookies.get("user"): raise HTTPException(401)
    eqs = json.load(open(EQUIPMENT_FILE, encoding="utf-8"))
    for eq in eqs:
        if eq["id"] == laptop_id and eq["status"] == "assigned":
            for k in ["assignedTo","department","purpose","returnDate","returnTime","assignedBy","assignedAt"]:
                eq.pop(k, None)
            eq["status"] = "available"
            with open(EQUIPMENT_FILE, 'w', encoding="utf-8") as f:
                json.dump(eqs, f, indent=2)
            return {"success": True}
    return {"success": False}

print("IFSCA DeskFlow READY → http://localhost:8000")