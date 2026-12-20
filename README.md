<div align="center">

<img src="docs/tv-guide.svg" width="96" alt="TV Guide ikon">

# TV Guide

**Dansk programguide og live-TV til Samsung Tizen 4.0**

[![Latest release](https://img.shields.io/github/v/release/0304mattidk-source/TV-Guide-TizenBrew?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/releases)
[![License](https://img.shields.io/github/license/0304mattidk-source/TV-Guide-TizenBrew?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/blob/main/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/0304mattidk-source/TV-Guide-TizenBrew/total?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/0304mattidk-source/TV-Guide-TizenBrew/build.yml?style=for-the-badge&labelColor=0d1117)](https://github.com/0304mattidk-source/TV-Guide-TizenBrew/actions)

[**Funktioner**](#funktioner) · [**Installation**](#installation) · [**Brug**](#brug) · [**Kanaler og EPG**](#kanaler-og-epg) · [**Teknisk baggrund**](#teknisk-baggrund) · [**Live preview**](https://0304mattidk-source.github.io/TV-Guide-TizenBrew/)

</div>

---

<p align="center">
  <a href="https://0304mattidk-source.github.io/TV-Guide-TizenBrew/">
    <img src="docs/programguide.webp" width="100%" alt="TV Guide med danske kanaler, favoritter og en tidslinje over de næste to timers programmer">
  </a>
</p>

TV Guide er en dansk programguide og live-TV-app til Samsung The Frame (2018) og andre Samsung-TV med Tizen 4.0. Appen bygges som en **selvstændig Samsung Tizen Web App (`.wgt`)** og er ikke et TizenBrew-modul. TizenBrew Installer Desktop bruges kun til at hente og installere WGT-pakken.

> [!TIP]
> Du kan prøve appens brugerflade i browseren uden et TV: [Simuleret app](https://0304mattidk-source.github.io/TV-Guide-TizenBrew/).

---

## Funktioner

| | |
|---|---|
| 📺 **Kanaloversigt** | Danske kanaler sorteret i kategorier fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv) |
| 🗓️ **Programguide (EPG)** | Programdata med lokal cache på TV'et |
| ▶️ **AVPlay-afspiller** | Samsungs egen afspiller til live-streams, herunder HLS |
| 🎮 **Fjernbetjening** | Fuld navigation og søgning med TV-fjernbetjeningen |
| 🌙 **Mørkt design** | Apple TV-inspireret brugerflade |
| ⚙️ **Indstillinger** | Adaptiv billedkvalitet og lydeffekter |
| ⭐ **Favoritter** | Favoritter og senest sete gemmes lokalt |
| 🌍 **Internationale lister** | Vælg land øverst i kanallisten |

---

## Krav

- Samsung TV med **Tizen 4.0** (fx The Frame 2018)
- **Developer Mode** slået til på TV'et
- Windows-pc på samme netværk med [TizenBrew Installer Desktop](https://github.com/reisxd/TizenBrew)

---

## Installation

Projektet udgiver en WGT-pakke uden en privat certifikatprofil. Den er målrettet den ældre Developer Mode-installationsvej på Samsung TV før Tizen 7, som TizenBrew Installer Desktop bruger. Du behøver derfor ikke oprette et eget certifikat.

1. Slå **Developer Mode** til på TV'et.
2. Sæt **Host PC IP** til Windows-pc'ens lokale IP-adresse.
3. Genstart TV'et, hvis det beder om det.
4. Åbn **TizenBrew Installer Desktop** på Windows.
5. Vælg installation fra GitHub-repository.
6. Indtast `0304mattidk-source/TV-Guide-TizenBrew`.
7. Installer den seneste release, som indeholder `TV-Guide-Tizen.wgt`.

Du skal ikke åbne TizenBrew-appen på TV'et eller tilføje et modul i Module Manager.

> [!WARNING]
> **Status: ikke testet på fysisk TV.** Pakken er endnu ikke installeret på et Samsung The Frame (2018). TizenBrew-dokumentationen beskriver ældre TV-installationer og Tizen 7+-resignering forskelligt. Hvis TV'et eller Installer Desktop afviser pakken med en signaturfejl, så opret et issue med fejlteksten. Del aldrig certifikater eller adgangskoder.

### Lokal WGT-build på Windows

Du kan også bygge pakken lokalt uden Tizen Studio:

```powershell
.\scripts\package-tizen.ps1
```

Det opretter `release/TV-Guide-Tizen.wgt`. WGT er et ZIP-baseret Tizen Web App-format, hvor `config.xml` ligger i pakkens rod.

---

## Brug

### Fjernbetjening

| Knap | Handling |
|------|----------|
| ⬆️ ⬇️ ⬅️ ➡️ | Navigér mellem kategorier og kanaler |
| **OK / Enter** | Vælg kanal, kategori, søgning eller indstilling. Under afspilning pauser eller genoptager OK |
| **OK (hold 0,7 s)** | Tilføj eller fjern favorit |
| **CH+ / CH−** | Skift kanal |
| **Højre** | Vælg undertekster |
| **Pil op** | Åbn kanalmenu med programoplysninger, lydspor, streamdata, spoling og reservekilder |
| **Play / Pause** | Pause eller genoptag, hvor streamen understøtter det |
| **Back / Return** | Luk afspiller eller indstillinger |

Søgning åbnes først, når søgefeltet vælges med Enter. Funktionerne i kanalmenuen afhænger af stream og TV.

### Land og kanallister

- Vælg land øverst i den venstre liste.
- Under **Indstillinger → Kanaler** kan du slå den ekstra amerikanske musikliste fra. USA har stadig sin egen lokale musikkategori.
- Favoritter og senest sete vises for den aktive kanalliste.

### Afspilningsfejl og reservekilder

Ved afspilningsfejl forsøger appen igen efter en kort forsinkelse. Ved lydproblemer kan du vælge en anden kilde manuelt. Reservekilder tilføjes i kanalrepoet med én linje pr. kilde efter kanalens linje:

```
#backup https://example.org/live.m3u8
```

---

## Kanaler og EPG

**Kanaler.** Kanalnavne, streamadresser, logoer, EPG-ID'er, kategorier og rækkefølge kommer fra [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv). `categories.json` er den fælles sortering for kategorimenuen og kanaloversigten.

**Programguide.** EPG-filen hentes fra dette repository og caches lokalt på TV'et. Programdata matches på kanalernes præcise `epg_id`. Appen opfinder ikke programtitler ved løse navnematch, og kanaler uden match viser, at programinfo ikke er tilgængelig.

EPG opdateres automatisk hver dag kl. 03:25 UTC og kan startes manuelt under **Actions → Update EPG → Run workflow**. Dækningen afhænger af de aktuelle kilder.

**Internationale lister.** Data kommer fra [IPTV Nexus](https://dearbulut.github.io/iptv/). Workflowet *International TV lists* opdaterer grenen `countries` hver sjette time. Kun kilder markeret online, der bruger HTTPS og ikke kræver særskilte headers, indgår. Det bekræfter ikke dansk tilgængelighed.

---

## Teknisk baggrund

<details>
<summary><b>Videoafspilning</b></summary>

<br>

Appen indlæser Samsungs `$WEBAPIS/webapis/webapis.js` og bruger `webapis.avplay` sammen med et `application/avplayer`-objekt. AVPlay er Samsungs TV-afspiller-API til blandt andet adaptiv streaming.

Det betyder ikke, at alle streams nødvendigvis virker. TV'ets Tizen 4.0-afspiller skal understøtte den konkrete streamtype, video- og lydcodec samt eventuel DRM. Betalingsstreams med DRM kræver desuden den relevante licensintegration.

</details>

<details>
<summary><b>Projektstruktur</b></summary>

<br>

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

</details>

<details>
<summary><b>Automatisk GitHub Release</b></summary>

<br>

GitHub Actions kontrollerer manifestet, JavaScript-syntaksen, AVPlay-integrationen og EPG-dataene. Ved hver push til `main` bygges en WGT og udgives som en ny GitHub Release. TizenBrew Installer Desktop kan hente seneste release direkte fra repositoryet.

Pull requests og manuelle workflow-kørsler bygger en testpakke som artifact, men udgiver ikke en release.

</details>

<details>
<summary><b>Opdateringer uden pc</b></summary>

<br>

Installer den nye grundpakke én gang. Ved koldstart henter appen versionsoplysninger fra grenen `tv-updates`, som udgives efter en godkendt GitHub-build. En nyere kompatibel version af HTML, CSS og JavaScript anvendes automatisk, og Indstillinger viser den aktive version.

- **Sikkerhed:** Tilliden bygger på HTTPS og adgangskontrollen til dette repo. SHA-256 kontrollerer filens integritet, men er ikke en selvstændig signatur. Beskyt skriveadgangen til `main`, `tv-updates` og workflows.
- **Fallback:** Ved manglende net, ældre webmotor uden understøttelse, forkert hash eller fejl under opstart bruges den medfølgende version.
- **Begrænsninger:** Der skrives ikke ny WGT eller ændrede systemtilladelser til TV'et. Ændringer i `boot.js`, `config.xml`, ikoner og lokale mediefiler kan kræve en ny installation. Hent altid selve projektet fra `main`.

</details>

---

## Disclaimer

> [!IMPORTANT]
> TV Guide er en uafhængig klient og er ikke tilknyttet Samsung eller nogen af kanalerne. Appen hoster ikke streams eller medier, men afspiller offentligt tilgængelige kilder fra eksterne lister. Du er selv ansvarlig for, at din brug er i overensstemmelse med lokal lovgivning og kildernes vilkår.

---

## Licens

Projektet er udgivet under den licens, der fremgår af filen [LICENSE](LICENSE).

---

## Credits

- Kanaldata: [kanal-liste-iptv](https://github.com/0304mattidk-source/kanal-liste-iptv)
- Internationale lister: [IPTV Nexus](https://dearbulut.github.io/iptv/)
- Installation: [TizenBrew](https://github.com/reisxd/TizenBrew)
- Badges: [Shields.io](https://shields.io)
