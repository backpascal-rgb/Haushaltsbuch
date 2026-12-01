# Haushaltsbuch 2 – Installation und Updates

Deine Buchungen liegen **nur verschlüsselt auf deinem Gerät**. Bei GitHub liegt nur der Programmcode.

## Was in diesem Paket ist

| Ordner/Datei | Wofür |
|---|---|
| `index.html`, `styles.css`, `manifest.webmanifest`, alle `.js`- und `.png`-Dateien | die App |
| `*.test.js`, `e2e.py`, `package.json` | automatische Tests (laufen bei GitHub vor jeder Veröffentlichung) |
| `deploy.yml` | Bauplan für Tests + Veröffentlichung, gehört nach `.github/workflows/` |

Alle Dateien liegen **direkt in einem Ordner, ohne Unterordner**. So gehen beim Hochladen per Browser keine Ordner verloren.
| `ANLEITUNG.md` | diese Anleitung |

## 1. Bei GitHub veröffentlichen (einmalig, ca. 15 Minuten am Computer)

1. Konto auf https://github.com anlegen und **sofort die Zwei-Faktor-Anmeldung einschalten**
   (Settings → Password and authentication). Wer dein Konto übernimmt, könnte sonst den App-Code verändern.
2. **+ → New repository**, Name `haushaltsbuch`, **Public**, **Create repository**.
3. **uploading an existing file** → den **Inhalt** des entpackten Ordners hineinziehen
   (alle Dateien) → **Commit changes**.
4. Den Bauplan anlegen (Ordner mit Punkt am Anfang lassen sich per Ziehen nicht hochladen):
   **Add file → Create new file**, als Namen genau `.github/workflows/deploy.yml` eintippen,
   den Inhalt von `deploy.yml` hineinkopieren → **Commit changes**.
5. **Settings → Pages** → bei *Source* **GitHub Actions** wählen.
6. Reiter **Actions** öffnen: Dort läuft „Testen und veröffentlichen“ (ca. 3–5 Minuten).
   Grüner Haken = online unter `https://DEIN-NAME.github.io/haushaltsbuch/`.
   Roter Kreuz = ein Test ist fehlgeschlagen, es wird **nichts** veröffentlicht. Den Fehlertext kannst du mir schicken.

Hattest du Version 1 schon hochgeladen? Dann lösche im Repository die alte Datei `app.js`
und stelle unter Settings → Pages auf **GitHub Actions** um. Deine Daten auf dem iPhone werden automatisch übernommen.

## 2. Aufs iPhone (oder iPad)

1. Die Adresse in **Safari** öffnen → **Teilen → Zum Home-Bildschirm → Hinzufügen**.
2. Die App **vom Home-Bildschirm** öffnen und dort einrichten (Safari und App speichern getrennt).
3. Passwort wählen (mind. 10 Zeichen, am besten ein kurzer Satz) und den
   **Wiederherstellungsschlüssel** ausdrucken oder im Passwortmanager speichern.
4. Heutige Kontostände für Girokonto, Tagesgeld und Depot eintragen.

iPhone und iPad haben **getrennte Daten**. Übertragen geht nur per Sicherung, und die ersetzt alles auf dem Zielgerät.

## 3. Erinnerungen (Web-Apps dürfen keine geplanten Mitteilungen senden)

In der **Erinnerungen-App**:
- „Haushaltsbuch: Ausgaben eintragen“ → Datum + Uhrzeit 20:30 → **Wiederholen: Täglich**
- „Depotwert eintragen“ → 1. des nächsten Monats → **Wiederholen: Monatlich**

Die App selbst zeigt abends einen Hinweis, wenn heute noch nichts eingetragen ist, und am Monatsanfang den Monatsabschluss mit Depotwert.

## 4. Bedienung in Kürze

- **Antippen** einer Buchung: Details · **nach rechts wischen**: bearbeiten · **nach links wischen**: Löschen-Knopf, ganz durchwischen löscht sofort (mit Rückgängig)
- **Plus**: neue Buchung, oben deine Vorlagen und häufigsten Kategorien, „Aufteilen“ für Einkäufe über mehrere Kategorien
- **Budgets**: Ringe für den Monat, darunter die Monatsübersicht; Kategorie antippen für Ausnahme im Monat, Übertrag und Tagesrahmen
- **Menü (☰)**: Vermögen & Bilanz, Konten, Kategorien (Farbe und Symbol), Vorlagen, Regeln, Sicherung, Passwort, Hilfe

## 5. Updates

Neue Dateien bei GitHub hochladen (bestehende überschreiben). Tests und Versionsnummer laufen automatisch.
In der App erscheint oben **„Neue Version verfügbar – Aktualisieren“**. Vor dem Wechsel sichert die App deinen
Stand intern. Falls nach einem Update etwas nicht stimmt: Menü → Sicherung → „Stand vor dem letzten Update zurückholen“.

## 6. Regelmäßig sichern

Menü → **Sicherung & Export → Sicherung erstellen** → z. B. in iCloud Drive. Die Datei ist verschlüsselt.
Die App erinnert dich, wenn die letzte Sicherung über 30 Tage her ist.
