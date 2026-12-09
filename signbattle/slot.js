/* Tijdelijk wachtwoordslot voor Sign Battle (tot de toestemming van het Gebarencentrum er is).
   Wachtwoorden staan hier alleen als SHA-256 van "signbattle:" + wachtwoord (hoofdlettergevoelig; alleen spaties aan begin/eind tellen niet).
   Weghalen: de <script src="/signbattle/slot.js"> uit de pagina's halen. */
(function () {
  var GELDIG = [
    "3f127f6beae3274f28c50c40b69a2fdcaf8da70dbf04051bfa57d379d995363e",
    "3c4e3691b7a7b844386beb2ee7645c126fde266d69aab6bea7373dd380476554",
    "7be16b3418b7530c1a66a6b6afa365c2bffaeeb02d706fd6bedfd5d7e1db5c09",
    "9f3272efc3546744ff1a1a455e3f55363dd85345f40137e2df0f1e0619ffb5e3",
    "768167e90d9b7ed4cddab124d367b003b4949fb43984ec2b80b68e3eb757bf8e",
    "000913352a5379dac6e5a645aba7285073c91f968daac04a5c2cecacec44e31e"
  ];
  var SLEUTEL = "signbattle-open2";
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
      '<p>Deze pagina is nog even geheim.<br>Vul het wachtwoord in dat je gekregen hebt.<br>Let op hoofdletters en tekens!</p>' +
      '<input type="password" aria-label="Wachtwoord" placeholder="Wachtwoord" autocapitalize="none" autofocus>' +
      '<button type="submit">Open! 🔓</button><p class="fout" aria-live="polite"></p></form>';
    document.body.appendChild(slot);
    var invoer = slot.querySelector("input"), fout = slot.querySelector(".fout");
    invoer.focus();
    slot.querySelector("form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var schoon = invoer.value.trim();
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
