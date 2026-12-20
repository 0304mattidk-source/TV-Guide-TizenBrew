# TV Guide – Samsung Tizen 4.0

[![Latest release](https://img.shields.io/github/v/release/0304mattidk-source/TV-Guide-TizenBrew?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/releases)
[![License](https://img.shields.io/github/license/0304mattidk-source/TV-Guide-TizenBrew?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/blob/main/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/0304mattidk-source/TV-Guide-TizenBrew/total?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/releases)

Dansk programguide og live-TV-app til Samsung The Frame fra 2018 med Tizen 4.0.

Appen bygges som en **selvstændig Samsung Tizen Web App (.wgt)**. Den er ikke et TizenBrew-modul. TizenBrew Installer Desktop på Windows bruges kun til at hente og installere WGT-pakken.

Du kan se en forhåndsvisning af appens ui her [Simuleret app](https://0304mattidk-source.github.io/TV-Guide-TizenBrew/).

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

## TV-betjening fra build 68

- Vælg land øverst i venstre liste. Under Indstillinger → Kanaler kan du slå den ekstra amerikanske musikliste fra. USA har stadig sin egen lokale musikkategori.
- Hold OK i 0,7 sekund på en kanal for at tilføje eller fjerne en favorit. Favoritter og senest sete gemmes lokalt og vises for den aktive kanalliste.
- CH+/CH− skifter kanal. OK pauser eller fortsætter. Højre vælger undertekster. Pil op åbner kanalmenuen med programoplysninger, lydspor, streamdata, spoling og eventuelle reservekilder. Funktionerne afhænger af stream og TV.
- Ved afspilningsfejl forsøger appen igen med en kort forsinkelse. Du kan vælge en anden kilde manuelt ved lydproblemer. Tilføj eventuelt en linje med `#backup https://example.org/live.m3u8` efter kanalens linje i kanalrepoet. Brug én linje pr. reservekilde.
- Internationale data kommer fra [IPTV Nexus](https://dearbulut.github.io/iptv/). Workflowet International TV lists opdaterer grenen countries hver sjette time. Kun kilder markeret online, der bruger HTTPS og ikke kræver særskilte headers, indgår. Dette bekræfter ikke dansk tilgængelighed.

### Opdateringer uden pc

Installer den nye grundpakke én gang. Ved koldstart henter appen versionsoplysninger fra grenen tv-updates, som udgives efter en godkendt GitHub-build. En nyere kompatibel version af HTML, CSS og JavaScript anvendes automatisk. Indstillinger viser den aktive version. Tilliden bygger på HTTPS og adgangskontrollen til dette repo. SHA-256 kontrollerer filens integritet, det er ikke en selvstændig signatur. Beskyt skriveadgangen til main, tv-updates og workflows.

Ved manglende net, ældre webmotor uden understøttelse, forkert hash eller fejl under opstart bruges den medfølgende version. Der skrives ikke ny WGT eller ændrede systemtilladelser til TV'et. Ændringer i boot.js, config.xml, ikoner og lokale mediefiler kan kræve en ny installation. Hent altid selve projektet fra main.
