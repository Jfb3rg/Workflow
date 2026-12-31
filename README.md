# <img src="static/workflow.png" alt="" width="44"> WorkFlow

Svensk schemakalender för Unraid och Docker. Importera ett månadsschema från Medvind, granska arbetspass och följ arbetstid, övertid och frånvaro. Schemat sparas på din egen server.

**Förhandsversion.** För inkomståren 2025, 2026 och 2027 finns belopp inlagda. Du kan lägga till fler år, granska arbetsresor och tjänsteresor i Sverige och utomlands samt hämta ett preliminärt underlag som PDF.

[Senaste utgåvan](https://github.com/Jfb3rg/Workflow/releases/latest) · [MIT-licens](LICENSE) · [Unraid-mall](unraid/workflow.xml) · [Installationsskript](install-unraid.sh) · [Docker-avbild](https://github.com/Jfb3rg/Workflow/pkgs/container/workflow)

Se temat Y2K Cyber med ett fiktivt schema på [mobil](docs/y2k-mobil.png) eller [dator](docs/y2k.png). [Visa alla teman](docs/teman.png).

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

**Inställningar → Byt lösenord** finns i nätverksversionen. Ange nuvarande lösenord och upprepa det nya. En unik lösenfras med flera ord går bra. Längden är 10–256 tecken. Den aktuella webbläsaren förblir inloggad. Övriga enheter behöver logga in igen. Schemat påverkas inte.

Under **Inställningar → Utseende** finns ljust och mörkt läge samt nio färgteman med varsin vägbanner. Välj till exempel **Y2K Cyber**. Knappen **Effekter** styr glöd, färgrörelser och skärmlinjer. Temat och effektvalet sparas i WorkFlow och gäller på alla dina enheter. Rörelserna följer enhetens inställning för minskad rörelse.

## Uppdatering och säkerhetskopior

På [GitHub Releases](https://github.com/Jfb3rg/Workflow/releases) finns ändringslogg, installationsskript, Unraid-mall, ikon och licens. Behåll `ghcr.io/jfb3rg/workflow:latest` i Unraid för att få nya versioner. För att stanna på en viss version kan du ange dess tagg, exempelvis `ghcr.io/jfb3rg/workflow:v0.1.0`.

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

## Jobb och gemensam kalender

Välj **Nytt jobb** högst upp. Ditt befintliga schema, dina turer och din resväg hör till den första profilen. Du kan döpa om den under **Inställningar → Jobbprofil**. Varje jobb har egna turer och reseinställningar. Samma vaktnummer kan användas på flera jobb. Schemakoder och årsregler är gemensamma.

Välj **Alla jobb** eller ett jobb i menyn. Filtret gäller schema, inkorg, turer och månadsbelopp. I den gemensamma vyn får du välja jobb vid import och när du skapar ett pass. **Årsunderlag** och PDF omfattar alla jobb. Årsgränsen för 2.1 dras en gång. Resor beräknas från hemmet för respektive jobb. Ange arbetsgivare i båda profilerna om arbetsgivaren är densamma. Kontrollera de faktiska enkelresorna om du kör direkt mellan två jobb.

Under **Turer → Ny tur** eller **Ändra tur** kan du markera flera veckodagar, till exempel fredag och söndag. Tryck på en markerad dag för att ta bort den. **Alla dagar** återställer valet. När schemat importeras matchas turen mot jobb, vaktnummer och passets startdag. Avvikande dagar visas i inkorgen.

## Nya turer från schemat

**Turer → Att granska** visar okända turer från scheman som redan ligger i kalendern för olåsta år. Siffran på **Turer** visar hur många förslag som finns för valt jobb. Ett vaktnummer ger ett förslag per jobb. Välj **Granska**, kontrollera tiderna och tryck **Spara tur**. Destination är valfri. Om tiderna eller rasten varierar visas den vanligaste kombinationen först. Du kan välja en annan. De markerade veckodagarna kommer från passens startdatum.

Med **Kontrollera bara start och slut** slipper du varningar om ändrad veckodag och rast för den turen. Passets egen rast används fortfarande. Medvindspass utan vaktnummer grupperas per jobb efter exakt start- och sluttid. Ledighet och pass med frånvaro skapar inga förslag.

Saknas rast i en importerad textrad kan turens rast fyllas i på obekräftade pass. En angiven rast, även noll minuter, behålls. **Dölj** tar bort förslaget för de aktuella passen. Det kan visas igen vid nya pass.

Att spara en tur bekräftar inga arbetspass. Du kan godkänna dina pass även om det finns turer kvar att granska. Rensar du en månad försvinner förslag som bara fanns där. Sparade turer finns kvar.

## Rensa en månad

Öppna **⋮** intill månaden och välj **Rensa månad**. I vyn Alla jobb väljer du ett jobb. Kontrollera jobb, månad och antal poster innan du bekräftar. Då tas schemaposter och tillhörande resor bort för valt jobb. Ett nattpass hör till månaden då det börjar. Turer, inställningar, andra jobb och övriga månader finns kvar.

WorkFlow sparar först en säkerhetskopia i vald backupmapp. Om kopian misslyckas avbryts rensningen. Låsta år kan inte rensas. Du kan ångra direkt i inkorgen eller återställa hela databasen från **Inställningar → Säkerhetskopior → Återställ → Före månadsrensning**.

## Schema och inkorg

Bannern visar ditt pågående eller nästa pass, även över midnatt. Tryck på passet för att öppna det. Bilden av vägen visas från start. Bildknappen växlar till en kompakt rad med samma uppgifter. Valet sparas i webbläsaren.

Under **Schema** kan du bläddra mellan månader, växla till vecka och trycka på en dag för att se pass eller lägga till ett nytt. **Filter och lista** öppnar den detaljerade kalendern. Du hittar årsdiagrammet och preliminära avdrag under schemat.

**Inkorg** gäller den valda månaden. På datorn visas inkorgen bredvid schemat. På mobilen når du den via menyn längst ned. Orange markeringar visar vilka dagar du behöver granska. Pass med exempelvis ändrade tider jämfört med en sparad tur, övertid, delvis frånvaro eller flera pass på samma dag granskar du var för sig. Klockan visar obekräftade pass även från andra öppna år.

Kontrollera passen under **Visa lista**. Om de stämmer kan du bekräfta alla i den gruppen med ett tryck. Du kan ångra senaste ändringen i inkorgen så länge fliken är öppen. När du bekräftar passen räknas resorna ut direkt. I inkorgen visas månadens belopp för 2.1 och 2.2.

Tryck på **Rast** för att se rasterna per bekräftat pass. För importerade pass visas klockslagen från raderna märkta Ra. Manuella och korrigerade pass använder angivna rastminuter. Fliken **Ledig** visar lediga dagar separat. De ger ingen rast, arbetstid eller resa.

## Jämför med deklarationen för inkomståret 2025

Importera och bekräfta passen för 2025. Öppna **Årsunderlag** och välj **2025**. Jämför punkt 2.1 med hela resekostnaden före årsgränsen. För egen bil är schablonen 25 kr/mil. WorkFlow visar också hur mycket som återstår efter årsgränsen på 11 000 kr.

För en inrikes tjänsteresa utan traktamente som uppfyller villkoren för två halva dagar är beloppet vid 2.2 **145 + 145 = 290 kr**. Logi läggs inte till automatiskt. Se [Skatteverkets belopp för 2025](https://www.skatteverket.se/privat/skatter/beloppochprocent/2025) och [SKV 354, sidan 11](https://www.skatteverket.se/download/18.262c54c219391f2e9634432/1734613265485/traktamenten-och-andra-kostnadsersattningar-skv354-utgava-35.pdf#page=11).

Har du redan lagt in 2025 själv gäller dina egna inställningar, även om de är sparade som utkast. Du hittar dem under **Inställningar → Skatteregler → 2025**. Låsta underlag behåller sina sparade uppgifter.

## Skatteregler för ett nytt år

Öppna **Inställningar → Skatteregler → Lägg till inkomstår**. Välj exempelvis 2028. Skriv in beloppen eller välj **Kopiera föregående års belopp**. Kontrollera milersättning, årsgräns, hel dag, halv dag och nattschablon mot Skatteverket. Lägg gärna in årets HTTPS-länkar, en per rad.

Markera att du kontrollerat beloppen och villkoren och välj **Spara år**. Om rutan är tom sparas ett utkast och inga avdrag summeras för året. Ändrade belopp räknar om öppna underlag för det året. Ett låst år behåller beloppen och källänkarna som sparades vid låsningen. Egna inställningar ingår i den lokala säkerhetskopian.

> [!IMPORTANT]
> Ändringar i själva lagstiftningen eller beräkningsmetoden kan fortfarande kräva en programuppdatering.

## Statistik

Välj **Statistik → Vecka, Månad eller År** och använd pilarna för att byta period. Välj ett jobb eller alla jobb. **Bekräftade** visar godkända arbetspass. **Hela schemat** tar även med obekräftade och kommande pass. Nattpass hör till startdagen. I månadsvyn visas bara den del av varje vecka som ligger i månaden.

**Total passtid** är arbetad tid plus rast. **Betald tid** är en uppskattning av arbetad tid inklusive övertid, med rast och frånvaro borträknade. Övertid räknas en gång. Lönespecifikation och avtal kan ge andra värden. Timbank, komp, sjukfrånvaro, semester och ledigt visas separat för hela perioden.

## Resor och deklaration

Öppna **Mina resor** i Inkorg eller Årsunderlag. Du kan också ändra samma uppgifter i profilen. WorkFlow räknar automatiskt om godkända pass i öppna år. Du behöver inte importera schemat eller godkänna månaden igen.

**2.1 Till och från jobbet** gäller resan mellan hemmet och arbetsplatsen. Ange kortaste vägen i kilometer enkel väg. En tur och retur räknas en gång per pass även över midnatt. Resvägen används för alla öppna år. Med **Egen bil – beräknad resekostnad** visas en uppskattad kostnad. Välj rätt villkor för tidsvinst eller saknad kollektivtrafik för att ta med beloppet i underlaget. Kontrollera tidsvinsten per skift. För kollektivtrafik anger du kostnaden per pass utan att dubbelräkna biljetter. Månadssumman visas före årsgränsen. Årsgränsen dras en gång i årsberäkningen.

**2.2 Nattjobb med lastbil** beräknas preliminärt för avslutade och godkända inrikes tjänsteresor som täcker hela natten 00–06. WorkFlow använder normalt passets tider. För en vanlig kvällsresa med hemkomst nästa morgon under 2026 ger två halva dagar 150 + 150 kr. Inget traktamente är förvalt och ingen logi läggs till automatiskt.

Enligt [Skatteverkets vägledning för nattarbete](https://www4.skatteverket.se/rattsligvagledning/edition/2026.12/327486.html) kan även den som arbetar hela natten uppfylla kravet på övernattning. Kontrollera att tjänsteresan medförde ökade utgifter och att du var utanför den vanliga verksamhetsorten hela 00–06, mer än 50 km från både bostaden och tjänstestället. [Skatteverkets belopp för 2026](https://www.skatteverket.se/privat/skatter/beloppochprocent/2026/beloppochprocent2026kortversion.4.1522bf3f19aea8075ba21.html) gäller för inkomståret 2026.

**Ändring för öppna år**. Den äldre frågan om både ökade utgifter och övernattning styr inte längre schablonen för vanliga arbets- och övertidspass. Granska därför beräkningen om du har använt den frågan för att undanta pass. Inställningen **Ingen tjänsteresa** gäller fortfarande. Låsta år behåller sina sparade belopp.

I **Årsunderlag → 2.2** ser du antalet resor per belopp. Öppna sammanställningen för att se medräknade pass per månad och orsaken för varje avslutat nattpass som hamnar utanför.

**Undantag** kan du ange på en sparad tur eller under **Ändra resor för passet**. Ett eget val på passet går först, därefter turen och sedan profilen. Vid ändring av ett pass med egna reseuppgifter behöver du kontrollera dem på nytt. Frånvaro som TB, KO och SJ ger inga resebelopp. Pass över årsskiftet, flera pass samma dag, fria måltider och traktamente kan kräva särskild bedömning.

**Årsunderlag** visar hur beloppen räknats ut. En uppskattad bilkostnad utan angivet bilvillkor visas separat. Välj **Hämta PDF** för ett preliminärt underlag med månadsbelopp, beräkningar per arbetspass och klickbara källor. Du kan låsa avslutade år. Låsta belopp sparas tills du låser upp året igen.

### Utrikes tjänsteresor

**Inrikes** är förvalt. Under **Nytt pass**, **Ändra pass** eller **Turer** väljer du **Utrikes** och anger land och gränstider i svensk tid. [Se ett fiktivt exempel med en nattkörning](docs/utrikes.png). Tidslinjen visar hela resan. **Ingen resa** stänger bara av punkt 2.2 för passet.

En sparad tur ger samma förval till nya pass, även när de importeras från PDF och matchar turen. När en tur ändras till eller från utrikes behåller redan bekräftade pass sitt tidigare reseval. Vill du rätta en enstaka resa kan du ändra den på passet eller under **Årsunderlag**.

För ett pass med en övernattning och en gränspassage ut och tillbaka jämför WorkFlow vistelsetiden under tjänsteresan kl. 06–24 i Sverige och i det andra landet för varje resdag. Därför kan avresedagen och hemkomstdagen få olika belopp. Halv dag gäller vid avresa kl. 12 eller senare respektive hemkomst senast kl. 19. Kontrollera övriga avdragsvillkor innan du deklarerar.

Öppna raden för fria måltider och traktamente om du behöver ändra dessa. Vid fria måltider, utbetalt traktamente, lika lång tid i två länder eller saknat landsbelopp markeras resan för granskning. Markera **Färja, flyg eller fler gränspassager** om resan är mer komplicerad. I dessa fall lämnas beloppet utanför den automatiska summeringen för 2.2. Arbetsresor i 2.1 räknas separat.

Beloppen i `src/foreign.json` följer Skatteverkets tabeller för [2025](https://www.skatteverket.se/privat/skatter/arbeteochinkomst/traktamente/utlandstraktamente/2025.4.1522bf3f19aea8075ba3179.html), [2026](https://www.skatteverket.se/privat/skatter/arbeteochinkomst/traktamente/utlandstraktamente/2026.4.57256371a2661eba5b3d3.html) och [2027](https://www.skatteverket.se/utlandstraktamente) i den ordningen. De används lokalt. Egna svenska årsbelopp lägger inte till nya utlandstabeller. Läs mer om [vistelse i fler än ett land](https://www.skatteverket.se/download/18.1522bf3f19aea8075ba32f7/1765962793651/traktamenten-och-andra-kostnadsersattningar-skv354-utgava-36.pdf#page=6) och [avdrag utan dagtraktamente](https://www.skatteverket.se/download/18.1522bf3f19aea8075ba32f7/1765962793651/traktamenten-och-andra-kostnadsersattningar-skv354-utgava-36.pdf#page=12).

### Källor

I **Årsunderlag** finns direktlänkar för 2.1 (arbetsresor och skiftarbete) och 2.2 (tjänsteresor och traktamente). Välj inkomstår för att se eventuell årsspecifik broschyr. För 2025 och 2026 öppnas respektive års SKV 354 på sidan 11 i PDF-läsare som stöder sidlänkar. Skatteverkets webbsidor uppdateras löpande, så kontrollera vilket år beloppen gäller. Länkarna öppnas i en ny flik och innehåller inga schemauppgifter.

## Importera schema

Välj **Importera** och markera en eller flera textbaserade PDF-filer för samma jobb, upp till 10 MB per fil. Du kan öppna varje fil i förhandsgranskningen och välja vilka poster som ska sparas. Kontrollera perioderna, raderna och summeringarna. Originalfilerna sparas inte.

Identiska poster tas med en gång. Om tider från olika filer överlappar får du välja vilken version som stämmer. Poster utan val hoppas över. Befintliga pass skrivs aldrig över. Om en fil är oläslig kan du fortsätta med resten. Du kan ångra hela importen i ett steg under Inställningar medan fliken är öppen.

WorkFlow läser PDF-filer från Medvind. Automatisk kalendersynk ingår inte.

- Ett nattpass hör till startdagen. Slutet visas också på nästa dag. Ledig innebär att inget nytt pass börjar den dagen.
- Bara Ar och ÖT i en importerad tidsrad är arbetstid. Ra är rast. Tb är timbank, Ko är komp och Sj är sjukfrånvaro, oavsett vaktnummer. De tre koderna syns i kalendern, filtren och en separat del av summeringen. De ökar varken arbetstid, övertid, antalet arbetspass eller antalet nattpass. Inget saldo ändras.
- Kontrakterad tid och periodens saldo visas som referensvärden från Medvind. De är separata från summeringen av arbetade tider.
- I kalendern visar **Summering för urvalet** fördelningen. Klicka på ett pass och öppna **Visa tidsrader** för att se delarna. Ändrar du koden eller arbetstiden manuellt behålls originalraderna som referens.
- Okända koder, avbrott mellan tidsrader, flera vaktnummer i samma ruta och tomma datum markeras för granskning. Upplägget för andra utskriftsformat kan skilja sig åt.

Även enkla PDF-filer med en rad per pass stöds, exempelvis `2026-12-20 000123 21:00-05:30 30`. Sista talet är rast i minuter. Utan det används turens rast eller noll. Granska resultatet och rader som inte kunde tolkas före importen. Skannade scheman stöds inte.

## Bygge och tester

GitHub Actions testar och bygger ändringar på `main`. När det senaste bygget klarar testerna publiceras Docker-avbilden med commit-id, versionsnummer och `latest`. GitHub-utgåvan skapas när versionen och `latest` har samma innehåll. Första versionen är `v0.1.0`. Därefter höjs sista siffran automatiskt. Skriv korta commit-rubriker på svenska eftersom de används i ändringsloggen.

Vid avbrott kan du köra om arbetsflödet **Bygg och publicera WorkFlow** på `main`. En redan publicerad version lämnas orörd. Testa versionshanteringen lokalt med `bash tests/release.sh`. Provet använder ett tillfälligt Git-arkiv utan kontakt med GitHub eller Docker.

Kör `python3 -m unittest discover -s tests` för schematolkning och installation. Kör `node --test tests/travel.test.js` för resorna. Kör `python3 assemble.py` efter `npm ci` och sedan `python3 tests/overview_browser.py` för att testa översikten i Playwright med Chromium. Det testet använder en simulerad server.

För övriga webbläsarprov används Playwright med Chromium och en separat tom testcontainer som publicerar port 8717 på 127.0.0.1:18717. Kör `python3 tests/smoke.py` mot den tillfälliga containern. Prova utrikesresor från import till låst års-PDF med `python3 tests/abroad_browser.py` i en egen tom testcontainer med pypdf på testvärden. Kör även `python3 tests/travel_browser.py` i en egen tom testcontainer med pdftotext installerat på testvärden. Kör `python3 tests/years_browser.py` med pypdf för att kontrollera egna år, PDF-länkar och låsta belopp i ytterligare en tom testcontainer. Kör `python3 tests/backup_browser.py` i en egen tom testcontainer med en skrivbar testmapp på `/backup`. Kör även `python3 tests/jobs_browser.py` i en egen tom testcontainer för jobbfilter, månadsrensning och återställning. Använd var sin tom testcontainer för `python3 tests/tours_browser.py` och `python3 tests/multi_browser.py` för att testa turförslag, flerfilsimport, statistik och uppdelningen av 2.2. Testerna skapar ett tillfälligt lösenord och fiktiva pass.

## Licens

WorkFlow ges ut under [MIT](LICENSE). Installationsskriptet är anpassat från [KronSynq](https://github.com/Jfb3rg/KronSynq). Licenserna för Lucide och Inter följer med det byggda gränssnittet.
