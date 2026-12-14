
const form = document.getElementById("locationForm");
const phoneInput = document.getElementById("phone");
const consentInput = document.getElementById("consent");
const message = document.getElementById("message");
const shareOptions = document.getElementById("shareOptions");

let invitationPhone = "";
let shareURL = "";
let trackURL = "";
let smsText = "";

form.addEventListener("submit", async function(event) {
    event.preventDefault();

    const phone = phoneInput.value.trim();
    shareOptions.style.display = "none";

    if (!/^[6-9]\d{9}$/.test(phone)) {
        message.textContent = "Enter a valid 10-digit mobile number.";
        return;
    }

    if (!consentInput.checked) {
        message.textContent = "Please confirm the request.";
        return;
    }

    message.textContent = "Preparing invitation...";

    try {
        const response = await fetch("/request-location", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                phone: phone,
                consent: consentInput.checked
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            message.textContent = result.message || "Request failed.";
            return;
        }

        invitationPhone = "91" + phone;
        shareURL = result.share_url;
        trackURL = result.track_url;

        message.textContent = "Invitation ready! Share the link.";
        message.style.color = "green";
        shareOptions.style.display = "block";

    } catch (error) {
        message.textContent = "Server connection failed.";
    }
});

// WhatsApp invitation
document.getElementById("whatsappBtn").addEventListener("click", function() {
    if (!shareURL) return;

    const text = encodeURIComponent(
        "Please open this LiveTrack link and share your location only if you agree: " + shareURL
    );

    window.open(
        "https://wa.me/" + invitationPhone + "?text=" + text,
        "_blank"
    );
});

// SMS invitation
document.getElementById("smsBtn").addEventListener("click", function() {
    if (!shareURL) return;

    smsText =
        "Please share your location using LiveTrack, if you agree: " + shareURL;

    const fallback = document.getElementById("smsFallback");

    fallback.style.display = "block";
    fallback.textContent = smsText;

    const smsURL = "sms:+" + invitationPhone +
        "?body=" + encodeURIComponent(smsText);

    window.location.href = smsURL;
});

// Copy SMS message
document.getElementById("copySmsBtn").addEventListener("click", async function() {
    try {
        await navigator.clipboard.writeText(smsText);
        message.textContent = "Invitation copied successfully!";
        message.style.color = "green";
    } catch (error) {
        message.textContent = "Please copy the invitation manually.";
    }
});
