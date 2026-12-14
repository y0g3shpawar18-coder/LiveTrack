
from flask import Flask, render_template, request, jsonify, url_for
import re
import secrets

app = Flask(__name__)

# Temporary storage for location-sharing sessions
sessions = {}


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/share/<token>")
def share(token):
    if token not in sessions:
        return "Invalid or expired sharing link.", 404

    return render_template("share.html", token=token)


@app.route("/track/<token>")
def track(token):
    if token not in sessions:
        return "Invalid or expired tracking link.", 404

    return render_template("track.html", token=token)


@app.route("/request-location", methods=["POST"])
def request_location():
    data = request.get_json(silent=True) or {}

    phone = data.get("phone", "").strip()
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

    sessions[token] = {
        "phone": phone,
        "location": None,
        "sharing": False
    }

    return jsonify({
        "success": True,
        "message": "Invitation is ready!",
        "share_url": url_for("share", token=token, _external=True),
        "track_url": url_for("track", token=token, _external=True)
    })


@app.route("/update-location/<token>", methods=["POST"])
def update_location(token):
    if token not in sessions:
        return jsonify({"success": False, "message": "Invalid link."}), 404

    data = request.get_json(silent=True) or {}

    try:
        lat = float(data.get("latitude"))
        lng = float(data.get("longitude"))
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Invalid coordinates."}), 400

    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return jsonify({"success": False, "message": "Coordinates out of range."}), 400

    sessions[token]["location"] = {
        "latitude": lat,
        "longitude": lng
    }
    sessions[token]["sharing"] = True

    return jsonify({"success": True, "message": "Location updated."})


@app.route("/get-location/<token>")
def get_location(token):
    if token not in sessions:
        return jsonify({"success": False, "message": "Invalid link."}), 404

    return jsonify({
        "success": True,
        "location": sessions[token]["location"],
        "sharing": sessions[token]["sharing"]
    })


@app.route("/stop-sharing/<token>", methods=["POST"])
def stop_sharing(token):
    if token not in sessions:
        return jsonify({"success": False, "message": "Invalid link."}), 404

    sessions[token]["sharing"] = False

    return jsonify({"success": True, "message": "Sharing stopped."})


if __name__ == "__main__":
    app.run(debug=True)
