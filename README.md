# TV Guide – Samsung TV / TizenBrew

Dansk TV-guide til Samsung TV med TizenBrew. Denne første version er lavet til at afprøve brugerfladen, kategori-navigationen, kanallisterne og EPG-data på TV'et.

Brugerfladen bruger et mørkt glasdesign, kategori-menu i venstre side, kompakte kanallinjer, programtidslinje og fjernbetjeningsnavigation.

## Installation af guide-modulet

1. Åbn TizenBrew på dit Samsung TV.
2. Åbn **Module Manager**.
3. Vælg **Add GitHub Module**.
4. Indtast:

```
0304mattidk-source/TV-Guide-TizenBrew@main
```

5. Gå tilbage til TizenBrew-startsiden, og åbn **TV Guide**.

Modulet er en hostet webapp i TizenBrew. Det er ikke en selvstændig Samsung `.wgt` eller `.tpk`-app.

## Vigtigt om live-afspilning

TizenBrew's hostede app-moduler får ikke direkte adgang til Samsungs `tizen`- og `webapis`-API'er. Derfor kan dette modul ikke kalde Samsungs AVPlay direkte.

Samsung dokumenterer, at almindelig HTML5-video ikke understøtter adaptive streaming-formater som HLS/DASH; AVPlay er den relevante API til sådanne streams. Vores kanalliste bruger hovedsageligt HLS/DASH-streams.

**Resultat:** Denne TizenBrew-version kan vise kanaloversigten og EPG-programmerne, men live-afspilning er ikke aktiveret i denne udgave. En fuld IPTV-afspiller kræver en separat, signeret Samsung Tizen-app med AVPlay-adgang. Denne begrænsning er bevidst vist i afspilleren i stedet for at lade som om en stream afspilles.

## Kanaler

Kanalnavne, streamadresser, logoer, EPG-ID'er, kategorier og rækkefølgen kommer fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv).

Appen læser `categories.json` som den fælles sortering til både kategorimenuen og kanaloversigten. Den viser én samlet, rullende liste med kategorioverskrifter – der er ingen ekstra "Alle kanaler"-kategori. Indstillinger ligger nederst i samme rullende kategorimenu.

## EPG / programguide

EPG-pipelinen samler danske programdata fra:

- Allente Danmark (`allente.dk`)
- Pluto TV Danmark (`pluto.tv`)

Workflowet matcher programkilderne mod kanalernes præcise fjerde felt (`epg_id`) og skriver kompakte data til `data/epg.json`. Det opfinder ikke programtitler og tildeler ikke programdata ved et løst navnematch.

Den senest kontrollerede EPG-fil indeholdt **111 matchede kanaler og 4.731 programmer**. Dækningen afhænger af kildernes aktuelle kanaludbud; kanaler uden et match viser "Programinfo ikke tilgængelig". TV 2 Kosmopol får ikke tildelt programdata uden et faktisk match.

EPG opdateres automatisk hver dag kl. 03:25 UTC og kan startes manuelt under **Actions → Update EPG → Run workflow**.

Appen indlæser EPG gennem `app/js/epg.js` og gemmer en lokal kopi i TV'ets browserlager, så programoversigten kan vises, når forbindelsen midlertidigt er væk.

## Fjernbetjening

- Piletaster: navigér mellem kategorier og kanaler.
- Enter / OK: vælg kanal, kategori, søgning eller indstilling.
- Back / Return: luk afspiller eller indstillinger.
- Søgning åbnes først, når søgefeltet vælges med Enter.

## Indstillinger

- Billedkvalitet: gemmer en præference for den kommende native afspiller. Denne indstilling ændrer ikke kvaliteten i den nuværende TizenBrew-webvisning.
- Lydeffekter: kan slås til og fra.
- Programguide: viser EPG-status og kan hente seneste data.

## GitHub Actions

- **Validate and package** kontrollerer modulmanifest, appfiler og EPG-data og gemmer en ZIP-artifact af TizenBrew-modulet.
- **Update EPG** opdaterer programdata og lægger kun en ny fil ind, når den har gyldige, matchede programmer.

## Næste tekniske trin

En fuld TV-afspiller med AVPlay skal pakkes som en Samsung Tizen `.wgt`-app og signeres til TV'et. Det er en anden installationsform end TizenBrew's hostede app-modul. Der skal bruges en Samsung-udviklercertifikatprofil, som passer til dit TV, før den native udgave kan installeres.
