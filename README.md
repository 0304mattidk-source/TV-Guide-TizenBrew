# TV Guide – Samsung Tizen 4.0

Dansk programguide og live-TV-app til Samsung The Frame fra 2018 med Tizen 4.0.

Appen bygges som en **selvstændig Samsung Tizen Web App (.wgt)**. Den er ikke et TizenBrew-modul. TizenBrew Installer Desktop på Windows bruges kun til at hente og installere WGT-pakken.

## Funktioner

- Dansk kanaloversigt med kategorier fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv).
- EPG-programguide med lokal cache.
- Samsungs AVPlay-afspiller til live-streams, herunder HLS, når TV'ets Tizen 4.0-afspiller understøtter streamens format og codecs.
- Fjernbetjeningsnavigation og søgning.
- Mørkt Apple TV-inspireret brugerinterface.
- Indstillinger for adaptiv billedkvalitet og lydeffekter.

## Videoafspilning

Appen indlæser Samsungs `$WEBAPIS/webapis/webapis.js` og bruger `webapis.avplay` sammen med et `application/avplayer`-objekt. AVPlay er Samsungs TV-afspiller-API til blandt andet adaptiv streaming.

Det betyder ikke, at alle streams nødvendigvis virker. TV'ets Tizen 4.0-afspiller skal understøtte den konkrete streamtype, video- og lydcodec samt eventuel DRM. Betalingsstreams med DRM kræver desuden den relevante licensintegration.

## Projektstruktur

```
config.xml          Tizen-manifest (Samsung TV / Tizen 4.0)
app/index.html      Appens startside + Samsung webapis.js
app/styles.css      Brugerflade
app/js/app.js       Kanalvisning, fjernbetjening og AVPlay
app/js/epg.js       Indlæsning og cache af programdata
data/epg.json       Kompakte EPG-data
icon.png            TV-appens ikon
scripts/            EPG- og buildværktøjer
```

## Installation uden selv at oprette et certifikat

Dette projekt udgiver en WGT-pakke uden en privat certifikatprofil. Den er målrettet den ældre Developer Mode-installationsvej på Samsung TV før Tizen 7, som TizenBrew Installer Desktop bruger. TizenBrew Installer beskriver separat automatisk resignering til Tizen 7 og nyere; derfor bruger vi ikke den nyere Samsung-login-/certifikatflow til dit Tizen 4.0-TV.

1. Slå **Developer Mode** til på TV'et.
2. Sæt **Host PC IP** til Windows-PC'ens lokale IP-adresse.
3. Genstart TV'et, hvis det beder om det.
4. Åbn **TizenBrew Installer Desktop** på Windows.
5. Vælg installation fra GitHub-repository.
6. Indtast:

   `0304mattidk-source/TV-Guide-TizenBrew`

7. Installer den seneste release, som indeholder `TV-Guide-Tizen.wgt`.

Du skal ikke åbne TizenBrew-appen på TV'et eller tilføje et modul i Module Manager.

**Vigtigt:** TizenBrew-dokumentationen beskriver ældre TV-installationer og Tizen 7+-resignering forskelligt, men vi har endnu ikke gennemført en fysisk installation af netop denne WGT på dit The Frame. Hvis TV'et eller Installer Desktop afviser pakken med en signaturfejl, skal vi bruge fejlteksten til at vælge næste installationsvej. Det er ikke nødvendigt at dele certifikater eller adgangskoder her.

## Lokal WGT-build på Windows

Du kan også lave samme WGT lokalt uden Tizen Studio:

```powershell
.\scripts\package-tizen.ps1
```

Det opretter:

```
release/TV-Guide-Tizen.wgt
```

WGT er et ZIP-baseret Tizen Web App-format, hvor `config.xml` ligger i pakkens rod.

## Automatisk GitHub Release

GitHub Actions kontrollerer manifestet, JavaScript-syntaksen, AVPlay-integrationen og EPG-dataene. Ved hver push til `main` bygges en WGT og udgives som en ny GitHub Release. TizenBrew Installer Desktop kan hente seneste release direkte fra repositoryet.

Pull requests og manuelle workflow-kørsler bygger også en testpakke som artifact, men udgiver ikke en release.

## Kanaler

Kanalnavne, streamadresser, logoer, EPG-ID'er, kategorier og rækkefølge kommer fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv). `categories.json` er den fælles sortering for kategorimenuen og kanaloversigten.

## EPG / programguide

EPG-filen hentes fra dette repository og caches lokalt på TV'et. Programdata matches på kanalernes præcise `epg_id`; appen opfinder ikke programtitler ved løse navnematch.

EPG-workflowet opdaterer data automatisk hver dag kl. 03:25 UTC og kan startes manuelt under **Actions → Update EPG → Run workflow**. Dækningen afhænger af de aktuelle kilder; kanaler uden et match viser, at programinfo ikke er tilgængelig.

## Fjernbetjening

- Piletaster: navigér mellem kategorier og kanaler.
- Enter / OK: vælg kanal, kategori, søgning eller indstilling.
- Back / Return: luk afspiller eller indstillinger.
- Play/Pause: pause eller genoptag afspilning, hvor streamen understøtter det.
- Søgning åbnes først, når søgefeltet vælges med Enter.
