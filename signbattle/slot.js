/* Tijdelijk wachtwoordslot voor Sign Battle (tot de toestemming van het Gebarencentrum er is).
   Wachtwoorden staan hier alleen als SHA-256 van "signbattle:" + wachtwoord (kleine letters, zonder spaties).
   Weghalen: de <script src="/signbattle/slot.js"> uit de pagina's halen. */
(function () {
  var GELDIG = [
    "ce5c7ff122bdc770d0178872e66296e09d06bd0ac475e315a9f5d4c9f04fe16a",
    "c5d895904f7d56711f4e3b52d3bfcaa241c77e062616baff47b908ee2ac3a5e7",
    "56e235cb3727c02b730cb31a19f61cf7981190f624dc5ed0b06fa0a5fd70ce2b",
    "3cfb6330236886386d13a8187d4cb5e87a9faaad000cb2e2bf75880f8329f2d0",
    "32492464493a64b24dcc44ea4a5e5f605f3e62b633fad8e6f79f7cd019b734ad"
  ];
  var SLEUTEL = "signbattle-open";
  try { if (localStorage.getItem(SLEUTEL) === "1") return; } catch (e) {}

  var html = document.documentElement;
  html.classList.add("slot");
  var stijl = document.createElement("style");
  stijl.textContent =
    "html.slot body>*:not(#slot){display:none!important}" +
    "#slot{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 18px}" +
    "#slot form{max-width:420px;width:100%;text-align:center;background:#fff;border:3px solid #3D2C8D;border-radius:20px;" +
    "padding:24px 20px;box-shadow:4px 5px 0 rgba(61,44,141,.22)}" +
    "#slot .oor{font-size:56px;line-height:1}" +
    "#slot h1{font-size:clamp(30px,8vw,44px);margin:10px 0}" +
    "#slot input{width:100%;font:inherit;font-size:20px;padding:12px 14px;border:3px solid #3D2C8D;border-radius:14px;" +
    "margin:12px 0;text-align:center;color:#3D2C8D}" +
    "#slot button{width:100%;font-family:Fredoka,sans-serif;font-size:22px;color:#fff;background:#FF6B3D;border:3px solid #3D2C8D;" +
    "border-radius:16px;padding:12px;box-shadow:0 5px 0 #3D2C8D;cursor:pointer}" +
    "#slot .fout{color:#E63946;font-weight:800;min-height:1.5em;margin:10px 0 0}" +
    "#slot.schud form{animation:schud .4s}" +
    "@keyframes schud{20%{transform:translateX(14px)}40%{transform:translateX(-11px)}60%{transform:translateX(7px)}80%{transform:translateX(-4px)}}";
  document.head.appendChild(stijl);

  function hash(tekst) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(tekst)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var slot = document.createElement("div");
    slot.id = "slot";
    slot.innerHTML =
      '<form autocomplete="off">' +
      '<div class="oor">🔒👂</div><h1>SIGN BATTLE</h1>' +
      '<p>Deze pagina is nog even geheim.<br>Vul het wachtwoord in dat je gekregen hebt.</p>' +
      '<input type="password" aria-label="Wachtwoord" placeholder="Wachtwoord" autocapitalize="none" autofocus>' +
      '<button type="submit">Open! 🔓</button><p class="fout" aria-live="polite"></p></form>';
    document.body.appendChild(slot);
    var invoer = slot.querySelector("input"), fout = slot.querySelector(".fout");
    invoer.focus();
    slot.querySelector("form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var schoon = invoer.value.toLowerCase().replace(/[^a-z0-9]/g, "");
      hash("signbattle:" + schoon).then(function (h) {
        if (GELDIG.indexOf(h) >= 0) {
          try { localStorage.setItem(SLEUTEL, "1"); } catch (e) {}
          slot.remove();
          html.classList.remove("slot");
        } else {
          fout.textContent = "Hmm, dat is 'm niet. 🙉 Probeer het nog eens!";
          slot.classList.remove("schud"); void slot.offsetWidth; slot.classList.add("schud");
          invoer.select();
        }
      });
    });
  });
})();
