// @ts-check
var bannedUID: string | null = localStorage.getItem("bannedUID");
/* ban-system.js stores the flag as the text "true" */
if (bannedUID && bannedUID=="true") document.documentElement.innerHTML = "";
