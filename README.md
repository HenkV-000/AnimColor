# AnimColor

AnimColor is een zelfstandige webanimatie van de color-cart werkwijze. De pagina toont hoe operators met een unieke kleur- en symboolcombinatie picken via acht Modula VLM's en Smart Monitors.

## Simulatie

- Vier VLM's staan boven en vier onder een centrale wandelgang.
- Het Smart Monitor-scherm staat boven de werkopening voor de lades. Alleen het scherm krijgt de karkleur, met contrasterende tekst.
- Vier karidentiteiten gebruiken telkens een andere kleur en symbool.
- Alleen de vergrote karren zijn zichtbaar; operatorsfiguren zijn uit de animatie verwijderd.
- Operators starten links; na elke twee bevestigde picks kan een volgende operator starten.
- Alleen vrije VLM's met een pick voor een kar tonen die kar op de Smart Monitor.
- Taken voor bezette VLM's wachten en verschijnen automatisch na de positiescan.
- Elke operator volgt de vaste route 01 → 02 → 03 → 04 → 08 → 07 → 06 → 05 en stopt alleen bij toegewezen taken.
- Na de laatste pick vertrekt de volle kar links uit beeld. Daarna blijven nieuwe operators instromen.

De bediening biedt pauze, herstart en een snelheid van 0,5× tot 2×. Bij een systeemvoorkeur voor verminderde beweging start de animatie gepauzeerd.

De pagina is beschikbaar in het Engels (EN), Nederlands (NL) en Italiaans (IT) via de taaldropdown. Engels is de standaardtaal. Wisselen van taal vertaalt ook bestaande monitor- en gebeurtenisteksten zonder de simulatie te herstarten.

## Lokaal bekijken

Er zijn geen runtime-dependencies of een buildstap. Start vanuit de projectmap een loopback-only webserver:

```bash
python3 -m http.server 8080 --bind 127.0.0.1
```

Open daarna `http://127.0.0.1:8080` in een moderne browser.

## Controleren

```bash
npm run check
npm test
```

De tests gebruiken de ingebouwde Node.js testrunner en controleren onder meer VLM-reserveringen, wachtende taken, gespreide starts, meerdere gelijktijdige karkleuren en de langdurige oneindige stroom.

## Bestanden

- `index.html`: semantische pagina-opbouw en bediening.
- `styles.css`: responsieve vormgeving en CSS-animaties.
- `simulation.js`: deterministisch model voor routes, taken, reserveringen en operators.
- `i18n.js`: vertalingen voor Engels, Nederlands en Italiaans.
- `app.js`: rendering, taalwissel en koppeling met de browser.
- `tests/simulation.test.js`: automatische modeltests.
- `tests/i18n.test.js`: dekking van vertalingen en taalneutrale gebeurtenissen.
