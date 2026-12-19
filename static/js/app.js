
 // ==========================================
 // LIVETRACK - COMPLETE TWO WAY DASHBOARD
 // ==========================================

// ==========================================
// HTML ELEMENTS
// ==========================================

const form = document.getElementById("locationForm");
const phoneInput = document.getElementById("phone");
const consentInput = document.getElementById("consent");
const message = document.getElementById("message");
const shareOptions = document.getElementById("shareOptions");
const dashboardStatus = document.getElementById("dashboardStatus");

const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");

const destinationInput = document.getElementById("destination");
const destinationStatus = document.getElementById("destinationStatus");

const placeSearchInput = document.getElementById("placeSearch");
const placeSearchBtn = document.getElementById("placeSearchBtn");
const placeSearchStatus = document.getElementById("placeSearchStatus");
const placeResults = document.getElementById("placeResults");

let invitationPhone = "";
let shareURL = "";
let trackURL = "";
let smsText = "";

let myLocation = null;
let recipientLocation = null;

let watchId = null;
let recipientTimer = null;

let myMarker = null;
let recipientMarker = null;
let destinationMarker = null;

let routeLines = [];
let placeMarkers = [];

let roadRequestInProgress = false;
let lastRoadRequestAt = 0;


// ==========================================
// MAP SETUP
// ==========================================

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

const labelsLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    {
        attribution: "Labels &copy; Esri"
    }
);

const roadsLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
    {
        attribution: "Transportation &copy; Esri"
    }
);

satelliteLayer.addTo(map);
labelsLayer.addTo(map);
roadsLayer.addTo(map);

L.control.layers(
    {
        "Satellite View": satelliteLayer,
        "Street Map": streetLayer
    },
    {
        "Area & Place Names": labelsLayer,
        "Roads & Road Labels": roadsLayer
    },
    {
        collapsed: false
    }
).addTo(map);


// ==========================================
// GOOGLE MAPS LINKS
// ==========================================

function updateGoogleMapsLinks() {

    if (myLocation) {

        const myURL =
            "https://www.google.com/maps/search/?api=1&query=" +
            myLocation.latitude + "," + myLocation.longitude;

        const myLink = document.getElementById("myGoogleMaps");

        if (myLink) myLink.href = myURL;
    }

    if (recipientLocation) {

        const recipientURL =
            "https://www.google.com/maps/search/?api=1&query=" +
            recipientLocation.latitude + "," +
            recipientLocation.longitude;

        const recipientLink =
            document.getElementById("recipientGoogleMaps");

        if (recipientLink) recipientLink.href = recipientURL;
    }

    if (myLocation && recipientLocation) {

        const directionsURL =
            "https://www.google.com/maps/dir/?api=1&origin=" +
            myLocation.latitude + "," + myLocation.longitude +
            "&destination=" +
            recipientLocation.latitude + "," +
            recipientLocation.longitude;

        const directionsLink =
            document.getElementById("bothDirections");

        if (directionsLink) directionsLink.href = directionsURL;
    }
}


// ==========================================
// LIVE DISTANCE - STRAIGHT LINE
// ==========================================

function calculateLiveDistance() {

    const distanceElement =
        document.getElementById("liveDistance");

    if (!distanceElement) return;

    if (!myLocation || !recipientLocation) {

        distanceElement.textContent =
            "Waiting for both users' live locations...";

        return;
    }

    const earthRadius = 6371;

    const lat1 =
        myLocation.latitude * Math.PI / 180;

    const lat2 =
        recipientLocation.latitude * Math.PI / 180;

    const deltaLat =
        (recipientLocation.latitude -
        myLocation.latitude) * Math.PI / 180;

    const deltaLng =
        (recipientLocation.longitude -
        myLocation.longitude) * Math.PI / 180;

    const a =
        Math.sin(deltaLat / 2) ** 2 +
        Math.cos(lat1) *
        Math.cos(lat2) *
        Math.sin(deltaLng / 2) ** 2;

    const distance =
        2 * earthRadius *
        Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    distanceElement.textContent =
        "Distance between Owner and Recipient: " +
        distance.toFixed(2) + " km";
}


// ==========================================
// ROAD DISTANCE AND TRAVEL TIME
// ==========================================

async function calculateRoadDistance() {

    const roadElement =
        document.getElementById("roadDistance");

    const timeElement =
        document.getElementById("travelTime");

    if (!roadElement || !timeElement) return;

    if (!myLocation || !recipientLocation) {

        roadElement.textContent =
            "Road distance: Waiting for both locations.";

        timeElement.textContent =
            "Travel time: Waiting for both locations.";

        return;
    }

    // Prevent too many public API requests.
    if (roadRequestInProgress) return;

    if (Date.now() - lastRoadRequestAt < 15000) return;

    roadRequestInProgress = true;
    lastRoadRequestAt = Date.now();

    roadElement.textContent = "Calculating road distance...";
    timeElement.textContent = "Calculating travel time...";

    try {

        const coordinates =
            myLocation.longitude + "," +
            myLocation.latitude + ";" +
            recipientLocation.longitude + "," +
            recipientLocation.latitude;

        const url =
            "https://router.project-osrm.org/route/v1/driving/" +
            coordinates + "?overview=false";

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Routing service unavailable");
        }

        const result = await response.json();

        if (!result.routes || result.routes.length === 0) {
            throw new Error("No road route found");
        }

        const route = result.routes[0];

        const distanceKm = route.distance / 1000;
        const durationMin = route.duration / 60;

        roadElement.textContent =
            "Road Distance: " +
            distanceKm.toFixed(2) + " km";

        timeElement.textContent =
            "Estimated Travel Time: " +
            Math.round(durationMin) + " minutes";

    } catch (error) {

        console.error("Road distance error:", error);

        roadElement.textContent =
            "Road distance unavailable.";

        timeElement.textContent =
            "Travel time unavailable.";

    } finally {

        roadRequestInProgress = false;
    }
}


// ==========================================
// LOCATION MARKERS
// ==========================================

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
        "Your Latitude: " +
        myLocation.latitude.toFixed(6) +
        " | Longitude: " +
        myLocation.longitude.toFixed(6);

    updateGoogleMapsLinks();
    calculateLiveDistance();
    calculateRoadDistance();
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

    updateGoogleMapsLinks();
    calculateLiveDistance();
    calculateRoadDistance();
}


// ==========================================
// SEND OWNER LOCATION TO SERVER
// ==========================================

async function sendMyLocation(position) {

    myLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
    };

    updateMyMarker();

    dashboardStatus.textContent =
        "Your live location is active.";

    if (!trackURL) return;

    const token = trackURL.split("/").pop();

    try {

        const response = await fetch(
            "/update-location/" +
            encodeURIComponent(token) +
            "/owner",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify(myLocation)
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            dashboardStatus.textContent =
                result.message ||
                "Could not upload your location.";
        }

    } catch (error) {

        dashboardStatus.textContent =
            "Could not send location to server.";
    }
}


// ==========================================
// START OWNER LOCATION
// ==========================================

startBtn.addEventListener("click", function () {

    if (!navigator.geolocation) {

        dashboardStatus.textContent =
            "Geolocation is not supported.";

        return;
    }

    if (!trackURL) {

        dashboardStatus.textContent =
            "Prepare an invitation first.";

        return;
    }

    if (watchId !== null) {

        dashboardStatus.textContent =
            "Your sharing is already running.";

        return;
    }

    dashboardStatus.textContent =
        "Requesting location permission...";

    watchId = navigator.geolocation.watchPosition(

        sendMyLocation,

        function (error) {

            if (watchId !== null) {
                navigator.geolocation.clearWatch(watchId);
                watchId = null;
            }

            dashboardStatus.textContent =
                "Location error: " + error.message;
        },

        {
            enableHighAccuracy: true,
            maximumAge: 3000,
            timeout: 15000
        }
    );
});


// ==========================================
// STOP OWNER LOCATION
// ==========================================

stopBtn.addEventListener("click", async function () {

    if (watchId !== null) {

        navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }

    if (trackURL) {

        const token = trackURL.split("/").pop();

        try {

            await fetch(
                "/stop-sharing/" +
                encodeURIComponent(token) +
                "/owner",
                {
                    method: "POST"
                }
            );

        } catch (error) {

            console.error(error);
        }
    }

    myLocation = null;

    if (myMarker) {

        map.removeLayer(myMarker);
        myMarker = null;
    }

    document.getElementById("coordinates").textContent =
        "Your location sharing stopped.";

    dashboardStatus.textContent =
        "Your location sharing stopped.";

    calculateLiveDistance();
    calculateRoadDistance();
});


// ==========================================
// INVITATION REQUEST
// ==========================================

form.addEventListener("submit", async function (event) {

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
            "Please share your location using LiveTrack, " +
            "only if you agree: " + shareURL;

        message.textContent =
            "Invitation ready! Share the link.";

        dashboardStatus.textContent =
            "Invitation prepared. Waiting for recipient consent.";

        shareOptions.style.display = "block";

        document.getElementById("trackLink").textContent =
            "Tracking link: " + trackURL;

        startRecipientTracking();

    } catch (error) {

        console.error(error);

        message.textContent =
            "Server connection failed.";

        dashboardStatus.textContent =
            "Connection error";
    }
});


// ==========================================
// WHATSAPP INVITATION
// ==========================================

document.getElementById("whatsappBtn")
.addEventListener("click", function () {

    if (!shareURL) return;

    const text = encodeURIComponent(
        "Please open this LiveTrack link and share " +
        "your location only if you agree: " + shareURL
    );

    window.open(
        "https://wa.me/" +
        invitationPhone +
        "?text=" + text,
        "_blank"
    );
});


// ==========================================
// SMS INVITATION
// ==========================================

document.getElementById("smsBtn")
.addEventListener("click", function () {

    if (!shareURL) return;

    const fallback =
        document.getElementById("smsFallback");

    fallback.style.display = "block";
    fallback.textContent = smsText;

    const smsURL =
        "sms:+" + invitationPhone +
        "?body=" + encodeURIComponent(smsText);

    window.location.href = smsURL;
});


// ==========================================
// COPY INVITATION
// ==========================================

document.getElementById("copySmsBtn")
.addEventListener("click", async function () {

    if (!smsText) {

        message.textContent =
            "Prepare an invitation first.";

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


// ==========================================
// GET RECIPIENT LOCATION
// ==========================================

async function getRecipientLocation() {

    if (!trackURL) return;

    try {

        const token = trackURL.split("/").pop();

        const response = await fetch(
            "/get-location/" + encodeURIComponent(token)
        );

        const result = await response.json();

        if (!response.ok || !result.success) return;

        const recipient = result.recipient;

        if (
            recipient &&
            recipient.sharing &&
            recipient.location
        ) {

            recipientLocation = recipient.location;

            updateRecipientMarker();

            dashboardStatus.textContent =
                watchId !== null
                    ? "Both users are sharing live locations."
                    : "Recipient is sharing live location.";

        } else {

            recipientLocation = null;

            if (recipientMarker) {

                map.removeLayer(recipientMarker);
                recipientMarker = null;
            }

            calculateLiveDistance();
            calculateRoadDistance();
        }

    } catch (error) {

        console.log("Recipient location unavailable.");
    }
}


// ==========================================
// START RECIPIENT TRACKING
// ==========================================

function startRecipientTracking() {

    if (recipientTimer) {
        clearInterval(recipientTimer);
    }

    getRecipientLocation();

    recipientTimer = setInterval(
        getRecipientLocation,
        3000
    );
}




// ==========================================
// UNIVERSAL DESTINATION SEARCH
// Photon Geocoding API
// ==========================================

document.getElementById("searchDestinationBtn")
.addEventListener("click", async function () {

    const destination = destinationInput.value.trim();

    if (!destination) {
        destinationStatus.textContent =
            "Enter a destination first.";
        return;
    }

    destinationStatus.textContent =
        "Searching destination...";

    try {

        const params = new URLSearchParams({
            q: destination,
            limit: "10",
            lang: "en"
        });

        const url =
            "https://photon.komoot.io/api/?" +
            params.toString();

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Search service error: " + response.status);
        }

        const data = await response.json();
        const results = data.features || [];

        if (results.length === 0) {
            destinationStatus.textContent =
                "Destination not found. Try another spelling.";
            return;
        }

        const place = results[0];

        const lng = Number(place.geometry.coordinates[0]);
        const lat = Number(place.geometry.coordinates[1]);

        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            throw new Error("Invalid destination coordinates.");
        }

        const properties = place.properties || {};

        const placeName =
            properties.name || destination;

        const placeDetails = [
            placeName,
            properties.city,
            properties.state,
            properties.country
        ].filter(Boolean).join(", ");

        // Save destination coordinates
        document.getElementById("destinationLat").value = lat;
        document.getElementById("destinationLng").value = lng;

        // Remove previous marker
        if (destinationMarker) {
            map.removeLayer(destinationMarker);
        }

        // Add destination marker
        destinationMarker = L.marker([lat, lng])
            .addTo(map)
            .bindPopup("Destination: " + placeDetails)
            .openPopup();

        // Move map to destination
        map.setView([lat, lng], 15);

        destinationStatus.textContent =
            "Destination found: " + placeDetails;

    } catch (error) {

        console.error("Destination search error:", error);

        destinationStatus.textContent =
            "Search failed. Please try again.";

    }

});




// ==========================================
// DISPLAY ROUTE RESULTS
// ==========================================

function showRouteResult(elementId, result) {

    const container =
        document.getElementById(elementId);

    if (!result || !result.success) {

        container.textContent =
            result?.message ||
            "Location or route unavailable.";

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


// ==========================================
// CLEAR ROUTES
// ==========================================

function clearRoutes() {

    routeLines.forEach(function (line) {
        map.removeLayer(line);
    });

    routeLines = [];
}


// ==========================================
// DRAW ROUTE
// ==========================================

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


// ==========================================
// CALCULATE BOTH INDEPENDENT ROUTES
// ==========================================

document.getElementById("calculateRoutesBtn")
.addEventListener("click", async function () {

    const destinationLat =
        document.getElementById("destinationLat").value;

    const destinationLng =
        document.getElementById("destinationLng").value;

    if (!destinationLat || !destinationLng) {

        alert("Please search and select a destination first.");

        return;
    }

    if (!myLocation && !recipientLocation) {

        alert("Neither live location is available yet.");

        return;
    }

    const lat = Number(destinationLat);
    const lng = Number(destinationLng);

    const button =
        document.getElementById("calculateRoutesBtn");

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

            alert(
                result.message ||
                "Route calculation failed."
            );

            return;
        }

        const yourResult = result.results.you;
        const recipientResult = result.results.recipient;

        showRouteResult(
            "yourRouteResult",
            yourResult
        );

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

        const allLayers = [...routeLines];

        if (myMarker) allLayers.push(myMarker);
        if (recipientMarker) allLayers.push(recipientMarker);
        if (destinationMarker) allLayers.push(destinationMarker);

        if (allLayers.length > 0) {

            const group = L.featureGroup(allLayers);

            map.fitBounds(
                group.getBounds().pad(0.15)
            );
        }

    } catch (error) {

        console.error(error);

        alert(
            "Could not calculate routes. Please try again."
        );

    } finally {

        button.disabled = false;

        button.textContent =
            "Calculate Both Routes";
    }
});


// ==========================================
// NEARBY PLACE SEARCH
// ==========================================

async function searchPlaces() {

    const query = placeSearchInput.value.trim();

    if (!query) {

        placeSearchStatus.textContent =
            "Please enter a place name.";

        return;
    }

    placeSearchBtn.disabled = true;

    placeSearchStatus.textContent =
        "Searching places...";

    placeResults.innerHTML = "";

    try {

        const searchURL =
            "https://nominatim.openstreetmap.org/search" +
            "?format=jsonv2&addressdetails=1&limit=8&q=" +
            encodeURIComponent(query);

        const response = await fetch(searchURL);

        if (!response.ok) {
            throw new Error("Search service unavailable");
        }

        const results = await response.json();

        placeMarkers.forEach(function (marker) {
            map.removeLayer(marker);
        });

        placeMarkers = [];
        placeResults.innerHTML = "";

        if (results.length === 0) {

            placeSearchStatus.textContent =
                "No places found. Try another search.";

            return;
        }

        placeSearchStatus.textContent =
            results.length + " places found.";

        const bounds = [];

        results.forEach(function (place) {

            const lat = Number(place.lat);
            const lng = Number(place.lon);

            const marker = L.marker([lat, lng])
                .addTo(map)
                .bindPopup(place.display_name);

            placeMarkers.push(marker);

            bounds.push([lat, lng]);

            const item = document.createElement("div");

            item.style.padding = "12px";
            item.style.marginTop = "10px";
            item.style.background = "#eef3f8";
            item.style.borderRadius = "8px";
            item.style.cursor = "pointer";

            const title = document.createElement("strong");

            title.textContent =
                place.name ||
                place.display_name.split(",")[0];

            const details = document.createElement("p");

            details.textContent = place.display_name;
            details.style.fontSize = "13px";
            details.style.marginTop = "5px";

            item.appendChild(title);
            item.appendChild(details);

            item.addEventListener("click", function () {

                map.setView([lat, lng], 16);

                marker.openPopup();
            });

            placeResults.appendChild(item);
        });

        if (bounds.length > 0) {

            map.fitBounds(bounds, {

                padding: [40, 40],
                maxZoom: 15
            });
        }

    } catch (error) {

        console.error("Place search error:", error);

        placeSearchStatus.textContent =
            "Search failed. Please try again.";

    } finally {

        placeSearchBtn.disabled = false;
    }
}


placeSearchBtn.addEventListener(
    "click",
    searchPlaces
);

placeSearchInput.addEventListener(
    "keydown",
    function (event) {

        if (event.key === "Enter") {

            event.preventDefault();

            searchPlaces();
        }
    }
);


// ==========================================
// INITIAL DISTANCE DISPLAY
// ==========================================

calculateLiveDistance();
calculateRoadDistance();

console.log("LiveTrack Dashboard Loaded Successfully");

// ======================================
// LIVE NAVIGATION STATUS PANEL
// ======================================

// Keep the existing route display function.
const originalShowRouteResult = showRouteResult;

// Update navigation information after route calculation.
showRouteResult = function(elementId, result) {

    originalShowRouteResult(elementId, result);

    const isYourRoute = elementId === "yourRouteResult";

    const statusId = isYourRoute
        ? "yourNavigationStatus"
        : "recipientNavigationStatus";

    const distanceId = isYourRoute
        ? "yourRemainingDistance"
        : "recipientRemainingDistance";

    const etaId = isYourRoute
        ? "yourETA"
        : "recipientETA";

    const statusElement = document.getElementById(statusId);
    const distanceElement = document.getElementById(distanceId);
    const etaElement = document.getElementById(etaId);

    if (!result || !result.success) {

        statusElement.textContent = "Route unavailable.";
        distanceElement.textContent = "Remaining Distance: --";
        etaElement.textContent = "Estimated Arrival: --";
        return;
    }

    const fastest = result.routes.fastest;

    statusElement.textContent = "Navigation route is ready.";

    distanceElement.textContent =
        "Remaining Distance: " + fastest.distance_km + " km";

    etaElement.textContent =
        "Estimated Arrival: approximately " +
        fastest.duration_min + " minutes travel time";
};


// Update status when your location becomes available.
const originalUpdateMyMarker = updateMyMarker;

updateMyMarker = function() {

    originalUpdateMyMarker();

    const status = document.getElementById(
        "yourNavigationStatus"
    );

    if (status) {
        status.textContent = "Your live location is active.";
    }
};


// Update status when recipient location becomes available.
const originalUpdateRecipientMarker = updateRecipientMarker;

updateRecipientMarker = function() {

    originalUpdateRecipientMarker();

    const status = document.getElementById(
        "recipientNavigationStatus"
    );

    if (status) {
        status.textContent = "Recipient live location is active.";
    }
};

