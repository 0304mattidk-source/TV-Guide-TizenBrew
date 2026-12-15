# TV Guide – Samsung TV / TizenBrew

Dansk TV-guide til Samsung TV med TizenBrew. Appen er bygget som en TizenBrew **application module** med mørkt glasdesign, kategorier i venstre side, kompakte kanallinjer, programtidslinje og fjernbetjeningsnavigation.

## Installation på TV'et

1. Åbn TizenBrew på dit Samsung TV.
2. Åbn **Module Manager**.
3. Vælg **Add GitHub Module**.
4. Indtast:

```
0304mattidk-source/TV-Guide-TizenBrew@main
```

5. Gå tilbage til TizenBrew-startsiden, og åbn **TV Guide**.

Modulet er en webapp, som TizenBrew henter fra GitHub. Det er ikke en selvstændig Samsung `.wgt` eller `.tpk`-app. Du skal derfor ikke signere denne webapp med et Samsung-certifikat.

## Kanaler

Kanalnavne, streamadresser, logoer, EPG-ID'er, kategorier og rækkefølgen kommer fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv). Appen læser `categories.json` som den fælles sortering til både kategorimenuen og kanaloversigten. Den viser én samlet, rullende liste med kategorioverskrifter – der er ingen ekstra "Alle kanaler"-kategori.

## EPG / programguide

EPG-pipelinen samler danske programdata fra:

- Allente Danmark (`allente.dk`)
- Pluto TV Danmark (`pluto.tv`)

Workflowet matcher programkilderne mod kanalernes præcise fjerde felt (`epg_id`) og skriver kompakte data til `data/epg.json`. Det opfinder ikke programtitler og tildeler ikke programdata ved et løst navnematch.

Den senest kontrollerede EPG-fil indeholdt 111 matchede kanaler og 4.731 programmer. Dækningen afhænger af kildernes aktuelle kanaludbud; kanaler uden et match viser "Programinfo ikke tilgængelig". TV 2 Kosmopol får ikke tildelt programdata uden et faktisk match.

EPG opdateres automatisk hver dag kl. 03:25 UTC og kan startes manuelt under **Actions → Update EPG → Run workflow**.

Appen indlæser EPG gennem `app/js/epg.js` og gemmer en lokal kopi i TV'ets browserlager, så programoversigten kan vises, når forbindelsen midlertidigt er væk.

## Fjernbetjening

- Piletaster: navigér mellem kategorier og kanaler.
- Enter / OK: vælg kanal, kategori, søgning eller indstilling.
- Back / Return: luk afspiller eller indstillinger.
- Play/Pause og Stop: styr afspilningen, når fjernbetjeningen sender medietasterne.

## Afspilning og kvalitet

På Samsung TV bruges Samsungs AVPlay API til live-streams. Kvalitetsindstillingen vælger start-bitrate-præference for adaptive streams: højeste, auto/gennemsnit eller laveste. AVPlay kan ikke tvinge en udbyder til at levere en bestemt opløsning; det afhænger af streamens egne kvalitetsniveauer.

Browserafspilning på PC er kun en hjælp til at kontrollere brugerfladen. Den efterligner ikke TV'ets AVPlay-afspiller.

## GitHub Actions

- **Validate and package** kontrollerer manifest, appfiler og EPG-data og gemmer en ZIP-artifact af TizenBrew-modulet.
- **Update EPG** opdaterer programdata og lægger kun en ny fil ind, når den har gyldige, matchede programmer.

## Bemærk

Dette er den første TV-testversion. TizenBrew kan hente og åbne appmodulet, men hver enkelt stream skal stadig testes på dit TV. Formater, tilgængelighed, netværk og udbyderbegrænsninger kan betyde, at enkelte kanaler ikke kan afspilles.
