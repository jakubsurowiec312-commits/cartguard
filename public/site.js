import { CONFIG } from "./config.js";

for (const el of document.querySelectorAll("[data-price]")) el.textContent = CONFIG.PRICE;
for (const el of document.querySelectorAll("[data-year]")) el.textContent = String(new Date().getFullYear());

for (const el of document.querySelectorAll("[data-buy]")) {
  const placeholder = !CONFIG.PAYHIP_URL || CONFIG.PAYHIP_URL.includes("REPLACE-WITH");
  if (placeholder) {
    el.addEventListener("click", (event) => {
      if (window.location.hash === "#pricing") return;
      // The Payhip link is not set yet: keep the visitor on the price section
      // instead of sending them to a dead checkout page.
      event.preventDefault();
      document.querySelector("#pricing")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    el.setAttribute("title", "Checkout link not configured yet");
  } else {
    el.setAttribute("href", CONFIG.PAYHIP_URL);
    el.setAttribute("target", "_blank");
    el.setAttribute("rel", "noopener");
  }
}

for (const el of document.querySelectorAll("[data-support]")) {
  el.setAttribute("href", `mailto:${CONFIG.SUPPORT_EMAIL}`);
  el.textContent = el.textContent === "Support" ? "Support" : CONFIG.SUPPORT_EMAIL;
}
