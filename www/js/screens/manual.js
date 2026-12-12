import { h } from '../ui.js';

const KAPITEL = [
  ['Schnellstart', `
    <ol>
      <li>Auf der Startseite <b>＋ Neues Projekt</b> tippen und die Baustelle benennen, z. B. „Garten Müller“.</li>
      <li>Warten, bis unten der Punkt <b style="color:#2e7d32">grün</b> oder <b style="color:#b8860b">gelb</b> ist.</li>
      <li><b>Fläche</b>, <b>Linie</b> oder <b>Punkt</b> tippen, Typ wählen, <b>Los geht's</b>.</li>
      <li>Zur ersten Ecke gehen, <b>📍 Punkt messen</b> und das Handy ruhig halten, bis die Messung fertig ist (20 Sekunden). Oder mit <b>✛ Luftbild</b> die Ecke im Luftbild anklicken, oder mit <b>📏 Maß</b> per Maßband von zwei Festpunkten aus.</li>
      <li>Alle weiteren Ecken nacheinander messen, dann <b>✓ Abschließen</b>.</li>
    </ol>`],
  ['Wie genau ist das Handy?', `
    <p>Ehrlich gesagt: Ein Handy misst draußen meist auf <b>2 bis 5 Meter</b> genau, auch das S26 Ultra. Hauswände, Bäume und Wolken machen es schlechter. Die App holt heraus, was geht:</p>
    <ul><li>Sie nutzt direkt den GNSS-Chip (GPS, Galileo, GLONASS, BeiDou, wenn vorhanden auch die zweite Frequenz L5) und keine WLAN-Ortung. Unten siehst du, wie viele Satelliten genutzt werden.</li>
    <li>Jeder Punkt wird <b>20 Sekunden</b> gemessen (einstellbar). Ungenaue Werte und Ausreißer werden verworfen, der Rest gemittelt. „Streuung“ zeigt, wie stark die Werte schwanken.</li></ul>
    <p><b>So wird es genauer:</b></p>
    <ul><li>Vor dem ersten Punkt 1 bis 2 Minuten draußen mit App offen warten, bis die Genauigkeit sich beruhigt.</li>
    <li>Eine Fläche zügig in einem Rutsch messen: Der Fehler wandert langsam, deshalb passen Punkte, die kurz nacheinander gemessen werden, besser zueinander als die absolute Lage.</li>
    <li>Handy flach und ruhig halten, nicht in die Hosentasche zwischendurch.</li>
    <li><b>Am genauesten:</b> Punkte im amtlichen Luftbild setzen oder nachschieben (siehe nächstes Kapitel). Die Luftbilder von NRW und Niedersachsen sind auf etwa einen halben Meter lagegenau.</li></ul>
    <p>Für Zentimeter braucht es einen externen RTK-Empfänger (siehe Kapitel unten).</p>`],
  ['Punkte am Luftbild setzen oder verschieben', `
    <p>Überall, wo man die Ecke im Luftbild erkennt (Hausecken, Terrassenkanten, Wegränder), ist das Luftbild genauer als das Handy-GPS.</p>
    <ul><li><b>Neu setzen:</b> Beim Messen neben „Punkt messen“ auf <b>✛ Luftbild</b> tippen. Die Karte so schieben, dass das rote Fadenkreuz auf der Ecke liegt, dann <b>Punkt hier setzen</b>. GPS-Messung und Luftbild kannst du innerhalb einer Fläche mischen.</li>
    <li><b>Nachschieben:</b> Fläche antippen › <b>Punkte am Luftbild verschieben</b>. Gelbe Punkte festhalten und an die richtige Stelle ziehen, dann <b>Fertig</b>.</li></ul>
    <p>Tipp: Kartenart 🗺 auf „Luftbild (amtlich NRW/NI …)“ stellen und weit hineinzoomen.</p>`],
  ['Flächen messen', `
    <p>Für Rasen, Beete, Terrassen, Gebäude und so weiter. Die Ecken nacheinander ablaufen und jeweils <b>Punkt messen</b> tippen. Den Startpunkt <b>nicht</b> ein zweites Mal messen: Beim Abschließen wird die Fläche automatisch geschlossen. Während des Messens siehst du den Abstand zum Startpunkt und die bisherige Fläche in m².</p>
    <p><b>↶ Zurück</b> löscht den zuletzt gemessenen Punkt. <b>✕ Abbrechen</b> fragt, ob du die bisherigen Punkte behalten willst.</p>`],
  ['Punkt per Maß (unter Bäumen, im Hausschatten)', `
    <p>Wo GPS versagt, misst du mit Maßband oder Laser. Beim Messen auf <b>📏 Maß</b> tippen:</p>
    <ol><li><b>Festpunkt A</b> und <b>B</b> wählen: zwei schon vorhandene Punkte, z. B. zwei Hausecken. Gibt es noch keine, „＋ Neuer Festpunkt am Luftbild“ wählen und die Ecke mit dem Fadenkreuz setzen.</li>
    <li>Mit dem Maßband die <b>Luftlinie</b> vom neuen Punkt zu A und zu B messen und eintragen.</li>
    <li>Auf der Karte erscheinen zwei Kreise mit zwei Schnittpunkten (1 und 2). Den richtigen antippen und <b>Punkt übernehmen</b>.</li></ol>
    <p><b>Ohne Maßband:</b> Neben jedem Abstandsfeld ist ein <b>📷</b>. Damit misst du die Strecke mit der Kamera: Fadenkreuz auf den Festpunkt, „Punkt A setzen“, dann auf den neuen Punkt zielen, „Punkt B setzen“, „Übernehmen“. Übernommen wird der <b>waagerechte</b> Abstand (für den Plan richtig, auch am Hang). Bis etwa 10 bis 15 m ist das auf wenige Zentimeter genau, bei längeren Strecken rechne mit 1 bis 3 %. Es braucht Tageslicht und Boden mit Struktur (Rasen, Pflaster, Kies), unter Bäumen geht es gut. Beim ersten Mal fragt Android nach der Kamera-Erlaubnis.</p>
    <p>Am genauesten wird es, wenn A, B und der neue Punkt ungefähr ein Dreieck bilden. Liegt der Punkt fast auf der Linie A–B, warnt die App („schleifender Schnitt“). Die Festpunkte bleiben gespeichert und sind beim nächsten Punkt schon ausgewählt.</p>`],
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
