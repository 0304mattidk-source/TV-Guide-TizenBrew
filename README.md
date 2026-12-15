# TV Guide – Samsung Tizen 4.0

Dansk TV-guide til Samsung Smart TV, bygget som en **selvstændig Tizen Web App (.wgt)**. Appen er målrettet Samsung The Frame fra 2018 med Tizen 4.0.

Dette projekt er ikke et TizenBrew-modul. Det bruger TizenBrew Installer Desktop på Windows alene som installationsværktøj til den færdigbyggede WGT-fil.

## Funktioner

- Dansk kanaloversigt med kategorier fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv).
- EPG-programguide med lokal cache.
- Native Samsung AVPlay til live-streams, herunder HLS, når streamens codec og format understøttes af TV'et.
- Fjernbetjeningsnavigation og søgning.
- Mørkt Apple TV-inspireret brugerinterface.
- Kvalitetsindstilling for adaptiv afspilning og lydeffekter.

## Hvorfor AVPlay?

Samsung skelner mellem almindelig HTML5-video og AVPlay. AVPlay er Samsungs TV-afspiller-API til blandt andet adaptiv streaming. Appen indlæser derfor Samsungs `$WEBAPIS/webapis/webapis.js`, opretter et `application/avplayer`-objekt og bruger `webapis.avplay` til at åbne, forberede og afspille streamen.

Det betyder ikke, at alle streams nødvendigvis virker: TV'ets Tizen 4.0-afspiller skal understøtte den konkrete streamtype, videokodek, lydkodek og eventuelle DRM. Krypterede betalingsstreams kræver desuden den relevante DRM-licensintegration.

## Projektstruktur

```
config.xml                 Tizen-manifest (Tizen 4.0 / Samsung TV)
app/index.html             Appens startside + Samsung webapis.js
app/styles.css             Brugerflade
app/js/app.js              Kanalvisning, fjernbetjening og AVPlay
app/js/epg.js              Indlæsning og cache af programdata
data/epg.json              Kompakte EPG-data
icon.png                   Appikon (genereres fra icon.png.base64)
scripts/package-tizen.ps1  Lokal build og signering med Tizen Studio
```

## Byg og signér på Windows

Samsung TV kræver en signeret WGT. GitHub Actions kan kontrollere projektet, men kan ikke signere til dit TV uden adgang til din private certifikatprofil. Derfor foregår signeringen lokalt på din PC med Tizen Studio; certifikatets private nøgler skal ikke uploades til GitHub eller deles i chatten.

1. Kontrollér i Tizen Studio → **Package Manager → SDK Tools**, at **Web CLI** er installeret. Samsung angiver Web CLI som et krav til webapp-builds.\n2. Åbn Tizen Studio → **Tools → Certificate Manager**.
2. Kontrollér, at du har en Samsung TV-certifikatprofil, og notér profilens navn præcist.
3. Åbn PowerShell i projektmappen.
4. Kør:

```powershell
.\scripts\package-tizen.ps1 -ProfileName "DIT_CERTIFIKATPROFILNAVN"
```

Scriptet finder Tizen CLI, genskaber en ren build-mappe med kun appens runtime-filer, bygger webappen, pakker og signerer en WGT og kopierer den til:

```
release/TV-Guide-Tizen.wgt
```

Hvis Tizen Studio er installeret et andet sted end `C:\tizen-studio`, så sæt miljøvariablen `TIZEN_STUDIO` til installationsmappen eller sørg for, at `tizen.bat` er i PATH.

## Installer med TizenBrew Installer Desktop

1. Kontrollér, at TV'et stadig har Developer Mode slået til, og at Host PC IP peger på Windows-PC'ens IP-adresse.
2. Genstart TV'et efter ændring af Developer Mode-indstillinger.
3. Start **TizenBrew Installer Desktop** på Windows.
4. Vælg installation fra en lokal WGT-fil, og vælg `release/TV-Guide-Tizen.wgt`.
5. Når installationen er færdig, skal **TV Guide** kunne startes fra TV'ets Apps-liste.

Du skal ikke åbne TizenBrew-appen på TV'et eller tilføje et modul i Module Manager.

### Installation direkte fra GitHub

TizenBrew Installer Desktop kan også installere ud fra et GitHub-repository, når repositoryets seneste release indeholder en kompatibel WGT-fil. Denne kodebase udsender ikke en usigneret WGT som en færdig installationsfil: en WGT skal først signeres med din Samsung TV-certifikatprofil. Indtil en signeret WGT er lagt ved en GitHub Release, skal du vælge den lokale WGT-fil.

## Signering og certifikater

For Tizen 4.0 skal WGT'en være bygget med en certifikatprofil, som TV'et accepterer. TizenBrew Installers automatiske resignering er beskrevet til Tizen 7 og nyere; regn derfor ikke med, at Installer Desktop kan rette signaturen på en WGT til dette 2018-TV.

Hvis installationen afviser pakken med en signaturfejl, skal den bygges igen med den korrekte profil i Tizen Studio. Skift ikke appens `tizen:application id` eller package-id efter første installation, da det kan få TV'et til at behandle pakken som en anden app.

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

## GitHub Actions

**Validate Tizen TV app** kontrollerer manifestet, AVPlay-integrationen, JavaScript-syntaksen og EPG-dataene. Workflowet gemmer et ZIP-arkiv med Tizen Studio-projektets kildefiler. Det er ikke en signeret WGT og kan ikke installeres direkte på TV'et.
