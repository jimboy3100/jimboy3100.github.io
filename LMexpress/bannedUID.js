// @ts-check
var bannedUID = localStorage.getItem("bannedUID");
/* ban-system.js stores the flag as the text "true" */
if (bannedUID && bannedUID=="true") document.documentElement.innerHTML = "";
