
const form = document.getElementById("locationForm");
const phoneInput = document.getElementById("phone");
const consentInput = document.getElementById("consent");
const message = document.getElementById("message");
const shareOptions = document.getElementById("shareOptions");

let invitationPhone = "";

form.addEventListener("submit", async function(event) {
    event.preventDefault();

    const phone = phoneInput.value.trim();

    // Hide buttons before every new request
    shareOptions.style.display = "none";

    // Validate mobile number
    if (!/^[6-9]\d{9}$/.test(phone)) {
        message.textContent = "Enter a valid 10-digit mobile number.";
        message.style.color = "red";
        return;
    }

    // Check consent
    if (!consentInput.checked) {
        message.textContent = "Please confirm the request.";
        message.style.color = "red";
        return;
    }

    message.textContent = "Preparing invitation...";
    message.style.color = "blue";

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

        console.log("Backend response:", result);

        if (!response.ok || result.success !== true) {
            message.textContent = result.message || "Request failed.";
            message.style.color = "red";
            return;
        }

        invitationPhone = "91" + phone;

        message.textContent = result.message;
        message.style.color = "green";

        // Show WhatsApp and SMS buttons
        shareOptions.style.display = "block";

    } catch (error) {
        console.error("Error:", error);

        message.textContent = "Server connection failed.";
        message.style.color = "red";
    }
});


// WhatsApp invitation
document.getElementById("whatsappBtn").addEventListener("click", function() {

    if (!invitationPhone) {
        message.textContent = "Please prepare the request first.";
        return;
    }

    const link = window.location.origin + "/share";

    const text = encodeURIComponent(
        "Hi! Please open this LiveTrack link and share your location if you agree: " + link
    );

    const whatsappURL =
        "https://wa.me/" + invitationPhone + "?text=" + text;

    window.open(whatsappURL, "_blank");
});


// SMS invitation
document.getElementById("smsBtn").addEventListener("click", function() {

    if (!invitationPhone) {
        message.textContent = "Please prepare the request first.";
        return;
    }

    const link = window.location.origin + "/share";

    const text = encodeURIComponent(
        "Please share your location using LiveTrack, if you agree: " + link
    );

    window.location.href =
        "sms:+" + invitationPhone + "?body=" + text;
});
