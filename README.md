# <img src="static/workflow.png" alt="" width="44"> WorkFlow

Svensk schemakalender för Unraid och Docker. Importera ett månadsschema från Medvind, granska arbetspass och följ arbetstid, övertid och frånvaro. Schemat sparas på din egen server.

**Förhandsversion.** Källor till Skatteverkets regler finns i appen. Beräkning av reseavdrag och export av deklarationsunderlag återstår.

[MIT-licens](LICENSE) · [Unraid-mall](unraid/workflow.xml) · [Installationsskript](install-unraid.sh) · [Docker-avbild](https://github.com/Jfb3rg/Workflow/pkgs/container/workflow)

## Installera på Unraid

### 1. Kopiera kommandot

Öppna **Terminal** i Unraid. Klistra in kommandot och tryck på **Enter**.

```bash
(f=$(mktemp) && trap 'rm -f -- "$f"' EXIT && curl -qfsS --max-time 45 https://raw.githubusercontent.com/Jfb3rg/Workflow/defdecc2d9a5a76b3a676968478af0f39b11f931/install-unraid.sh -o "$f" && echo "a1fa1a2fea1f36983df65998adb641605255f154f2528ccf9a058b1a99c68b1c  $f" | sha256sum -c - && bash "$f")
```

Skriptet förbereder en ny installation. Det kontrollerar Docker och porten, lägger till mallen och skapar en tom datamapp. Det stannar om mallen eller datamappen redan finns. Om porten är upptagen kan du byta slutet av kommandot från `bash "$f")` till exempelvis `bash "$f" 8877)`.

### 2. Installera containern

När du ser **Klart!**, öppna **Docker → Add Container**. Välj **workflow** under **Template**. Kontrollera fälten och välj **Apply → Done**.

| Fält | Standardvärde |
| --- | --- |
| Repository | `ghcr.io/jfb3rg/workflow:latest` |
| Webbport | `8717` |
| Data | `/mnt/user/appdata/workflow` |

### 3. Öppna WorkFlow

Klicka på WorkFlow-ikonen under **Docker** och välj **WebUI**. Öppna via serverns IP-adress. Välj ett unikt lösenord direkt. Den första besökaren kan skapa lösenordet. Använd bara ett betrott lokalt nät eftersom webbgränssnittet körs över HTTP. Öppna inte porten mot internet.

## Uppdatering och säkerhetskopia

Hämta en kopia via **Inställningar → Hämta säkerhetskopia** före uppdatering. Skydda kopian som ditt schema. Den innehåller även lösenordshashen för nätverksversionen. Välj **Check for Updates** under Docker i Unraid och uppdatera WorkFlow. Behåll mappningen av Data. Efter omstart loggar du in igen.

För återställning, stoppa containern, flytta undan den befintliga databasen och lägg kopian som `workflow.sqlite` i datamappen. Kontrollera att användaren med UID 1000 har skrivrättighet. Starta sedan containern.

## Lokal utveckling med Docker Compose

Kör `./start.sh` och öppna http://127.0.0.1:8717 på samma dator. Compose använder bara datorns loopback-adress och stänger av inloggningen för den lokala utvecklingsmiljön. Behåll den bindningen när `WF_LAN=0`. Stoppa med `docker compose down`. Databasen finns kvar i `data/workflow.sqlite`.

Lägg till turer i **Turer & koder**. Under **Kalender** kan du registrera och bekräfta pass, ändra tider, ange raster och registrera frånvaro. Översikten visar bekräftad arbetstid. Avdragsberäkning är inte aktiverad.

## Skatteverkets källor

I **Deklaration** finns direktlänkar för 2.1 (arbetsresor och skiftarbete) och 2.2 (tjänsteresor och traktamente). Välj inkomstår för att se eventuell årsspecifik broschyr. För 2026 öppnas SKV 354 på sidan 11 i PDF-läsare som stöder sidlänkar. Skatteverkets webbsidor uppdateras löpande, så kontrollera vilket år beloppen gäller. Länkarna öppnas i en ny flik och innehåller inga schemauppgifter.

Under **Inställningar → Profil** är **Inget traktamente** förvalt. Ändra vid behov och välj **Spara profil**. Förvalet visas under 2.2 och påverkar inte registrerade pass.

## Importera schema

**Importera schema** läser en textbaserad månadskalender från Medvind. Kontrollera perioden, raderna och summeringen i förhandsgranskningen. Endast arbetspass hamnar i listan att bekräfta. Appen lägger bara till valda poster och skriver inte över tidigare pass. Originalfilen sparas inte. Du kan ångra den senaste ändringen under Inställningar medan fliken är öppen.

- Ett nattpass hör till startdagen. Slutet visas också på nästa dag. Ledig innebär att inget nytt pass börjar den dagen.
- Bara Ar och ÖT i en importerad tidsrad är arbetstid. Ra är rast. Tb är timbank, Ko är komp och Sj är sjukfrånvaro, oavsett vaktnummer. De tre koderna syns i kalendern, filtren och en separat del av summeringen. De ökar varken arbetstid, övertid, antalet arbetspass eller antalet nattpass. Inget saldo ändras.
- Kontrakterad tid och periodens saldo visas som referensvärden från Medvind. De är separata från summeringen av arbetade tider.
- I kalendern visar **Summering för urvalet** fördelningen. Klicka på ett pass och öppna **Visa tidsrader** för att se delarna. Ändrar du koden eller arbetstiden manuellt behålls originalraderna som referens.
- Okända koder, avbrott mellan tidsrader, flera vaktnummer i samma ruta och tomma datum markeras för granskning. Upplägget för andra utskriftsformat kan skilja sig åt.

Även enkla PDF-filer med en rad per pass stöds, exempelvis `2026-12-20 000123 21:00-05:30 30`. Sista talet är rast i minuter. Utan det används turens rast eller noll. Granska resultatet och rader som inte kunde tolkas före importen. Skannade scheman stöds inte.

## Bygge och tester

GitHub Actions testar och bygger efter ändringar på main. Avbilden publiceras med både commit-id och `latest`. Docker bygger gränssnittet från källkoden och installerar beroenden från låsfilerna.

Kör `python3 -m unittest discover -s tests` för schematolkning och installation. För webbläsarprov används Playwright med Chromium och en separat tom testcontainer som publicerar port 8717 på 127.0.0.1:18717. Kör `python3 tests/smoke.py` mot den tillfälliga containern. Testet skapar ett tillfälligt lösenord och fiktiva pass.

## Licens

WorkFlow ges ut under [MIT](LICENSE). Installationsskriptet är anpassat från [KronSynq](https://github.com/Jfb3rg/KronSynq). Licenserna för Lucide och Inter följer med det byggda gränssnittet.
