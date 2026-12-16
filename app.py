
from flask import Flask, render_template, request, jsonify, url_for
import re
import secrets
import json
from urllib.request import urlopen
from urllib.error import URLError

app = Flask(__name__)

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
        return jsonify({"success": False, "message": "Enter a valid 10-digit mobile number."}), 400

    if consent is not True:
        return jsonify({"success": False, "message": "Please confirm the request."}), 400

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


# Calculate routes using OSRM
def get_route_options(origin, destination):
    start = f"{origin['longitude']},{origin['latitude']}"
    end = f"{destination['longitude']},{destination['latitude']}"

    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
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

    shortest = min(options, key=lambda item: item["distance_km"])
    fastest = min(options, key=lambda item: item["duration_min"])

    return {
        "shortest": shortest,
        "fastest": fastest
    }


@app.route("/calculate-routes", methods=["POST"])
def calculate_routes():
    data = request.get_json(silent=True) or {}

    origins = data.get("origins", {})
    destination = data.get("destination", {})

    try:
        dest = {
            "latitude": float(destination["latitude"]),
            "longitude": float(destination["longitude"])
        }

        if not (-90 <= dest["latitude"] <= 90 and
                -180 <= dest["longitude"] <= 180):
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

            if not (-90 <= origin["latitude"] <= 90 and
                    -180 <= origin["longitude"] <= 180):
                raise ValueError()

            results[name] = {
                "success": True,
                "routes": get_route_options(origin, dest)
            }

        return jsonify({"success": True, "results": results})

    except (KeyError, TypeError, ValueError):
        return jsonify({
            "success": False,
            "message": "Please provide valid locations."
        }), 400

    except (URLError, TimeoutError, OSError, ValueError) as error:
        return jsonify({
            "success": False,
            "message": "Route service unavailable. Please try again."
        }), 502


if __name__ == "__main__":
    app.run(debug=True)
