import { h } from '../ui.js';

const KAPITEL = [
  ['Schnellstart', `
    <ol>
      <li>Auf der Startseite <b>＋ Neues Projekt</b> tippen und die Baustelle benennen, z. B. „Garten Müller“.</li>
      <li>Warten, bis unten der Punkt <b style="color:#2e7d32">grün</b> oder <b style="color:#b8860b">gelb</b> ist.</li>
      <li><b>Fläche</b>, <b>Linie</b> oder <b>Punkt</b> tippen, Typ wählen, <b>Los geht's</b>.</li>
      <li>Zur ersten Ecke gehen, <b>📍 Punkt messen</b>. Das Handy dabei ruhig halten.</li>
      <li>Alle weiteren Ecken nacheinander messen, dann <b>✓ Abschließen</b>.</li>
    </ol>`],
  ['GPS-Genauigkeit', `
    <p>Unten steht immer, wie genau dein Standort gerade ist:</p>
    <ul><li><b style="color:#2e7d32">Grün</b> (bis ± 3 m): gut.</li>
    <li><b style="color:#b8860b">Gelb</b> (bis ± 8 m): brauchbar, kurz warten hilft oft.</li>
    <li><b style="color:#c62828">Rot</b>: ungenau. Weg von Hauswänden und Bäumen, freie Sicht zum Himmel suchen.</li></ul>
    <p>Jeder Punkt wird ein paar Sekunden gemittelt (einstellbar unter ☰ auf der Startseite). Handy-GPS ist kein Vermessungsgerät: rechne mit 1 bis 3 Metern Abweichung, bei schlechtem Empfang mehr. Für ein grobes Aufmaß und die Planung reicht das, für exakte Maße nachmessen.</p>
    <p><b>Tipp:</b> In den Android-Einstellungen unter Standort die „Google-Standortgenauigkeit“ einschalten und das Handy flach in der Hand halten, Display nach oben.</p>`],
  ['Flächen messen', `
    <p>Für Rasen, Beete, Terrassen, Gebäude und so weiter. Die Ecken nacheinander ablaufen und jeweils <b>Punkt messen</b> tippen. Den Startpunkt <b>nicht</b> ein zweites Mal messen: Beim Abschließen wird die Fläche automatisch geschlossen. Während des Messens siehst du den Abstand zum Startpunkt und die bisherige Fläche in m².</p>
    <p><b>↶ Zurück</b> löscht den zuletzt gemessenen Punkt. <b>✕ Abbrechen</b> fragt, ob du die bisherigen Punkte behalten willst.</p>`],
  ['Linien messen', `
    <p>Für Leitungen, Zäune, Mauern, Hecken, Einfassungen und Rinnen. Punkte entlang der Linie messen, Anfang und Ende müssen nicht zusammenfallen. Bei Leitungen kannst du die Art wählen (Wasser, Strom, Schmutz-, Regenwasser, Drainage, Gas).</p>`],
  ['Einzelpunkte', `
    <p>Unter <b>Punkt</b>: Höhenpunkt, Baum, Schacht, Hofablauf, Wasserhahn, Stromkasten. Einmal messen, fertig. Beim Höhenpunkt fragt die App direkt nach der Höhe, beim Baum nach dem Kronendurchmesser.</p>`],
  ['Höhen eintragen', `
    <p>Tippe auf der Karte auf einen Eckpunkt und trage die Höhe in Metern ein, z. B. <b>0,00</b> für OKFF oder <b>-0,35</b>. Alle Höhen einer Fläche auf einmal: Fläche antippen › <b>Höhen der Punkte</b>. Höhen werden beim Export als Höhenpunkte mitgegeben.</p>`],
  ['Elemente verwalten', `
    <p><b>☰</b> oben rechts im Projekt zeigt alle Elemente mit Größe. Mit dem Auge blendest du sie ein oder aus. Antippen öffnet: auf Karte zeigen, Typ und Name ändern, weitere Punkte messen, löschen. Das geht auch, indem du direkt auf der Karte eine Fläche oder Linie antippst.</p>
    <p>Kartenknöpfe rechts: ◎ zu deiner Position, ⤢ alles zeigen, 🗺 Kartenart wechseln (amtliches Luftbild NRW/Niedersachsen, weltweites Luftbild, Straßenkarte).</p>`],
  ['Exportieren', `
    <p><b>⇪</b> oben im Projekt. Exportiert wird nur, was gerade <b>eingeblendet</b> ist.</p>
    <ul><li><b>JSON</b>: zum Einlesen in den Gartenplaner.</li>
    <li><b>PDF</b>: Plan mit Maßstab und Nordpfeil, dazu eine Liste mit Flächen, Längen, Koordinaten und Höhen.</li>
    <li><b>PNG</b>: der Plan als Bild.</li></ul>
    <p><b>Bezugspunkte</b>: Wähle zwei gut erkennbare gemessene Punkte, z. B. zwei Hausecken. Im Gartenplaner klickst du dieselben zwei Punkte im Luftbild an, und das Aufmaß liegt passgenau.</p>
    <p><b>Senden …</b> öffnet das Android-Teilen-Menü (Mail, WhatsApp, Drive …). <b>Auf Handy speichern</b> legt die Datei unter Dokumente/Aufmass ab.</p>`],
  ['Externer GNSS-/RTK-Empfänger', `
    <p>Für Zentimeter-Genauigkeit kannst du einen externen Empfänger anschließen: Startseite › ☰ › <b>Externer GNSS-/RTK-Empfänger</b>.</p>
    <ol><li>Bluetooth: Empfänger zuerst in den Android-Bluetooth-Einstellungen koppeln. USB: Empfänger per USB-C-Kabel (OTG) anstecken.</li>
    <li>Verbindungsart und Gerät wählen, bei USB die Baudrate des Empfängers (meist 115200).</li>
    <li>Für RTK die NTRIP-Zugangsdaten eintragen, z. B. SAPOS HEPS (in NRW kostenlos, Registrierung unter registrierung.saposnrw.de).</li>
    <li><b>Speichern und verbinden</b>. Unten im Projekt steht dann z. B. „RTK fix · 18 Sat. · Empfänger“.</li></ol>
    <p>Der Empfänger muss NMEA ausgeben (GGA, für die Genauigkeitsanzeige auch GST). Hat er keinen Fix, misst die App automatisch mit dem Handy-GPS weiter. Die vom Empfänger gemessene Höhe (NN) kannst du beim Punkt mit einem Tippen als Höhe übernehmen.</p>`],
  ['Updates', `
    <p>Gibt es eine neue Version, erscheint beim Start oben <b>Jetzt aktualisieren</b>. Antippen, kurz warten, im Android-Fenster <b>Aktualisieren</b> tippen. Deine Projekte bleiben erhalten. Von Hand suchen: Startseite › ☰ › Nach Updates suchen.</p>`],
];

export function showManual(root, _args, nav) {
  root.appendChild(h(`<div class="topbar"><button class="icon-btn" data-a="back">←</button><h1>Anleitung</h1></div>`));
  const content = h('<div class="content manual"></div>');
  content.innerHTML = KAPITEL.map(([t, body], i) => `<details class="info-list" ${i === 0 ? 'open' : ''}><summary>${t}</summary><div class="body">${body}</div></details>`).join('');
  root.appendChild(content);
  root.querySelector('[data-a=back]').onclick = () => nav.back();
}
