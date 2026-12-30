# <img src="static/workflow.png" alt="" width="44"> WorkFlow

Svensk schemakalender för Unraid och Docker. Importera ett månadsschema från Medvind, granska arbetspass och följ arbetstid, övertid och frånvaro. Schemat sparas på din egen server.

**Förhandsversion.** För inkomståren 2026 och 2027 finns belopp inlagda. Du kan lägga till fler år, granska arbetsresor och inrikes tjänsteresor samt hämta ett preliminärt underlag som PDF.

[MIT-licens](LICENSE) · [Unraid-mall](unraid/workflow.xml) · [Installationsskript](install-unraid.sh) · [Docker-avbild](https://github.com/Jfb3rg/Workflow/pkgs/container/workflow)

## Installera på Unraid

### 1. Kopiera kommandot

Öppna **Terminal** i Unraid. Klistra in kommandot och tryck på **Enter**.

```bash
(f=$(mktemp) && trap 'rm -f -- "$f"' EXIT && curl -qfsS --max-time 45 https://raw.githubusercontent.com/Jfb3rg/Workflow/0cf9e17d2b427fe6ce2b20e0660198e00fd1154c/install-unraid.sh -o "$f" && echo "c6487e380eece543c5b43f1884144d3992672de1b38a0921f05133a6f7ada2de  $f" | sha256sum -c - && bash "$f")
```

Skriptet förbereder en ny installation. Det kontrollerar Docker och porten, lägger till mallen och skapar en tom datamapp. Det stannar om mallen eller datamappen redan finns. Om porten är upptagen kan du byta slutet av kommandot från `bash "$f")` till exempelvis `bash "$f" 8877)`.

### 2. Installera containern

När du ser **Klart!**, öppna **Docker → Add Container**. Välj **workflow** under **Template**. Kontrollera fälten och välj **Apply → Done**.

| Fält | Standardvärde |
| --- | --- |
| Repository | `ghcr.io/jfb3rg/workflow:latest` |
| Webbport | `8717` |
| Data | `/mnt/user/appdata/workflow` |
| Säkerhetskopior (valfritt) | Välj en privat, skrivbar mapp på servern |

### 3. Öppna WorkFlow

Klicka på WorkFlow-ikonen under **Docker** och välj **WebUI**. Öppna via serverns IP-adress. Välj ett unikt lösenord direkt. Den första besökaren kan skapa lösenordet. Använd bara ett betrott lokalt nät eftersom webbgränssnittet körs över HTTP. Öppna inte porten mot internet.

## Uppdatering och säkerhetskopior

Hämta en kopia via **Inställningar → Hämta säkerhetskopia** före uppdatering. Välj **Check for Updates** under Docker i Unraid och uppdatera WorkFlow. Behåll mappningen av Data. Efter omstart loggar du in igen.

### Välj egen backupmapp i Unraid

1. Öppna **Docker → workflow → Edit**. Välj en privat mapp under **Säkerhetskopior (valfritt)**, gärna på en annan disk. Mappen behöver vara skrivbar för UID 1000.
2. Om du redan installerat WorkFlow och fältet saknas, välj **Add another Path, Port, Variable, Label or Device → Path**. Ange namnet **Säkerhetskopior**, skriv `/backup` under **Container Path** och välj din mapp under **Host Path**. Välj **Read/Write**. Låt den befintliga mappningen för Data vara kvar.
3. Klicka på **Apply** och öppna WorkFlow igen. Gå till **Inställningar → Säkerhetskopior → Mapp och schema**. Välj **Unraid · /backup**, tryck på **Kontrollera mapp** och spara. Testet skriver, läser och tar bort en tillfällig fil.
4. Välj **Skapa kopia nu** och kontrollera att filen hamnat i rätt mapp. **Hämta säkerhetskopia** laddar i stället ned en aktuell kopia till din enhet.

Utan egen mapp används `backups` under Data. WorkFlow väljer en ansluten `/backup` vid start om du inte redan sparat ett mappval. Om din valda mapp senare saknas avbryts kopieringen. WorkFlow använder en dold markörfil för att känna igen den externa mappen. Om du byter mapp, kontrollera och spara valet igen. Du kan också själv välja **Datamappen · backups** för att gå tillbaka. Äldre kopior flyttas inte.

### Automatiska kopior

Som standard sparas en kopia om dagen kl. 03.00 svensk tid när det finns sparade uppgifter. Om containern startar senare samma dag görs kopieringen vid start. Webbläsaren kan vara stängd. Vid fel försöker appen på nytt efter tio minuter. Du kan ändra tiden, stänga av automatiken eller behålla 1–365 automatiska kopior. Standard är 30.

När en ny automatisk kopia har kontrollerats rensas äldre automatiska kopior för samma installation i den valda mappen. Manuella kopior och skyddskopior lämnas kvar. Filerna är okrypterade SQLite-kopior med privata uppgifter och i nätverksversionen även lösenordshash. Förvara dem skyddat.

### Återställ i appen

Välj **Inställningar → Säkerhetskopior → Återställ**. Välj en serverkopia eller en betrodd WorkFlow-fil från din enhet (högst 32 MB). Granska filnamn och antal poster innan du väljer **Återställ nu**. Appen skapar först en skyddskopia i vald mapp. Skulle det misslyckas avbryts återställningen. Kalender, turer, profil och årsunderlag återställs. Nuvarande inloggning och backupinställningar behålls.

Vid en nyinstallation med tom datamapp skapar du först ett lösenord och återställer sedan dina uppgifter i appen. Ha kvar originalkopian tills du har kontrollerat resultatet.

## Lokal utveckling med Docker Compose

Kör `./start.sh` och öppna http://127.0.0.1:8717 på samma dator. Compose använder bara datorns loopback-adress och stänger av inloggningen för den lokala utvecklingsmiljön. Behåll den bindningen när `WF_LAN=0`. Stoppa med `docker compose down`. Databasen finns kvar i `data/workflow.sqlite`.

För en egen backupmapp med Compose, kör `BACKUP_PATH=/absolut/sökväg ./start.sh` med en befintlig skrivbar mapp. Ange samma variabel vid nästa start.

## Schema och inkorg

Bannern visar ditt pågående eller nästa pass, även över midnatt. Tryck på passet för att öppna det. Bilden av vägen visas från start. Bildknappen växlar till en kompakt rad med samma uppgifter. Valet sparas i webbläsaren.

Under **Schema** kan du bläddra mellan månader, växla till vecka och trycka på en dag för att se pass eller lägga till ett nytt. **Filter och lista** öppnar den detaljerade kalendern. Du hittar årsdiagrammet och preliminära avdrag under schemat.

**Inkorg** gäller den valda månaden. På mobilen når du den via menyn längst ned. Orange markeringar visar vilka dagar du behöver granska. Pass med exempelvis ändrade tider jämfört med en sparad tur, övertid, delvis frånvaro eller flera pass på samma dag granskar du var för sig. Klockan visar obekräftade pass även från andra öppna år.

Kontrollera passen under **Visa lista**. Om de stämmer kan du bekräfta alla i den gruppen med ett tryck. Du kan ångra senaste ändringen i inkorgen så länge fliken är öppen. Resor bekräftas separat. Välj **Granska sparade turer** för att gå igenom färdiga reseförslag tillsammans. I inkorgen visas förslag för vald månad och under **Årsunderlag** för hela året.

## Skatteregler för ett nytt år

Öppna **Inställningar → Skatteregler → Lägg till inkomstår**. Välj exempelvis 2028. Skriv in beloppen eller välj **Kopiera föregående års belopp**. Kontrollera milersättning, årsgräns, hel dag, halv dag och nattschablon mot Skatteverket. Lägg gärna in årets HTTPS-länkar, en per rad.

Markera att du kontrollerat beloppen och villkoren och välj **Spara år**. Om rutan är tom sparas ett utkast och inga avdrag summeras för året. Ändrade belopp räknar om öppna underlag för det året. Ett låst år behåller beloppen och källänkarna som sparades vid låsningen. Egna inställningar ingår i den lokala säkerhetskopian.

> [!IMPORTANT]
> Ändringar i själva lagstiftningen eller beräkningsmetoden kan fortfarande kräva en programuppdatering.

## Resor och deklaration

Under **Inställningar → Mina arbetsresor** anger du vanliga enkelresor, färdsätt, avstånd och eventuell tidsvinst eller biljettkostnad. Spara profilen. Nya turer och egna pass får uppgifterna som förslag. Du kan anpassa dem på turen och sedan för ett enskilt pass. Ett ändrat förval påverkar inte bekräftade resor.

1. Öppna **Turer → Ny tur → Resor och avstånd**. Ange de vanliga resorna för vaktnumret. Du kan fylla i dem även för en befintlig tur.
2. Bekräfta arbetspasset när du har kontrollerat tiderna. Öppna **Årsunderlag** och välj år och månad. Välj ett pass för att granska de faktiska resorna. Återkommande resor med färdiga uppgifter kan markeras tillsammans under **Granska sparade turer**.
3. Kontrollera 2.1 och 2.2 var för sig. Spara med **Bekräfta resor**. Om du ändrar passets tider, kod, datum eller tur behöver du bekräfta resorna på nytt. Ändringar i turregistret lämnar redan bekräftade resor orörda.
4. Välj **Hämta PDF** för ett lokalt underlag med månadsbelopp, beräkningar per arbetspass och klickbara källor. Du kan låsa avslutade år och låsa upp dem igen.

**2.1 Arbetsresor** gäller egen bil eller kollektivtrafik. Ange bara faktiska enkelresor. En tur och retur över midnatt är två enkelresor. Om du har periodkort måste du själv fördela kostnaden utan dubbelräkning. Kontrollera tidsvinsten per skift. Summan före årsgränsen och det möjliga avdraget efter årsgränsen visas separat.

**2.2 Tjänsteresor** gäller här ökade levnadskostnader vid en inrikes tjänsteresa med en övernattning inom passet. Ange turens verkliga avresa och återkomst, båda avstånden samt om du har haft ökade utgifter. Logi kräver en egen kostnad. Kontrollera att villkoren passar din anställning och din resa.

Grönt visar att de inlagda kontrollerna är uppfyllda. Gult kräver manuell granskning, rött visar ett villkor som inte är uppfyllt och grått betyder frånvaro eller ingen resa. Bara gröna belopp summeras. År utan kontrollerade belopp, årsskiften, traktamente, fria måltider och vissa kombinationer av flera pass kräver manuell bedömning. Kontrollera även specialfall som långa vistelser på samma ort separat. PDF-filen är ett preliminärt underlag, ingen deklaration skickas.

## Skatteverkets källor

I **Årsunderlag** finns direktlänkar för 2.1 (arbetsresor och skiftarbete) och 2.2 (tjänsteresor och traktamente). Välj inkomstår för att se eventuell årsspecifik broschyr. För 2026 öppnas SKV 354 på sidan 11 i PDF-läsare som stöder sidlänkar. Skatteverkets webbsidor uppdateras löpande, så kontrollera vilket år beloppen gäller. Länkarna öppnas i en ny flik och innehåller inga schemauppgifter.

Under **Inställningar → Profil och resor → Mina tjänsteresor** är inrikes, passets tider och inget traktamente förvalda för nya reseförslag. När båda restiderna saknas fylls passets start, slut och eventuell återkomst nästa dag i. Egna val och tider på sparade turer har företräde. Förvalen påverkar inte redan bekräftade resor. Kontrollera de verkliga tiderna innan du bekräftar.

## Importera schema

**Importera** läser en textbaserad månadskalender från Medvind. Kontrollera perioden, raderna och summeringen i förhandsgranskningen. Endast arbetspass hamnar i listan att bekräfta. Appen lägger bara till valda poster och skriver inte över tidigare pass. Originalfilen sparas inte. Du kan ångra den senaste ändringen under Inställningar medan fliken är öppen.

- Ett nattpass hör till startdagen. Slutet visas också på nästa dag. Ledig innebär att inget nytt pass börjar den dagen.
- Bara Ar och ÖT i en importerad tidsrad är arbetstid. Ra är rast. Tb är timbank, Ko är komp och Sj är sjukfrånvaro, oavsett vaktnummer. De tre koderna syns i kalendern, filtren och en separat del av summeringen. De ökar varken arbetstid, övertid, antalet arbetspass eller antalet nattpass. Inget saldo ändras.
- Kontrakterad tid och periodens saldo visas som referensvärden från Medvind. De är separata från summeringen av arbetade tider.
- I kalendern visar **Summering för urvalet** fördelningen. Klicka på ett pass och öppna **Visa tidsrader** för att se delarna. Ändrar du koden eller arbetstiden manuellt behålls originalraderna som referens.
- Okända koder, avbrott mellan tidsrader, flera vaktnummer i samma ruta och tomma datum markeras för granskning. Upplägget för andra utskriftsformat kan skilja sig åt.

Även enkla PDF-filer med en rad per pass stöds, exempelvis `2026-12-20 000123 21:00-05:30 30`. Sista talet är rast i minuter. Utan det används turens rast eller noll. Granska resultatet och rader som inte kunde tolkas före importen. Skannade scheman stöds inte.

## Bygge och tester

GitHub Actions testar och bygger efter ändringar på main. Avbilden publiceras med både commit-id och `latest`. Docker bygger gränssnittet från källkoden och installerar beroenden från låsfilerna.

Kör `python3 -m unittest discover -s tests` för schematolkning och installation. Kör `node --test tests/travel.test.js` för resorna. Kör `python3 assemble.py` efter `npm ci` och sedan `python3 tests/overview_browser.py` för att testa översikten i Playwright med Chromium. Det testet använder en simulerad server.

För övriga webbläsarprov används Playwright med Chromium och en separat tom testcontainer som publicerar port 8717 på 127.0.0.1:18717. Kör `python3 tests/smoke.py` mot den tillfälliga containern. Kör även `python3 tests/travel_browser.py` i en egen tom testcontainer med pdftotext installerat på testvärden. Kör `python3 tests/years_browser.py` med pypdf för att kontrollera egna år, PDF-länkar och låsta belopp i ytterligare en tom testcontainer. Kör `python3 tests/backup_browser.py` i en egen tom testcontainer med en skrivbar testmapp på `/backup`. Testerna skapar ett tillfälligt lösenord och fiktiva pass.

## Licens

WorkFlow ges ut under [MIT](LICENSE). Installationsskriptet är anpassat från [KronSynq](https://github.com/Jfb3rg/KronSynq). Licenserna för Lucide och Inter följer med det byggda gränssnittet.
