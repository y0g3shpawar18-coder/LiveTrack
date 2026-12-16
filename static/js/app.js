
// ======================================
// LIVETRACK - DASHBOARD JAVASCRIPT
// ======================================

// Location sharing elements
const form = document.getElementById("locationForm");
const phoneInput = document.getElementById("phone");
const consentInput = document.getElementById("consent");
const message = document.getElementById("message");
const shareOptions = document.getElementById("shareOptions");
const dashboardStatus = document.getElementById("dashboardStatus");

let invitationPhone = "";
let shareURL = "";
let trackURL = "";
let smsText = "";

// Location data
let myLocation = null;
let recipientLocation = null;
let watchId = null;
let recipientTimer = null;

let myMarker = null;
let recipientMarker = null;
let destinationMarker = null;
let routeLines = [];


// ======================================
// MAP SETUP
// ======================================

const map = L.map("map").setView([19.0760, 72.8777], 11);

const streetLayer = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: "&copy; OpenStreetMap contributors"
    }
);

const satelliteLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
        attribution: "Tiles &copy; Esri"
    }
);

satelliteLayer.addTo(map);

L.control.layers({
    "Satellite View": satelliteLayer,
    "Street Map": streetLayer
}).addTo(map);


// ======================================
// LOCATION MARKERS
// ======================================

function updateMyMarker() {
    if (!myLocation) return;

    const position = [
        myLocation.latitude,
        myLocation.longitude
    ];

    if (myMarker) {
        myMarker.setLatLng(position);
    } else {
        myMarker = L.marker(position)
            .addTo(map)
            .bindPopup("Your Location");
    }

    document.getElementById("coordinates").textContent =
        "Latitude: " + myLocation.latitude.toFixed(6) +
        " | Longitude: " + myLocation.longitude.toFixed(6);
}


function updateRecipientMarker() {
    if (!recipientLocation) return;

    const position = [
        recipientLocation.latitude,
        recipientLocation.longitude
    ];

    if (recipientMarker) {
        recipientMarker.setLatLng(position);
    } else {
        recipientMarker = L.marker(position)
            .addTo(map)
            .bindPopup("Recipient Location");
    }
}


// ======================================
// START YOUR LOCATION
// ======================================

document.getElementById("startBtn").addEventListener("click", function() {

    if (!navigator.geolocation) {
        dashboardStatus.textContent =
            "Geolocation is not supported by this browser.";
        return;
    }

    if (watchId !== null) return;

    dashboardStatus.textContent =
        "Requesting your location permission...";

    watchId = navigator.geolocation.watchPosition(
        function(position) {

            myLocation = {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude
            };

            updateMyMarker();

            dashboardStatus.textContent =
                "Your live location is active.";

        },
        function(error) {

            dashboardStatus.textContent =
                "Location error: " + error.message;

        },
        {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 15000
        }
    );
});


// ======================================
// STOP YOUR LOCATION
// ======================================

document.getElementById("stopBtn").addEventListener("click", function() {

    if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }

    myLocation = null;

    if (myMarker) {
        map.removeLayer(myMarker);
        myMarker = null;
    }

    dashboardStatus.textContent =
        "Your location sharing stopped.";

    document.getElementById("coordinates").textContent =
        "Coordinates not available";
});


// ======================================
// LOCATION SHARING REQUEST
// ======================================

form.addEventListener("submit", async function(event) {

    event.preventDefault();

    const phone = phoneInput.value.trim();

    shareOptions.style.display = "none";

    if (!/^[6-9]\d{9}$/.test(phone)) {
        message.textContent =
            "Enter a valid 10-digit mobile number.";
        return;
    }

    if (!consentInput.checked) {
        message.textContent =
            "Please confirm the request.";
        return;
    }

    message.textContent = "Preparing invitation...";
    dashboardStatus.textContent = "Preparing request...";

    try {

        const response = await fetch("/request-location", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                phone: phone,
                consent: consentInput.checked
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            message.textContent =
                result.message || "Request failed.";
            return;
        }

        invitationPhone = "91" + phone;
        shareURL = result.share_url;
        trackURL = result.track_url;

        smsText =
            "Please share your location using LiveTrack, if you agree: " +
            shareURL;

        message.textContent =
            "Invitation ready! Share the link.";

        dashboardStatus.textContent =
            "Invitation prepared — waiting for recipient consent.";

        shareOptions.style.display = "block";

        document.getElementById("trackLink").textContent =
            "Tracking link: " + trackURL;

        startRecipientTracking();

    } catch (error) {

        message.textContent = "Server connection failed.";
        dashboardStatus.textContent = "Connection error";

    }
});


// ======================================
// WHATSAPP INVITATION
// ======================================

document.getElementById("whatsappBtn").addEventListener("click", function() {

    if (!shareURL) return;

    const text = encodeURIComponent(
        "Please open this LiveTrack link and share your location only if you agree: " +
        shareURL
    );

    window.open(
        "https://wa.me/" + invitationPhone + "?text=" + text,
        "_blank"
    );
});


// ======================================
// SMS INVITATION
// ======================================

document.getElementById("smsBtn").addEventListener("click", function() {

    if (!shareURL) return;

    const fallback = document.getElementById("smsFallback");

    fallback.style.display = "block";
    fallback.textContent = smsText;

    const smsURL = "sms:+" + invitationPhone +
        "?body=" + encodeURIComponent(smsText);

    window.location.href = smsURL;
});


// ======================================
// COPY INVITATION
// ======================================

document.getElementById("copySmsBtn").addEventListener("click", async function() {

    if (!smsText) {
        message.textContent = "Prepare an invitation first.";
        return;
    }

    try {

        await navigator.clipboard.writeText(smsText);

        message.textContent =
            "Invitation copied successfully!";

    } catch (error) {

        message.textContent =
            "Please copy the invitation manually.";

    }
});


// ======================================
// RECIPIENT LIVE LOCATION
// ======================================

async function getRecipientLocation() {

    if (!trackURL) return;

    try {

        const token = trackURL.split("/").pop();

        const response = await fetch(
            "/get-location/" + encodeURIComponent(token)
        );

        const result = await response.json();

        if (result.success && result.sharing && result.location) {

            recipientLocation = result.location;
            updateRecipientMarker();

        } else {

            recipientLocation = null;

            if (recipientMarker) {
                map.removeLayer(recipientMarker);
                recipientMarker = null;
            }

        }

    } catch (error) {

        console.log("Recipient location unavailable.");

    }
}


function startRecipientTracking() {

    if (recipientTimer) {
        clearInterval(recipientTimer);
    }

    getRecipientLocation();

    recipientTimer = setInterval(
        getRecipientLocation,
        5000
    );
}


// ======================================
// DESTINATION SEARCH
// ======================================

document.getElementById("searchDestinationBtn")
.addEventListener("click", async function() {

    const destination = document
        .getElementById("destination")
        .value.trim();

    const status = document.getElementById("destinationStatus");

    if (!destination) {
        status.textContent = "Enter a destination first.";
        return;
    }

    status.textContent = "Searching destination...";

    try {

        const url =
            "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
            encodeURIComponent(destination);

        const response = await fetch(url);
        const results = await response.json();

        if (!results.length) {
            status.textContent = "Destination not found.";
            return;
        }

        const place = results[0];

        document.getElementById("destinationLat").value =
            place.lat;

        document.getElementById("destinationLng").value =
            place.lon;

        const lat = Number(place.lat);
        const lng = Number(place.lon);

        if (destinationMarker) {
            map.removeLayer(destinationMarker);
        }

        destinationMarker = L.marker([lat, lng])
            .addTo(map)
            .bindPopup("Destination: " + place.display_name)
            .openPopup();

        map.setView([lat, lng], 13);

        status.textContent =
            "Destination found: " + place.display_name;

    } catch (error) {

        status.textContent =
            "Destination search failed. Try again.";

    }
});


// ======================================
// DISPLAY ROUTE RESULTS
// ======================================

function showRouteResult(elementId, result) {

    const container = document.getElementById(elementId);

    if (!result || !result.success) {
        container.textContent =
            result?.message || "Location or route unavailable.";
        return;
    }

    const shortest = result.routes.shortest;
    const fastest = result.routes.fastest;

    container.innerHTML = `
        <h3>Shortest Route</h3>
        <p>Distance: ${shortest.distance_km} km</p>
        <p>Estimated Time: ${shortest.duration_min} minutes</p>

        <h3>Fastest Route</h3>
        <p>Distance: ${fastest.distance_km} km</p>
        <p>Estimated Time: ${fastest.duration_min} minutes</p>
    `;
}


// ======================================
// DRAW ROUTES ON MAP
// ======================================

function clearRoutes() {

    routeLines.forEach(function(line) {
        map.removeLayer(line);
    });

    routeLines = [];
}


function drawRoute(route, color, label, dashed = false) {

    if (!route || !route.geometry) return;

    const line = L.geoJSON(route.geometry, {
        style: {
            color: color,
            weight: 5,
            opacity: 0.85,
            dashArray: dashed ? "10, 10" : null
        }
    }).addTo(map);

    line.bindPopup(label);

    routeLines.push(line);
}


// ======================================
// CALCULATE BOTH INDEPENDENT ROUTES
// ======================================

document.getElementById("calculateRoutesBtn")
.addEventListener("click", async function() {

    const lat = Number(
        document.getElementById("destinationLat").value
    );

    const lng = Number(
        document.getElementById("destinationLng").value
    );

    if (!document.getElementById("destinationLat").value ||
        !document.getElementById("destinationLng").value) {

        alert("Please search and select a destination first.");
        return;
    }

    if (!myLocation && !recipientLocation) {
        alert("Neither live location is available yet.");
        return;
    }

    const button = document.getElementById("calculateRoutesBtn");
    button.disabled = true;
    button.textContent = "Calculating routes...";

    clearRoutes();

    try {

        const response = await fetch("/calculate-routes", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({

                origins: {
                    you: myLocation,
                    recipient: recipientLocation
                },

                destination: {
                    latitude: lat,
                    longitude: lng
                }

            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            alert(result.message || "Route calculation failed.");
            return;
        }

        const yourResult = result.results.you;
        const recipientResult = result.results.recipient;

        showRouteResult("yourRouteResult", yourResult);

        showRouteResult(
            "recipientRouteResult",
            recipientResult
        );

        if (yourResult.success) {

            drawRoute(
                yourResult.routes.shortest,
                "#1677ff",
                "Your Shortest Route"
            );

            drawRoute(
                yourResult.routes.fastest,
                "#1677ff",
                "Your Fastest Route",
                true
            );

        }

        if (recipientResult.success) {

            drawRoute(
                recipientResult.routes.shortest,
                "#e63946",
                "Recipient Shortest Route"
            );

            drawRoute(
                recipientResult.routes.fastest,
                "#e63946",
                "Recipient Fastest Route",
                true
            );

        }

        const allLayers = [
            ...routeLines
        ];

        if (myMarker) allLayers.push(myMarker);
        if (recipientMarker) allLayers.push(recipientMarker);
        if (destinationMarker) allLayers.push(destinationMarker);

        if (allLayers.length > 0) {

            const group = L.featureGroup(allLayers);
            map.fitBounds(group.getBounds().pad(0.15));

        }

    } catch (error) {

        alert("Could not calculate routes. Please try again.");

    } finally {

        button.disabled = false;
        button.textContent = "Calculate Both Routes";

    }
});
