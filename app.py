from flask import (
    Flask, render_template, request, jsonify,
    url_for, redirect, session
)

import re
import secrets
import json
import sqlite3
import os

from functools import wraps
from contextlib import contextmanager
from urllib.request import urlopen
from urllib.error import URLError
from werkzeug.security import generate_password_hash, check_password_hash


app = Flask(__name__)

# ------------------------------------------
# APP CONFIGURATION
# ------------------------------------------

app.config["SECRET_KEY"] = os.environ.get(
    "FLASK_SECRET_KEY",
    "livetrack-local-development-key-change-before-production"
)

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = (
    os.environ.get("RENDER") is not None
)

DATABASE = "LiveTrack.db"
INVITATION_EXPIRY_HOURS = 24


# ------------------------------------------
# LOGIN PROTECTION
# ------------------------------------------

def login_required(route_function):

    @wraps(route_function)
    def wrapper(*args, **kwargs):

        if "user_id" not in session:
            return redirect(url_for("login"))

        return route_function(*args, **kwargs)

    return wrapper


# ------------------------------------------
# DATABASE CONNECTION
# ------------------------------------------

@contextmanager
def get_db():

    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    try:
        yield conn
        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


# ------------------------------------------
# EXPIRED INVITATION CLEANUP
# ------------------------------------------

def cleanup_expired_invitations():

    with get_db() as conn:

        conn.execute("""
            UPDATE invitations
            SET status = 'expired'
            WHERE expires_at IS NOT NULL
            AND expires_at <= CURRENT_TIMESTAMP
        """)

        conn.execute("""
            DELETE FROM locations
            WHERE token IN (
                SELECT token
                FROM invitations
                WHERE status = 'expired'
                OR expires_at <= CURRENT_TIMESTAMP
            )
        """)

        cursor = conn.execute("""
            DELETE FROM invitations
            WHERE status = 'expired'
            OR expires_at <= CURRENT_TIMESTAMP
        """)

        deleted_count = cursor.rowcount

    if deleted_count > 0:
        print(
            f"Automatic Cleanup: {deleted_count} "
            "expired invitation(s) deleted."
        )


# ------------------------------------------
# CREATE DATABASE TABLES
# ------------------------------------------

def init_db():

    with get_db() as conn:

        # Owner accounts
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Invitations
        conn.execute("""
            CREATE TABLE IF NOT EXISTS invitations (
                token TEXT PRIMARY KEY,
                phone TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                expires_at TEXT,
                status TEXT DEFAULT 'active'
            )
        """)

        # Locations
        conn.execute("""
            CREATE TABLE IF NOT EXISTS locations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token TEXT NOT NULL,
                role TEXT NOT NULL
                    CHECK(role IN ('owner', 'recipient')),
                latitude REAL,
                longitude REAL,
                sharing INTEGER DEFAULT 0,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(token) REFERENCES invitations(token),
                UNIQUE(token, role)
            )
        """)

        # Update old invitations
        conn.execute("""
            UPDATE invitations
            SET expires_at = datetime(
                created_at,
                '+24 hours'
            )
            WHERE expires_at IS NULL
        """)

        conn.execute("""
            UPDATE invitations
            SET status = 'expired'
            WHERE status = 'active'
            AND expires_at <= CURRENT_TIMESTAMP
        """)

    cleanup_expired_invitations()


# ------------------------------------------
# CHECK OWNER LOGIN
# ------------------------------------------

def owner_is_logged_in():
    return "user_id" in session


# ------------------------------------------
# REGISTER OWNER
# Only first account can register
# ------------------------------------------

@app.route("/register", methods=["GET", "POST"])
def register():

    if owner_is_logged_in():
        return redirect(url_for("home"))

    with get_db() as conn:
        user_count = conn.execute(
            "SELECT COUNT(*) FROM users"
        ).fetchone()[0]

    if user_count > 0:
        return redirect(url_for("login"))

    error = None

    if request.method == "POST":

        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        confirm_password = request.form.get(
            "confirm_password", ""
        )

        if not email or not re.fullmatch(
            r"[^@\s]+@[^@\s]+\.[^@\s]+", email
        ):
            error = "Please enter a valid email address."

        elif len(password) < 10:
            error = "Password must contain at least 10 characters."

        elif password != confirm_password:
            error = "Passwords do not match."

        else:

            password_hash = generate_password_hash(password)

            try:
                with get_db() as conn:
                    cursor = conn.execute("""
                        INSERT INTO users (email, password_hash)
                        VALUES (?, ?)
                    """, (email, password_hash))

                    user_id = cursor.lastrowid

                session.clear()
                session["user_id"] = user_id
                session["user_email"] = email

                return redirect(url_for("home"))

            except sqlite3.IntegrityError:
                error = "This email is already registered."

    return render_template("register.html", error=error)


# ------------------------------------------
# OWNER LOGIN
# ------------------------------------------

@app.route("/login", methods=["GET", "POST"])
def login():

    if owner_is_logged_in():
        return redirect(url_for("home"))

    error = None

    if request.method == "POST":

        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        with get_db() as conn:
            user = conn.execute("""
                SELECT id, email, password_hash
                FROM users
                WHERE email = ?
            """, (email,)).fetchone()

        if user and check_password_hash(
            user["password_hash"], password
        ):

            session.clear()
            session["user_id"] = user["id"]
            session["user_email"] = user["email"]

            return redirect(url_for("home"))

        error = "Invalid email or password."

    return render_template("login.html", error=error)


# ------------------------------------------
# OWNER LOGOUT
# ------------------------------------------

@app.route("/logout", methods=["POST"])
@login_required
def logout():

    session.clear()

    return redirect(url_for("login"))


# ------------------------------------------
# CHECK INVITATION
# ------------------------------------------

def invitation_exists(token):

    with get_db() as conn:

        conn.execute("""
            UPDATE invitations
            SET status = 'expired'
            WHERE token = ?
            AND status = 'active'
            AND expires_at <= CURRENT_TIMESTAMP
        """, (token,))

        result = conn.execute("""
            SELECT token
            FROM invitations
            WHERE token = ?
            AND status = 'active'
            AND expires_at > CURRENT_TIMESTAMP
        """, (token,)).fetchone()

    return result is not None


# ------------------------------------------
# DASHBOARD 1 - HOME
# ------------------------------------------

@app.route("/")
@login_required
def home():
    return render_template("home.html")


# DASHBOARD 2 - LIVE TRACKER
# ------------------------------------------

@app.route("/tracker")
@login_required
def tracker_dashboard():
    return render_template("index.html")


# DASHBOARD 3 - EMERGENCY SOS
# ------------------------------------------

@app.route("/emergency")
@login_required
def emergency_dashboard():
    return render_template("emergency.html")


# ------------------------------------------
# RECIPIENT SHARING PAGE
# Public invitation link
# ------------------------------------------

@app.route("/share/<token>")
def share(token):

    if not invitation_exists(token):
        return "Invalid or expired sharing link.", 404

    return render_template("share.html", token=token)


# ------------------------------------------
# OWNER TRACKING PAGE
# ------------------------------------------

@app.route("/track/<token>")
@login_required
def track(token):

    if not invitation_exists(token):
        return "Invalid or expired tracking link.", 404

    return render_template("track.html", token=token)


# ------------------------------------------
# CREATE INVITATION
# Owner login required
# ------------------------------------------

@app.route("/request-location", methods=["POST"])
@login_required
def request_location():

    cleanup_expired_invitations()

    data = request.get_json(silent=True) or {}

    phone = str(data.get("phone", "")).strip()
    consent = data.get("consent", False)

    if not re.fullmatch(r"[6-9][0-9]{9}", phone):
        return jsonify({
            "success": False,
            "message": "Enter a valid 10-digit mobile number."
        }), 400

    if consent is not True:
        return jsonify({
            "success": False,
            "message": "Please confirm the request."
        }), 400

    token = secrets.token_urlsafe(24)

    with get_db() as conn:

        conn.execute("""
            INSERT INTO invitations (
                token,
                phone,
                expires_at
            )
            VALUES (
                ?,
                ?,
                datetime('now', '+24 hours')
            )
        """, (token, phone))

    return jsonify({
        "success": True,
        "message": "Invitation is ready! Link expires after 24 hours.",
        "share_url": url_for(
            "share", token=token, _external=True
        ),
        "track_url": url_for(
            "track", token=token, _external=True
        ),
        "expires_in_hours": INVITATION_EXPIRY_HOURS
    })


# ------------------------------------------
# UPDATE OWNER OR RECIPIENT LOCATION
# Owner updates require login.
# Recipient updates use their invitation link.
# ------------------------------------------

@app.route(
    "/update-location/<token>/<role>",
    methods=["POST"]
)
def update_location(token, role):

    if not invitation_exists(token):
        return jsonify({
            "success": False,
            "message": "Invalid or expired link."
        }), 404

    if role not in ["owner", "recipient"]:
        return jsonify({
            "success": False,
            "message": "Invalid sharing role."
        }), 400

    if role == "owner" and not owner_is_logged_in():
        return jsonify({
            "success": False,
            "message": "Owner login required."
        }), 401

    data = request.get_json(silent=True) or {}

    try:
        lat = float(data.get("latitude"))
        lng = float(data.get("longitude"))

    except (TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Invalid coordinates."
        }), 400

    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return jsonify({
            "success": False,
            "message": "Coordinates out of range."
        }), 400

    with get_db() as conn:

        conn.execute("""
            INSERT INTO locations
                (token, role, latitude, longitude, sharing, updated_at)
            VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)

            ON CONFLICT(token, role)
            DO UPDATE SET
                latitude = excluded.latitude,
                longitude = excluded.longitude,
                sharing = 1,
                updated_at = CURRENT_TIMESTAMP
        """, (token, role, lat, lng))

    return jsonify({
        "success": True,
        "message": "Location updated."
    })


# Backward compatibility
@app.route("/update-location/<token>", methods=["POST"])
def update_recipient_location_legacy(token):

    return update_location(token, "recipient")


# ------------------------------------------
# GET BOTH LOCATIONS
# ------------------------------------------

@app.route("/get-location/<token>")
def get_location(token):

    if not invitation_exists(token):
        return jsonify({
            "success": False,
            "message": "Invalid or expired link."
        }), 404

    with get_db() as conn:

        rows = conn.execute("""
            SELECT role, latitude, longitude, sharing
            FROM locations
            WHERE token = ?
        """, (token,)).fetchall()

    locations = {
        "owner": None,
        "recipient": None
    }

    sharing = {
        "owner": False,
        "recipient": False
    }

    for row in rows:

        role = row["role"]

        if row["latitude"] is not None and row["longitude"] is not None:

            locations[role] = {
                "latitude": row["latitude"],
                "longitude": row["longitude"]
            }

        sharing[role] = bool(row["sharing"])

    return jsonify({
        "success": True,

        "owner": {
            "location": locations["owner"],
            "sharing": sharing["owner"]
        },

        "recipient": {
            "location": locations["recipient"],
            "sharing": sharing["recipient"]
        },

        "location": locations["recipient"],
        "sharing": sharing["recipient"]
    })


# ------------------------------------------
# STOP LOCATION SHARING
# Owner stop requires login.
# Recipient can stop from their invitation page.
# ------------------------------------------

@app.route(
    "/stop-sharing/<token>/<role>",
    methods=["POST"]
)
def stop_sharing_role(token, role):

    if not invitation_exists(token):
        return jsonify({
            "success": False,
            "message": "Invalid or expired link."
        }), 404

    if role not in ["owner", "recipient"]:
        return jsonify({
            "success": False,
            "message": "Invalid sharing role."
        }), 400

    if role == "owner" and not owner_is_logged_in():
        return jsonify({
            "success": False,
            "message": "Owner login required."
        }), 401

    with get_db() as conn:

        conn.execute("""
            INSERT INTO locations
                (token, role, latitude, longitude, sharing)
            VALUES (?, ?, NULL, NULL, 0)

            ON CONFLICT(token, role)
            DO UPDATE SET
                latitude = NULL,
                longitude = NULL,
                sharing = 0,
                updated_at = CURRENT_TIMESTAMP
        """, (token, role))

    return jsonify({
        "success": True,
        "message": "Location sharing stopped."
    })


# Backward compatibility
@app.route("/stop-sharing/<token>", methods=["POST"])
def stop_sharing_legacy(token):

    return stop_sharing_role(token, "recipient")


# ------------------------------------------
# ROUTE CALCULATION
# Owner login required
# ------------------------------------------

def get_route_options(origin, destination):

    start = f"{origin['longitude']},{origin['latitude']}"
    end = f"{destination['longitude']},{destination['latitude']}"

    url = (
        "https://router.project-osrm.org/route/v1/driving/"
        f"{start};{end}?alternatives=true&overview=full&geometries=geojson"
    )

    with urlopen(url, timeout=20) as response:
        result = json.loads(response.read().decode("utf-8"))

    if result.get("code") != "Ok":
        raise ValueError("Route not found.")

    routes = result.get("routes", [])

    if not routes:
        raise ValueError("No routes available.")

    options = []

    for route in routes:

        options.append({
            "distance_km": round(route["distance"] / 1000, 2),
            "duration_min": round(route["duration"] / 60, 1),
            "geometry": route["geometry"]
        })

    shortest = min(
        options,
        key=lambda item: item["distance_km"]
    )

    fastest = min(
        options,
        key=lambda item: item["duration_min"]
    )

    return {
        "shortest": shortest,
        "fastest": fastest
    }


@app.route("/calculate-routes", methods=["POST"])
@login_required
def calculate_routes():

    data = request.get_json(silent=True) or {}

    origins = data.get("origins", {})
    destination = data.get("destination", {})

    try:

        dest = {
            "latitude": float(destination["latitude"]),
            "longitude": float(destination["longitude"])
        }

        if not (
            -90 <= dest["latitude"] <= 90
            and -180 <= dest["longitude"] <= 180
        ):
            raise ValueError()

        results = {}

        for name in ["you", "recipient"]:

            origin = origins.get(name)

            if not origin:

                results[name] = {
                    "success": False,
                    "message": "Location not available."
                }

                continue

            origin = {
                "latitude": float(origin["latitude"]),
                "longitude": float(origin["longitude"])
            }

            if not (
                -90 <= origin["latitude"] <= 90
                and -180 <= origin["longitude"] <= 180
            ):
                raise ValueError()

            try:

                results[name] = {
                    "success": True,
                    "routes": get_route_options(origin, dest)
                }

            except (URLError, TimeoutError, OSError, ValueError):

                results[name] = {
                    "success": False,
                    "message": "Route service unavailable."
                }

        return jsonify({
            "success": True,
            "results": results
        })

    except (KeyError, TypeError, ValueError):

        return jsonify({
            "success": False,
            "message": "Please provide valid locations."
        }), 400


# ------------------------------------------
# INITIALIZE DATABASE
# ------------------------------------------

init_db()


if __name__ == "__main__":
    app.run(debug=True)